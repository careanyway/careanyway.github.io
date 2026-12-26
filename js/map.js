// Everything that touches Leaflet. If Leaflet did not load, createMap returns null
// and the rest of the site keeps working as a list.
import { categoryFor } from './categories.js';
import { number, rtl, t, tn } from './i18n.js';
import { circleSize, flat, groupPoints } from './pins.js';

// Holds every U.S. state and territory, from Palau to Puerto Rico, without the map repeating.
const WORLD = [[-65, -185], [80, 185]];
const LOWER_48 = [[24.6, -124.6], [49.3, -67]];
const SPACE = 52; // pins closer together than this many pixels share a circle

const SHAPES = {
  drop: 'M18 42S3 28.5 3 17.5a15 15 0 0 1 30 0C33 28.5 18 42 18 42z',
  square: 'M9 3h18a6 6 0 0 1 6 6v17a6 6 0 0 1-6 6h-4l-5 9-5-9H9a6 6 0 0 1-6-6V9a6 6 0 0 1 6-6z',
  hex: 'M18 2.5 32.5 10v16L18 42 3.5 26V10z',
};

/** Pins carry the number the place has in the list. Without a number they show the kind of place. */
const pinSvg = (category, no) => `
  <svg viewBox="0 0 36 44" width="36" height="44" aria-hidden="true" style="--pin:${category.color}">
    <path class="pin-shape" d="${SHAPES[category.shape] || SHAPES.drop}"/>
    ${no ? `<text class="pin-no" x="18" y="${no > 99 ? 22.5 : 23.5}"${no > 99 ? ' font-size="12.5"' : ''}>${no}</text>` : `<g class="pin-icon" transform="translate(9 8.5) scale(.75)">${category.icon}</g>`}
  </svg>`;

/**
 * onSelect gets a place's id, or { code, index } for a place outside the list.
 * onStack gets the places at one address, when zooming in further cannot pull them apart.
 */
export function createMap(el, { center, zoom, onSelect, onStack, onMove, onDrag, getPadding }) {
  const L = window.L;
  if (!L) return null;

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const map = L.map(el, {
    zoomControl: false,
    maxZoom: 19,
    minZoom: 3,
    maxBounds: WORLD,
    maxBoundsViscosity: 1,
    zoomAnimation: !calm,
    fadeAnimation: !calm,
    markerZoomAnimation: !calm,
    inertia: !calm,
  }).setView(center, zoom);

  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', t('Interactive map. Every place near you is also in the list.'));
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  const corner = rtl ? 'bottomleft' : 'bottomright'; // the side away from the list
  map.attributionControl.setPosition(corner);
  L.control.zoom({ position: corner, zoomInTitle: t('Zoom in'), zoomOutTitle: t('Zoom out') }).addTo(map);
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    referrerPolicy: 'strict-origin-when-cross-origin', // OpenStreetMap asks sites to identify themselves
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  });

  new ResizeObserver(() => map.invalidateSize({ animate: false })).observe(el);

  // A divIcon whose element has an accessible name.
  const LabelledIcon = L.DivIcon.extend({
    createIcon(old) {
      const node = L.DivIcon.prototype.createIcon.call(this, old);
      node.setAttribute('aria-label', this.options.label);
      return node;
    },
  });

  const options = () => ({ animate: !calm && map.hasLayer(tiles) });

  /** Centers a point in the part of the map that panels do not cover. */
  function centerOn(latlng, z, pad = getPadding()) {
    const shift = L.point((pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2);
    map.setView(map.unproject(map.project(latlng, z).subtract(shift), z), z, options());
  }

  /** The zoom and middle that show all of `bounds` between the panels. */
  function fitBounds(bounds, widest, closest) {
    const pad = getPadding();
    pad.top += 40; // pins stand above their point
    const room = L.point(pad.left + pad.right + 72, pad.top + pad.bottom + 16);
    const best = map.getBoundsZoom(bounds, false, room);
    centerOn(bounds.getCenter(), Math.min(closest, Math.max(widest, best)), pad);
  }

  /** The middle of the part of the map that panels do not cover. */
  function visibleCenter() {
    const pad = getPadding();
    const shift = L.point((pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2);
    const { lat, lng } = map.unproject(map.project(map.getCenter()).add(shift));
    return [lat, lng];
  }

  // Pins and circles ------------------------------------------------------------
  let listed = []; // places in the list: { place, no }
  let country = []; // every place in the country: { code, index, lat, lng }
  let quiet = false; // true while filters are on, so that only matches show
  let selected = null; // { place, no }
  let items = [];
  let xs = new Float64Array(0);
  let ys = xs;
  let byZoom = new Map();
  let live = new Map(); // what is on the map now, by key

  const keyOf = (item) => (item.place ? item.place.id : item.key);

  /** Lines up everything the map may show: the list first, then the rest of the country. */
  function collect() {
    const inList = new Set([...listed, selected].map((x) => x && `${x.place.state}:${x.place.index}`));
    items = listed.filter(({ place }) => place.onMap && place.id !== selected?.place.id);
    if (!quiet) items = items.concat(country.filter((p) => !inList.has(p.key)));
    xs = new Float64Array(items.length);
    ys = new Float64Array(items.length);
    items.forEach((item, i) => {
      const at = item.place || item;
      [xs[i], ys[i]] = flat(at.lat, at.lng);
    });
    byZoom = new Map();
    draw();
  }

  function press(marker, action) {
    marker.on('click', action);
    marker.on('keydown', ({ originalEvent: key }) => { // Leaflet does not do this for custom icons
      if (key.key !== 'Enter' && key.key !== ' ') return;
      key.preventDefault();
      action();
    });
    return marker;
  }

  function placeMarker({ place, no, code, index, lat, lng }, on = false) {
    if (!place) {
      return press(L.marker([lat, lng], {
        icon: new LabelledIcon({ html: pinSvg(categoryFor('health_center')), label: t('Health center. Open for details.'), className: 'pin is-far', iconSize: [36, 40], iconAnchor: [18, 38] }),
      }), () => onSelect({ code, index }));
    }
    return press(L.marker([place.lat, place.lng], {
      title: place.name,
      riseOnHover: true,
      zIndexOffset: on ? 2000 : 1000,
      icon: new LabelledIcon({ html: pinSvg(categoryFor(place.category), no), label: no ? `${no}. ${place.name}` : place.name, className: `pin${on ? ' is-selected' : ''}`, iconSize: [44, 48], iconAnchor: [22, 46] }),
    }), () => onSelect(place.id));
  }

  function circleMarker(group, z) {
    const n = group.members.length;
    const width = circleSize(n);
    const label = `${tn('{n} places', n)}. ${t('Zoom in to see them.')}`;
    const marker = L.marker(map.unproject([group.x * 256 * 2 ** z, group.y * 256 * 2 ** z], z), {
      zIndexOffset: n,
      icon: new LabelledIcon({ html: `<span style="width:${width}px;height:${width}px">${number(n)}</span>`, label, className: 'cluster', iconSize: [Math.max(44, width), Math.max(44, width)] }),
    });
    return press(marker, () => openGroup(group));
  }

  function openGroup({ members }) {
    const bounds = L.latLngBounds(members.map((i) => { const at = items[i].place || items[i]; return [at.lat, at.lng]; }));
    const spread = map.project(bounds.getNorthEast(), 19).distanceTo(map.project(bounds.getSouthWest(), 19));
    if (spread < SPACE * 2) { // the same building
      onStack(members.map((i) => items[i].place?.id || { code: items[i].code, index: items[i].index }), bounds.getCenter());
      return;
    }
    fitBounds(bounds, Math.min(19, map.getZoom() + 1), 19);
  }

  /** Shows what falls inside the window, and leaves alone what is already there. */
  function draw() {
    const z = map.getZoom();
    const size = 256 * 2 ** z;
    if (!byZoom.has(z)) byZoom.set(z, groupPoints(xs, ys, size, SPACE));
    const seen = map.getPixelBounds();
    const [left, top, right, bottom] = [seen.min.x - 80, seen.min.y - 80, seen.max.x + 80, seen.max.y + 80].map((v) => v / size);
    const next = new Map();
    const keep = (key, make) => {
      if (next.has(key)) return;
      next.set(key, live.get(key) || make().addTo(map));
      live.delete(key);
    };
    if (selected) keep(`on ${keyOf(selected)} ${selected.no || ''}`, () => placeMarker(selected, true));
    for (const group of byZoom.get(z)) {
      if (group.x < left || group.x > right || group.y < top || group.y > bottom) continue;
      const item = items[group.members[0]];
      if (group.members.length === 1) keep(`${keyOf(item)} ${item.no || ''}`, () => placeMarker(item));
      else keep(`${z} ${keyOf(item)} ${group.members.length}`, () => circleMarker(group, z));
    }
    for (const marker of live.values()) marker.remove();
    live = next;
  }

  map.on('moveend', () => {
    draw();
    const c = map.getCenter();
    onMove({ lat: +c.lat.toFixed(4), lng: +c.lng.toFixed(4), z: map.getZoom() });
    onDrag({ center: visibleCenter(), zoom: map.getZoom() });
  });

  // The trip --------------------------------------------------------------------
  let trip = null;
  let userMarker = null;
  const startIcon = L.divIcon({ className: 'you-are-here', html: '<i></i>', iconSize: [24, 24] });

  return {
    visibleCenter,

    /** Call once the first view is set, so map pictures load for one place and not two. */
    showTiles() {
      tiles.addTo(map);
    },

    /** `numbered`: the pins get the same numbers as the list. `only`: hide every place that is not in the list. */
    setPlaces(places, { numbered, only }) {
      listed = places.map((place, i) => ({ place, no: numbered ? i + 1 : 0 }));
      quiet = only;
      if (selected) selected = { place: selected.place, no: listed.find(({ place }) => place.id === selected.place.id)?.no };
      collect();
    },

    /** Every place in the country, for the parts of the map beyond the list. */
    setCountry(points) {
      country = points.map((p) => ({ ...p, key: `${p.code}:${p.index}` }));
      collect();
    },

    /** The chosen place always gets its own pin. `zoom` is the closest-in the map should at least be. */
    select(place, { zoom: least = 0, move = true } = {}) {
      const before = selected?.place.id;
      selected = place?.onMap ? { place, no: listed.find((x) => x.place.id === place.id)?.no } : null;
      if (selected?.place.id !== before) collect();
      if (selected && move) centerOn([place.lat, place.lng], Math.max(map.getZoom(), least));
    },

    /** Shows these places, and one extra point if there is one, without zooming out past `widest`. */
    fit(places, extra, widest = 3) {
      const points = places.filter((p) => p.onMap).map((p) => [p.lat, p.lng]);
      if (extra) points.push(extra);
      if (!points.length) return centerOn(center, zoom);
      if (points.length === 1) return centerOn(points[0], 14);
      return fitBounds(L.latLngBounds(points), widest, 14);
    },

    showCountry() {
      fitBounds(L.latLngBounds(LOWER_48), 3, 6);
    },

    setView({ lat, lng, z }) {
      map.setView([lat, lng], z, { animate: false });
    },

    setUser(point) {
      userMarker?.remove();
      userMarker = point && L.marker(point, { interactive: false, keyboard: false, icon: startIcon }).addTo(map);
    },

    /** Draws the way there: { line: [[lat, lng]], from }. Null takes it off again. */
    setTrip(next) {
      trip?.remove();
      trip = null;
      if (!next) return;
      const line = (className, weight) => L.polyline(next.line, { className, weight, interactive: false, smoothFactor: 1.2 });
      trip = L.layerGroup([
        line('trip-edge', 11),
        line('trip-line', 6),
        L.marker(next.from, { interactive: false, keyboard: false, icon: startIcon }),
      ]).addTo(map);
      fitBounds(L.latLngBounds(next.line).extend(next.from), 3, 16);
    },

    /** A small list to choose from, for places that share an address. */
    openStack(at, content) {
      L.popup({ className: 'stack', minWidth: 240, maxWidth: 300, maxHeight: 280, closeButton: false, autoPanPadding: [24, 24] })
        .setLatLng(at).setContent(content).openOn(map);
    },
    closeStack() {
      map.closePopup();
    },

    focusMarker(id) {
      for (const [key, marker] of live) if (key.startsWith(`${id} `) || key.startsWith(`on ${id} `)) return marker.getElement()?.focus();
      return el.focus();
    },
  };
}
