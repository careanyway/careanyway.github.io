// Sorts thousands of places into pins and circles, so the map stays readable from one street to the whole country.
// Nothing here touches the page. js/map.js draws the result.

/** A spot on the flat web map, where the world is a square from 0 to 1. */
export function flat(lat, lng) {
  const y = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return [(lng + 180) / 360, 0.5 - Math.log((1 + y) / (1 - y)) / (4 * Math.PI)];
}

/**
 * Puts points that would overlap into one group. `xs` and `ys` come from flat(), `size` is the width of the
 * world in pixels, and `radius` is how close two points may be before they share a circle.
 * Earlier points go first, so the closest places in the list lead their groups.
 * Returns [{ x, y, members }], where members are positions in `xs`.
 */
export function groupPoints(xs, ys, size, radius) {
  let groups = gather(xs, ys, size, radius);
  for (let before = 0; before !== groups.length; ) { // a circle that takes in a neighbor can grow into the next one
    before = groups.length;
    groups = untangle(groups, size);
  }
  return groups;
}

/** How wide a circle for `n` places is, in pixels. One place is a pin. */
export const circleSize = (n) => (n === 1 ? 32 : n < 10 ? 36 : n < 100 ? 42 : n < 1000 ? 50 : 60);

/** Would these two cover each other? A pin stands on its point, so its body is above it. `k` is the bigger group. */
function touching(k, g, size) {
  const across = Math.abs(k.x - g.x) * size;
  const down = (k.y - g.y) * size; // below zero when the circle is higher up
  if (g.members.length > 1 || k.members.length === 1) {
    return Math.hypot(across, down) < (circleSize(k.members.length) + circleSize(g.members.length)) / 2 + 2;
  }
  return Math.hypot(across, down - Math.max(-24, Math.min(-4, down))) < circleSize(k.members.length) / 2 + 18;
}

/** Joins whatever would still touch, biggest first, so nothing on the map is ever covered. */
function untangle(groups, size) {
  const apart = 74 / size;
  const cells = new Map();
  const kept = [];
  for (const g of groups.sort((a, b) => b.members.length - a.members.length || a.members[0] - b.members[0])) {
    const [cx, cy] = [Math.floor(g.x / apart), Math.floor(g.y / apart)];
    let home = null;
    for (let i = 0; i < 9 && !home; i++) {
      home = cells.get((cx + (i % 3) - 1) * 0x1000000 + cy + Math.floor(i / 3) - 1)?.find((k) => touching(k, g, size));
    }
    if (home) {
      home.members.push(...g.members);
      continue;
    }
    kept.push(g);
    const key = cx * 0x1000000 + cy;
    if (cells.has(key)) cells.get(key).push(g);
    else cells.set(key, [g]);
  }
  return kept;
}

function gather(xs, ys, size, radius) {
  const n = xs.length;
  const reach = radius / size;
  const cells = new Map();
  const cellOf = (i) => Math.floor(xs[i] / reach) * 0x1000000 + Math.floor(ys[i] / reach);
  for (let i = 0; i < n; i++) {
    const key = cellOf(i);
    const cell = cells.get(key);
    if (cell) cell.push(i);
    else cells.set(key, [i]);
  }

  const taken = new Uint8Array(n);
  const groups = [];
  for (let i = 0; i < n; i++) {
    if (taken[i]) continue;
    const members = [];
    let [sumX, sumY] = [0, 0];
    const middle = cellOf(i);
    for (let across = -1; across <= 1; across++) {
      for (let down = -1; down <= 1; down++) {
        for (const j of cells.get(middle + across * 0x1000000 + down) || []) {
          if (taken[j] || (xs[j] - xs[i]) ** 2 + (ys[j] - ys[i]) ** 2 > reach * reach) continue;
          taken[j] = 1;
          members.push(j);
          sumX += xs[j];
          sumY += ys[j];
        }
      }
    }
    groups.push({ x: sumX / members.length, y: sumY / members.length, members });
  }
  return groups;
}
