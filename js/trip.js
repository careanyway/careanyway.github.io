// Directions, from an address someone types to a place on the map, without leaving the site.
// Two free public services do the work, and only when someone presses the button:
//   the U.S. Census Bureau turns an address into a point on the map
//   FOSSGIS, a German OpenStreetMap group, finds the way (https://routing.openstreetmap.de/about.html)
import { number, t } from './i18n.js';
import { locate } from './national.js';
import { findMe, milesBetween } from './near.js';
import { formatMiles, h, icon } from './ui.js';

const FEET = 3.28084;
const MILE = 1609.344;
const MODES = [
  { key: 'car', label: t('Drive'), google: 'driving', apple: 'd' },
  { key: 'foot', label: t('Walk'), google: 'walking', apple: 'w' },
  { key: 'bike', label: t('Bike'), google: 'bicycling' }, // Apple's links that work on older iPhones have no letter for bikes
];

// Finding the start -----------------------------------------------------------------
/** The Census Bureau's address finder answers with a script, not with data. So the script runs in a locked
 *  frame that cannot reach this page, and the frame passes the answer out. */
function askCensus(address) {
  return new Promise((resolve, reject) => {
    const query = new URLSearchParams({ address, benchmark: 'Public_AR_Current', format: 'jsonp', callback: 'found' });
    const frame = h('iframe', { sandbox: 'allow-scripts', hidden: true, title: 'Address finder' });
    frame.srcdoc = `<script>function found(a){parent.postMessage({matches:a.result.addressMatches},'*')}</script>
      <script src="https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?${query}" onerror="parent.postMessage({failed:true},'*')"></script>`;
    const finish = (act, value) => {
      clearTimeout(timer);
      removeEventListener('message', hear);
      frame.remove();
      act(value);
    };
    const hear = ({ source, data }) => {
      if (source !== frame.contentWindow) return;
      if (data?.failed) return finish(reject, new Error('The address finder did not answer.'));
      const [match] = Array.isArray(data?.matches) ? data.matches : [];
      const point = [Number(match?.coordinates?.y), Number(match?.coordinates?.x)];
      finish(resolve, match && point.every(Number.isFinite) ? { point, label: tidy(String(match.matchedAddress)) } : null);
    };
    const timer = setTimeout(() => finish(reject, new Error('The address finder took too long.')), 12000);
    addEventListener('message', hear);
    document.body.append(frame);
  });
}

/** "400 S EAGLE ST, NAPERVILLE, IL, 60540" reads better as "400 S Eagle St, Naperville, IL 60540". */
function tidy(address) {
  const parts = address.split(',').map((part) => part.trim());
  const small = (text) => text.toLowerCase().replace(/(^|[\s-])([a-z])/g, (all, gap, letter) => gap + letter.toUpperCase());
  const [state, zip] = parts.slice(-2);
  if (parts.length < 4 || !/^[A-Z]{2}$/.test(state)) return small(address);
  return `${parts.slice(0, -2).map(small).join(', ')}, ${state} ${zip}`;
}

/** Cities and ZIP codes are looked up on this device. Only street addresses go to the Census Bureau. */
async function findStart(text, nearby) {
  const known = await locate(text).catch(() => null);
  if (known && known.kind !== 'spot') return { point: known.point, label: known.label };
  return await askCensus(text) || (nearby ? askCensus(`${text}, ${nearby}`) : null);
}

// Finding the way -------------------------------------------------------------------
const answers = new Map();
let lastAsked = 0;
/** The service allows one question a second, so this waits its turn and remembers the answers. */
async function askRoute(mode, from, to) {
  const points = [from, to].map(([lat, lng]) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join(';');
  const key = `${mode} ${points}`;
  if (answers.has(key)) return answers.get(key);
  const pause = lastAsked + 1100 - Date.now();
  lastAsked = Date.now() + Math.max(0, pause);
  if (pause > 0) await new Promise((done) => { setTimeout(done, pause); });
  const detail = milesBetween(from, to) > 40 ? 'simplified' : 'full';
  const response = await fetch(
    `https://routing.openstreetmap.de/routed-${mode}/route/v1/driving/${points}?overview=${detail}&geometries=geojson&steps=true`,
    { signal: AbortSignal.timeout(15000), credentials: 'omit' },
  );
  const data = await response.json();
  if (data.code === 'NoRoute' || data.code === 'NoSegment') return null;
  if (data.code !== 'Ok') throw new Error(`The route service answered ${response.status}`);
  const [route] = data.routes;
  const answer = {
    seconds: route.duration,
    meters: route.distance,
    line: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    steps: route.legs[0].steps.map(readStep).filter(Boolean),
  };
  answers.set(key, answer);
  return answer;
}

const TURNS = { uturn: 180, 'sharp right': 135, right: 90, 'slight right': 45, straight: 0, 'slight left': -45, left: -90, 'sharp left': -135 };
/** One step in plain words: what to do, then the road's own name. */
function readStep({ maneuver: { type, modifier = 'straight', exit }, name, ref, destinations, distance }) {
  if (type === 'exit roundabout' || type === 'exit rotary') return null;
  const side = /left/.test(modifier) ? 'left' : 'right';
  const turn = {
    uturn: t('Make a U-turn'), straight: t('Go straight'),
    left: t('Turn left'), 'sharp left': t('Turn left'), 'slight left': t('Bear left'),
    right: t('Turn right'), 'sharp right': t('Turn right'), 'slight right': t('Bear right'),
  }[modifier];
  const say = {
    depart: t('Start'),
    arrive: t('You are there'),
    merge: t('Merge'),
    'on ramp': t('Take the ramp'),
    'off ramp': t('Take the exit'),
    fork: side === 'left' ? t('Bear left') : t('Bear right'),
    roundabout: t('At the roundabout, take exit {n}', { n: exit || 1 }),
    rotary: t('At the roundabout, take exit {n}', { n: exit || 1 }),
  }[type] || turn;
  const road = [name, ref && ref !== name && `(${ref})`].filter(Boolean).join(' ') || destinations || '';
  return { say, road: type === 'arrive' ? '' : road, meters: distance, turn: { depart: null, arrive: null, roundabout: 90, rotary: 90 }[type] ?? (type in { depart: 1, arrive: 1 } ? null : TURNS[modifier] ?? 0) };
}

function shortWay(meters) {
  const feet = meters * FEET;
  return feet < 1000 ? t('{n} ft', { n: number(Math.max(10, Math.round(feet / 10) * 10)) }) : formatMiles(meters / MILE);
}
function time(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60 ? t('{n} min', { n: minutes })
    : t('{h} hr {m} min', { h: number(Math.floor(minutes / 60)), m: minutes % 60 });
}

// The panel -------------------------------------------------------------------------
const outside = (href, text, look) => h('a', { href, target: '_blank', rel: 'noopener', ...(look && { class: look }) }, text, h('span', { class: 'sr-only' }, ` ${t('(opens a new tab)')}`));

/**
 * onRoute gets { line, from } to draw, or null to clear the map. onClose runs when the person closes the panel.
 * The starting point stays in this page's memory, so it is still there for the next place, and gone when the page closes.
 */
export function createTrip({ onRoute, onClose }) {
  let place = null;
  let start = null; // { point, label }
  let mode = 'car';
  let nearby = '';
  let turn = 0;

  const input = h('input', { id: 'trip-from', type: 'text', placeholder: t('Address, city, or ZIP code'), autocomplete: 'street-address', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'go' });
  const mine = h('button', { type: 'button', class: 'text-btn trip-me', onclick: useMyLocation }, icon('target'), t('Use my location'));
  const go = h('button', { type: 'submit', class: 'btn btn-primary' }, t('Get directions'));
  const modes = h('div', { class: 'trip-modes', role: 'group', 'aria-label': t('How are you going?') }, MODES.map(({ key, label }) =>
    h('button', { type: 'button', 'data-mode': key, 'aria-pressed': String(key === mode), onclick: () => pickMode(key) }, label)));
  const message = h('p', { class: 'trip-message', role: 'status', hidden: true });
  const result = h('div', { class: 'trip-result' });
  const title = h('h3', { id: 'trip-title', tabindex: '-1' }, t('Directions'));
  const apps = h('div', { class: 'trip-apps' });
  const bus = h('p', { class: 'trip-bus' });
  const el = h('section', { class: 'trip', 'aria-labelledby': 'trip-title' },
    h('div', { class: 'trip-head' },
      title,
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('Close directions'), onclick: () => close(true) }, icon('x'))),
    h('p', { class: 'trip-label' }, t('Open in your maps app')),
    apps,
    h('p', { class: 'trip-here' }, t('Or see the way here')),
    h('form', { class: 'trip-form', onsubmit: submit },
      h('label', { for: 'trip-from' }, t('Where are you starting from?')),
      h('div', { class: 'trip-from' }, input, go),
      mine),
    modes, message, result, bus,
    h('p', { class: 'trip-privacy' }, t('To find the way, your starting point goes to the U.S. Census Bureau and to a free OpenStreetMap route service. We never see it or keep it.')));

  function say(text = '', isError = false) {
    message.textContent = text;
    message.hidden = !text;
    message.classList.toggle('is-error', isError);
  }

  /** The links leave out the start until someone types one. Then the maps app begins from where the person is. */
  function linkApps() {
    const to = [place.address, place.city, `${place.state || ''} ${place.zip || ''}`.trim()].filter(Boolean).join(', ');
    const from = start && !start.mine ? start.label : null;
    const travel = MODES.find((m) => m.key === mode);
    const link = (base, parts) => base + new URLSearchParams(Object.entries(parts).filter(([, value]) => value)).toString().replaceAll('+', '%20');
    const google = (travelmode) => link('https://www.google.com/maps/dir/?', { api: 1, origin: from, destination: to, travelmode });
    // Apple's newer /directions links need iOS 18.4. These open on older iPhones too, and in any browser.
    const apple = link('https://maps.apple.com/?', { saddr: from, daddr: to, dirflg: travel.apple });
    apps.replaceChildren(outside(google(travel.google), t('Google Maps'), 'btn'), outside(apple, t('Apple Maps'), 'btn'));
    bus.replaceChildren(outside(google('transit'), t('Bus and train times')));
  }

  function clear() {
    result.replaceChildren();
    onRoute(null);
  }

  function pickMode(key) {
    mode = key;
    for (const button of modes.children) button.setAttribute('aria-pressed', String(button.dataset.mode === key));
    linkApps();
    if (start) show();
  }

  async function useMyLocation() {
    const now = ++turn;
    say(t('Finding you…'));
    try {
      const point = await findMe();
      if (now !== turn) return;
      start = { point, label: t('My location'), mine: true };
      input.value = start.label;
      await show();
    } catch (error) {
      if (now === turn) say(error.message, true);
    }
  }

  async function submit(event) {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return input.focus();
    if (start && text === start.label) return show();
    const now = ++turn;
    clear();
    say(t('Finding the way…'));
    try {
      const found = await findStart(text, nearby);
      if (now !== turn) return;
      if (!found) {
        start = null;
        return say(t('We couldn’t find that address. Add the city and state, or try a ZIP code.'), true);
      }
      start = found;
      input.value = found.label;
      input.setSelectionRange(0, 0); // shows the beginning of a long address
      linkApps();
      await show();
    } catch (error) {
      console.warn(error);
      if (now === turn) say(t('Directions aren’t working right now. Try again, or use your maps app.'), true);
    }
  }

  async function show() {
    const now = ++turn;
    clear();
    say(t('Finding the way…'));
    try {
      const route = await askRoute(mode, start.point, [place.lat, place.lng]);
      if (now !== turn) return;
      if (!route) return say(t('We couldn’t find a way from there. Try another starting point.'), true);
      say();
      draw(route);
      onRoute({ line: route.line, from: start.point });
    } catch (error) {
      console.warn(error);
      if (now === turn) say(t('Directions aren’t working right now. Try again, or use your maps app.'), true);
    }
  }

  function draw(route) {
    const last = route.steps.length - 1;
    result.replaceChildren(...[
      h('p', { class: 'trip-sum', role: 'status' }, h('strong', {}, time(route.seconds)), ' ', h('span', {}, formatMiles(route.meters / MILE))),
      mode === 'car' && h('p', { class: 'trip-note' }, t('Traffic can make this longer.')),
      h('ol', { class: 'trip-steps' }, route.steps.map((step, i) => h('li', {},
        step.turn === null ? h('span', { class: `trip-dot${i === last ? ' is-end' : ''}` })
          : h('span', { class: 'trip-arrow', style: `rotate:${step.turn}deg` }, icon('up')),
        h('div', {}, h('p', { class: 'trip-say' }, step.say),
          step.road && h('p', { class: 'trip-road', lang: 'en' }, step.road)),
        i < last && h('span', { class: 'trip-far' }, shortWay(step.meters))))),
      h('p', { class: 'trip-credit', lang: 'en', translate: 'no' }, 'Route: ', outside('https://routing.openstreetmap.de/about.html', 'OSRM by FOSSGIS'), ', ', outside('https://www.openstreetmap.org/copyright', '© OpenStreetMap'), '. ', outside('https://www.openstreetmap.org/fixthemap', 'Fix the map')),
    ].filter(Boolean));
  }

  function close(byPerson = false) {
    if (!place) return;
    turn++;
    place = null;
    say();
    clear();
    if (byPerson) onClose();
  }

  return {
    el,
    get placeId() { return place?.id ?? null; },
    /** `me` is the person's location, if "Near me" is on. It is filled in, but goes nowhere until they press the button. */
    open(next, { me = null, area = '' } = {}) {
      if (place?.id !== next.id) {
        turn++;
        place = next;
        nearby = area;
        clear();
        say();
        if (!start && me) start = { point: me, label: t('My location'), mine: true };
        input.value = start?.label || '';
        linkApps();
      }
    },
    /** On a touch screen the keyboard would cover the maps buttons, so typing waits for a tap. */
    focus: () => (matchMedia('(pointer: coarse)').matches ? title : input).focus(),
    close,
  };
}
