// Finds words on the site that are missing from a translation, and leftovers no page uses.
//   node scripts/check-translations.mjs          checks every language
//   node scripts/check-translations.mjs --list   prints every phrase that needs translating
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const keys = new Map(); // phrase -> true if it is a count with plural forms
const clean = (s) => s.replace(/&amp;/g, '&').trim().replace(/\s+/g, ' ');

for (const file of await readdir(join(root, 'js'))) {
  const code = await readFile(join(root, 'js', file), 'utf8');
  for (const [, plural, raw] of code.matchAll(/\bt(n?)\('((?:[^'\\]|\\.)*)'/g)) {
    keys.set(raw.replace(/\\u([0-9A-F]{4})/gi, (m, hex) => String.fromCharCode(parseInt(hex, 16))).replace(/\\'/g, "'"), Boolean(plural));
  }
}
const { CATEGORIES } = await import(`data:text/javascript,${encodeURIComponent(await readFile(join(root, 'js', 'categories.js'), 'utf8'))}`);
for (const c of CATEGORIES) for (const text of [c.label, c.short, c.description]) keys.set(text, false);
for (const text of ['Free', 'Sliding scale']) keys.set(text, false);

const NOT_WORDS = /^([\d$,]+|1-800-222-1222|English|Español|简体中文|Tiếng Việt|Polski|Tagalog|日本語|العربية|Русский|हिन्दी|اردو|Naperville, IL|Open Clinic Map|Find a Health Center|[\s·.,|]*)$/;
for (const page of ['index.html', 'map.html', 'first-visit.html', 'states.html', 'about.html']) {
  let html = (await readFile(join(root, page), 'utf8')).replace(/<!--[\s\S]*?-->|<head>[\s\S]*?<\/head>/g, '');
  html = html.replace(/<noscript>[\s\S]*?<\/noscript>|<ul[^>]*translate="no"[\s\S]*?<\/ul>/g, '');
  // The About page is in English for now, apart from its header, footer, and note.
  if (page === 'about.html') html = html.replace(/<div lang="en">[\s\S]*<\/main>/, '');
  html = html.replace(/<div class="says"[\s\S]*?<\/div>/, ''); // the headline, already in every language
  for (const [, text] of html.matchAll(/>([^<>]+)</g)) if (!NOT_WORDS.test(clean(text))) keys.set(clean(text), false);
  for (const [, text] of html.matchAll(/(?:aria-label|placeholder|title|alt)="([^"]+)"/g)) if (!NOT_WORDS.test(text)) keys.set(clean(text), false);
}

if (process.argv.includes('--list')) {
  for (const [key, plural] of keys) console.log(`${plural ? '# ' : ''}${key}`);
  process.exit();
}

let problems = 0;
const report = (...text) => { problems++; console.log(...text); };
for (const file of await readdir(join(root, 'data', 'lang'))) {
  const words = JSON.parse(await readFile(join(root, 'data', 'lang', file), 'utf8'));
  const code = file.replace('.json', '');
  const rules = new Intl.PluralRules(code === 'tl' ? 'fil' : code);
  const forms = [...new Set([...Array(200).keys(), 1.5].map((n) => rules.select(n)))]; // the forms our counts can need
  for (const [key, plural] of keys) {
    const entry = words[key];
    if (!entry) { report(`${file} is missing: ${key}`); continue; }
    if (plural && typeof entry === 'object') {
      const missing = forms.filter((f) => !entry[f]);
      if (missing.length) report(`${file} needs the forms ${missing.join(', ')} for: ${key}`);
    }
    for (const text of typeof entry === 'object' ? Object.values(entry) : [entry]) {
      const blanks = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
      if (blanks(text) !== blanks(key)) report(`${file} has different {blanks} in: ${key}`);
    }
  }
  for (const key of Object.keys(words)) if (!keys.has(key)) report(`${file} has an unused phrase: ${key}`);
}
console.log(problems ? `${problems} problems.` : `All ${keys.size} phrases are translated in every language.`);
process.exitCode = problems ? 1 : 0;
