// Search and filter rules. Groups combine with AND; choices inside a group combine with OR.
import { checkOf, fold } from './data.js';

export const emptyFilters = () => ({
  q: '',
  category: new Set(),
  service: new Set(),
  language: new Set(),
  cost: new Set(),
  walkIns: false,
  recent: false,
  longHours: false,
  newPatients: false,
  noSchools: false,
});

export const COST_LABELS = { free: 'Free', sliding: 'Sliding scale' };

/** Checked by us, and not too long ago. */
const isFresh = (p) => checkOf(p)?.isStale === false;
const anyOf = (values, chosen) => values.some((v) => chosen.has(fold(v)));

const RULES = {
  q: (p, f) => fold(f.q).split(/\s+/).every((word) => p.searchText.includes(word)),
  category: (p, f) => f.category.has(p.category),
  service: (p, f) => anyOf(p.services, f.service),
  language: (p, f) => anyOf(p.languages, f.language),
  cost: (p, f) => anyOf(p.cost, f.cost),
  walkIns: (p) => p.walk_ins === 'yes',
  recent: isFresh,
  newPatients: (p) => p.new_patients === 'yes' && !p.closed && isFresh(p),
  longHours: (p) => p.hours_per_week >= 40,
  noSchools: (p) => p.setting !== 'school',
};

const isActive = (value) => (value instanceof Set ? value.size > 0 : typeof value === 'string' ? value.trim() !== '' : value);

/** Places that pass every active rule. Pass `except` to ignore one group (used for button counts). */
export function applyFilters(places, filters, except) {
  const active = Object.keys(RULES).filter((key) => key !== except && isActive(filters[key]));
  return places.filter((p) => active.every((key) => RULES[key](p, filters)));
}

/** How many choices are on under "More filters". The others have their own controls. */
export const extraFilterCount = (f) =>
  f.service.size + f.language.size + f.cost.size + Number(f.walkIns) + Number(f.recent);

/** Every different value of a list field, sorted, as [{ value, label }]. */
export function choices(places, field) {
  const seen = new Map();
  for (const label of places.flatMap((p) => p[field])) {
    if (!seen.has(fold(label))) seen.set(fold(label), label);
  }
  return [...seen].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
}
