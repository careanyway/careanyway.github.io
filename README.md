# Naperville Health Access Map

A free website that helps people find free and low-cost health resources in Naperville and DuPage County, Illinois.

It is plain HTML, CSS, and JavaScript. There is nothing to build, no server, no accounts, and no API keys.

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

To see the site with fake sample data, add `?sample=1` to the address: `http://localhost:8000/?sample=1`. A red banner shows that nothing on the page is real.

## Set up your details

Open `js/app.js`. All settings are at the top:

| Setting | What it does |
| --- | --- |
| `siteName` | Name shown at the top of each page |
| `authorName` | Your name on the About page. If blank, it says "a high school student" |
| `contactEmail` | Used by "Report a mistake" and shown on the About page |
| `suggestFormUrl` | Used by "Suggest a place". A Google Form link works |
| `mapCenter`, `mapZoom` | Where the map starts |
| `staleAfterDays` | Days until a listing shows "May be out of date" |

This information is public once the site is online. Use an email address made for this project, not your personal one.

The page titles, the descriptions for search engines, and the GoatCounter code are in `index.html` and `about.html`.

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
| `lat`, `lng` | Yes | Numbers without quotes. `lng` is negative here |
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

If you do not know something, leave the field out. The page skips it. Do not guess.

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

It looks for missing fields, places outside the DuPage County area, badly written phone numbers and dates, unknown categories, repeated ids, and links that do not start with `https`. It cannot tell if a fact is true. Only you can do that.

## Put it online for free

### GitHub Pages

1. Create a repository on GitHub and push this folder to it.
2. In the repository, open **Settings**, then **Pages**.
3. Under **Build and deployment**, set the source to **Deploy from a branch**.
4. Choose the `main` branch and the `/ (root)` folder, then save.
5. The Pages screen shows your link once the site is ready.

### Netlify

1. Sign in to [Netlify](https://www.netlify.com) and add a new site from your GitHub repository.
2. Leave the build command empty, and set the publish folder to `.` (this folder).
3. Deploy, then change the site name to get a clean link.

## Count visits with GoatCounter

[GoatCounter](https://www.goatcounter.com) counts visits without cookies.

1. Create an account and choose a code.
2. In both `index.html` and `about.html`, find the GoatCounter comment near the top.
3. Replace `YOURCODE`, then delete the `<!--` line and the `-->` line, and the words between them that are not scripts.
4. Keep the short first script. It stops GoatCounter from recording what people type in the search box.
5. In the Privacy section of `about.html`, add: "We count page visits with GoatCounter, which does not use cookies."

## Tests to run by hand

- Open `/?sample=1` on a phone. Drag the panel, tap a pin, and use the filters.
- Use only the Tab, Enter, and Escape keys on a computer.
- Open the site without `?sample=1` and check that no sample places appear.

## Files

```
index.html                  Map page
about.html                  About page
css/styles.css              All styles. Colors and sizes are at the top
js/app.js                   Settings
js/categories.js            Kinds of places
js/main.js                  Runs the map page
js/data.js                  Loads and tidies the list
js/filters.js, js/url.js    Search, filters, and shareable links
js/map.js                   Map and pins
js/ui.js, js/sheet.js       Cards, details, and the phone panel
js/near.js                  Near me
data/places.json            Your real places
data/sample-places.json     Three fake places for testing
data/verification-log.csv   Record of every check
scripts/validate-data.js    Data checker
```

## Roadmap

- Blood drives, with dates
- Free health events, such as screenings and vaccine clinics
- A Spanish version

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Built with [Leaflet](https://leafletjs.com) and [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster).

OpenStreetMap's map images are free but run on donations. If the site ever gets very busy, read their [tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
