import * as THREE from 'three';
import { Kit, PAL, type Mats } from './kit';
import { GARDEN, groundHeight } from './layout';
import type { LampPool } from './lights';
import type { Bed } from './town';
type V3 = [number, number, number];

/** The six seeds of the live town, in Milo's colours. */
export const SEEDS: Record<string, string> = { moonflower: 'Moonflower', lantern_poppy: 'Lantern Poppy', tea_mint: 'Tea Mint', starwort: 'Starwort', ghost_bell: 'Ghost Bell', silver_thyme: 'Silver Thyme' };
const SOIL = 0.24, W = 2.7, D = 1.75;

/** The communal bed itself: cedar boards, dark soil and a low lantern. */
export function buildBed(k: Kit, lamps: LampPool) {
  k.within([GARDEN.x, groundHeight(GARDEN.x, GARDEN.z), GARDEN.z], [0, GARDEN.rot, 0], () => {
    const r = k.rand; for (const s of [-1, 1]) { for (const y of [0.08, 0.24]) { k.box('wood', [W, 0.15, 0.07], [0, y, s * D / 2], PAL.cedar, { hew: 0.008, vary: 0.18 }); k.box('wood', [0.07, 0.15, D], [s * W / 2, y, 0], PAL.cedar, { hew: 0.008, vary: 0.18 }); } for (const z of [-1, 1]) k.box('wood', [0.11, 0.46, 0.11], [s * W / 2, 0.17, z * D / 2], PAL.cedarDark, { hew: 0.01 }); }
    const g = new THREE.PlaneGeometry(W - 0.05, D - 0.05, 44, 30).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, 0.02 * Math.sin(p.getX(i) * 9) * Math.sin(p.getZ(i) * 11) + (r() - 0.5) * 0.022); g.computeVertexNormals(); k.add('stone', g, 0x3b2a1d, [0, SOIL, 0], [0, 0, 0], 0);
    for (let i = 0; i < 46; i++) k.add('stone', new THREE.IcosahedronGeometry(0.01 + r() * 0.016, 1).scale(1.3, 0.55, 1), 0x3f2d20, [(r() - 0.5) * (W - 0.2), SOIL + 0.004, (r() - 0.5) * (D - 0.2)], [r() * 0.5, r() * 6, 0], 0.2);
    k.box('wood', [0.07, 0.95, 0.07], [-W / 2, 0.6, -D / 2], PAL.cedarDark, { hew: 0.006 }); k.beam([-W / 2, 1.04, -D / 2], [-W / 2 + 0.34, 1.04, -D / 2 + 0.1], 0.045, 0.05, PAL.cedarDark); k.beam([-W / 2 + 0.3, 0.98, -D / 2 + 0.09], [-W / 2 + 0.3, 1.04, -D / 2 + 0.09], 0.01, 0.01, 0x2a2624, { mat: 'iron', hew: 0 });
    lamps.add(k.lantern([-W / 2 + 0.3, 0.72, -D / 2 + 0.09], 0.7), 3.2, 5, 0xffb866, 0.04);
  });
}

const petal = (k: Kit, l: number, w: number, color: number, at: V3, rot: V3) => { // a pointed, cupped petal growing along +y from its foot
  const g = new THREE.SphereGeometry(0.5, 12, 10).translate(0, 0.5, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), x = p.getX(i); p.setXYZ(i, x * w * (1.15 - 0.5 * y), y * l, p.getZ(i) * 0.012 + x * x * w * 0.7 - y * y * l * 0.18); } g.computeVertexNormals(); k.add('paint', g, color, at, rot, 0.05);
};
const leaf = (k: Kit, l: number, w: number, color: number, at: V3, turn: number, lean: number) => k.within(at, [0, turn, 0], () => petal(k, l, w, color, [0, 0, 0], [lean, 0, 0]));
const stem = (k: Kit, a: V3, b: V3, r = 0.008, color = 0x5a8f49) => { const m: V3 = [(a[0] + b[0]) / 2 + (b[0] - a[0]) * 0.2, (a[1] + b[1]) / 2 + 0.03, (a[2] + b[2]) / 2 + (b[2] - a[2]) * 0.2]; k.add('paint', new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(...a), new THREE.Vector3(...m), new THREE.Vector3(...b)), 10, r, 7), color, [0, 0, 0], [0, 0, 0], 0.05); };
const bloom = (k: Kit, at: V3, tilt: V3, n: number, l: number, w: number, open: number, color: number, heart: number, layers = 1) => k.within(at, tilt, () => {
  for (let j = 0; j < layers; j++) for (let i = 0; i < n; i++) k.within([0, 0, 0], [0, (i + j / 2) / n * 6.283, 0], () => petal(k, l * (1 - j * 0.2), w, color, [0, 0, 0.004], [open - j * 0.3, 0, 0]));
  k.add('paint', new THREE.SphereGeometry(w * 0.32, 12, 8), heart, [0, 0.012, 0], [0, 0, 0], 0);
});

function plant(k: Kit, seed: string, stage: string) {
  const r = k.rand, G = 0x6fa354;
  if (stage === 'sprout' || !(seed in SEEDS)) { for (const s of [0, 1]) leaf(k, 0.1, 0.05, 0xa8c686, [0, 0.05, 0], s * Math.PI + 0.4, 0.9); stem(k, [0, 0, 0], [0, 0.06, 0], 0.006, 0xa8c686); return; }
  const full = stage === 'bloom', around = (n: number, f: (a: number, i: number) => void) => { for (let i = 0; i < n; i++) f(i / n * 6.283 + r() * 0.5, i); };
  if (seed === 'tea_mint' || seed === 'silver_thyme') { // low leafy mounds
    const mint = seed === 'tea_mint', c = mint ? 0x7fb069 : 0xb8c4b0;
    around(full ? 15 : 7, (a, i) => { const q = 0.04 + 0.13 * ((i * 0.618) % 1), h = (full ? 0.3 : 0.16) * (1.1 - q * 2.4) + r() * 0.05, x = Math.sin(a) * q, z = Math.cos(a) * q; stem(k, [x * 0.4, 0, z * 0.4], [x, h, z], 0.005, mint ? G : 0x8f9c86); for (let j = 1; j <= (mint ? 4 : 6); j++) for (const s of [0, 1]) { const t = j / (mint ? 4 : 6); leaf(k, mint ? 0.075 : 0.034, mint ? 0.05 : 0.022, c, [x * (0.4 + 0.6 * t), h * t, z * (0.4 + 0.6 * t)], a + j * 1.57 + s * Math.PI, 0.95 + r() * 0.25); }
      if (full && i % 2) for (let j = 0; j < 4; j++) k.add('paint', new THREE.SphereGeometry(0.011, 8, 6), mint ? 0xe9e2f4 : 0xe6c9e2, [x + (r() - 0.5) * 0.02, h + 0.008 + j * 0.013, z + (r() - 0.5) * 0.02], [0, 0, 0], 0.05); }); return;
  }
  around(full ? 7 : 5, (a) => leaf(k, full ? 0.2 : 0.15, 0.075, G, [0, 0.015, 0], a, 0.85 + r() * 0.3)); // a rosette of leaves
  if (!full) { stem(k, [0, 0, 0], [0.01, 0.2, 0], 0.008); for (const s of [0, 1, 2]) leaf(k, 0.1, 0.05, G, [0, 0.12 + s * 0.03, 0], s * 2.1, 0.9); return; }
  const n = { moonflower: 4, lantern_poppy: 4, starwort: 7, ghost_bell: 4 }[seed]!;
  around(n, (a, i) => {
    const q = 0.06 + r() * 0.09, h = 0.33 + ((i * 0.618) % 1) * 0.2, x = Math.sin(a) * q, z = Math.cos(a) * q, top: V3 = [x, h, z], out: V3 = [Math.cos(a) * 0.45, 0, -Math.sin(a) * 0.45]; stem(k, [0, 0, 0], top); leaf(k, 0.09, 0.04, G, [x * 0.6, h * 0.5, z * 0.6], a + 1, 0.9);
    if (seed === 'moonflower') bloom(k, top, out, 6, 0.12, 0.085, 1.02, 0xdfe9ff, 0xffe9a0, 2);
    else if (seed === 'lantern_poppy') { bloom(k, top, out, 5, 0.115, 0.13, 0.95, 0xff9a3c, 0x5a3a1c); k.add('glow', new THREE.SphereGeometry(0.018, 12, 8), 0xffc868, [x, h + 0.045, z], [0, 0, 0], 0, 2.2); }
    else if (seed === 'starwort') bloom(k, top, out, 9, 0.075, 0.026, 1.25, 0xc9a7eb, 0xffd070);
    else for (let j = 0; j < 4; j++) { // bells hanging from an arching stem
      const t = 0.62 + j * 0.13, bx = x * t * 1.5, bz = z * t * 1.5, by = h * (0.72 + 0.28 * Math.sin(t * 2)) - 0.012 + (j === 3 ? -0.02 : 0); k.lathe('paint', [[0, 0], [0.014, -0.004], [0.022, -0.022], [0.025, -0.04], [0.036, -0.056], [0.031, -0.054], [0.02, -0.036]].reverse() as [number, number][], [bx, by, bz], 0xa8d8ea, 18); k.add('glow', new THREE.SphereGeometry(0.006, 8, 6), 0xffe6a8, [bx, by - 0.046, bz], [0, 0, 0], 0, 1.6);
    }
  });
}

/** What is planted, straight from the live town; replanted here whenever that changes. */
export function buildPlants(mats: Mats) {
  const group = new THREE.Group(); group.position.set(GARDEN.x, groundHeight(GARDEN.x, GARDEN.z), GARDEN.z); group.rotation.y = GARDEN.rot; let was = '';
  return { group, plant(bed: Bed[]) {
    const now = JSON.stringify(bed.map((b) => [b.slot, b.seed, b.stage])); if (now === was) return false; was = now;
    group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); group.clear(); if (!bed.length) return true;
    const k = new Kit(41);
    for (const b of bed) k.within([(b.slot % 3 - 1) * 0.84, SOIL, (Math.floor(b.slot / 3) - 0.5) * 0.8], [0, b.slot * 1.7, 0], () => { k.within([0, 0, 0], [0, 0, 0], () => plant(k, b.seed, b.stage)); });
    for (const b of bed) k.within([(b.slot % 3 - 1) * 0.84 + 0.24, SOIL, (Math.floor(b.slot / 3) - 0.5) * 0.8 + 0.26], [0, 0.1, 0], () => { k.box('wood', [0.02, 0.2, 0.012], [0, 0.08, 0], PAL.cedar, { hew: 0.001 }); k.box('paint', [0.13, 0.065, 0.01], [0, 0.19, 0.006], 0xf5efe0, { hew: 0.001, rot: [-0.2, 0, 0] }); });
    group.add(k.build(mats)); return true;
  } };
}
