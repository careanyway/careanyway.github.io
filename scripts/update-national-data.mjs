// Builds the files in data/us/ from official government lists. Needs Node 18 or newer, nothing else.
//
//   node scripts/update-national-data.mjs            newest health center list (do this about once a month)
//   node scripts/update-national-data.mjs --places   also rebuild the city and ZIP code search (about once a year)
//   node scripts/update-national-data.mjs --points   only remake points.json, the small file that puts every place on the map
//   add --from=FOLDER to read files you already downloaded instead of downloading them
//
// Health centers: Health Resources and Services Administration (HRSA), data.hrsa.gov
// Cities and ZIP codes: U.S. Census Bureau gazetteer files and population estimates
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'us');
const CENSUS_YEAR = 2026;
const GAZETTEER = `https://www2.census.gov/geo/docs/maps-data/data/gazetteer/${CENSUS_YEAR}_Gazetteer/${CENSUS_YEAR}_Gaz_`;
const SOURCES = {
  'hrsa.csv': 'https://data.hrsa.gov/DataDownload/DD_Files/Health_Center_Service_Delivery_and_LookAlike_Sites.csv',
  'zcta.zip': `${GAZETTEER}zcta_national.zip`,
  'place.zip': `${GAZETTEER}place_national.zip`,
  'cousubs.zip': `${GAZETTEER}cousubs_national.zip`,
  'pop.csv': `https://www2.census.gov/programs-surveys/popest/datasets/2020-${CENSUS_YEAR - 1}/cities/totals/sub-est${CENSUS_YEAR - 1}.csv`,
};

const args = process.argv.slice(2);
const from = args.find((a) => a.startsWith('--from='))?.slice(7);

// Reading ---------------------------------------------------------------------
async function source(name) {
  if (from) return readFile(join(from, name));
  console.log(`Downloading ${SOURCES[name]}`);
  const response = await fetch(SOURCES[name]);
  if (!response.ok) throw new Error(`${SOURCES[name]} answered ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

/** The first file inside a simple ZIP archive. */
function unzip(zip) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  const entry = zip.readUInt32LE(end + 16);
  const method = zip.readUInt16LE(entry + 10);
  const size = zip.readUInt32LE(entry + 20);
  const local = zip.readUInt32LE(entry + 42);
  const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  const body = zip.subarray(start, start + size);
  return method === 0 ? body : inflateRawSync(body);
}

function parseCsv(text, comma = ',') {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === comma) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift().map((h) => h.trim());
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}
const decode = (buffer) => buffer.toString('utf8').replace(/^\uFEFF/, '');

// Tidying ---------------------------------------------------------------------
const fold = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\bsaint\b/g, 'st').replace(/[^a-z0-9]+/g, ' ').trim();
const round = (n, places) => +(+n).toFixed(places);

const SMALL = new Set(['of', 'the', 'and', 'for', 'at', 'in', 'on', 'de', 'del', 'la', 'las', 'los', 'el', 'by', 'to', 'a']);
const SHORT_WORDS = new Set(['new', 'san', 'st', 'dr', 'inc', 'bay', 'red', 'big', 'elk', 'oak', 'sun', 'sea', 'old', 'mt', 'ft', 'fox', 'low', 'our', 'all', 'van', 'von', 'ben', 'ann', 'roy', 'lee', 'jim', 'joe', 'sky', 'way', 'one', 'two', 'six', 'ten', 'kid', 'eye', 'gap', 'key', 'pan', 'rio', 'sur', 'sub', 'elm', 'pre', 'co', 'jr', 'sr']);
/** Names typed in all capitals are hard to read. Changes only those, and leaves likely initials alone. */
function calm(name) {
  const text = name.replace(/\s+/g, ' ').trim();
  if (text !== text.toUpperCase() || !/[A-Z]{4}/.test(text)) return text;
  let first = true;
  return text.replace(/[\p{L}\d'\u2019.]+/gu, (word) => {
    const low = word.toLowerCase();
    const bare = low.replace(/[^a-z]/g, '');
    const start = first;
    first = false;
    if (!start && SMALL.has(low)) return low;
    if (/\d/.test(word) || /^(\p{L}\.)+\p{L}?$/u.test(word) || !/[aeiouy]/.test(bare)) return SHORT_WORDS.has(bare) ? low[0].toUpperCase() + low.slice(1) : word;
    if (bare.length <= 3 && !SMALL.has(bare) && !SHORT_WORDS.has(bare)) return word;
    return low[0].toUpperCase() + low.slice(1);
  });
}

function cleanPhone(raw) {
  const m = /^(\d{3})-(\d{3})-(\d{4})(?:\s*x\s*(\d+))?$/.exec(raw);
  return m ? `${m[1]}-${m[2]}-${m[3]}${m[4] ? ` ext. ${m[4]}` : ''}` : '';
}

/** Keeps only things that are clearly a web address. */
function cleanWeb(raw) {
  const m = /^(https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(\/[^\s<>"\\]*)?$/i.exec(raw.trim());
  return m ? `${(m[1] || 'http://').toLowerCase()}${m[2].toLowerCase()}${m[3] || ''}` : '';
}

// Where people may be hiding from someone. The government list flags most of these; the words catch the rest.
const PRIVATE_NAME = /domestic|violence|battered|abuse|safe ?house|confidential|undisclosed/i;
const PRIVATE_ADDRESS = /anonymous|confidential|undisclosed|unlisted|withheld/i;

const KINDS = { 'Co-located with School': 'school', 'Co-located with Hospital': 'hospital' };

// Health centers --------------------------------------------------------------
async function buildSites() {
  const rows = parseCsv(decode(await source('hrsa.csv')));
  const need = ['Site Name', 'Site Address', 'Site City', 'Site State Abbreviation', 'BPHC Assigned Number', 'Site Status Description',
    'Health Center Type Description', 'Health Center Service Delivery Site Location Setting Description', 'Data Warehouse Record Create Date'];
  const missing = need.filter((k) => !(k in (rows[0] || {})));
  if (missing.length) throw new Error(`The list has changed shape. Missing: ${missing.join(', ')}. Nothing was updated.`);
  if (rows.length < 12000) throw new Error(`Only ${rows.length} rows, which looks incomplete. Nothing was updated.`);

  const left = { private: 0, 'no location': 0, 'not active': 0, duplicate: 0 };
  const seen = new Set();
  const states = new Map();
  for (const r of rows) {
    const setting = r['Health Center Service Delivery Site Location Setting Description'];
    if (/violence/i.test(setting) || PRIVATE_NAME.test(r['Site Name']) || PRIVATE_ADDRESS.test(r['Site Address'])) { left.private++; continue; }
    if (r['Site Status Description'] !== 'Active' || r['Health Center Type Description'] !== 'Service Site') { left['not active']++; continue; }
    const lat = round(r['Geocoding Artifact Address Primary Y Coordinate'], 5);
    const lng = round(r['Geocoding Artifact Address Primary X Coordinate'], 5);
    const code = r['Site State Abbreviation'];
    if (!r['Site Address'] || !r['Site City'] || !lat || !lng || code === 'XX') { left['no location']++; continue; }
    const twin = fold([r['Site Name'], r['Site Address'], r['Site City'], code].join('|'));
    if (seen.has(twin)) { left.duplicate++; continue; }
    seen.add(twin);

    const mobile = r['Health Center Location Type Description'] === 'Mobile';
    if (!states.has(code)) states.set(code, { name: r['State Name'], orgs: [], sites: [] });
    const state = states.get(code);
    const org = calm(r['Health Center Name']);
    if (!state.orgs.includes(org)) state.orgs.push(org);
    const hours = round(r['Operating Hours per Week'] || 0, 1);
    state.sites.push([
      `${code}-${r['BPHC Assigned Number'].replace(/^BPS-/, '')}`,
      calm(r['Site Name']), calm(r['Site Address']), calm(r['Site City']), r['Site Postal Code'].slice(0, 5),
      lat, lng, cleanPhone(r['Site Telephone Number']), cleanWeb(r['Site Web Address']),
      hours >= 1 && hours <= 168 ? hours : 0,
      mobile ? 'mobile' : KINDS[setting] || '',
      r['Health Center Location Type Description'] === 'Seasonal' ? 1 : 0,
      state.orgs.indexOf(org),
    ]);
  }

  const [month, day, year] = rows[0]['Data Warehouse Record Create Date'].split('/');
  const date = `${year}-${month}-${day}`;
  await rm(join(OUT, 'sites'), { recursive: true, force: true });
  await mkdir(join(OUT, 'sites'), { recursive: true });

  const cells = {};
  const summary = [];
  const fields = ['id', 'name', 'address', 'city', 'zip', 'lat', 'lng', 'phone', 'website', 'hours_per_week', 'setting', 'seasonal', 'org'];
  for (const [code, s] of [...states].sort((a, b) => a[1].name.localeCompare(b[1].name))) {
    s.sites.sort((a, b) => a[3].localeCompare(b[3]) || a[1].localeCompare(b[1]));
    const lines = s.sites.map((row) => JSON.stringify(row)).join(',\n');
    await writeFile(join(OUT, 'sites', `${code}.json`),
      `{"date":"${date}","state":"${code}","fields":${JSON.stringify(fields)},\n"orgs":${JSON.stringify(s.orgs)},\n"sites":[\n${lines}\n]}\n`);
    for (const row of s.sites) {
      const cell = `${Math.floor(row[5])},${Math.floor(row[6])}`;
      cells[cell] ??= [];
      if (!cells[cell].includes(code)) cells[cell].push(code);
    }
    const middle = (i) => { const v = s.sites.map((row) => row[i]).sort((a, b) => a - b); return round(v[v.length >> 1], 2); };
    summary.push([code, s.name, s.sites.length, middle(5), middle(6)]);
  }
  const total = summary.reduce((n, s) => n + s[2], 0);
  await writeFile(join(OUT, 'index.json'), `${JSON.stringify({ date, total, states: summary, cells })}\n`);
  console.log(`Health centers: kept ${total} of ${rows.length}, dated ${date}, in ${summary.length} states and territories.`);
  console.log(`Left out: ${Object.entries(left).map(([k, n]) => `${n} ${k}`).join(', ')}.`);
}

// City and ZIP code search ----------------------------------------------------
const PLACE_KIND = / (city and borough|consolidated government|metropolitan government|metro government|metro township|unified government|urban county|charter township|township|municipality|corporation|city|town|village|borough|plantation|CDP|comunidad|zona urbana)( \(balance\))?$/;
const TOWN_STATES = new Set(['CT', 'MA', 'ME', 'MI', 'MN', 'NH', 'NJ', 'NY', 'PA', 'RI', 'VT', 'WI']);
const KNOWN_AS = {
  'Nashville-Davidson': 'Nashville', 'Louisville/Jefferson County': 'Louisville', 'Lexington-Fayette': 'Lexington',
  'Augusta-Richmond County': 'Augusta', 'Athens-Clarke County': 'Athens', 'Macon-Bibb County': 'Macon',
  'Urban Honolulu': 'Honolulu', 'San Buenaventura (Ventura)': 'Ventura', 'Butte-Silver Bow': 'Butte', 'Anaconda-Deer Lodge County': 'Anaconda',
};

async function buildPlaces() {
  const table = async (name) => parseCsv(decode(unzip(await source(name))), '|');
  const [zips, places, towns, popRows] = [
    await table('zcta.zip'), await table('place.zip'), await table('cousubs.zip'),
    parseCsv((await source('pop.csv')).toString('latin1')),
  ];
  const popKey = Object.keys(popRows[0]).filter((k) => k.startsWith('POPESTIMATE')).pop();
  const people = new Map();
  for (const r of popRows) {
    if (r.SUMLEV === '162') people.set(r.STATE + r.PLACE, +r[popKey]);
    if (r.SUMLEV === '061') people.set(r.STATE + r.COUNTY + r.COUSUB, +r[popKey]);
  }

  const found = new Map(); // "name|ST" -> [name, state, lat, lng, weight]
  const add = (rawName, state, lat, lng, weight) => {
    const plain = rawName.replace(PLACE_KIND, '').replace(/ \(balance\)$/, '');
    const name = KNOWN_AS[plain] || plain;
    const key = `${fold(name)}|${state}`;
    if (!found.has(key) || found.get(key)[4] < weight) found.set(key, [name, state, round(lat, 2), round(lng, 2), weight]);
  };
  for (const r of places) add(r.NAME, r.USPS, r.INTPTLAT, r.INTPTLONG, people.get(r.GEOID) || 1);
  for (const r of towns) {
    if (!TOWN_STATES.has(r.USPS) || !people.get(r.GEOID)) continue;
    const key = `${fold(r.NAME.replace(PLACE_KIND, ''))}|${r.USPS}`;
    if (!found.has(key) || found.get(key)[4] === 1) add(r.NAME, r.USPS, r.INTPTLAT, r.INTPTLONG, people.get(r.GEOID));
  }

  // Names people use that are not separate cities in Census lists, such as Brooklyn.
  for (const file of await readdir(join(OUT, 'sites'))) {
    const { state, sites } = JSON.parse(await readFile(join(OUT, 'sites', file), 'utf8'));
    const byCity = Map.groupBy ? Map.groupBy(sites, (s) => s[3]) : sites.reduce((m, s) => m.set(s[3], [...(m.get(s[3]) || []), s]), new Map());
    for (const [city, list] of byCity) {
      if (list.length < 3 || found.has(`${fold(city)}|${state}`)) continue;
      const [lats, lngs] = [5, 6].map((i) => list.map((s) => s[i]).sort((a, b) => a - b));
      if (lats.at(-1) - lats[0] > 0.6 || lngs.at(-1) - lngs[0] > 0.6) continue;
      add(city, state, lats[lats.length >> 1], lngs[lngs.length >> 1], list.length * 5000);
    }
  }

  const letters = {};
  for (const p of [...found.values()].sort((a, b) => b[4] - a[4] || a[0].localeCompare(b[0]))) {
    const letter = fold(p[0])[0];
    if (/[a-z]/.test(letter)) (letters[letter] ??= []).push(p.slice(0, 4));
  }
  const digits = {};
  for (const z of zips) (digits[z.GEOID[0]] ??= []).push([z.GEOID, round(z.INTPTLAT, 2), round(z.INTPTLONG, 2)]);

  for (const [folder, groups] of [['cities', letters], ['zips', digits]]) {
    await rm(join(OUT, folder), { recursive: true, force: true });
    await mkdir(join(OUT, folder), { recursive: true });
    for (const [key, list] of Object.entries(groups)) {
      await writeFile(join(OUT, folder, `${key}.json`), `[\n${list.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`);
    }
  }
  console.log(`Search: ${found.size} cities and towns, ${zips.length} ZIP codes.`);
}

/** One small file with a point for every place, so the map can show the whole country at once.
 *  Each state is a list of whole numbers: latitude and longitude times 10,000, each written as the change
 *  from the point before it. The order is the same as in sites/XX.json. */
async function buildPoints() {
  const { states } = JSON.parse(await readFile(join(OUT, 'index.json'), 'utf8'));
  const lines = [];
  for (const [code] of states) {
    const { sites } = JSON.parse(await readFile(join(OUT, 'sites', `${code}.json`), 'utf8'));
    let [lat, lng] = [0, 0];
    const steps = sites.flatMap((row) => {
      const [y, x] = [Math.round(row[5] * 1e4), Math.round(row[6] * 1e4)];
      const step = [y - lat, x - lng];
      [lat, lng] = [y, x];
      return step;
    });
    lines.push(`"${code}":${JSON.stringify(steps)}`);
  }
  await writeFile(join(OUT, 'points.json'), `{\n${lines.join(',\n')}\n}\n`);
  console.log(`Points: ${states.length} states and territories in points.json.`);
}

await mkdir(OUT, { recursive: true });
if (args.includes('--points')) { // only remakes points.json from the files already here
  await buildPoints();
  process.exit();
}
await buildSites();
await buildPoints();
if (args.includes('--places')) await buildPlaces();
