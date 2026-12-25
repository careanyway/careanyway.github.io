// Loads the place list and tidies it, so the rest of the site can trust its shape.
import { CATEGORIES, categoryFor } from './categories.js';

const EXPECTED = [
  'id', 'name', 'category', 'address', 'city', 'state', 'zip', 'lat', 'lng', 'phone', 'website',
  'hours', 'services', 'who_qualifies', 'cost_info', 'languages', 'appointment_required',
  'walk_ins', 'source_url', 'last_verified', 'verified_by',
];
const LISTS = ['services', 'languages', 'accepts'];
const DAY = 24 * 60 * 60 * 1000;

const isBlank = (v) => v == null || v === '' || (Array.isArray(v) && v.length === 0);

/** Lower case with accents removed, so "Clinica" finds "Clínica". */
export const fold = (text) =>
  String(text).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Reads YYYY-MM-DD as a local date. Returns null if it is not a real date. */
export function parseDate(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || '');
  if (!m) return null;
  const d = new Date(+m[1], m[2] - 1, +m[3]);
  return d.getMonth() === m[2] - 1 && d.getDate() === +m[3] ? d : null;
}

const secureUrl = (url) => (/^https:\/\//i.test(url || '') ? url : '');

/** "free" and "sliding" come from the words used in cost_info. */
function costTypes(info) {
  const text = fold(info || '').replace(/\b(not|isn't|toll)[ -]free\b/g, '');
  return [/\bfree\b|\bno cost\b/.test(text) && 'free', /\bsliding\b/.test(text) && 'sliding'].filter(Boolean);
}

function tidy(raw, index, staleAfterDays) {
  const id = isBlank(raw.id) ? `entry-${index + 1}` : String(raw.id);
  const wanted = [...EXPECTED, ...(categoryFor(raw.category).expects || [])];
  const missing = wanted.filter((key) => isBlank(raw[key]));
  if (missing.length) console.warn(`Place "${id}" is missing: ${missing.join(', ')}`);
  if (raw.category && !CATEGORIES.some((c) => c.key === raw.category)) {
    console.warn(`Place "${id}" has an unknown category: ${raw.category}`);
  }

  const place = { ...raw, id, name: raw.name || 'Name not listed' };
  for (const key of LISTS) {
    place[key] = (Array.isArray(raw[key]) ? raw[key] : [raw[key]]).filter((v) => !isBlank(v)).map(String);
  }
  place.website = secureUrl(raw.website);
  place.source_url = secureUrl(raw.source_url);
  place.onMap = Number.isFinite(raw.lat) && Number.isFinite(raw.lng);
  place.verifiedOn = parseDate(raw.last_verified);
  place.isStale = !place.verifiedOn || (Date.now() - place.verifiedOn) / DAY > staleAfterDays + 1;
  place.cost = costTypes(raw.cost_info);
  place.searchText = fold(
    [place.name, raw.address, raw.city, raw.zip, ...place.services, raw.notes, ...place.accepts]
      .filter(Boolean).join(' '),
  );
  return place;
}

export async function loadPlaces(url, staleAfterDays) {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  const list = await response.json();
  if (!Array.isArray(list)) throw new Error(`${url} must contain a list`);
  return list
    .filter((raw) => raw && typeof raw === 'object')
    .map((raw, i) => tidy(raw, i, staleAfterDays));
}
