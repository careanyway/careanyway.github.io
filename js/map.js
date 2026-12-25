// Everything that touches Leaflet. If Leaflet did not load, createMap returns null
// and the rest of the site keeps working as a list.
import { categoryFor } from './categories.js';
import { number, t } from './i18n.js';

// Holds every U.S. state and territory, from Palau to Puerto Rico, without the map repeating.
const WORLD = [[-65, -185], [80, 185]];

const SHAPES = {
  drop: 'M18 42S3 28.5 3 17.5a15 15 0 0 1 30 0C33 28.5 18 42 18 42z',
  square: 'M9 3h18a6 6 0 0 1 6 6v17a6 6 0 0 1-6 6h-4l-5 9-5-9H9a6 6 0 0 1-6-6V9a6 6 0 0 1 6-6z',
  hex: 'M18 2.5 32.5 10v16L18 42 3.5 26V10z',
};

export const pinSvg = (category) => `
  <svg viewBox="0 0 36 44" width="36" height="44" aria-hidden="true" style="--pin:${category.color}">
    <path class="pin-shape" d="${SHAPES[category.shape] || SHAPES.drop}"/>
    <g class="pin-icon" transform="translate(9 8.5) scale(.75)">${category.icon}</g>
  </svg>`;

export function createMap(el, { center, zoom, onSelect, onMove, onDrag, getPadding }) {
  const L = window.L;
  if (!L) return null;

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const map = L.map(el, {
    zoomControl: false,
    maxZoom: 19, // the cluster plugin needs this before the map pictures are added
    minZoom: 3,
    maxBounds: WORLD,
    maxBoundsViscosity: 1,
    zoomAnimation: !calm,
    fadeAnimation: !calm,
    markerZoomAnimation: !calm,
    inertia: !calm,
  }).setView(center, zoom);

  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', t('Interactive map. Every place on it is also in the list.'));
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  L.control.zoom({ position: 'bottomright', zoomInTitle: t('Zoom in'), zoomOutTitle: t('Zoom out') }).addTo(map);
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

  const markers = new Map();
  let selectedId = null;
  let userMarker = null;
  let firstDrop = !calm;

  const clusterIcon = (cluster) => {
    const children = cluster.getAllChildMarkers();
    const holdsSelected = children.some((m) => m.placeId === selectedId);
    return new LabelledIcon({
      html: `<span>${number(children.length)}</span>`,
      label: t('{n} places here. Zoom in to see them.', { n: number(children.length) }),
      className: `cluster${holdsSelected ? ' is-selected' : ''}`,
      iconSize: [44, 44],
    });
  };

  const group = L.markerClusterGroup
    ? L.markerClusterGroup({
        iconCreateFunction: clusterIcon,
        maxClusterRadius: (z) => (z >= 15 ? 24 : z < 7 ? 64 : 84), // wide enough that circles and pins rarely overlap
        showCoverageOnHover: false,
        animate: !calm,
      })
    : L.layerGroup();
  group.addTo(map);

  function makeMarker(place) {
    const marker = L.marker([place.lat, place.lng], {
      title: place.name,
      riseOnHover: true,
      icon: new LabelledIcon({
        html: pinSvg(categoryFor(place.category)),
        label: place.name,
        className: `pin${firstDrop ? ' is-dropping' : ''}`,
        iconSize: [44, 48],
        iconAnchor: [22, 46],
      }),
    });
    marker.placeId = place.id;
    marker.on('click', () => onSelect(place.id));
    marker.on('keydown', ({ originalEvent: key }) => { // Leaflet does not do this for custom icons
      if (key.key !== 'Enter' && key.key !== ' ') return;
      key.preventDefault();
      onSelect(place.id);
    });
    return marker;
  }

  function markSelected(id, on) {
    const marker = markers.get(id);
    if (!marker) return;
    marker.options.icon.options.className = `pin${on ? ' is-selected' : ''}`;
    marker.getElement()?.classList.toggle('is-selected', on);
    marker.setZIndexOffset(on ? 1000 : 0);
  }

  const options = () => ({ animate: !calm && map.hasLayer(tiles) });

  /** Centers a point in the part of the map that panels do not cover. */
  function centerOn(latlng, z, pad = getPadding()) {
    const shift = L.point((pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2);
    map.setView(map.unproject(map.project(latlng, z).subtract(shift), z), z, options());
  }

  /** The middle of the part of the map that panels do not cover. */
  function visibleCenter() {
    const pad = getPadding();
    const shift = L.point((pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2);
    const { lat, lng } = map.unproject(map.project(map.getCenter()).add(shift));
    return [lat, lng];
  }

  map.on('moveend', () => {
    const c = map.getCenter();
    onMove({ lat: +c.lat.toFixed(4), lng: +c.lng.toFixed(4), z: map.getZoom() });
  });

  map.on('dragend', () => onDrag({ center: visibleCenter(), zoom: map.getZoom() }));

  return {
    visibleCenter,

    /** Call once the first view is set, so map pictures load for one place and not two. */
    showTiles() {
      tiles.addTo(map);
    },

    setPlaces(places) {
      group.clearLayers();
      const shown = places.filter((p) => p.onMap).map((p) => {
        if (!markers.has(p.id)) markers.set(p.id, makeMarker(p));
        return markers.get(p.id);
      });
      if (group.addLayers) group.addLayers(shown);
      else shown.forEach((m) => group.addLayer(m));
      if (firstDrop && shown.length) {
        firstDrop = false;
        setTimeout(() => markers.forEach((m) => {
          m.options.icon.options.className = m.options.icon.options.className.replace(' is-dropping', '');
          m.getElement()?.classList.remove('is-dropping');
        }), 800);
      }
    },

    /** `zoom` is the closest-in the map should at least be. `move: false` leaves the map where it is. */
    select(place, { zoom: least = 0, move = true } = {}) {
      markSelected(selectedId, false);
      selectedId = place ? place.id : null;
      markSelected(selectedId, true);
      group.refreshClusters?.();
      if (!place || !move || !markers.has(place.id)) return;
      const alone = !group.getVisibleParent || group.getVisibleParent(markers.get(place.id)) === markers.get(place.id);
      centerOn([place.lat, place.lng], Math.max(map.getZoom(), alone ? least : 15));
    },

    /** Shows these places, and one extra point if there is one, without zooming out past `widest`. */
    fit(places, extra, widest = 3) {
      const points = places.filter((p) => p.onMap).map((p) => [p.lat, p.lng]);
      if (extra) points.push(extra);
      if (!points.length) return centerOn(center, zoom);
      if (points.length === 1) return centerOn(points[0], 14);
      const pad = getPadding();
      const crowded = pad.bottom > 0 && widest === 3; // a whole state on a phone: use the space around the buttons too
      pad.top += crowded ? -60 : 48; // pins stand above their point
      if (pad.bottom && !crowded) pad.left += 48; // phones: keep clear of the Near me button
      const bounds = L.latLngBounds(points);
      const room = L.point(pad.left + pad.right + 96, pad.top + pad.bottom + 20);
      const best = map.getBoundsZoom(bounds, false, room);
      return centerOn(bounds.getCenter(), Math.min(14, Math.max(widest, best)), pad);
    },

    setView({ lat, lng, z }) {
      map.setView([lat, lng], z, { animate: false });
    },

    setUser(point) {
      userMarker?.remove();
      userMarker = point && L.marker(point, {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: 'you-are-here', html: '<i></i>', iconSize: [24, 24] }),
      }).addTo(map);
    },

    focusMarker(id) {
      markers.get(id)?.getElement()?.focus();
    },
  };
}
