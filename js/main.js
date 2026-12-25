// Runs the map page. Phase 2: data, map, markers, and category buttons.
import { CATEGORIES } from './categories.js';
import { loadPlaces } from './data.js';
import { createMap } from './map.js';
import { renderChips, renderNames, renderState } from './ui.js';

const $ = (id) => document.getElementById(id);

export async function start(config) {
  const isSample = new URLSearchParams(location.search).get('sample') === '1';
  $('sample-banner').hidden = !isSample;

  const phone = matchMedia('(max-width: 639.98px)');
  const selected = new Set();
  let places = [];

  const map = createMap($('map'), {
    center: config.mapCenter,
    zoom: config.mapZoom,
    onSelect: () => {},
    onMove: () => {},
    getPadding: () => ({ top: phone.matches ? 116 : 0, right: 0, bottom: phone.matches ? $('sheet').offsetHeight + 48 : 0, left: 0 }),
  });

  const counts = () => new Map(CATEGORIES.map((c) => [c.key, places.filter((p) => p.category === c.key).length]));

  function update() {
    const shown = places.filter((p) => !selected.size || selected.has(p.category));
    renderChips($('chips'), CATEGORIES, {
      counts: counts(),
      selected,
      onToggle: (key) => { if (!selected.delete(key)) selected.add(key); update(); },
    });
    $('count').textContent = `${shown.length} ${shown.length === 1 ? 'place' : 'places'}`;
    renderNames($('list'), shown);
    map?.setPlaces(shown);
    map?.fit(shown);
  }

  places = await loadPlaces(isSample ? 'data/sample-places.json' : 'data/places.json', config.staleAfterDays);
  $('results').removeAttribute('aria-busy');
  if (!places.length) {
    $('app').classList.add('no-data');
    renderState($('state'), { title: 'No places listed yet.', text: 'We only list places we have personally verified.' });
  }
  update();
}
