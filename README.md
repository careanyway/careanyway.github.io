# Care Anyway

A free website that helps people find free and low-cost health care anywhere in the United States. Every place shows on one map, with directions from any address. It works in eleven languages, with Day and Night colors, and has a guide to a first visit that you can print. It started as the Naperville Health Access Map, and was called Open Clinic Map for a while.

It is plain HTML, CSS, and JavaScript. There is nothing to build, no server, no accounts, and no API keys.

## Two kinds of places

| Kind | Where it lives | How the site labels it |
| --- | --- | --- |
| **Official list** | `data/us/`, made by a script from government data | "From the U.S. government list", with the list's date |
| **Checked by you** | `data/places.json`, which you write by hand | "Verified", with the date you checked |

Never mix them up. A place from the official list is not "verified" until you have contacted it yourself.

**The one rule that matters most:** only add places you have checked yourself. Never guess a phone number, hours, or who can go. A wrong listing can cost someone a trip they could not afford.

## See it on your computer

The page loads its list from a file, so it needs a small local server. Opening `index.html` by double-clicking will not work.

Open a terminal in this folder and run one of these:

```
python -m http.server 8000
```

```
npx serve
```

With the first one, go to `http://localhost:8000`. The second one prints its address.

To see the site with fake sample data, add `?sample=1` to the address of the map: `http://localhost:8000/map.html?sample=1`. A red banner shows that nothing on the page is real.

## Set up your details

Open `js/app.js`. All settings are at the top:

| Setting | What it does |
| --- | --- |
| `siteName` | Name shown at the top of each page |
| `authorName` | Your name on the start page and the About page. A first name is enough. If blank, no name is shown |
| `contactEmail` | Used by "Report a mistake" and shown on the About page |
| `suggestFormUrl` | Used by "Suggest a place". A Google Form link works |
| `startPlace`, `mapCenter`, `mapZoom` | The city shown first. `startPlace` and `mapCenter` must be the same place |
| `staleAfterDays` | Days until a listing shows "May be out of date" |

This information is public once the site is online. Use an email address made for this project, not your personal one.

The page titles, the descriptions for search engines, and the GoatCounter code are in each page: `index.html`, `map.html`, `first-visit.html`, `states.html`, and `about.html`.

To rename the site, change `siteName` and then search all five pages for the old name.

### Your photo

The start page shows a photo of you, `images/maker.webp`. Anyone can see it once the site is online, so ask a parent or guardian first. To take it out, delete the `<img>` line inside `maker-note` in `index.html`, and delete the file. If the site was already on GitHub, old copies can stay in its history.

## The map and directions

- Every place in the country is on the map. `data/us/points.json` holds just the locations, so it stays small. Details load when someone opens a place.
- Places that are close together share a circle with a number. `js/pins.js` does the grouping.
- Directions work inside the site (`js/trip.js`). A street address goes to the free [Census Geocoder](https://geocoding.geo.census.gov/), and the route comes from [FOSSGIS](https://routing.openstreetmap.de/about.html). Both are free and need no key.
- The FOSSGIS rules: one request a second at most, no heavy use, and keep the credit line under the route. The code follows them. If the site ever gets busy, ask them first or move to another service. The Google Maps and Apple Maps buttons always work as a backup.
- Nobody's starting address is saved, and it never goes in the page link. If you change this, update the Privacy section of `about.html`.

## The start page

`index.html` is a scrolling introduction. A map pin opens onto a road at night. Then every real location in the country gathers into a map made of lights, and a line runs from there through the links.

- The page scrolls as normal. `js/start.js` moves the drawings to follow it. No animation library is used.
- The line finds its own way. It passes through every element marked `data-way`, so you can add or remove a section and it will adjust.
- The map of lights is drawn by the graphics card (`js/dots.js`), from the same `points.json` as the real map.
- Some parts move by themselves, such as the wheel of languages. The round button in the corner stops all of it, and the choice is remembered on that device.
- People who turn on "reduce motion" on their device get the same page without movement. So do people without JavaScript.
- The search box comes first, so nobody has to watch an animation to find care.

## Update the official list

The official list changes often. Get a new copy about once a month. You need [Node.js](https://nodejs.org):

```
node scripts/update-national-data.mjs
```

About once a year, also rebuild the city and ZIP code search. Change `CENSUS_YEAR` near the top of the script first, if the Census Bureau has published a newer year:

```
node scripts/update-national-data.mjs --places
```

The script prints how many places it kept and why it left others out. It leaves out sites that are closed, repeated, or have no location, and any place that seems to keep its address private, such as a domestic violence shelter. **Do not put those back.** After an update, open the site and look at a few places before you publish.

- Health centers: [HRSA data downloads](https://data.hrsa.gov/data/download)
- Cities and ZIP codes: U.S. Census Bureau gazetteer files and population estimates

## Keep the first visit guide true

`first-visit.html` gives facts about money and the law, and those change. Every fact has a source at the bottom of the page.

- **Every January:** the income table comes from the HHS poverty guidelines ([the 2026 notice](https://www.govinfo.gov/content/pkg/FR-2026-01-15/html/2026-00755.htm)). Search for "HHS poverty guidelines" and the new year, and use only the .gov page. The first column is the guideline. The second is double that. Change the year in the table title too.
- **Every few months:** search for news about health centers and immigration status, and check that section again. It is based on a court ruling from September 21, 2026, which could change.
- **After any change:** update the date under "Where this comes from", and the same words in each `data/lang/` file.

## Languages

The words on the site are in English in the code. Each file in `data/lang/` holds one translation, with the English phrase on the left and the translation on the right.

**The translations were made with an AI tool. Ask a fluent speaker to check each file before you rely on it.** Relatives who are fluent in Spanish, Hindi, and Urdu read those three in December 2026. Every other language shows a note that nobody has checked it. When another one has been read, add its code to `CHECKED` in `js/i18n.js` and update "About the translations" in `about.html`. If you change the English words later, ask someone to read the new translations too.

If you change any English words on the site, run this to see what needs translating again:

```
node scripts/check-translations.mjs
```

To add a language, add its code to `js/boot.js` and `js/i18n.js`, add it to the menu in all five pages and to the big list on the start page, and make its file in `data/lang/`. If it is written right to left, like Arabic and Urdu, also add it to the `root.dir` line in `js/boot.js`, and the layout will flip. The About page is in English only.

## Add or edit a place


You only need to edit `data/places.json`. It is a list: it starts with `[`, ends with `]`, and has a comma between places.

Here is a **fake** example that shows every field. Do not publish it.

```json
[
  {
    "id": "example-clinic",
    "name": "EXAMPLE - NOT REAL",
    "category": "free_or_low_cost_clinic",
    "address": "123 Example Street",
    "city": "Naperville",
    "state": "IL",
    "zip": "00000",
    "lat": 41.75,
    "lng": -88.15,
    "phone": "630-555-0100",
    "website": "https://example.com",
    "hours": "Monday to Friday, 9 am to 5 pm",
    "services": ["Primary care", "Vaccines"],
    "who_qualifies": "Adults without health insurance",
    "cost_info": "Sliding scale based on income",
    "languages": ["English", "Spanish"],
    "appointment_required": "yes",
    "walk_ins": "no",
    "accepts": [],
    "notes": "Bring a photo ID.",
    "source_url": "https://example.com/about",
    "last_verified": "2026-01-31",
    "verified_by": "phone"
  }
]
```

| Field | Needed? | How to write it |
| --- | --- | --- |
| `id` | Yes | Short, unique, lower case with dashes. Do not change it later, because shared links use it |
| `name`, `address`, `city`, `state`, `zip` | Yes | As the place writes them |
| `category` | Yes | `free_or_low_cost_clinic` or `donation_dropoff` |
| `lat`, `lng` | Yes | Numbers without quotes. `lng` is negative almost everywhere in the U.S. |
| `phone` | Phone or website | Like `630-555-0100` |
| `website` | Phone or website | Must start with `https://` |
| `hours` | Yes | Plain words |
| `services` | Yes | A list. Use the same wording each time, because these become filters |
| `who_qualifies` | If known | Plain words |
| `cost_info` | If known | Plain words. The Cost filter looks for the words "free" and "sliding" here |
| `languages` | If known | A list. These become filters |
| `appointment_required`, `walk_ins` | If known | `yes`, `no`, or `varies` |
| `accepts` | Donation sites | A list of what the site takes |
| `notes` | Optional | Plain words |
| `source_url` | Yes | The official page you used |
| `last_verified` | Yes | The date you checked, as year-month-day |
| `verified_by` | Yes | `phone`, `email`, or `website` |

| `new_patients` | If known | `yes`, `no`, or `waitlist` |
| `wait_days` | If known | Days until a new patient can be seen, as a number: `0` for the same day, `14` for two weeks |
| `lowest_cost` | If known | The lowest price of a first visit without insurance, in dollars, as a number: `20` |

If you do not know something, leave the field out. The page skips it. Do not guess.

### Add what a clinic on the government list told you

If the place is already on the map, do not add it again. Use its official ID, which is in the last column of the call sheet, and write only what you found out. The site joins it to the place that is already there and shows the date you called. **These answers are made up:**

```json
[
  {
    "id": "IL-H80-000000",
    "new_patients": "yes",
    "wait_days": 14,
    "lowest_cost": 20,
    "hours": "Monday to Friday, 8 am to 5 pm",
    "languages": ["English", "Spanish"],
    "last_verified": "2026-01-31",
    "verified_by": "phone"
  }
]
```

Only `id`, `last_verified`, and `verified_by` are needed. If something on the government list is wrong, add the right `phone`, or the right `address` with its `lat` and `lng`, and yours is shown instead. If they say the place has closed for good, add `"closed": true`.

After 90 days the new patient, wait, and cost answers leave the list, and the place says it may be out of date. When you add your first one, change "None yet" on the About page.

### Get the latitude and longitude

1. Go to the free [Census Geocoder](https://geocoding.geo.census.gov/geocoder/) and choose to find an address.
2. Type the full address. In the result, **X is the longitude** (`lng`) and **Y is the latitude** (`lat`).
3. The Census result is an estimate along the street. Look at the pin on your map with `?place=your-id` in the address. If it is on the wrong building, find the building on [OpenStreetMap](https://www.openstreetmap.org), right-click it, choose "Show address", and use the numbers shown there.

### Add a new kind of place

Open `js/categories.js`, copy one block, and change the values. The buttons, filters, markers, and data checker all update by themselves.

## Verify a place

Do these steps for every place, every time:

- [ ] Find the place's official website or another official page.
- [ ] Call or email the place. Say who you are and what the site is for.
- [ ] Confirm the address, phone number, and hours.
- [ ] Confirm the services, the cost, and who can go.
- [ ] Ask about languages, appointments, and walk-ins.
- [ ] For donation sites, ask exactly what they take and what they do not take.
- [ ] Ask if they are happy to be listed.
- [ ] Update `last_verified` and `verified_by` in `data/places.json`.
- [ ] Add a row to `data/verification-log.csv`.

### Use the verification log

`data/verification-log.csv` opens in Excel or Google Sheets. Add one row for each check, and never delete old rows. They are your proof of work.

| Column | What to write |
| --- | --- |
| `place_id` | The same `id` as in `places.json` |
| `name` | Name of the place |
| `date_checked` | Year-month-day |
| `method` | `phone`, `email`, or `website` |
| `person_spoken_to_or_source` | A role, such as "front desk", or the web page |
| `what_was_confirmed` | For example, "hours, cost, walk-ins" |
| `notes` | Anything else |

The log is public if your repository is public. Write a person's role, not their full name, unless they agreed.

### Check again every 90 days

**Every listing must be checked again at least every 90 days.** After that, the site shows an amber note that tells people to call first. Set a repeating calendar reminder.

The sample data has fixed dates, so its "Verified" notes will turn amber in time too. That is expected.

## Check your data for mistakes

You need [Node.js](https://nodejs.org). Run this every time you change `places.json`:

```
node scripts/validate-data.js
```

To check another file:

```
node scripts/validate-data.js data/sample-places.json
```

It looks for missing fields, pins far from their ZIP code, badly written phone numbers and dates, unknown categories, repeated ids, and links that do not start with `https`. It cannot tell if a fact is true. Only you can do that.

## Put it online for free

### GitHub Pages

1. Create a repository on GitHub and push this folder to it.
2. In the repository, open **Settings**, then **Pages**.
3. Under **Build and deployment**, set the source to **Deploy from a branch**.
4. Choose the `main` branch and the `/ (root)` folder, then save.
5. The Pages screen shows your link once the site is ready.

### Use your own domain with GitHub Pages

Do these in order. The full guide is [on GitHub](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).

1. In your GitHub account settings, open **Pages** and verify the domain.
2. In the repository, open **Settings**, then **Pages**, and type the domain under **Custom domain**.
3. Where you bought the domain, remove any records it came with. Add four A records for the bare domain: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, and `185.199.111.153`. Add a CNAME record for `www` that points to `YOURNAME.github.io`.
4. Wait up to a day, then turn on **Enforce HTTPS**. "Near me" does not work without it.

### Netlify

1. Sign in to [Netlify](https://www.netlify.com) and add a new site from your GitHub repository.
2. Leave the build command empty, and set the publish folder to `.` (this folder).
3. Deploy, then change the site name to get a clean link.

## Count visits with GoatCounter

[GoatCounter](https://www.goatcounter.com) counts visits without cookies.

1. Create an account and choose a code.
2. In each of the five pages, find the GoatCounter comment near the top.
3. Replace `YOURCODE`, then delete the `<!--` line and the `-->` line, and the words between them that are not scripts.
4. Keep the short first script. It stops GoatCounter from recording what people type in the search box.
5. In the Privacy section of `about.html`, add: "We count page visits with GoatCounter, which does not use cookies."

## Tests to run by hand

- Scroll the start page from top to bottom on a phone, then search from it.
- Open `/map.html?sample=1` on a phone. Tap "Show map", drag the panel, tap a pin, and use the filters.
- Use only the Tab, Enter, and Escape keys on a computer.
- Press Directions, type an address, and check the route. Then press "Whole country" and open a place in another state.
- Open the site without `?sample=1` and check that no sample places appear.
- Search for a city, a ZIP code, and a state.
- Open the first visit guide and print it, or save it as a PDF.
- Try each language, and both Day and Night.

## Files

```
index.html                  Start page
map.html                    Map page
first-visit.html            Guide to a first visit: what to ask, what to bring, what it costs
states.html                 List of every state
about.html                  About page
css/styles.css              All styles. Colors and sizes are at the top. The look is a phone book in light blue and black
css/start.css, js/start.js  The start page and its scrolling scene
images/                     Photos for the start page
js/app.js                   Settings
js/categories.js            Kinds of places
js/main.js                  Runs the map page
js/data.js                  Loads and tidies the list
js/filters.js, js/url.js    Search, filters, and shareable links
js/map.js, js/pins.js       Map, pins, and the numbered circles
js/trip.js                  Directions
js/dots.js                  The map of lights on the start page
js/ui.js, js/sheet.js       The list, details, and the phone panel
js/near.js                  Near me
js/where.js, js/national.js City, state, and ZIP code search, and the official list
js/states.js                Fills in the list of states
js/boot.js, js/settings.js  Language menu and the sun and moon button
js/i18n.js                  Shows the translated words
data/places.json            Places you checked yourself
data/us/                    The official list, cities, and ZIP codes. Made by a script, so do not edit
data/lang/                  Translations
data/sample-places.json     Three fake places for testing
data/verification-log.csv   Record of every check
scripts/validate-data.js    Checks places.json for mistakes
scripts/check-translations.mjs    Finds missing translations
scripts/update-national-data.mjs  Gets a new copy of the official list
```

## Roadmap

- Blood drives, with dates
- Free health events, such as screenings and vaccine clinics
- An About page in every language
- More free clinics that are not on the official list

## Credits

Health center data from the U.S. Health Resources and Services Administration. City and ZIP code data from the U.S. Census Bureau. Neither agency runs or endorses this site.

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Built with [Leaflet](https://leafletjs.com). Routes by [OSRM](https://project-osrm.org/) from [FOSSGIS](https://routing.openstreetmap.de/about.html). The lettering is [Libre Franklin](https://github.com/impallari/Libre-Franklin), under the SIL Open Font License.

Photos from [Pexels](https://www.pexels.com/license/), cropped, the first three tinted blue: [road](https://www.pexels.com/photo/39300553/) by @ofabricio25, [neighborhood](https://www.pexels.com/photo/40146246/) by @tomfisk, [phone](https://www.pexels.com/photo/8717390/) by @cottonbro, [stethoscope](https://www.pexels.com/photo/12512669/) by @etatics-inc.

OpenStreetMap's map images are free but run on donations. If the site ever gets very busy, read their [tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
