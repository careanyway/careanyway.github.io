// The official health center list, one small file per state, and the search for cities, states, and ZIP codes.
// The files in data/us/ are made by scripts/update-national-data.mjs. Nothing typed here is sent anywhere:
// the browser downloads a list and looks through it on this device.
import { fold, parseDate } from './data.js';
import { milesBetween } from './near.js';

const DIR = 'data/us/';
const DAY = 24 * 60 * 60 * 1000;
let staleDays = 90;
export const setStaleDays = (days) => { staleDays = days; };
let loadChecks = async () => new Map();
/** Tells this file where to find what we learned by calling places on the list. */
export const setChecks = (loader) => { loadChecks = loader; };

export const HRSA_ABOUT = 'https://bphc.hrsa.gov/about-health-centers/what-health-center';
const HRSA_FINDER = 'https://findahealthcenter.hrsa.gov/';

const files = new Map();
/** Loads a JSON file once. A failed download is forgotten, so trying again works. */
function load(path) {
  if (!files.has(path)) {
    const loading = fetch(DIR + path, { cache: 'no-cache' }).then((response) => {
      if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
      return response.json();
    });
    loading.catch(() => files.delete(path));
    files.set(path, loading);
  }
  return files.get(path);
}

/** { date, total, states: [{ code, name, count, lat, lng }], cells } */
let summary;
export function loadSummary() {
  summary ??= load('index.json').then((raw) => ({
    ...raw,
    states: raw.states.map(([code, name, count, lat, lng]) => ({ code, name, count, lat, lng })),
  }));
  summary.catch(() => { summary = undefined; });
  return summary;
}

// Places ----------------------------------------------------------------------
const built = new Map();
export async function loadState(code) {
  if (built.has(code)) return built.get(code);
  const { date, state, fields, orgs, sites } = await load(`sites/${code}.json`);
  const checks = await loadChecks();
  const listDate = parseDate(date);
  const isStale = (Date.now() - listDate) / DAY > staleDays + 1;
  const places = sites.map((row, index) => {
    const listed = Object.fromEntries(fields.map((key, i) => [key, row[i]]));
    const site = { ...listed, services: [], languages: [], accepts: [], ...checks.get(listed.id) };
    return {
      ...site,
      index,
      state,
      org: orgs[site.org],
      category: 'health_center',
      official: true,
      onMap: true,
      listDate,
      isStale,
      source_url: HRSA_FINDER,
      cost: ['sliding'],
      searchText: fold([site.name, site.address, site.city, site.zip].join(' ')),
    };
  });
  built.set(code, places);
  return places;
}

/** Every place in the country as { code, index, lat, lng }. The index is its spot in that state's list. */
export async function loadPoints() {
  const points = [];
  for (const [code, steps] of Object.entries(await load('points.json'))) {
    let [lat, lng] = [0, 0];
    for (let i = 0; i < steps.length; i += 2) {
      lat += steps[i];
      lng += steps[i + 1];
      points.push({ code, index: i / 2, lat: lat / 1e4, lng: lng / 1e4 });
    }
  }
  return points;
}

/** States with places in the one-degree map squares around a point. */
function statesAround(cells, [lat, lng]) {
  const wide = Math.min(6, Math.ceil(50 / (69 * Math.cos((lat * Math.PI) / 180))));
  const found = new Set();
  for (let y = -1; y <= 1; y++) {
    for (let x = -wide; x <= wide; x++) {
      for (const code of cells[`${Math.floor(lat) + y},${Math.floor(lng) + x}`] || []) found.add(code);
    }
  }
  if (found.size) return [...found];
  const middle = (cell) => cell.split(',').map((n) => Number(n) + 0.5);
  return [...new Set(Object.keys(cells)
    .sort((a, b) => milesBetween(middle(a), [lat, lng]) - milesBetween(middle(b), [lat, lng]))
    .slice(0, 6).flatMap((cell) => cells[cell]))];
}

const CLOSE = 25;
const FAR = 50;
/** Everything within 25 miles, or 50 if there is little, or simply the closest ten. */
export async function loadNear(origin, extra) {
  const { cells } = await loadSummary();
  const lists = await Promise.all(statesAround(cells, origin).map(loadState));
  const all = [...extra, ...lists.flat()].filter((p) => p.onMap)
    .map((place) => ({ place, miles: milesBetween(origin, [place.lat, place.lng]) }))
    .sort((a, b) => a.miles - b.miles);
  const within = (miles) => all.filter((x) => x.miles <= miles);
  let radius = CLOSE;
  let near = within(CLOSE);
  if (near.length < 10) { radius = FAR; near = within(FAR); }
  if (!near.length) { radius = null; near = all.slice(0, 10); }
  return { places: near.map((x) => x.place), distances: new Map(near.map((x) => [x.place.id, x.miles])), radius };
}

// Search ----------------------------------------------------------------------
/** Treats "St. Louis" and "Saint Louis" alike and ignores punctuation. */
const plain = (text) => fold(text).replace(/\bsaint\b/g, 'st').replace(/[^a-z0-9]+/g, ' ').trim();

function splitState(text, states) {
  const words = plain(text).split(' ');
  for (const size of [3, 2, 1]) {
    if (words.length <= size) continue;
    const tail = words.slice(-size).join(' ');
    const state = states.find((s) => plain(s.name) === tail || s.code.toLowerCase() === tail);
    if (state) return { city: words.slice(0, -size).join(' '), code: state.code };
  }
  return { city: words.join(' '), code: null };
}

const cityFile = (name) => (/^[a-z]/.test(name) ? load(`cities/${name[0]}.json`) : Promise.resolve([]));
const zipFile = (zip) => load(`zips/${zip[0]}.json`);
const asCity = ([name, code, lat, lng]) => ({ type: 'city', label: `${name}, ${code}`, near: `${name}, ${code}`, point: [lat, lng] });
const asZip = ([zip, lat, lng]) => ({ type: 'zip', label: zip, near: zip, point: [lat, lng] });
const asState = (s) => ({ type: 'state', label: s.name, state: s.code, count: s.count });

/** Up to eight suggestions for what has been typed so far. */
export async function suggest(text) {
  const typed = plain(text);
  if (!typed) return [];
  const { states } = await loadSummary();
  if (/^\d/.test(typed)) {
    if (!/^\d{3,5}$/.test(typed)) return [];
    return (await zipFile(typed)).filter(([zip]) => zip.startsWith(typed)).slice(0, 6).map(asZip);
  }
  const stateHits = states.filter((s) => (typed.length > 1 && plain(s.name).startsWith(typed)) || s.code.toLowerCase() === typed)
    .slice(0, 3).map(asState);
  const list = await cityFile(typed);
  const { city, code } = splitState(text, states);
  const whole = list.filter(([name]) => plain(name).startsWith(typed));
  const inState = code ? list.filter(([name, st]) => st === code && plain(name).startsWith(city)) : [];
  const exactFirst = (a, b) => (plain(b[0]) === (code ? city : typed)) - (plain(a[0]) === (code ? city : typed));
  const cities = [...new Set([...inState.sort(exactFirst), ...whole.sort(exactFirst)])].slice(0, 8 - stateHits.length).map(asCity);
  const stateFirst = stateHits.some((s) => plain(s.label) === typed || s.state.toLowerCase() === typed);
  return stateFirst ? [...stateHits, ...cities] : [...cities.slice(0, 3), ...stateHits, ...cities.slice(3)];
}

/** Turns "Naperville, IL", "60540", or "41.75,-88.15" from a link into { label, point }. Null if unknown. */
export async function locate(near) {
  const spot = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(near);
  if (spot) return { kind: 'spot', point: [Number(spot[1]), Number(spot[2])] };
  if (/^\d{5}$/.test(near)) {
    const list = await zipFile(near);
    const exact = list.find(([zip]) => zip === near);
    if (exact) return asZip(exact);
    // Post office box ZIP codes are not on the Census map. The closest number in the same area is a fair stand-in.
    const [closest] = list.filter(([zip]) => zip.slice(0, 3) === near.slice(0, 3))
      .sort((a, b) => Math.abs(a[0] - near) - Math.abs(b[0] - near));
    return closest ? { ...asZip(closest), insteadOf: near } : null;
  }
  const { states } = await loadSummary();
  const { city, code } = splitState(near, states);
  if (!city) return null;
  const hit = (await cityFile(city)).find(([name, st]) => plain(name) === city && (!code || st === code));
  if (hit) return asCity(hit);
  if (!code) return null;
  // A city name that appears only in the health center list.
  const there = (await loadState(code)).filter((p) => plain(p.city) === city);
  if (!there.length) return null;
  return { label: `${there[0].city}, ${code}`, near: `${there[0].city}, ${code}`, point: [there[0].lat, there[0].lng] };
}
