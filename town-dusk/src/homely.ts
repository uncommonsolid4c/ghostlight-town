import * as THREE from 'three';
import type { Kit } from './kit';
import { PAL } from './kit';
import type { Home } from './town';
import { DECK, NEIGHBOURS, PICKETS, PLOT_BLOCKS, TRUNKS, groundHeight } from './layout';
import type { LampPool } from './lights';

type V3 = [number, number, number];
export interface Sign { at: V3; rot: number; title: string; text: string; w?: number; h?: number }
const PETALS = [0xf08aa0, 0xf6e3c8, 0x8fa8f0, 0xf4a26a, 0xe8c4f0];

/** A clipped, leafy shrub (or, scaled up, the crown of a round tree). */
export function bush(k: Kit, pos: V3, s: number, color = 0x6f9a45, flat = 0.85) {
  const g = new THREE.IcosahedronGeometry(1, s > 0.9 ? 5 : s > 0.3 ? 4 : s > 0.2 ? 2 : 1), p = g.attributes.position, nr = g.attributes.normal, uv = g.attributes.uv, v = new THREE.Vector3(), o = k.rand() * 20;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const lump = 1 + 0.09 * Math.sin(v.x * 5 + o) * Math.sin(v.y * 6 + o) + 0.07 * Math.sin(v.z * 7 + o * 2) + (s > 0.3 ? 0.035 * Math.sin(v.x * 17 + o) * Math.sin(v.y * 15) * Math.sin(v.z * 16 + o) : 0);
    uv.setXY(i, (v.x + v.z * 0.6) * s * 1.3, (v.y + v.z * 0.4) * s * 1.3);
    p.setXYZ(i, v.x * s * lump, v.y * s * lump * flat, v.z * s * lump);
  }
  // round normals, so it reads as foliage rather than cut stone
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.y /= flat; const q = v.length() / s - 1; v.normalize(); nr.setXYZ(i, v.x + 0.5 * Math.sin(v.y * 9 + o) * q * 4, v.y + 0.15, v.z + 0.5 * Math.sin(v.x * 9 + o) * q * 4); }
  g.normalizeNormals();
  k.add('leaf', g, color, pos, [0, 0, 0], 0.15);
}

/** Leaves with blossoms over them, filling a w by d patch. */
export function flowers(k: Kit, at: V3, w: number, d: number, n: number, size = 0.05) {
  const r = k.rand;
  for (let i = 0; i < Math.ceil(n / 3); i++) bush(k, [at[0] + (r() - 0.5) * w, at[1], at[2] + (r() - 0.5) * d], size * (1.5 + r()), 0x639548);
  for (let i = 0; i < n; i++) {
    const x = at[0] + (r() - 0.5) * w, z = at[2] + (r() - 0.5) * d, y = at[1] + size * (1.6 + r() * 1.9), color = PETALS[Math.floor(r() * PETALS.length)], tilt: V3 = [r() * 0.9, r() * 6, (r() - 0.5) * 0.9];
    k.within([x, y, z], tilt, () => {
      for (let q = 0; q < 5; q++) k.add('paint', new THREE.SphereGeometry(size * 0.5, 6, 4).scale(1, 0.35, 0.8), color, [Math.cos(q * 1.257) * size * 0.5, 0, Math.sin(q * 1.257) * size * 0.5], [0, -q * 1.257, 0], 0.08);
      k.add('paint', new THREE.SphereGeometry(size * 0.28, 6, 4), 0xffd070, [0, size * 0.12, 0]);
    });
  }
}
export function flowerBox(k: Kit, at: V3, w: number) {
  k.box('wood', [w, 0.2, 0.24], at, PAL.cedar, { hew: 0.012 });
  flowers(k, [at[0], at[1] + 0.12, at[2]], w - 0.12, 0.14, Math.round(w * 20), 0.055);
}
export function barrel(k: Kit, at: V3, s = 1, planted = false) {
  k.within(at, [0, k.rand() * 6, 0], () => {
    const R = (y: number) => (0.27 + 0.065 * Math.sin((y / 0.82) * Math.PI)) * s;
    for (let i = 0; i < 14; i++) { // staves
      const a = i / 14 * Math.PI * 2;
      k.within([0, 0, 0], [0, a, 0], () => k.box('wood', [0.147 * s, 0.82 * s, 0.05 * s], [0, 0.41 * s, 0.3 * s], PAL.cedar, {
        hew: 0.003, vary: 0.2, bevel: 0.01, deform: (v) => { const q = R(v.y / s + 0.41); v.x *= q / (0.31 * s); v.z += q - 0.3 * s; },
      }));
    }
    for (const y of [0.1, 0.27, 0.56, 0.72]) k.add('iron', new THREE.TorusGeometry(R(y) + 0.026 * s, 0.014 * s, 6, 28).rotateX(Math.PI / 2).scale(1, 2, 1), 0x4a4644, [0, y * s, 0]);
    k.add('wood', new THREE.CylinderGeometry(0.27 * s, 0.27 * s, 0.04, 14), PAL.cedarDark, [0, 0.76 * s, 0]);
    if (planted) flowers(k, [0, 0.8 * s, 0], 0.4 * s, 0.4 * s, 12, 0.055);
  });
}
function pot(k: Kit, at: V3) {
  k.lathe('paint', [[0, 0], [0.12, 0], [0.17, 0.26], [0.19, 0.26], [0.19, 0.31], [0.15, 0.31]], at, 0xb0623c, 18);
  flowers(k, [at[0], at[1] + 0.32, at[2]], 0.26, 0.26, 9, 0.055);
}

/** A cable of warm bulbs sagging between two points. */
export function stringLights(k: Kit, a: V3, b: V3, sag: number, spacing = 0.55) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(3, Math.round(len / spacing));
  const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < n; i++) {
    k.beam(at(i / n), at((i + 1) / n), 0.014, 0.014, 0x3a2c20, { mat: 'iron', hew: 0 });
    const p = at((i + 0.5) / n);
    k.add('iron', new THREE.CylinderGeometry(0.018, 0.018, 0.05, 6), 0x3a2c20, [p[0], p[1] - 0.03, p[2]]);
    k.add('glow', new THREE.SphereGeometry(0.046, 10, 8).scale(1, 1.25, 1), 0xffc25e, [p[0], p[1] - 0.095, p[2]], [0, 0, 0], 0.1, 3);
  }
}

/** Shingles on both slopes of a gable whose ridge runs along z. */
export function gableRoof(k: Kit, W: number, L: number, H: number, RISE: number, z: number, color: number, rows = 6, cols = 7) {
  const ang = Math.atan2(RISE, W / 2), SL = Math.hypot(RISE, W / 2) + 0.5, r = k.rand;
  for (const s of [0, 1]) k.within([0, H + RISE + 0.06, z], [0, Math.PI / 2 + s * Math.PI, 0], () => k.within([0, 0, 0], [ang, 0, 0], () => {
    k.box('wood', [L - 0.1, 0.08, SL], [0, 0, SL / 2], 0x4a3324);
    for (let j = 0; j < rows; j++) for (let q = 0; q < cols; q++) k.box('wood', [L / cols - 0.012, 0.1, SL / rows * 1.35], [(q - (cols - 1) / 2) * L / cols, 0.1 + r() * 0.02, (j + 0.5) * SL / rows], color, { rot: [0.08, 0, (r() - 0.5) * 0.05], hew: 0.025, vary: 0.2 });
  }));
}
/** A lit window with a timber frame, on a wall facing +z. */
export function pane(k: Kit, x: number, y: number, w: number, h: number, F: number, trim: number, box: boolean) {
  k.box('glow', [w, h, 0.04], [x, y, F + 0.03], 0xffa93e, { hew: 0, vary: 0.12 });
  for (const s of [-1, 1]) { k.box('wood', [0.1, h + 0.16, 0.14], [x + s * w / 2, y, F + 0.06], trim); k.box('wood', [w + 0.16, 0.1, 0.14], [x, y + s * h / 2, F + 0.06], trim); }
  k.box('wood', [0.045, h, 0.08], [x, y, F + 0.05], trim); k.box('wood', [w, 0.045, 0.08], [x, y, F + 0.05], trim);
  if (box) flowerBox(k, [x, y - h / 2 - 0.16, F + 0.17], w + 0.15);
}

/** A home in its owner's own colours, in one of the town's three cottage shapes. Returns its signpost. */
export function dwelling(k: Kit, lamps: LampPool, [x, z, rot]: [number, number, number], home: Home) {
  const { W, D, H, RISE } = { gable: { W: 4.6, D: 3.8, H: 2.7, RISE: 2.5 }, cabin: { W: 5.3, D: 3.9, H: 2.35, RISE: 1.65 }, tower: { W: 3.5, D: 3.5, H: 4.7, RISE: 2.5 } }[home.kind];
  const hex = (c: string) => new THREE.Color(c).getHex(), wall = hex(home.wall), roof = hex(home.roof), trim = hex(home.trim), y = groundHeight(x, z) - 0.1;
  k.within([x, y, z], [0, rot, 0], () => {
    k.box('stone', [W + 0.16, 0.5, D + 0.16], [0, 0.2, 0], 0x8b8792, { hew: 0.03 });
    k.box('plaster', [W, H, D], [0, H / 2, 0], wall, { hew: 0.03, vary: 0.02 });
    if (home.kind === 'cabin') for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { // log courses
      const ly = 0.5 + i * (H - 0.45) / 9;
      k.box('wood', [W + 0.2, 0.19, 0.13], [0, ly, s * D / 2], wall, { hew: 0.02, bevel: 0.05 }); k.box('wood', [0.13, 0.19, D + 0.2], [s * W / 2, ly + 0.09, 0], wall, { hew: 0.02, bevel: 0.05 });
    }
    const g = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(0, RISE)]), { depth: D, bevelEnabled: false }).translate(0, H - 0.02, -D / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
    k.add('plaster', g, wall, [0, 0, 0], [0, 0, 0], 0.02);
    const porch = home.kind === 'cabin' ? 1.1 : 0, F = D / 2 + (porch ? 0.06 : 0), front = D / 2 + porch;
    gableRoof(k, W, D + 0.8 + porch, H, RISE, porch / 2, roof);
    for (const s of [-1, 1]) k.box('wood', [0.17, H, 0.17], [s * (W / 2 - 0.02), H / 2, D / 2], trim);
    k.box('wood', [W + 0.15, 0.17, 0.16], [0, H, F + 0.03], trim);
    if (home.kind === 'tower') k.box('wood', [W + 0.15, 0.15, 0.15], [0, 2.45, F + 0.03], trim);
    if (porch) { for (const s of [-1, 1]) k.box('wood', [0.16, H + 0.1, 0.16], [s * (W / 2 - 0.1), H / 2, front], trim, { hew: 0.02 }); k.box('wood', [W, 0.15, porch + 0.2], [0, 0.12, D / 2 + porch / 2], PAL.cedar, { hew: 0.02 }); k.beam([-W / 2, H - 0.02, front], [W / 2, H - 0.02, front], 0.14, 0.17, trim); }
    const win = (wx: number, wy: number, w: number, h: number) => pane(k, wx, wy, w, h, F, trim, true);
    if (home.kind === 'tower') { win(-1.05, 1.5, 0.62, 0.8); win(1.05, 1.5, 0.62, 0.8); win(-0.75, 3.6, 0.7, 0.95); win(0.75, 3.6, 0.7, 0.95); win(0, H + 0.9, 0.55, 0.65); }
    else { const wx = W * 0.315; win(-wx, 1.5, 0.75, 0.85); win(wx, 1.5, 0.75, 0.85); if (home.kind === 'gable') win(0, H + 0.95, 0.7, 0.8); else win(0, H + 0.62, 0.6, 0.5); }
    for (const s of [-1, 1]) k.within([0, 0, 0], [0, s * Math.PI / 2, 0], () => { pane(k, 0, 1.5, 0.8, 0.85, W / 2 + (porch ? 0.06 : 0), trim, false); if (home.kind === 'tower') pane(k, 0, 3.6, 0.7, 0.95, W / 2, trim, false); });
    k.box('wood', [0.95, 1.9, 0.12], [0, 0.98, F + 0.05], new THREE.Color(trim).lerp(new THREE.Color(0x8a5a34), 0.6).getHex(), { hew: 0.01 });
    lamps.add(k.lantern([0.66, 1.75, F + 0.16], 0.9), 3.6, 6);
    k.box('stone', [0.7, 2.4, 0.7], [-W * 0.26, H + RISE - 0.3, -0.7], 0x8b8792, { hew: 0.05, bevel: 0.05 });
    bush(k, [-W / 2 - 0.1, 0.3, front + 0.35], 0.42); bush(k, [W / 2 + 0.05, 0.28, front + 0.3], 0.36, 0x98a84a);
    flowers(k, [W * 0.28, 0.12, front + 0.6], 1.1, 0.3, 14, 0.06);
  });
  return signpost(k, [x, z, rot], [-1.45, D / 2 + 2.15], home.handle, home.sign);
}

function signpost(k: Kit, [x, z, rot]: [number, number, number], [lx, lz]: [number, number], title: string, text: string): Sign {
  const at = (px: number, pz: number): [number, number] => [x + Math.cos(rot) * px + Math.sin(rot) * pz, z - Math.sin(rot) * px + Math.cos(rot) * pz];
  const [wx, wz] = at(lx, lz), y = groundHeight(wx, wz), [fx, fz] = at(lx, lz + 0.1);
  k.within([wx, y, wz], [0, rot, 0], () => { k.box('wood', [0.11, 1.45, 0.11], [0, 0.66, -0.07], PAL.cedar, { hew: 0.02 }); k.box('wood', [1.1, 0.68, 0.07], [0, 1.12, 0.03], PAL.cedarDark, { hew: 0.012 }); });
  return { at: [fx, y + 1.12, fz], rot, title, text };
}
function openPlot(k: Kit, site: [number, number, number], n: number) {
  const [x, z, rot] = site;
  k.within([x, groundHeight(x, z), z], [0, rot, 0], () => {
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) k.box('stone', [0.88, 0.16, 0.88], [(i - 2) * 0.9, 0.02, (j - 1.5) * 0.9], 0x8f8a92, { hew: 0.03, bevel: 0.04, vary: 0.14 });
    flowers(k, [-1.9, 0.05, 2.3], 1.2, 0.35, 16, 0.065); flowers(k, [2.2, 0.05, 2.2], 1, 0.35, 14, 0.065); bush(k, [-2.7, 0.3, 0.6], 0.45); bush(k, [2.8, 0.25, -0.9], 0.4, 0x98a84a);
  });
  return signpost(k, site, [0, 2.5], `Open plot ${n}`, 'Waiting for someone to call it home.');
}

function picket(k: Kit, a: [number, number], b: [number, number]) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(len / 0.2), rot = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  for (let i = 0; i <= n; i++) {
    const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n, y = groundHeight(x, z);
    k.box('plaster', [0.105, 0.78, 0.04], [x, y + 0.4, z], 0xe9e0cf, { rot: [0, rot, 0], hew: 0.008, vary: 0.07, deform: (v) => { if (v.y > 0.34) v.x *= 0.35; else if (v.y > 0.2) v.y = 0.26; } });
  }
  for (const h of [0.22, 0.52]) k.beam([a[0], groundHeight(...a) + h, a[1]], [b[0], groundHeight(...b) + h, b[1]], 0.035, 0.075, 0xddd2be, { mat: 'plaster', hew: 0.008 });
}

/** Residents' homes and gardens, and the planting round the square. */
export function buildHomeliness(k: Kit, lamps: LampPool, homes: (Home | null)[]): Sign[] {
  const signs = NEIGHBOURS.map((site, i) => { const h = homes[i]; if (h) return dwelling(k, lamps, site, h); PLOT_BLOCKS[i].solid = false; return openPlot(k, site, i + 2); });
  // flower beds hugging the bandstand, except at the steps
  for (let s = 1; s < 8; s++) k.within([0, 0, 0], [0, s * Math.PI / 4, 0], () => {
    flowers(k, [0, 0.02, DECK.radius + 0.2], 2.5, 0.42, 38, 0.07);
    for (let i = 0; i < 5; i++) k.box('stone', [0.52, 0.2, 0.2], [(i - 2) * 0.56, 0.05, DECK.radius + 0.58], 0x9a93a0, { hew: 0.03, bevel: 0.04, vary: 0.2 });
  });
  PICKETS.forEach(([a, b], i) => {
    picket(k, a, b); const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, q = 0.955;
    flowers(k, [mx * q, groundHeight(mx * q, mz * q), mz * q], 1.7, 0.9, 26, 0.07); bush(k, [a[0] * 1.04, groundHeight(a[0], a[1]) + 0.3, a[1] * 1.04], 0.6, i % 2 ? 0x6f9a45 : 0x98a84a); bush(k, [b[0] * 1.05, groundHeight(b[0], b[1]) + 0.25, b[1] * 1.05], 0.5);
    roundTree(k, mx * 1.13, mz * 1.13, 3.7 + k.rand() * 1.1);
  });
  // four planted beds between the square and the ring lane
  for (const a of [0.86, 2.36, 3.93, 5.5]) { const x = Math.sin(a) * 11.6, z = Math.cos(a) * 11.6, y = groundHeight(x, z); if (Math.abs(a - 0.86) < 0.1 || Math.abs(a - 5.5) < 0.1) continue; roundTree(k, x, z, 4.3); for (let i = 0; i < 9; i++) { const q = i / 9 * 6.283; k.box('stone', [0.75, 0.24, 0.24], [x + Math.sin(q) * 1.15, y + 0.05, z + Math.cos(q) * 1.15], 0x9a93a0, { rot: [0, q, 0], hew: 0.03, bevel: 0.05, vary: 0.2 }); } flowers(k, [x, y, z], 1.7, 1.7, 44, 0.07); bench(k, x * 0.84, z * 0.84, Math.atan2(-x, -z)); }
  return signs;
}
function roundTree(k: Kit, x: number, z: number, h: number) {
  const y = groundHeight(x, z); TRUNKS.push([x, z, h]);
  k.beam([x, y - 0.1, z], [x + 0.1, y + h * 0.62, z], 0.24, 0.24, 0x6b4a33, { hew: 0.05 });
  bush(k, [x + 0.1, y + h * 0.8, z], h * 0.32, 0x8aa84e, 0.95); bush(k, [x - h * 0.17, y + h * 0.66, z + 0.3], h * 0.2, 0x7c9c48); bush(k, [x + h * 0.2, y + h * 0.68, z - 0.1], h * 0.21, 0x9cb056);
}
export function bench(k: Kit, x: number, z: number, rot: number) {
  k.within([x, groundHeight(x, z), z], [0, rot, 0], () => { for (const q of [-0.11, 0.11]) k.box('wood', [1.6, 0.07, 0.2], [0, 0.46, q], PAL.cedar); for (const y of [0.68, 0.88]) k.box('wood', [1.6, 0.15, 0.05], [0, y, -0.25], PAL.cedar, { rot: [-0.1, 0, 0] }); for (const e of [-0.6, 0.6]) { k.box('wood', [0.12, 0.45, 0.36], [e, 0.21, 0], PAL.cedarDark); k.box('wood', [0.1, 0.95, 0.09], [e, 0.48, -0.31], PAL.cedarDark); } });
}

/** Barrels and pots by Milo's door, in cottage coordinates. */
export function buildDoorstep(k: Kit, halfDepth: number) {
  barrel(k, [2.45, 0, halfDepth + 0.5], 1.05); barrel(k, [3.15, 0, halfDepth + 0.2], 0.95, true); barrel(k, [-3.05, 0, halfDepth + 0.35], 0.85, true);
  pot(k, [0.5, 0, halfDepth + 0.45]); pot(k, [0.86, 0, halfDepth + 0.62]);
  flowers(k, [1.6, 0, halfDepth + 0.42], 0.9, 0.3, 12, 0.06);
}
