// Runs the map page: works out which area to show, loads its places, and keeps the list, map,
// filters, and web address in step with each other.
import { CATEGORIES } from './categories.js';
import { checkOf, loadPlaces } from './data.js';
import { applyFilters, choices, emptyFilters, extraFilterCount } from './filters.js';
import { formatDate, number, t, tn } from './i18n.js';
import { createMap } from './map.js';
import { loadNear, loadPoints, loadState, loadSummary, locate, setChecks, setStaleDays } from './national.js';
import { findMe, milesBetween } from './near.js';
import { createSheet } from './sheet.js';
import { createTrip } from './trip.js';
import * as ui from './ui.js';
import { readUrl, toUrl } from './url.js';
import { createWhere } from './where.js';

const $ = (id) => document.getElementById(id);
const phone = matchMedia('(max-width: 639.98px)');
const PAGE = 30; // places added to the list at a time
const CLOSEST = 12; // places the map zooms to around a city or ZIP code

export function start(config, links) {
  let state = readUrl();
  let places = [];
  let area = null; // { label, kind, point, radius, region, secret }
  let distances = null;
  let user = null; // [lat, lng] while "Near me" is on
  let limit = PAGE;
  let ready = false;
  const outside = new Map(); // places opened from the map that are not in the list
  let openedFrom = 'list';
  let listScroll = 0;
  let home = null; // where the map settled after the last search
  const siteTitle = document.title;

  setStaleDays(config.staleAfterDays);
  setChecks(async () => (await loadOurs()).checks);
  $('sample-banner').hidden = !state.sample;

  const sheet = createSheet({
    layout: $('app'),
    sheet: $('sheet'),
    handle: $('sheet-handle'),
    head: $('results-head'),
    scroller: $('sheet-scroll'),
    cover: $('cover'),
    onChange: (size) => { $('view-toggle').textContent = size === 'full' ? t('Show map') : t('Show list'); },
  });
  $('view-toggle').addEventListener('click', () => {
    if (sheet.snap !== 'full') return sheet.set('full');
    sheet.set('peek');
    fitMap();
  });

  // Web address ---------------------------------------------------------------
  /** With "Near me", the area and map position would give away where the person is, so leave them out. */
  const shareable = () => (area?.secret ? { ...state, near: '', view: null } : state);

  function saveUrl(push) {
    const url = toUrl(shareable());
    if (url === location.pathname + location.search) return;
    history[push ? 'pushState' : 'replaceState'](null, '', url);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.href);
      ui.toast(t('Link copied.'));
    } catch {
      ui.toast(t('We couldn’t copy the link. You can copy it from the address bar.'));
    }
  }

  // Map -----------------------------------------------------------------------
  const map = createMap($('map'), {
    center: config.mapCenter,
    zoom: config.mapZoom,
    onSelect: openFromMap,
    onStack: openStack,
    onMove: (view) => {
      if (!ready) return;
      state.view = view;
      saveUrl(false);
    },
    onDrag: ({ center, zoom }) => {
      home ??= center;
      if (ready) $('search-here').hidden = Boolean(state.place) || zoom < 8 || milesBetween(center, home) < 5;
    },
    getPadding: () => ({
      top: phone.matches ? $('cover').offsetHeight : 8,
      right: 0,
      bottom: phone.matches ? sheet.coveredHeight() + 24 : 0,
      left: 0,
    }),
  });
  if (!map) {
    $('map').append(ui.h('p', { class: 'map-missing' }, t('The map won’t load right now. You can still use the list.')));
  }

  // Drawing -------------------------------------------------------------------
  const findPlace = (id) => places.find((p) => p.id === id) || outside.get(id);
  const filtered = () => Boolean(state.filters.q.trim() || state.filters.noSchools || state.filters.longHours || state.filters.newPatients
    || state.filters.category.size || extraFilterCount(state.filters));
  function countText(n) {
    if (!area) return tn('{n} places', n);
    if (area.kind === 'me') return tn('{n} places near you', n);
    if (area.kind === 'spot') return tn('{n} places in this part of the map', n);
    if (area.region) return tn('{n} places in {area}', n, { area: area.label });
    return tn('{n} places near {area}', n, { area: area.label });
  }
  function fromText(miles) {
    if (area?.kind === 'me') return t('{miles} from you in a straight line', { miles });
    if (area?.kind === 'spot') return t('{miles} from the middle of the map area in a straight line', { miles });
    return t('{miles} from {area} in a straight line', { miles, area: area?.label });
  }
  function orderText() {
    if (!area) return distances ? t('Closest first') : '';
    if (area.region) return t('Sorted by city. Type a city or ZIP code to see the closest ones.');
    if (area.radius === null) return t('Nothing within 50 miles. These are the closest.');
    return t('Within {n} miles, closest first', { n: area.radius });
  }
  let shown = [];

  function drawList() {
    ui.renderList($('list'), shown.slice(0, limit), {
      selectedId: state.place,
      distances,
      numbered: Boolean(distances),
      showKind: places.some((p) => p.category !== places[0].category || !p.official),
      hrefFor: (id) => toUrl({ ...shareable(), place: id, view: null }),
      onSelect: (id) => select(id, 'list'),
      onDirections: openTrip,
    });
    const left = shown.length - limit;
    $('more').hidden = left <= 0;
    $('more-text').textContent = t('Showing {n} of {total}', { n: number(Math.min(limit, shown.length)), total: number(shown.length) });
    $('more-button').textContent = t('Show {n} more', { n: Math.min(PAGE, Math.max(left, 0)) });
  }

  function render({ fit = false } = {}) {
    const far = (p) => distances?.get(p.id) ?? Infinity;
    shown = applyFilters(places, state.filters);
    const last = (p) => Number(p.setting === 'school') + 2 * Number(Boolean(p.closed)); // many schools see students only, so they should not be the first call
    if (distances) shown.sort((a, b) => last(a) - last(b) || far(a) - far(b) || a.name.localeCompare(b.name));
    else if (area?.region) shown.sort((a, b) => a.city.localeCompare(b.city) || a.name.localeCompare(b.name));
    else shown.sort((a, b) => a.name.localeCompare(b.name));
    if (state.place && !shown.some((p) => p.id === state.place) && !outside.has(state.place)) state.place = null;

    // Buttons for kinds of places appear only when there is more than one kind to choose from.
    const forKinds = applyFilters(places, state.filters, 'category');
    const kinds = CATEGORIES.filter((c) => state.filters.category.has(c.key) || places.some((p) => p.category === c.key));
    const schools = applyFilters(places, state.filters, 'noSchools').filter((p) => p.setting === 'school').length;
    const longHours = applyFilters(places, state.filters, 'longHours').filter((p) => p.hours_per_week >= 40).length;
    const open = applyFilters(places, { ...state.filters, newPatients: true }).length;
    ui.renderChips($('chips'), [
      ...(kinds.length > 1 || state.filters.category.size ? kinds : []).map((c) => ({
        key: c.key,
        category: c,
        label: t(c.label),
        title: t(c.description),
        count: forKinds.filter((p) => p.category === c.key).length,
        on: state.filters.category.has(c.key),
        onToggle: () => toggleFilter('category', c.key, !state.filters.category.has(c.key)),
      })),
      ...(open || state.filters.newPatients ? [{
        key: 'new-patients',
        label: t('Taking new patients (we asked)'),
        title: t('Only shows places we’ve checked ourselves.'),
        count: open,
        on: state.filters.newPatients,
        onToggle: () => toggleFilter('newPatients', '1', !state.filters.newPatients),
      }] : []),
      ...(schools || state.filters.noSchools ? [{
        key: 'no-schools',
        label: t('Hide school sites'),
        title: t('Health centers inside schools may only see students.'),
        count: schools,
        on: state.filters.noSchools,
        onToggle: () => toggleFilter('noSchools', '1', !state.filters.noSchools),
      }] : []),
      ...(longHours || state.filters.longHours ? [{
        key: 'long-hours',
        label: t('Open 40 hours a week or more'),
        title: t('Open 40 or more hours a week, going by the government’s list.'),
        count: longHours,
        on: state.filters.longHours,
        onToggle: () => toggleFilter('longHours', '1', !state.filters.longHours),
      }] : []),
    ]);

    $('count').textContent = countText(shown.length);
    $('order').textContent = shown.length ? orderText() : '';
    $('share-results').hidden = !places.length;
    const official = shown.find((p) => p.official);
    $('source-note').hidden = !official;
    if (official) {
      const checked = shown.filter((p) => p.official && checkOf(p)).length;
      const date = formatDate(official.listDate);
      $('source-text').textContent = checked
        ? tn('U.S. government list, {date}. We’ve checked {n} places here ourselves. Call first.', checked, { date })
        : t('U.S. government list, {date}. We haven’t checked it, so call first.', { date });
    }
    $('narrow').hidden = !places.length;
    if ($('q').value.trim() !== state.filters.q.trim()) $('q').value = state.filters.q;
    $('q-clear').hidden = !$('q').value;
    ui.syncFilterForm($('filters-form'), state.filters);
    const extra = extraFilterCount(state.filters);
    for (const el of document.querySelectorAll('[data-filter-count]')) {
      el.textContent = extra;
      el.hidden = !extra;
    }
    $('filters-open').textContent = extra ? t('Filters, {n} on', { n: extra }) : t('More filters');
    $('filters-clear-inline').disabled = !extra;
    $('filters-apply').textContent = t('Show results ({n})', { n: number(shown.length) });

    drawList();

    if (!places.length) {
      ui.renderState($('state'), {
        title: t('We don’t have any places here yet.'),
        text: t('Try a nearby city or ZIP code.'),
        action: { label: t('Suggest a place'), href: links.suggest() },
      });
    } else if (!shown.length) {
      ui.renderState($('state'), {
        title: t('Nothing matches those filters.'),
        action: { label: t('Clear filters'), onClick: clearAll },
      });
    } else {
      ui.renderState($('state'));
    }

    map?.setPlaces(shown, { numbered: Boolean(distances), only: filtered() || state.sample });
    renderDetail();
    if (fit) fitMap();
  }

  function fitMap() {
    home = null;
    if (area?.point) map?.fit(shown.slice(0, CLOSEST), area.radius === null ? null : area.point, area.radius === 25 ? 9 : 3);
    else map?.fit(shown, user, area ? 3 : 10);
  }

  function renderDetail() {
    const place = findPlace(state.place);
    if (trip.placeId && trip.placeId !== state.place) trip.close();
    ui.renderDetail($('detail'), place, {
      miles: distances?.get(state.place) ?? (place?.onMap && area?.point ? milesBetween(area.point, [place.lat, place.lng]) : null),
      trip: trip.placeId && trip.el,
      onDirections: () => (trip.placeId ? closeTrip() : openTrip(place.id)),
      onCopy: copyAddress,
      from: fromText,
      reportHref: links.report(place),
      onClose: closeDetail,
      onShare: copyLink,
    });
    $('detail').hidden = !place;
    $('app').classList.toggle('has-detail', Boolean(place));
  }

  // Directions ----------------------------------------------------------------
  const trip = createTrip({
    onRoute(route) {
      map?.setTrip(route);
      if (!route || !phone.matches) return;
      document.activeElement.blur(); // puts the keyboard away, so the map and the answer both fit
      sheet.set('half');
      bringUp(trip.el.querySelector('.trip-modes'));
    },
    onClose: closeTrip,
  });

  /** Scrolls the panel, and nothing else, until `el` is under the bar at the top. */
  function bringUp(el) {
    const box = scroller();
    box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - $('detail').querySelector('.detail-bar').offsetHeight - 12;
  }

  function openTrip(id) {
    if (state.place !== id) select(id, 'list');
    trip.open(findPlace(id), { me: user, area: area?.kind === 'me' ? '' : area?.label });
    renderDetail();
    sheet.set('full');
    bringUp(trip.el);
    trip.focus();
  }

  function closeTrip() {
    trip.close();
    renderDetail();
    $('detail').querySelector('.action-go')?.focus();
  }

  async function copyAddress(address) {
    try {
      await navigator.clipboard.writeText(address);
      ui.toast(t('Address copied.'));
    } catch {
      ui.toast(address);
    }
  }

  let announceTimer;
  function announce() {
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => {
      $('live').textContent = shown.length ? countText(shown.length) : t('Nothing matches those filters.');
    }, 600);
  }

  // Which area to show --------------------------------------------------------
  let ours; // what we checked ourselves
  async function loadOurs() {
    ours ??= await loadPlaces(state.sample ? 'data/sample-places.json' : 'data/places.json', config.staleAfterDays);
    return ours;
  }
  const loadOwn = async () => (await loadOurs()).own;

  async function around(point, rest) {
    const { places: found, distances: miles, radius } = await loadNear(point, await loadOwn());
    return { area: { point, radius, ...rest }, places: found, distances: miles };
  }

  /** Reads the web address (or "Near me") and returns { area, places, distances }. */
  async function findArea() {
    const { sample, near, region, place } = state;
    if (user && !sample) return around(user, { kind: 'me', secret: true });
    if (region) {
      const known = (await loadSummary()).states.find((s) => s.code === region);
      if (known) {
        const own = (await loadOwn()).filter((p) => p.state === region);
        return { area: { label: known.name, region }, places: [...own, ...await loadState(region)], distances: null };
      }
    }
    if (near) {
      const spot = state.spot?.near === near ? state.spot : await locate(near);
      if (spot) {
        if (spot.insteadOf) ui.toast(t('{zip} isn’t on the Census map, so here’s ZIP code {other}, which is close by.', { zip: spot.insteadOf, other: spot.label }));
        return around(spot.point, { label: spot.label, kind: spot.kind, secret: spot.secret });
      }
    }
    if (near || region) {
      ui.toast(t('We couldn’t find “{text}”, so here’s {area} instead.', { text: near || region, area: config.startPlace }));
      state.near = state.region = '';
    }
    // A shared link to one place, with no area in it.
    const [, code] = /^([A-Z]{2})-/.exec(place || '') || [];
    if (code && (await loadSummary()).states.some((s) => s.code === code)) {
      const site = (await loadState(code)).find((p) => p.id === place);
      if (site) return around([site.lat, site.lng], { label: `${site.city}, ${code}` });
    }
    if (sample) {
      const own = await loadOwn();
      const miles = user && new Map(own.filter((p) => p.onMap).map((p) => [p.id, milesBetween(user, [p.lat, p.lng])]));
      return { area: user && { kind: 'me', secret: true, point: user, radius: 50 }, places: own, distances: miles };
    }
    return around(config.mapCenter, { label: config.startPlace });
  }

  /** A shared link can open a place that is not in the list for its area. */
  async function findChosen(inList) {
    const id = state.place;
    const [, code] = /^([A-Z]{2})-/.exec(id || '') || [];
    if (!code || inList.some((p) => p.id === id) || !(await loadSummary()).states.some((s) => s.code === code)) return;
    const site = (await loadState(code)).find((p) => p.id === id);
    if (site) outside.set(id, site);
  }

  let latest = 0;
  /** Loads the area in `state`. If another request starts meanwhile, the older one gives up. */
  async function load({ useView = false } = {}) {
    const mine = ++latest;
    ready = false;
    $('results').setAttribute('aria-busy', 'true');
    $('search-here').hidden = true;
    let found;
    try {
      found = await findArea();
      await findChosen(found.places);
    } catch (error) {
      if (mine !== latest) return;
      console.warn(error);
      showLoadError();
      if (error instanceof TypeError) window.getFreshCopy?.(); // our own files don't match each other
      return;
    }
    if (mine !== latest) return;

    ({ area, places, distances } = found);
    limit = PAGE;
    $('results').removeAttribute('aria-busy');
    $('app').classList.add('is-loaded');
    $('app').classList.toggle('no-data', !places.length);
    $('near-me').disabled = false;
    $('near-me').setAttribute('aria-pressed', String(Boolean(user)));
    where.setLabel(area?.label || '');
    document.title = area?.label ? `${area.region ? t('Health centers in {area}', { area: area.label }) : t('Health care near {area}', { area: area.label })} | ${config.siteName}` : siteTitle;
    ui.renderFilterForm($('filters-form'), {
      categories: CATEGORIES.filter((c) => places.some((p) => p.category === c.key)),
      services: choices(places.filter((p) => !p.official), 'services'),
      languages: choices(places.filter((p) => !p.official), 'languages'),
      hasOwn: places.some((p) => !p.official),
      days: config.staleAfterDays,
      onChange: toggleFilter,
    });

    // The official list has little to filter by, so its choices are quick buttons and this stays away.
    const hasForm = $('filters-form').childElementCount > 0;
    $('filters-open').hidden = $('filters-toggle').hidden = !hasForm;
    if (!hasForm) $('filters-inline').hidden = true;
    $('filters-toggle').setAttribute('aria-expanded', String(!$('filters-inline').hidden));

    const { view, place } = state;
    if (place && !findPlace(place)) ui.toast(t('That place isn’t on our list.'));
    map?.setUser(user);
    const keepView = useView && view;
    render({ fit: !keepView && !place });
    if (keepView) map?.setView(view);
    if (state.place) map?.select(findPlace(state.place), { zoom: keepView ? 0 : 13, move: !keepView });
    map?.showTiles();
    if (filtered()) $('narrow').open = true;
    ready = true;
    saveUrl(false);
  }

  function showLoadError() {
    map?.showTiles();
    $('results').removeAttribute('aria-busy');
    $('app').classList.add('is-loaded');
    $('list').replaceChildren();
    for (const id of ['more', 'source-note', 'narrow', 'share-results']) $(id).hidden = true;
    $('count').textContent = t('List not loaded');
    $('order').textContent = '';
    ui.renderState($('state'), {
      title: t('We couldn’t load the list.'),
      text: t('Try refreshing the page, or come back later.'),
      action: { label: t('Try again'), onClick: () => { load({ useView: true }); } },
    });
  }

  /** Moves to another city, ZIP code, state, or spot on the map. */
  async function go({ near = '', region = '', spot = null }) {
    user = null;
    state = { ...state, near, region, spot, place: null, view: null, filters: { ...state.filters, q: '' } };
    area = spot?.secret ? { ...area, secret: true } : null;
    saveUrl(true);
    sheet.set('full');
    await load();
    for (const el of [$('sheet-scroll'), $('panel')]) el.scrollTop = 0;
    announce();
  }

  const where = createWhere({
    input: $('where'),
    popup: $('where-popup'),
    list: $('where-list'),
    message: $('where-message'),
    clear: $('where-clear'),
    onPick(item) {
      if (phone.matches) $('where').blur();
      if (item.type === 'me') askNearMe();
      else if (item.type === 'browse') location.href = 'states.html';
      else if (item.type === 'state') go({ region: item.state });
      else go({ near: item.near, spot: item });
    },
  });

  $('search-here').addEventListener('click', () => {
    const [lat, lng] = map.visibleCenter().map((n) => n.toFixed(2));
    const near = `${lat},${lng}`;
    // After "Near me", even a spot close by says something about where the person is.
    go({ near, spot: { near, kind: 'spot', point: [Number(lat), Number(lng)], secret: area?.secret } });
  });

  // Actions -------------------------------------------------------------------
  function filtersChanged({ push = true } = {}) {
    limit = PAGE;
    render({ fit: true });
    announce();
    saveUrl(push);
  }

  function toggleFilter(name, value, on) {
    if (state.filters[name] instanceof Set) state.filters[name][on ? 'add' : 'delete'](value);
    else state.filters[name] = on;
    filtersChanged();
  }

  function clearAll() {
    state.filters = emptyFilters();
    filtersChanged();
    $('q').focus({ preventScroll: true });
  }

  function clearExtras() {
    const { q, category, noSchools, longHours, newPatients } = state.filters;
    state.filters = { ...emptyFilters(), q, noSchools, longHours, newPatients, category: phone.matches ? new Set() : category };
    filtersChanged();
  }

  /** A place on the map beyond the list. Its details arrive with its state's file. */
  const fromCountry = async (ref) => {
    if (typeof ref === 'string') return findPlace(ref);
    const place = (await loadState(ref.code))[ref.index];
    if (!findPlace(place.id)) outside.set(place.id, place);
    return place;
  };

  async function openFromMap(ref) {
    try {
      select((await fromCountry(ref)).id, 'map');
    } catch (error) {
      console.warn(error);
      ui.toast(t('That place won’t load. Check your connection and try again.'));
    }
  }

  async function openStack(refs, at) {
    const found = await Promise.all(refs.map(fromCountry)).catch(() => []);
    if (!found.length) return ui.toast(t('That place won’t load. Check your connection and try again.'));
    const list = ui.stackList(found, (id) => { map.closeStack(); select(id, 'map'); });
    map.openStack(at, list);
    list.querySelector('button').focus({ preventScroll: true });
  }

  function select(id, from) {
    const place = findPlace(id);
    if (!place) return;
    openedFrom = from;
    const changed = state.place !== id;
    if (!state.place) listScroll = scroller().scrollTop;
    state.place = id;
    if (changed) saveUrl(true);
    ui.markSelected($('list'), id);
    renderDetail();

    if ($('app').classList.contains('panel-collapsed')) togglePanel(true);
    if (from === 'map') sheet.set('half');
    scroller().scrollTop = 0;
    map?.select(place, { zoom: from === 'map' ? 0 : 12 });
    $('detail-name').focus({ preventScroll: true });
  }

  const scroller = () => (phone.matches ? $('sheet-scroll') : $('panel'));

  function closeDetail() {
    const id = state.place;
    if (!id) return;
    state.place = null;
    saveUrl(true);
    ui.markSelected($('list'), null);
    renderDetail();
    map?.select(null);
    scroller().scrollTop = listScroll;
    const card = $('list').querySelector(`[data-id="${CSS.escape(id)}"] a`);
    if (openedFrom === 'map' && !phone.matches) map.focusMarker(id);
    else (card || $('results')).focus({ preventScroll: Boolean(card) });
  }

  function togglePanel(open) {
    $('app').classList.toggle('panel-collapsed', !open);
    $('panel-toggle').setAttribute('aria-expanded', String(open));
    $('panel-toggle').setAttribute('aria-label', open ? t('Hide the list') : t('Show the list'));
  }

  // Near me -------------------------------------------------------------------
  async function turnOnNearMe() {
    const button = $('near-me');
    if (button.getAttribute('aria-busy')) return;
    button.setAttribute('aria-busy', 'true');
    try {
      user = await findMe();
      area = { ...area, secret: true };
      state = { ...state, near: '', region: '', spot: null, place: null, view: null };
      saveUrl(true);
      sheet.set('full');
      await load();
      announce();
      ui.toast(area?.radius === null ? t('Nothing within 50 miles of you. These are the closest places.') : t('Sorted by distance from you.'));
    } catch (error) {
      ui.toast(error.message);
    } finally {
      button.removeAttribute('aria-busy');
    }
  }

  const nearDialog = $('near-dialog');
  function askNearMe() {
    if (!user) nearDialog.showModal();
  }
  $('near-me').addEventListener('click', () => (user ? go({}) : askNearMe()));
  $('near-cancel').addEventListener('click', () => nearDialog.close());
  $('near-allow').addEventListener('click', () => {
    nearDialog.close();
    turnOnNearMe();
  });

  // Controls ------------------------------------------------------------------
  let typing;
  $('q').addEventListener('input', () => {
    $('q-clear').hidden = !$('q').value;
    clearTimeout(typing);
    typing = setTimeout(() => {
      if (state.filters.q.trim() === $('q').value.trim()) return;
      state.filters.q = $('q').value;
      filtersChanged({ push: false });
    }, 200);
  });
  $('q-clear').addEventListener('click', () => {
    clearTimeout(typing);
    $('q').value = '';
    state.filters.q = '';
    filtersChanged({ push: false });
    $('q').focus();
  });
  $('more-button').addEventListener('click', () => {
    const next = limit;
    limit += PAGE;
    drawList();
    $('list').children[next]?.querySelector('a')?.focus();
  });

  $('filters-toggle').addEventListener('click', () => {
    const open = $('filters-inline').hidden;
    $('filters-inline').hidden = !open;
    $('filters-toggle').setAttribute('aria-expanded', String(open));
  });
  const dialog = $('filters-dialog');
  $('filters-open').addEventListener('click', () => dialog.showModal());
  for (const id of ['filters-close', 'filters-apply']) $(id).addEventListener('click', () => dialog.close());
  for (const id of ['filters-clear', 'filters-clear-inline']) $(id).addEventListener('click', clearExtras);
  const placeForm = () => {
    if (phone.matches) $('filters-dialog-body').append($('filters-form'));
    else {
      dialog.close();
      $('filters-inline').prepend($('filters-form'));
    }
  };
  placeForm();
  phone.addEventListener('change', placeForm);

  $('country').addEventListener('click', () => {
    if (sheet.snap === 'half') sheet.set('peek');
    map.showCountry();
  });
  $('panel-toggle').addEventListener('click', () => togglePanel($('app').classList.contains('panel-collapsed')));
  $('share-results').addEventListener('click', copyLink);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) closeDetail();
  });

  window.addEventListener('popstate', () => {
    const before = state;
    state = readUrl();
    const sameArea = !user && state.near === before.near && state.region === before.region;
    if (!sameArea) {
      user = null;
      load({ useView: true });
      return;
    }
    state.spot = before.spot;
    ready = false;
    render({ fit: !state.view });
    map?.select(findPlace(state.place));
    if (state.view) map?.setView(state.view);
    ready = true;
  });

  load({ useView: true }).then(() => {
    // The rest of the country follows once the list is up, so it never holds up someone in a hurry.
    if (map && !state.sample) loadPoints().then((points) => map.setCountry(points)).catch((error) => console.warn(error));
    // The start page's "Near me" button leads here.
    if (location.hash !== '#near-me') return;
    history.replaceState(null, '', location.pathname + location.search);
    askNearMe();
  });
}
