// Everything that touches Leaflet. If Leaflet did not load, createMap returns null
// and the rest of the site keeps working as a list.
import { categoryFor } from './categories.js';

// Chicago metro area. The map cannot be moved or zoomed out past this box.
const METRO = [[41.35, -88.75], [42.4, -87.3]];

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

export function createMap(el, { center, zoom, onSelect, onMove, getPadding }) {
  const L = window.L;
  if (!L) return null;

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const map = L.map(el, {
    zoomControl: false,
    maxZoom: 19, // the cluster plugin needs this before the map pictures are added
    maxBounds: METRO,
    maxBoundsViscosity: 1,
    zoomAnimation: !calm,
    fadeAnimation: !calm,
    markerZoomAnimation: !calm,
    inertia: !calm,
  }).setView(center, zoom);

  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Interactive map. Every place on it is also in the list.');
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    referrerPolicy: 'strict-origin-when-cross-origin', // OpenStreetMap asks sites to identify themselves
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  });

  const limitZoomOut = () => map.setMinZoom(map.getBoundsZoom(METRO));
  limitZoomOut();
  new ResizeObserver(() => {
    map.invalidateSize({ animate: false });
    limitZoomOut();
  }).observe(el);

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
      html: `<span>${children.length}</span>`,
      label: `${children.length} places here. Zoom in to see them.`,
      className: `cluster${holdsSelected ? ' is-selected' : ''}`,
      iconSize: [44, 44],
    });
  };

  const group = L.markerClusterGroup
    ? L.markerClusterGroup({
        iconCreateFunction: clusterIcon,
        maxClusterRadius: (z) => (z >= 15 ? 16 : 48),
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

  map.on('moveend', () => {
    const c = map.getCenter();
    onMove({ lat: +c.lat.toFixed(4), lng: +c.lng.toFixed(4), z: map.getZoom() });
  });

  return {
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

    select(place) {
      markSelected(selectedId, false);
      selectedId = place ? place.id : null;
      markSelected(selectedId, true);
      group.refreshClusters?.();
      if (!place || !markers.has(place.id)) return;
      const alone = !group.getVisibleParent || group.getVisibleParent(markers.get(place.id)) === markers.get(place.id);
      centerOn([place.lat, place.lng], alone ? map.getZoom() : Math.max(map.getZoom(), 15));
    },

    fit(places, user) {
      const points = places.filter((p) => p.onMap).map((p) => [p.lat, p.lng]);
      if (user && L.latLngBounds(METRO).contains(user)) points.push(user);
      if (!points.length) return centerOn(center, zoom);
      if (points.length === 1) return centerOn(points[0], 14);
      const pad = getPadding();
      pad.top += 48; // pins stand above their point
      if (pad.bottom) pad.left += 48; // phones: keep clear of the Near me button
      const bounds = L.latLngBounds(points);
      const room = L.point(pad.left + pad.right + 96, pad.top + pad.bottom + 64);
      const best = map.getBoundsZoom(bounds, false, room);
      return centerOn(bounds.getCenter(), Math.min(14, Math.max(10, best)), pad);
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
