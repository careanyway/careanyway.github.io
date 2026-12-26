// Checks a place file for mistakes. Run from the project folder:
//   node scripts/validate-data.js                              checks data/places.json
//   node scripts/validate-data.js data/sample-places.json      checks another file
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const file = path.resolve(process.argv[2] || path.join(root, 'data', 'places.json'));

// A pin this far from the middle of its ZIP code is almost always a typing mistake.
const MAX_MILES = 30;

/** [lat, lng] of the middle of a ZIP code, or null when the Census map has no area for it (a PO box, for example). */
function zipCenter(zip) {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(root, 'data', 'us', 'zips', `${zip[0]}.json`), 'utf8'));
    return list.find(([code]) => code === zip)?.slice(1) || null;
  } catch {
    return null;
  }
}

function isOnOfficialList(id) {
  try {
    const { fields, sites } = JSON.parse(fs.readFileSync(path.join(root, 'data', 'us', 'sites', `${id.slice(0, 2)}.json`), 'utf8'));
    return sites.some((row) => row[fields.indexOf('id')] === id);
  } catch {
    return false;
  }
}

function miles([lat1, lng1], [lat2, lng2]) {
  const rad = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lng2 - lng1) * rad / 2) ** 2;
  return 3959 * 2 * Math.asin(Math.sqrt(a));
}

const REQUIRED = [
  'id', 'name', 'category', 'address', 'city', 'state', 'zip', 'lat', 'lng',
  'hours', 'services', 'source_url', 'last_verified', 'verified_by',
];
// An entry whose id is on the official list only needs the date and what you found out.
const REQUIRED_FOR_LISTED = ['last_verified', 'verified_by'];
const isListedId = (id) => /^[A-Z]{2}-/.test(id || '');
const LISTS = ['services', 'languages', 'accepts'];
const LINKS = ['website', 'source_url'];
const CHOICES = {
  appointment_required: ['yes', 'no', 'varies'],
  walk_ins: ['yes', 'no', 'varies'],
  new_patients: ['yes', 'no', 'waitlist'],
  verified_by: ['phone', 'email', 'website'],
};

const isBlank = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

async function loadCategories() {
  // Read through a data link so this works on every version of Node without extra setup.
  const source = fs.readFileSync(path.join(root, 'js', 'categories.js'), 'utf8');
  const { CATEGORIES } = await import(`data:text/javascript,${encodeURIComponent(source)}`);
  return CATEGORIES;
}

function dateProblem(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return 'must look like 2026-01-31 (year-month-day)';
  const date = new Date(+m[1], m[2] - 1, +m[3]);
  if (date.getMonth() !== m[2] - 1 || date.getDate() !== +m[3]) return 'is not a real date';
  if (date > new Date()) return 'is in the future';
  return null;
}

function checkPlace(place, categories) {
  const errors = [];
  const category = categories.find((c) => c.key === place.category);

  const listed = isListedId(place.id);
  if (listed && !isOnOfficialList(place.id)) errors.push(`"id" is "${place.id}", which is not on the official list. Copy it from the last column of the call sheet`);
  if (listed && !isBlank(place.address) && (isBlank(place.lat) || isBlank(place.lng))) errors.push('has a corrected "address", so it needs "lat" and "lng" too');

  for (const key of listed ? REQUIRED_FOR_LISTED : [...REQUIRED, ...((category && category.expects) || [])]) {
    if (isBlank(place[key])) errors.push(`"${key}" is missing`);
  }
  if (!listed && isBlank(place.phone) && isBlank(place.website)) errors.push('needs a "phone" or a "website"');

  if (!isBlank(place.category) && !category) {
    errors.push(`"category" is "${place.category}". Use one of: ${categories.map((c) => c.key).join(', ')}`);
  }
  const zipOk = /^\d{5}$/.test(place.zip);
  if (!isBlank(place.zip) && !zipOk) errors.push(`"zip" is "${place.zip}". Write it as five digits in quotes, like "60540"`);
  for (const [key, limit] of [['lat', 90], ['lng', 180]]) {
    if (isBlank(place[key])) continue;
    if (typeof place[key] !== 'number') errors.push(`"${key}" must be a number without quotes`);
    else if (Math.abs(place[key]) > limit) errors.push(`"${key}" is ${place[key]}, which is not a real map position`);
  }
  const center = zipOk && typeof place.lat === 'number' && typeof place.lng === 'number' && zipCenter(place.zip);
  const away = center ? miles(center, [place.lat, place.lng]) : 0;
  if (away > MAX_MILES) {
    errors.push(`"lat" and "lng" point to a spot ${Math.round(away)} miles from ZIP code ${place.zip}. Check them, and check that "lng" is negative`);
  }
  if (!isBlank(place.phone) && !/^\d{3}-\d{3}-\d{4}( ext\. \d+)?$/.test(place.phone)) {
    errors.push(`"phone" is "${place.phone}". Write it like 630-555-0100`);
  }
  if (!isBlank(place.last_verified)) {
    const problem = dateProblem(String(place.last_verified));
    if (problem) errors.push(`"last_verified" is "${place.last_verified}", which ${problem}`);
  }
  if (place.wait_days !== undefined && !(Number.isInteger(place.wait_days) && place.wait_days >= 0 && place.wait_days <= 365)) {
    errors.push('"wait_days" must be a whole number of days without quotes, from 0 (same day) to 365');
  }
  if (place.lowest_cost !== undefined && !(typeof place.lowest_cost === 'number' && place.lowest_cost >= 0 && place.lowest_cost <= 1000)) {
    errors.push('"lowest_cost" must be dollars as a number without quotes or a dollar sign, like 20');
  }
  if (place.closed !== undefined && typeof place.closed !== 'boolean') errors.push('"closed" must be true or false without quotes');
  for (const key of LISTS) {
    if (place[key] !== undefined && !Array.isArray(place[key])) errors.push(`"${key}" must be a list, like ["One", "Two"]`);
  }
  for (const key of LINKS) {
    if (!isBlank(place[key]) && !/^https:\/\/\S+$/.test(place[key])) errors.push(`"${key}" must start with https://`);
  }
  for (const [key, allowed] of Object.entries(CHOICES)) {
    if (!isBlank(place[key]) && !allowed.includes(place[key])) {
      errors.push(`"${key}" is "${place[key]}". Use one of: ${allowed.join(', ')}`);
    }
  }
  return errors;
}

async function main() {
  const shown = path.relative(process.cwd(), file);
  let places;
  try {
    places = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    console.error(`Could not read ${shown}: ${error.message}`);
    console.error('Tip: look for a missing comma between places, or an extra comma after the last one.');
    process.exit(1);
  }
  if (!Array.isArray(places)) {
    console.error(`${shown} must be a list that starts with [ and ends with ].`);
    process.exit(1);
  }

  const categories = await loadCategories();
  const seen = new Map();
  let count = 0;

  places.forEach((place, i) => {
    const isPlace = place && typeof place === 'object' && !Array.isArray(place);
    const errors = isPlace ? checkPlace(place, categories) : ['is not a place. It should start with { and end with }'];
    if (isPlace && !isBlank(place.id)) {
      if (seen.has(place.id)) errors.push(`"id" is already used by place number ${seen.get(place.id)}`);
      else seen.set(place.id, i + 1);
    }
    if (errors.length) {
      console.error(`\nPlace number ${i + 1} (${(isPlace && place.id) || 'no id'}):`);
      errors.forEach((e) => console.error(`  - ${e}`));
      count += errors.length;
    }
  });

  if (count) {
    console.error(`\n${count} ${count === 1 ? 'problem' : 'problems'} found in ${shown}.`);
    process.exit(1);
  }
  console.log(`${shown}: ${places.length} ${places.length === 1 ? 'place' : 'places'} checked, no problems found.`);
}

main();
