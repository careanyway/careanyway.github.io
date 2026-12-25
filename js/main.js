// Runs the map page: loads the data, holds the current state, and keeps the list, map,
// filters, and web address in step with each other.
import { CATEGORIES } from './categories.js';
import { loadPlaces } from './data.js';
import { applyFilters, choices, emptyFilters, extraFilterCount, hasFilters } from './filters.js';
import { createMap } from './map.js';
import { findMe, milesBetween } from './near.js';
import { createSheet } from './sheet.js';
import * as ui from './ui.js';
import { readUrl, toUrl } from './url.js';

const $ = (id) => document.getElementById(id);
const phone = matchMedia('(max-width: 639.98px)');
const desktop = matchMedia('(min-width: 1024px)');

export function start(config, links) {
  let state = readUrl();
  let places = [];
  let ready = false;
  let openedFrom = 'list';
  let user = null; // [lat, lng] while "Near me" is on
  let distances = null;

  $('sample-banner').hidden = !state.sample;

  const sheet = createSheet({
    layout: $('app'),
    sheet: $('sheet'),
    handle: $('sheet-handle'),
    head: $('results-head'),
    scroller: $('sheet-scroll'),
  });

  // Web address ---------------------------------------------------------------
  function saveUrl(push) {
    // With "Near me" on, the map position would give away where the person is, so leave it out.
    const url = toUrl(user ? { ...state, view: null } : state);
    if (url === location.pathname + location.search) return;
    history[push ? 'pushState' : 'replaceState'](null, '', url);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.href);
      ui.toast('Link copied.');
    } catch {
      ui.toast('We could not copy the link. You can copy it from the address bar.');
    }
  }

  // Map -----------------------------------------------------------------------
  const map = createMap($('map'), {
    center: config.mapCenter,
    zoom: config.mapZoom,
    onSelect: (id) => select(id, 'map'),
    onMove: (view) => {
      if (!ready) return;
      state.view = view;
      saveUrl(false);
    },
    getPadding: () => ({
      top: phone.matches ? (state.place ? 64 : 116) : 0,
      right: 0,
      bottom: phone.matches ? sheet.coveredHeight() + 48 : 0,
      left: desktop.matches && state.place ? 400 : 0,
    }),
  });
  if (!map) {
    $('map').append(ui.h('p', { class: 'map-missing' }, 'The map could not load. You can still use the list.'));
  }

  // Drawing -------------------------------------------------------------------
  const findPlace = (id) => places.find((p) => p.id === id);
  const countText = (n) => `${n} ${n === 1 ? 'place' : 'places'}`;
  let shown = [];

  function render({ fit = false } = {}) {
    const far = (p) => distances?.get(p.id) ?? Infinity;
    shown = applyFilters(places, state.filters)
      .sort((a, b) => (user && far(a) !== far(b) ? far(a) - far(b) : a.name.localeCompare(b.name)));
    if (state.place && !shown.some((p) => p.id === state.place)) state.place = null;

    const forCounts = applyFilters(places, state.filters, 'category');
    ui.renderChips($('chips'), CATEGORIES, {
      counts: new Map(CATEGORIES.map((c) => [c.key, forCounts.filter((p) => p.category === c.key).length])),
      selected: state.filters.category,
      onToggle: (key) => toggleFilter('category', key, !state.filters.category.has(key)),
    });

    $('count').textContent = countText(shown.length);
    $('share-results').hidden = !places.length;
    if ($('q').value.trim() !== state.filters.q.trim()) $('q').value = state.filters.q;
    $('q-clear').hidden = !$('q').value;
    ui.syncFilterForm($('filters-form'), state.filters);
    const extra = extraFilterCount(state.filters);
    for (const el of document.querySelectorAll('[data-filter-count]')) {
      el.textContent = extra;
      el.hidden = !extra;
    }
    $('filters-open').setAttribute('aria-label', extra ? `Filters, ${extra} on` : 'Filters');
    $('filters-clear-inline').disabled = !extra;
    $('filters-apply').textContent = `Show ${shown.length} ${shown.length === 1 ? 'result' : 'results'}`;

    ui.renderList($('list'), shown, {
      selectedId: state.place,
      distances,
      hrefFor: (id) => toUrl({ ...state, place: id, view: null }),
      onSelect: (id) => select(id, 'list'),
    });

    if (!places.length) {
      ui.renderState($('state'), {
        title: 'No places listed yet.',
        text: 'We only list places we have personally verified.',
        action: { label: 'Suggest a place', href: links.suggest() },
      });
    } else if (!shown.length) {
      ui.renderState($('state'), {
        iconName: 'search',
        title: 'No places match these filters.',
        action: { label: 'Clear filters', onClick: clearAll },
      });
    } else {
      ui.renderState($('state'));
    }

    map?.setPlaces(shown);
    renderDetail();
    if (fit) map?.fit(shown, user);
  }

  function renderDetail() {
    const place = findPlace(state.place);
    ui.renderDetail($('detail'), place, {
      miles: distances?.get(state.place),
      reportHref: links.report(place),
      onClose: closeDetail,
      onShare: copyLink,
    });
    $('detail').hidden = !place;
    $('app').classList.toggle('has-detail', Boolean(place));
  }

  let announceTimer;
  function announce() {
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => {
      $('live').textContent = shown.length ? `${countText(shown.length)} found.` : 'No places match these filters.';
    }, 600);
  }

  // Actions -------------------------------------------------------------------
  function filtersChanged({ push = true } = {}) {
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
    const { q, category } = state.filters;
    state.filters = { ...emptyFilters(), q, category: phone.matches ? new Set() : category };
    filtersChanged();
  }

  function select(id, from) {
    const place = findPlace(id);
    if (!place) return;
    openedFrom = from;
    const changed = state.place !== id;
    state.place = id;
    if (changed) saveUrl(true);
    ui.markSelected($('list'), id);
    renderDetail();
    if (from === 'map' && desktop.matches) {
      $('list').querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' });
    }
    if ($('app').classList.contains('panel-collapsed')) togglePanel(true);
    sheet.set('half');
    for (const el of [$('sheet-scroll'), $('detail')]) el.scrollTop = 0;
    if (!desktop.matches) $('panel').scrollTop = 0;
    map?.select(place);
    $('detail-name').focus({ preventScroll: true });
  }

  function closeDetail() {
    const id = state.place;
    if (!id) return;
    state.place = null;
    saveUrl(true);
    ui.markSelected($('list'), null);
    renderDetail();
    map?.select(null);
    const card = $('list').querySelector(`[data-id="${CSS.escape(id)}"] a`);
    if (openedFrom === 'map' && desktop.matches) map.focusMarker(id);
    else card?.focus();
  }

  function togglePanel(open) {
    $('app').classList.toggle('panel-collapsed', !open);
    $('panel-toggle').setAttribute('aria-expanded', String(open));
    $('panel-toggle').setAttribute('aria-label', open ? 'Hide the list' : 'Show the list');
  }

  // Near me -------------------------------------------------------------------
  function setUser(point) {
    user = point;
    distances = point && new Map(places.filter((p) => p.onMap)
      .map((p) => [p.id, milesBetween(point, [p.lat, p.lng])]));
    $('near-me').setAttribute('aria-pressed', String(Boolean(point)));
    map?.setUser(point);
    if (point) sheet.set('half');
    render({ fit: true });
    saveUrl(false);
  }

  async function turnOnNearMe() {
    const button = $('near-me');
    if (button.getAttribute('aria-busy')) return;
    button.setAttribute('aria-busy', 'true');
    try {
      setUser(await findMe());
      ui.toast(Math.min(...distances.values()) > 50
        ? 'You seem to be far from Naperville. The list is sorted by distance from you.'
        : 'Sorted by distance from you.');
    } catch (error) {
      ui.toast(error.message);
    } finally {
      button.removeAttribute('aria-busy');
    }
  }

  const nearDialog = $('near-dialog');
  $('near-me').addEventListener('click', () => {
    if (user) setUser(null);
    else nearDialog.showModal();
  });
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

  $('panel-toggle').addEventListener('click', () => togglePanel($('app').classList.contains('panel-collapsed')));
  $('share-results').addEventListener('click', copyLink);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !document.querySelector('dialog[open]')) closeDetail();
  });

  window.addEventListener('popstate', () => {
    ready = false;
    state = readUrl();
    render({ fit: !state.view });
    map?.select(findPlace(state.place));
    if (state.view) map?.setView(state.view);
    ready = true;
  });

  // Loading -------------------------------------------------------------------
  async function load() {
    $('results').setAttribute('aria-busy', 'true');
    ui.renderState($('state'));
    try {
      places = await loadPlaces(state.sample ? 'data/sample-places.json' : 'data/places.json', config.staleAfterDays);
    } catch (error) {
      console.warn(error);
      map?.showTiles();
      $('list').replaceChildren();
      $('count').textContent = 'List not loaded';
      ui.renderState($('state'), {
        iconName: 'alert',
        title: 'We couldn\u2019t load the list.',
        text: 'Please refresh or try again later.',
        action: { label: 'Try again', onClick: load },
      });
      return;
    } finally {
      $('results').removeAttribute('aria-busy');
    }

    $('app').classList.toggle('no-data', !places.length);
    $('near-me').disabled = !places.length;
    $('filters-open').disabled = !places.length;
    ui.renderFilterForm($('filters-form'), {
      categories: CATEGORIES,
      services: choices(places, 'services'),
      languages: choices(places, 'languages'),
      days: config.staleAfterDays,
      onChange: toggleFilter,
    });

    const { view, place } = state;
    if (place && !findPlace(place)) ui.toast('That place is not in our list.');
    render({ fit: !view && !place });
    if (state.place) map?.select(findPlace(state.place));
    if (view) map?.setView(view);
    map?.showTiles();
    ready = true;
  }
  load();
}
