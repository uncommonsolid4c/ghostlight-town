import { CatmullRomCurve3, Vector3 } from 'three';
import { fbm, noise, smooth } from './util';
/**
 * Where things are, in metres. This is the live town's own plan (TOWN_LAYOUT and SISTER_TOWN_LAYOUT in Milo's
 * repo) with the town spread out by a fifth: bandstand in the middle, gate to the south (+z), eight plots in an
 * arc from east round the north to west, and Starlight Camp on its own island across the strait to the east.
 */
type P = [number, number];
const S = 1.2;
export const WATER = -1.1;
export const CAMP = { x: 138, z: 0 };
/** Halfway across the strait: anything east of this belongs to the camp island. */
export const STRAIT = 80;
export const BULB: [number, number, number] = [0, 3.12, 0];
export const DECK = { radius: 4.1, height: 0.62 };
export const GATE_Z = 27 * S;
export const RING = 15.6;
const arc = (n: number) => (0.42 + (n / 7) * 1.16) * Math.PI;
/** All eight plots: x, z, facing the bandstand. The first is Milo's. */
export const PLOTS = Array.from({ length: 8 }, (_, i): [number, number, number] => {
  const a = arc(i), r = 18.5 * S; return [Math.sin(a) * r, Math.cos(a) * r, Math.atan2(-Math.sin(a), -Math.cos(a))];
});
export const COTTAGE = { x: PLOTS[0][0], z: PLOTS[0][1], rot: PLOTS[0][2], w: 5.6, d: 4.6 };
/** Plots 2 to 8, for residents. */
export const NEIGHBOURS = PLOTS.slice(1);
const face = (x: number, z: number) => Math.atan2(-x, -z);
export const INN = { x: -11 * S, z: 20 * S, rot: face(-11, 20), w: 10, d: 6 };
export const NEWSSTAND = { x: 6 * S, z: 14.6 * S, rot: face(6, 14.6) };
export const BOARD = { x: -5.6 * S, z: 14.8 * S, rot: face(-5.6, 14.8) };
/** Two books on stands: the guest ledger just inside the gate, and the Prompt Book by the bandstand steps. */
export const LEDGER = { x: 3.35, z: GATE_Z - 2.1, rot: -Math.PI / 2 + 0.35 };
/** The sign for visitors and their agents, just inside the gate on the other side. */
export const WELCOME = { x: -3.55, z: GATE_Z - 1.9, rot: 0.75 };
export const PROMPT = { x: 2.45, z: 5.7, rot: 0.25 };
/** The communal garden bed, just east of the bandstand beside the lane to the pier. */
export const GARDEN = { x: 8.7, z: -2.75, rot: 0.12 };
export const WELL = { x: 6.2 * S, z: 7.6 * S };
export const TREE = { x: -6.2 * S, z: 7.6 * S };
export const MILL = { x: -22 * S, z: -20 * S, rot: face(-22, -20) };

/** Starlight Camp, relative to its campfire. */
export const CAMP_SPOTS = {
  aframe: [15, -10], logcabin: [-10, -15], lodge: [-14, 13], lookout: [16, 10], bathhouse: [2, -20],
  walltent: [4, 14.5], dome1: [-4.5, 16], dome2: [10.5, 17.5], ridge: [18.5, -1],
} satisfies Record<string, P>;

/** Footprints. Used for level ground, for keeping plants out, and for walking into. A block with d = 0 is round. */
export interface Block { x: number; z: number; rot: number; w: number; d: number; solid: boolean }
const camp = ([x, z]: P): P => [x + CAMP.x, z + CAMP.z];
const block = (x: number, z: number, w: number, d = 0, rot = 0): Block => ({ x, z, w, d, rot, solid: true });
const campBlock = (p: P, w: number, d = 0) => block(...camp(p), w, d, face(...p));
export const PLOT_BLOCKS = NEIGHBOURS.map(([x, z]) => block(x, z, 3.1));
export const BLOCKS: Block[] = [
  block(COTTAGE.x, COTTAGE.z, COTTAGE.w + 0.9, COTTAGE.d + 0.9, COTTAGE.rot), ...PLOT_BLOCKS,
  block(INN.x, INN.z, INN.w + 2.1, INN.d + 0.8, INN.rot), block(NEWSSTAND.x, NEWSSTAND.z, 3, 2.4, NEWSSTAND.rot), block(BOARD.x, BOARD.z, 2.6, 0.7, BOARD.rot),
  block(GARDEN.x, GARDEN.z, 2.85, 1.95, GARDEN.rot), block(LEDGER.x, LEDGER.z, 0.45), block(WELCOME.x, WELCOME.z, 1.9, 0.5, WELCOME.rot), block(PROMPT.x, PROMPT.z, 0.45), block(WELL.x, WELL.z, 1.25), block(TREE.x, TREE.z, 2.2), block(MILL.x, MILL.z, 3),
  campBlock(CAMP_SPOTS.aframe, 3.4), campBlock(CAMP_SPOTS.logcabin, 3.1), campBlock(CAMP_SPOTS.lodge, 3.1), campBlock(CAMP_SPOTS.lookout, 2.5), campBlock(CAMP_SPOTS.bathhouse, 3.1),
  campBlock(CAMP_SPOTS.walltent, 2.5), campBlock(CAMP_SPOTS.dome1, 1.7), campBlock(CAMP_SPOTS.dome2, 1.9), campBlock(CAMP_SPOTS.ridge, 2.1), block(CAMP.x, CAMP.z, 1.35),
];
/** Tree trunks: x, z, height. Filled in when the trees are planted. */
export const TRUNKS: [number, number, number][] = [];

/** Picket fences between the homes; the first gap is left open for the lane to the pier. */
export const PICKETS: [P, P][] = [1, 2, 4, 5, 6].map((i) => {
  const a = arc(i + 0.5), r = 20.6, t = 0.095; return [[Math.sin(a - t) * r, Math.cos(a - t) * r], [Math.sin(a + t) * r, Math.cos(a + t) * r]];
});
/** Where the lamp posts stand along the lanes. */
export const LAMP_POSTS: P[] = [
  [2.7, 24.5], [-2.7, 19.8], ...[1, 2, 3, 4, 5, 6].map((i): P => [Math.sin(arc(i + 0.5)) * 17.6, Math.cos(arc(i + 0.5)) * 17.6]), [24, 2.1], [34, -2.0],
];

export const toCottage = (x: number, z: number): P => {
  const dx = x - COTTAGE.x, dz = z - COTTAGE.z, c = Math.cos(COTTAGE.rot), s = Math.sin(COTTAGE.rot);
  return [dx * c - dz * s, dx * s + dz * c];
};
/** A point given in a building's own coordinates (its front is +z). */
export const fromSite = (o: { x: number; z: number; rot: number }, x: number, z: number): P => {
  const c = Math.cos(o.rot), s = Math.sin(o.rot); return [o.x + x * c + z * s, o.z - x * s + z * c];
};
export const fromCottage = (x: number, z: number) => fromSite(COTTAGE, x, z);

/** How far outside a footprint a point is; negative inside. */
export function gap(b: Block, x: number, z: number) {
  const dx = x - b.x, dz = z - b.z; if (!b.d) return Math.hypot(dx, dz) - b.w;
  const c = Math.cos(b.rot), s = Math.sin(b.rot), u = Math.abs(dx * c - dz * s) - b.w / 2, v = Math.abs(dx * s + dz * c) - b.d / 2;
  return u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v);
}

/** Natural lie of the land: level in the middle, wooded rises toward the edge, then a beach. */
function terrain(x: number, z: number) {
  const town = x < STRAIT, dx = town ? x : x - CAMP.x, dz = town ? z : z - CAMP.z, r = Math.hypot(dx, dz), R = town ? 54 : 43;
  if (r > R + 14) return -4.5;
  const a = Math.atan2(dz, dx), k = town ? 0 : 2.4;
  const e = r - R - 2.6 * Math.sin(2 * a + 0.7 + k) - 1.9 * Math.sin(3 * a + 2.1 + k) - 1.3 * Math.sin(5 * a + k) - (noise(x * 0.09, z * 0.09) - 0.5) * 5;
  // rises, kept low where the lane meets the pier and where the road leaves the gate
  const lane = smooth(3.5, 13, Math.abs(dz) + (dx * (town ? 1 : -1) > 0 ? 0 : 99)) * smooth(3.5, 13, Math.abs(dx) + (dz > 0 && town ? 0 : 99)) * smooth(2.5, 11, Math.abs(dx - dz) * Math.SQRT1_2 + (dx + dz > 0 && town ? 0 : 99));
  const hill = smooth(R * 0.55, R * 0.78, r) * lane * (0.5 + fbm(x * 0.05 + 4, z * 0.05 + 7) * 4.4), bumps = (fbm(x * 0.16 + 3, z * 0.16) - 0.5) * 0.7 * smooth(6, 14, r);
  const land = 1 - smooth(-8, 3, e);
  return -4.5 + (hill + bumps + 4.5) * land;
}
const pads = BLOCKS.map((b) => ({ b, y: terrain(b.x, b.z), reach: (b.d ? Math.hypot(b.w, b.d) / 2 : b.w) + 5 }));
export function groundHeight(x: number, z: number) {
  let h = terrain(x, z);
  for (const { b, y, reach } of pads) {
    if (Math.abs(x - b.x) > reach || Math.abs(z - b.z) > reach) continue;
    h += (y - h) * (1 - smooth(0.6, 4.5, gap(b, x, z)));
  }
  return h;
}

/** Each pier runs from dry land (from) out over the water (to), along z = 0. The ferry lies alongside the end. */
const shore = (x: number, step: number) => { while (groundHeight(x, 0) > WATER + 0.45) x += step; return x; };
const shoreT = shore(35, 0.25), shoreC = shore(CAMP.x - 25, -0.25);
export const PIER = { y: WATER + 1.02, half: 1.3, town: { from: shoreT - 2.5, to: shoreT + 10.5 }, camp: { from: shoreC + 2.5, to: shoreC - 10.5 } };
export const FERRY = { z: 2.75, deck: WATER + 0.86, docks: [PIER.town.to - 2.6, PIER.camp.to + 2.6] as [number, number] };
export const onPier = (x: number, z: number) => Math.abs(z) < PIER.half && ((x > PIER.town.from && x < PIER.town.to) || (x < PIER.camp.from && x > PIER.camp.to));

/** Milo's cedar landing at the lake's edge, due south-east of the bandstand, for fishing; the logbook stands beside it. */
const diag = (u: number, v = 0): P => [(u + v) * Math.SQRT1_2, (u - v) * Math.SQRT1_2];
let edge = 34; while (groundHeight(...diag(edge)) > WATER + 0.4) edge += 0.25;
export const LANDING = { x: diag(edge + 3.4)[0], z: diag(edge + 3.4)[1], rot: Math.PI / 4, y: WATER + 0.72, half: 0.95, from: edge - 1.6, to: edge + 3.4 };
export const onLanding = (x: number, z: number) => { const u = (x + z) * Math.SQRT1_2; return Math.abs(x - z) * Math.SQRT1_2 < LANDING.half && u > LANDING.from && u < LANDING.to; };
export const LOGBOOK = { x: diag(edge - 2.5, -1.5)[0], z: diag(edge - 2.5, -1.5)[1], rot: Math.PI * 1.25 };
BLOCKS.push(block(LOGBOOK.x, LOGBOOK.z, 0.45)); // stands on the beach as it lies, so it is not given level ground
/** Clear of trees all the way down to the lake. */
export const lakePath = (x: number, z: number) => x + z > 25 && Math.abs(x - z) < 6;

/** The lantern hangs beside Milo's cottage, in cottage coordinates and in world coordinates. */
export const LANTERN_LOCAL: P = [-3.7, 3.0];
const flame = fromCottage(LANTERN_LOCAL[0] + 0.55, LANTERN_LOCAL[1]);
export const LANTERN_FLAME: [number, number, number] = [flame[0], groundHeight(...flame) + 1.62, flame[1]];
export const CAMPFIRE: [number, number, number] = [CAMP.x, groundHeight(CAMP.x, CAMP.z) + 0.75, CAMP.z];

const polar = (a: number, r: number): P => [Math.sin(a) * r, Math.cos(a) * r];
const ring = Array.from({ length: 41 }, (_, i) => polar((i / 40) * Math.PI * 2, RING));
const doorstep = ([x, z, rot]: [number, number, number], d: number): P => fromSite({ x, z, rot }, 0, d);
interface Path { pts: P[]; half: number }
const TOWN_PATHS: Path[] = [
  { pts: [[0.4, 45], [-0.5, 39], [0.1, GATE_Z], [0.5, 24], [-0.2, 14], [0, 4]], half: 1.5 },
  { pts: ring, half: 1.05 }, { pts: [diag(RING), diag(27, 0.6), diag(edge - 1)], half: 0.75 },
  { pts: [polar(Math.PI / 2, 7), [24, 0], [shoreT + 1, 0]], half: 1.05 },
  { pts: [[-6, 0], [-RING, 0]], half: 0.8 }, { pts: [[0, -6], [0, -RING]], half: 0.8 },
  { pts: [fromCottage(-0.35, 2.7), polar(arc(0), RING)], half: 0.5 },
  ...NEIGHBOURS.map((n, i) => ({ pts: [doorstep(n, 2.6), polar(arc(i + 1), RING)], half: 0.45 })),
  { pts: [doorstep([INN.x, INN.z, INN.rot], 3.4), polar(Math.atan2(INN.x, INN.z), RING)], half: 0.8 },
  { pts: [polar(arc(5.5), RING), polar(arc(5.5), 26), doorstep([MILL.x, MILL.z, MILL.rot], 3)], half: 0.6 },
];
const spot = (p: P, d: number): P => camp(fromSite({ x: p[0], z: p[1], rot: face(...p) }, 0, d));
const C = CAMP_SPOTS;
const CAMP_PATHS: Path[] = [
  { pts: [[shoreC - 1, 0], camp([-20, 0.6]), camp([-10, -0.4]), camp([-3, 0])], half: 1.0 },
  { pts: [spot(C.logcabin, 3), camp([-5, -7]), camp([-1, -3])], half: 0.45 }, { pts: [spot(C.bathhouse, 3), camp([0.5, -10]), camp([0, -3])], half: 0.45 },
  { pts: [spot(C.aframe, 3), camp([6, -5]), camp([2, -2])], half: 0.45 }, { pts: [spot(C.lookout, 2.4), camp([8, 5.5]), camp([2, 2])], half: 0.45 },
  { pts: [spot(C.lodge, 3), camp([-8, 6]), camp([-3, 2])], half: 0.45 }, { pts: [spot(C.walltent, 2.2), camp([1.5, 7]), camp([0, 3])], half: 0.45 }, { pts: [spot(C.ridge, 2.2), camp([3, 0])], half: 0.45 },
];
function segDist(px: number, pz: number, a: P, b: P) {
  const vx = b[0] - a[0], vz = b[1] - a[1], t = Math.min(1, Math.max(0, ((px - a[0]) * vx + (pz - a[1]) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(px - a[0] - vx * t, pz - a[1] - vz * t);
}
/** 1 = paving in town or trodden earth at camp, 0 = grass. */
export function pathMask(x: number, z: number) {
  const town = x < STRAIT;
  let d = town ? Math.max(0, Math.hypot(x, z) - 6.6) - 0.6 : Math.max(0, Math.hypot(x - CAMP.x, z - CAMP.z) - 4.6) - 0.6;
  for (const { pts, half } of town ? TOWN_PATHS : CAMP_PATHS) for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(x, z, pts[i - 1], pts[i]) - half + 0.6);
  return d > 1.5 ? 0 : 1 - smooth(0.45, 0.95, d + (fbm(x * 1.1, z * 1.1) - 0.5) * 0.7);
}

/** Ground level including the bandstand deck and the piers. */
export function floorHeight(x: number, z: number) {
  const g = groundHeight(x, z); if (onPier(x, z)) return Math.max(g, PIER.y); if (onLanding(x, z)) return Math.max(g, LANDING.y);
  const r = Math.hypot(x, z); return r > 6 ? g : Math.max(g, DECK.height * (1 - smooth(DECK.radius - 0.2, DECK.radius + 0.9, r)));
}
/** Water, buildings, railings and trees. */
export function solid(x: number, z: number) {
  if (onPier(x, z) || onLanding(x, z)) return false;
  const town = x < STRAIT, r = town ? Math.hypot(x, z) : Math.hypot(x - CAMP.x, z - CAMP.z);
  if (r > 30 && groundHeight(x, z) < WATER + 0.25) return true;
  if (town && r > 3.3 && r < 4.15 && Math.abs(Math.atan2(x, z)) > 0.32) return true; // railing, open at the steps
  if (BLOCKS.some((b) => b.solid && gap(b, x, z) < 0)) return true;
  return TRUNKS.some((t) => Math.abs(t[0] - x) < 1 && Math.hypot(t[0] - x, t[1] - z) < t[2] * 0.03 + 0.3);
}
/** Grass where something may grow or stand, at least `clear` metres from any building. */
export const openGround = (x: number, z: number, clear = 1.5) => BLOCKS.every((b) => gap(b, x, z) > clear) && groundHeight(x, z) > WATER + 0.75 && pathMask(x, z) < 0.05;

/** Milo's evening rounds: one through town, one at the camp for when he is away. */
const loop = (pts: P[]) => new CatmullRomCurve3(pts.map(([x, z]) => new Vector3(x, 0, z)), true, 'centripetal');
export interface Round { path: CatmullRomCurve3; stops: { x: number; z: number; wait: number }[] }
const milosDoor = fromCottage(-0.3, 4.6), at = (i: number, r = RING) => polar(arc(i), r);
export const ROUNDS: Record<'town' | 'camp', Round> = {
  town: {
    path: loop([[0, 1], [0, 3], [0.1, 5.4], [1.6, 9], [2.6, 13], polar(0.5, RING), polar(0.85, RING), polar(1.1, RING), milosDoor, at(0.5, 15.2), at(1, 13.5), polar(2.2, 9.5), polar(2.75, 7.6), polar(3.3, 7.3), polar(3.9, 7.4), polar(4.5, 7.5), polar(5.0, 6.9), polar(5.7, 6.3), [-0.5, 5.9], [0, 3.2], [0.15, 1.9]]),
    stops: [{ x: 0, z: 1, wait: 12 }, { x: milosDoor[0], z: milosDoor[1], wait: 7 }, { x: polar(3.3, 7.3)[0], z: polar(3.3, 7.3)[1], wait: 5 }],
  },
  camp: {
    path: loop([[-2.4, 1.6], [-4.6, 2.2], [-9, 0.8], [-13, 0], [-10, -1.4], [-5, -2.8], [-0.5, -4.4], [4.2, -3], [6, 0.8], [9, 5], [11.6, 7.6], [9.4, 7.4], [5.5, 4.8], [2, 5], [-1, 4]].map((p) => camp(p as P))),
    stops: [{ x: CAMP.x - 2.4, z: 1.6, wait: 14 }, { x: CAMP.x - 13, z: 0, wait: 5 }, { x: CAMP.x + 11.6, z: 7.6, wait: 8 }],
  },
};
