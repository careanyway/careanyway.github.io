# Launch checklist

Work from top to bottom. Tick a box by changing `[ ]` to `[x]`.

## Before you start

- [ ] Open `js/app.js` and fill in `authorName`, `contactEmail`, and `suggestFormUrl`.
- [x] Choose a name that fits the whole country: Open Clinic Map.
- [ ] Search the web and the U.S. trademark database for "Open Clinic Map" once more before you print or buy anything with the name.
- [ ] Decide with a parent or guardian if your photo and name should be public. Both are easy to leave out (see "Your photo" in the README).
- [ ] Open `about.html` and make sure every sentence is true for you.
- [ ] Run `node scripts/update-national-data.mjs` so the official list is fresh on launch day.
- [ ] Pick 10 places from the official list in different states and call them. Are the phone numbers right?
- [ ] Read `first-visit.html` against its sources. Is the income table still for this year? Has anything changed about immigration status?
- [ ] Ask a fluent speaker to check each file in `data/lang/`. Take out any language nobody can check.

## 1. Collect and verify 20 to 30 real places

- [ ] Find an official source for each place.
- [ ] Call or email each place to confirm its details.
- [ ] Log every check in `data/verification-log.csv`.
- [ ] Add each place to `data/places.json`.
- [ ] Run `node scripts/validate-data.js` and fix every error.
- [ ] Try directions to three places you know. Do the routes make sense?
- [ ] In `about.html`, change "for now every place comes from the official list".

## 2. Test with 5 real people on their phones

- [ ] Include at least one older adult.
- [ ] Give them a task, such as "Find a free clinic that takes walk-ins." Watch, and do not help.
- [ ] Write down what confused them.
- [ ] Fix it, then test again with at least one person.

## 3. Get an expert review

- [ ] Ask one clinic, nonprofit, or hospital volunteer coordinator to review the listings.
- [ ] Ask them to read the first visit guide too, and tell you what is wrong or missing.
- [ ] Ask for a short quote or email of feedback, and for permission before you publish any quote.

## 4. Put it online

- [ ] Deploy for free on GitHub Pages or Netlify, with a short, clean link.
- [ ] Open the link on a phone and check the start page, the map, search, Near me, directions, and the About page. Do it on a tablet too.

## 5. Count visits

- [ ] Turn on GoatCounter (see the README) and update the Privacy section of `about.html`.

## 6. Tell people

- [ ] Email every place you listed, and ask them to link to the site.
- [ ] Email school counselors, libraries, and community groups, and ask them to link to it too.

## 7. Track your results

Write these down once a month.

- [ ] Visits
- [ ] Places listed
- [ ] Corrections received, and how fast you fixed them
- [ ] Feedback, in people's own words

## 8. Keep it fresh

- [ ] Check every listing again at least every 90 days.
- [ ] Update `last_verified` and `verified_by`, and add a row to the log each time.
- [ ] Set a calendar reminder now.
- [ ] Update the official list once a month.
- [ ] Update the income table in `first-visit.html` every January.

## 9. Write a one-page case study

Useful for college application activity descriptions. Use only numbers you can prove.

- [ ] The problem
- [ ] How the data was verified
- [ ] The results
- [ ] What you learned
