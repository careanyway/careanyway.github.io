// CATEGORIES. To add a kind of place, copy one block, change the values, and save.
// Nothing else needs to change. The data checker reads this file too.
//
//   key          the exact value used for "category" in data/places.json
//   label        shown on buttons and cards
//   short        shorter label for cards
//   color        marker color, and the mark beside its name by day (must be dark enough for a white icon)
//   colorDark    the mark by night (must be light enough for a black icon)
//   shape        marker shape: 'drop', 'square', or 'hex' (so color is never the only clue)
//   icon         drawing inside a 24 by 24 SVG, outline style
//   description  one short line about this kind of place
//   expects      extra fields this kind of place should have (optional)
export const CATEGORIES = [
  {
    key: 'health_center',
    label: 'Community health centers',
    short: 'Health center',
    color: '#111111',
    colorDark: '#8ECDFF',
    shape: 'drop',
    icon: '<path d="M12 5v14M5 12h14"/>',
    description: 'Clinics on the U.S. government’s list. What you pay depends on your income and family size.',
  },
  {
    key: 'free_or_low_cost_clinic',
    label: 'Free and low-cost clinics',
    short: 'Free or low-cost clinic',
    color: '#0B4FA8',
    colorDark: '#FFFFFF',
    shape: 'hex',
    icon: '<path d="M12 20S4 15 4 9.5a4.2 4.2 0 0 1 8-1.9 4.2 4.2 0 0 1 8 1.9C20 15 12 20 12 20z"/>',
    description: 'Medical, dental, or mental health care for free, or for less.',
  },
  {
    key: 'donation_dropoff',
    label: 'Medical supply and medication donation sites',
    short: 'Donation site',
    color: '#4338CA',
    colorDark: '#C7D2FE',
    shape: 'square',
    icon: '<path d="m4 8 8-4 8 4v8l-8 4-8-4z"/><path d="m4 8 8 4 8-4M12 12v8"/>',
    description: 'Places that take medical supplies or medication you no longer need.',
    expects: ['accepts'],
  },
];

const UNKNOWN = {
  key: 'other',
  label: 'Other',
  short: 'Other',
  color: '#4F4F4F',
  colorDark: '#D0D0CB',
  shape: 'hex',
  icon: '<circle cx="12" cy="12" r="3"/>',
  description: '',
};

export const categoryFor = (key) => CATEGORIES.find((c) => c.key === key) || UNKNOWN;
