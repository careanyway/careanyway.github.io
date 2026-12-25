// "Near me". The location stays in this page's memory. It is never sent, saved, or put in the link.
import { t } from './i18n.js';

const EARTH_MILES = 3958.8;
const rad = (degrees) => (degrees * Math.PI) / 180;

/** Straight-line distance in miles between two [lat, lng] points (Haversine formula). */
export function milesBetween([lat1, lng1], [lat2, lng2]) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.min(1, Math.sqrt(a)));
}

const MESSAGES = {
  1: t('Location is turned off for this site. You can turn it on in your browser settings, or search by city or ZIP code.'),
  2: t('We could not find your location. Please try again, or search by city or ZIP code.'),
  3: t('Finding your location took too long. Please try again, or search by city or ZIP code.'),
};

/** Resolves to [lat, lng], or rejects with an Error whose message is ready to show. */
export function findMe() {
  return new Promise((resolve, reject) => {
    const fail = (code) => reject(new Error(MESSAGES[code] || MESSAGES[2]));
    if (!navigator.geolocation) return fail(2);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve([coords.latitude, coords.longitude]),
      (error) => fail(error.code),
      { timeout: 10000, maximumAge: 300000 },
    );
  });
}
