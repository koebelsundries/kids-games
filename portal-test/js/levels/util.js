// Helpers for writing levels as data.
// A level's `boxes` are [x0,y0,z0,x1,y1,z1,L] (L=1: light, portalable panel; omitted: dark metal).

function sub(rects, p) { // remove rect p from every rect in the list
  const out = [];
  for (const r of rects) {
    if (p[0] >= r[2] || p[2] <= r[0] || p[1] >= r[3] || p[3] <= r[1]) { out.push(r); continue; }
    if (r[0] < p[0]) out.push([r[0], r[1], p[0], r[3]]);
    if (p[2] < r[2]) out.push([p[2], r[1], r[2], r[3]]);
    const a0 = Math.max(r[0], p[0]), a1 = Math.min(r[2], p[2]);
    if (r[1] < p[1]) out.push([a0, r[1], a1, p[1]]);
    if (p[3] < r[3]) out.push([a0, p[3], a1, r[3]]);
  }
  return out;
}
// Push a slab made of dark metal with white (portalable) panels cut into it.
//  axis 'y': rect = [x0,z0,x1,z1], thickness lo..hi along y   (floors, ceilings)
//  axis 'x': rect = [z0,y0,z1,y1], thickness lo..hi along x   (walls facing east/west)
//  axis 'z': rect = [x0,y0,x1,y1], thickness lo..hi along z   (walls facing north/south)
// panels use the same 2D coordinates as rect.
export function slab(out, axis, rect, lo, hi, panels = []) {
  let dark = [rect];
  const lights = [];
  for (const p of panels) {
    const q = [Math.max(p[0], rect[0]), Math.max(p[1], rect[1]), Math.min(p[2], rect[2]), Math.min(p[3], rect[3])];
    if (q[0] >= q[2] || q[1] >= q[3]) continue;
    dark = sub(dark, q); lights.push(q);
  }
  const put = (r, L) => {
    if (axis === 'y') out.push([r[0], lo, r[1], r[2], hi, r[3], L]);
    else if (axis === 'x') out.push([lo, r[1], r[0], hi, r[3], r[2], L]);
    else out.push([r[0], r[1], lo, r[2], r[3], hi, L]);
  };
  dark.forEach(r => put(r, 0));
  lights.forEach(r => put(r, 1));
}
