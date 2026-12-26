// Keeps the area, search, filters, the open place, and the map position in the web address,
// so links can be shared and the back button works.
import { emptyFilters } from './filters.js';

const SETS = ['category', 'service', 'language', 'cost'];
const FLAGS = { walkIns: 'walkins', recent: 'recent', longHours: 'longhours', noSchools: 'noschools', newPatients: 'newpatients' };

export function readUrl(search = location.search) {
  const params = new URLSearchParams(search);
  const filters = emptyFilters();
  filters.q = params.get('q') || '';
  for (const key of SETS) filters[key] = new Set(params.getAll(key));
  for (const [key, name] of Object.entries(FLAGS)) filters[key] = params.get(name) === '1';

  const [lat, lng, z] = ['lat', 'lng', 'z'].map((k) => (params.has(k) ? Number(params.get(k)) : NaN));
  const view = [lat, lng, z].every(Number.isFinite) ? { lat, lng, z } : null;
  return {
    sample: params.get('sample') === '1',
    near: (params.get('near') || '').trim().slice(0, 80), // a city, a ZIP code, or "lat,lng"
    region: (params.get('state') || '').toUpperCase(),
    filters,
    place: params.get('place'),
    view,
  };
}

export function toUrl({ sample, near, region, filters, place, view }) {
  const params = new URLSearchParams();
  if (sample) params.set('sample', '1');
  if (region) params.set('state', region);
  else if (near) params.set('near', near);
  if (filters.q.trim()) params.set('q', filters.q.trim());
  for (const key of SETS) for (const value of filters[key]) params.append(key, value);
  for (const [key, name] of Object.entries(FLAGS)) if (filters[key]) params.set(name, '1');
  if (place) params.set('place', place);
  if (view) for (const key of ['lat', 'lng', 'z']) params.set(key, view[key]);
  const query = params.toString();
  return location.pathname + (query ? `?${query}` : '');
}
