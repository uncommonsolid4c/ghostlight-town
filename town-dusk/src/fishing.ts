import * as THREE from 'three';
import { barrel, bench } from './homely';
import { Kit, PAL, type Mats } from './kit';
import { LANDING, WATER } from './layout';
import type { LampPool } from './lights';
import { kettle } from './room';
import { lampPost } from './village';

/** What the lake gives up, and how often: the live town's own table. Fishing here is only for fun; nothing is recorded. */
export const CATCHES: { kind: string; weight: number; label: string; words: string[] }[] = [
  { kind: 'old_boot', weight: 22, label: 'An old boot.', words: ['It has seen things. It has been places. It is, technically, a catch.'] },
  { kind: 'tin_kettle', weight: 18, label: 'A tin kettle.', words: ['Dented, but the spout still whistles in a stiff breeze. Tomas would approve.'] },
  { kind: 'rusty_spoon', weight: 16, label: 'A rusty spoon.', words: ['Somebody’s soup, a long time ago.'] },
  { kind: 'soggy_glove', weight: 14, label: 'A soggy glove.', words: ['One glove. The other one is still out there, living its best life.'] },
  { kind: 'tangled_string', weight: 12, label: 'A tangle of string.', words: ['It was a fishing line once. It has come home.'] },
  { kind: 'poem_in_a_bottle', weight: 10, label: 'A poem in a bottle.', words: ['The lake keeps what the town forgets, and returns it damp.', 'If you are reading this, the water was kinder than the road.', 'Someone loved this shore enough to write it down.', 'The minnows know the way home. Ask them nicely.'] },
  { kind: 'silver_minnow', weight: 5, label: 'A silver minnow.', words: ['It flashes once in your palm and slips back into the lake. You were faster this time.'] },
  { kind: 'glass_float', weight: 3, label: 'A glass float.', words: ['Sea-green, perfect, older than the town. The lake gives up its treasures rarely.'] },
];
export function draw(roll = Math.random() * 100, pick = Math.random()) { for (const c of CATCHES) { roll -= c.weight; if (roll < 0) return { kind: c.kind, label: c.label, words: c.words[Math.floor(pick * c.words.length)] }; } const c = CATCHES[0]; return { kind: c.kind, label: c.label, words: c.words[0] }; }

/** The cedar landing at the water's edge. */
export function buildLanding(k: Kit, lamps: LampPool) {
  const { y, half } = LANDING, len = LANDING.to - LANDING.from, n = Math.round(len / 0.24);
  k.within([LANDING.x, y, LANDING.z], [0, LANDING.rot, 0], () => { // the origin is the far end of the deck, +z out over the lake
    for (let i = 0; i < n; i++) k.box('wood', [half * 2 + k.rand() * 0.08, 0.08, 0.225], [0, -0.04, -(i + 0.5) * len / n], PAL.cedar, { hew: 0.008, vary: 0.2 });
    for (const s of [-1, 1]) { k.beam([s * (half - 0.2), -0.16, 0], [s * (half - 0.2), -0.16, -len], 0.12, 0.16, PAL.cedarDark); for (const z of [-0.15, -len * 0.45]) k.add('wood', new THREE.CylinderGeometry(0.085, 0.1, 3.4, 12), PAL.cedarDark, [s * (half + 0.04), -1.15, z]); }
    k.add('wood', new THREE.CylinderGeometry(0.06, 0.07, 1.1, 12), PAL.cedarDark, [-half - 0.04, 0.9, -0.15]); lamps.add(k.lantern([-half - 0.04, 1.45, -0.15], 1.05), 5.5, 8, 0xffb054, 0.05);
    // rod rest, tackle box, bucket and a stool
    for (const s of [-1, 1]) k.beam([0.55 + s * 0.09, 0, -0.32], [0.55 - s * 0.03, 0.62, -0.32], 0.03, 0.03, PAL.cedarDark);
    k.box('paint', [0.4, 0.16, 0.22], [0.55, 0.09, -1.75], 0x4d6b4a, { hew: 0.003, bevel: 0.02 }); k.box('paint', [0.41, 0.05, 0.23], [0.55, 0.195, -1.75], 0x5d7d58, { hew: 0.003, bevel: 0.015 }); k.add('brass', new THREE.TorusGeometry(0.05, 0.008, 8, 20, Math.PI), PAL.brass, [0.55, 0.22, -1.75]);
    barrel(k, [-0.6, 0, -0.75], 0.42);
    k.lathe('wood', [[0, 0.4], [0.16, 0.4], [0.17, 0.42], [0.16, 0.445], [0, 0.445]], [-0.12, 0, -1.55], PAL.cedar, 28); for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283; k.beam([-0.12 + Math.sin(a) * 0.16, 0, -1.55 + Math.cos(a) * 0.16], [-0.12 + Math.sin(a) * 0.09, 0.41, -1.55 + Math.cos(a) * 0.09], 0.032, 0.032, PAL.cedarDark, { hew: 0.003 }); }
    // the rod
    k.add('wood', new THREE.CylinderGeometry(0.018, 0.022, 0.5, 12).rotateX(Math.PI / 2 - 0.42), 0xc9a26a, [0.55, 0.36, -0.95]); k.add('wood', new THREE.CylinderGeometry(0.004, 0.015, 2.0, 10).rotateX(Math.PI / 2 - 0.42), 0x8a5230, [0.55, 0.87, 0.18]);
    k.add('brass', new THREE.CylinderGeometry(0.045, 0.045, 0.04, 24).rotateZ(Math.PI / 2), PAL.brass, [0.55, 0.42, -0.66]); k.beam([0.58, 0.42, -0.66], [0.6, 0.36, -0.62], 0.01, 0.01, PAL.brass, { mat: 'brass', hew: 0 });
  });
  const back = LANDING.from - 1.4, d = Math.SQRT1_2; bench(k, back * d + 1.5 * d, back * d - 1.5 * d, LANDING.rot); lampPost(k, lamps, 26 * d - 1.5 * d, 26 * d + 1.5 * d); lampPost(k, lamps, 35 * d + 1.6 * d, 35 * d - 1.6 * d);
}

function trophy(kind: string, mats: Mats) { // hung by its top from the origin
  const k = new Kit(9);
  if (kind === 'old_boot') { k.lathe('paint', [[0.05, -0.02], [0.058, -0.1], [0.05, -0.2], [0.055, -0.24]], [0, 0, 0], 0x6b4630, 22); k.add('paint', new THREE.SphereGeometry(0.06, 22, 16).scale(0.92, 0.75, 1.75), 0x6b4630, [0, -0.235, 0.055], [0, 0, 0], 0); k.add('paint', new THREE.SphereGeometry(0.058, 22, 16).scale(0.95, 1, 1), 0x6b4630, [0, -0.235, -0.004], [0, 0, 0], 0); k.add('paint', new THREE.CylinderGeometry(0.06, 0.06, 0.022, 28).scale(0.98, 1, 1.85), 0x2b1d13, [0, -0.28, 0.046], [0, 0, 0], 0); k.box('paint', [0.09, 0.03, 0.06], [0, -0.3, -0.022], 0x2b1d13, { hew: 0.001, bevel: 0.008 }); k.add('paint', new THREE.TorusGeometry(0.052, 0.01, 8, 22).rotateX(Math.PI / 2), 0x4a2f1e, [0, -0.025, 0]); for (let i = 0; i < 3; i++) k.box('paint', [0.05, 0.007, 0.007], [0, -0.09 - i * 0.04, 0.056], 0xe0cda0, { hew: 0 }); }
  else if (kind === 'tin_kettle') kettle(k, [0, -0.22, 0], 0.4, 0xaab0b4);
  else if (kind === 'rusty_spoon') { k.add('iron', new THREE.CylinderGeometry(0.007, 0.005, 0.2, 10), 0x9a5a34, [0, -0.1, 0]); k.add('iron', new THREE.SphereGeometry(0.035, 18, 12).scale(1, 1.4, 0.35), 0xa8623a, [0, -0.24, 0]); }
  else if (kind === 'soggy_glove') { k.box('cloth', [0.1, 0.12, 0.045], [0, -0.07, 0], 0x4f6f8c, { hew: 0.004, bevel: 0.02 }); for (let i = 0; i < 4; i++) k.add('cloth', new THREE.CapsuleGeometry(0.0125, 0.055, 6, 12), 0x4f6f8c, [(i - 1.5) * 0.026, -0.16 - (i % 3 ? 0.008 : 0), 0], [0, 0, (i - 1.5) * 0.05], 0); k.add('cloth', new THREE.CapsuleGeometry(0.014, 0.05, 6, 12), 0x4f6f8c, [0.066, -0.1, 0], [0, 0, 0.6], 0); }
  else if (kind === 'tangled_string') for (let i = 0; i < 7; i++) k.add('cloth', new THREE.TorusGeometry(0.045 + k.rand() * 0.03, 0.005, 6, 30), 0xcdb98c, [(k.rand() - 0.5) * 0.03, -0.09, (k.rand() - 0.5) * 0.03], [k.rand() * 3, k.rand() * 3, k.rand() * 3]);
  else if (kind === 'poem_in_a_bottle') { k.lathe('brass', [[0, -0.26], [0.045, -0.255], [0.048, -0.12], [0.018, -0.07], [0.018, -0.03]], [0, 0, 0], 0x7fb59a, 26); k.add('wood', new THREE.CylinderGeometry(0.018, 0.015, 0.03, 14), PAL.cedar, [0, -0.02, 0]); k.box('paint', [0.05, 0.08, 0.002], [0, -0.19, 0.049], 0xf5efe0, { hew: 0.001 }); }
  else if (kind === 'silver_minnow') { k.add('brass', new THREE.SphereGeometry(0.03, 22, 14).scale(0.45, 2.7, 1), 0xd7e2ea, [0, -0.09, 0], [0, 0, 0], 0); for (const s of [-1, 1]) k.add('brass', new THREE.ConeGeometry(0.022, 0.05, 10).scale(0.25, 1, 1), 0xbccbd6, [0, -0.185, s * 0.014], [s * 0.5, 0, 0], 0); k.add('paint', new THREE.SphereGeometry(0.0055, 8, 6), 0x111111, [0.012, -0.035, 0.012], [0, 0, 0], 0); }
  else { k.add('brass', new THREE.SphereGeometry(0.085, 32, 22), 0x66c2a4, [0, -0.12, 0], [0, 0, 0], 0); for (const a of [0, 1.05, 2.1]) k.add('cloth', new THREE.TorusGeometry(0.087, 0.004, 6, 40), 0xcdb98c, [0, -0.12, 0], [0, a, 0], 0); }
  const g = k.build(mats); g.traverse((o) => { o.castShadow = false; }); return g;
}

export type Fishing = ReturnType<typeof buildFishing>;
/** Cast, wait for the bobber to dip, reel in. Miss it and the fish, or boot, simply comes round again. */
export function buildFishing(mats: Mats, onCatch: (c: ReturnType<typeof draw>) => void) {
  const group = new THREE.Group(); group.position.set(LANDING.x, LANDING.y, LANDING.z); group.rotation.y = LANDING.rot;
  const tip = new THREE.Vector3(0.55, 1.27, 1.1), rest = new THREE.Vector3(0.55, 0.85, 1.1), out = new THREE.Vector3(0.75, WATER - LANDING.y, 5.2), pos = rest.clone();
  const bk = new Kit(3); bk.add('paint', new THREE.SphereGeometry(0.055, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0xd8542e, [0, 0, 0], [0, 0, 0], 0); bk.add('paint', new THREE.SphereGeometry(0.055, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0xf5efe0, [0, 0, 0], [0, 0, 0], 0); bk.add('wood', new THREE.CylinderGeometry(0.006, 0.006, 0.17, 8), PAL.cedar);
  const bobber = bk.build(mats); bobber.traverse((o) => { o.castShadow = false; }); group.add(bobber);
  const N = 18, lineGeo = new THREE.BufferGeometry(); lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xe8dcc0, transparent: true, opacity: 0.75 })); line.frustumCulled = false; group.add(line);
  const rings = [0, 1, 2].map((i) => { const m = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf5efe0, transparent: true, opacity: 0, depthWrite: false })); m.position.set(out.x, out.y + 0.03 + i * 0.002, out.z); group.add(m); return m; });
  type State = 'idle' | 'casting' | 'waiting' | 'bite' | 'reeling'; let state: State = 'idle', clock = 0, bite = 5, facing = 3, prize: THREE.Group | null = null, got: ReturnType<typeof draw> | null = null;
  const to = (s: State) => { state = s; clock = 0; if (s === 'waiting') bite = 3.5 + Math.random() * 5; };
  const drop = () => { if (!prize) return; prize.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); prize.removeFromParent(); prize = null; };
  const me = {
    group, at: new THREE.Vector3(0.55, 0.75, -0.3).applyEuler(group.rotation).add(group.position), get state() { return state; },
    get label() { return { idle: 'Cast a line', casting: 'Casting…', waiting: 'Waiting for a bite…', bite: 'Reel it in!', reeling: 'Reeling in…' }[state]; },
    use() { if (state === 'idle') { drop(); to('casting'); } else if (state === 'bite') { got = draw(); facing = got.kind === 'silver_minnow' ? 1.57 : got.kind === 'old_boot' ? 2.1 : 3; prize = trophy(got.kind, mats); prize.scale.setScalar(1.35); group.add(prize); to('reeling'); } },
    /** Winds the line in when nobody is there to hold it. */
    stop() { if (state !== 'idle') to('idle'); drop(); },
    update(t: number, dt: number) {
      clock += dt; let sag = 0.05, splash = 0;
      if (state === 'casting') { const q = Math.min(1, clock / 0.95); pos.lerpVectors(rest, out, q); pos.y += Math.sin(q * Math.PI) * 1.5; if (q === 1) to('waiting'); }
      else if (state === 'waiting' || state === 'bite') { const down = state === 'bite'; pos.copy(out); pos.x += Math.sin(t * 0.6) * 0.05; pos.y += down ? -0.05 + Math.sin(t * 17) * 0.045 : Math.sin(t * 1.7) * 0.014 + 0.015; sag = down ? 0.02 : 0.32; splash = down ? 1 : clock < 1.6 ? 0.8 : 0.22; if (!down && clock > bite) to('bite'); else if (down && clock > 3.4) to('waiting'); }
      else if (state === 'reeling') { const q = Math.min(1, clock / 1.3), e = q * q * (3 - 2 * q); pos.lerpVectors(out, rest, e); pos.y += Math.sin(e * Math.PI) * 0.35; splash = q < 0.25 ? 1 : 0; if (clock > 2.1 && got) { const c = got; got = null; onCatch(c); to('idle'); } }
      else { pos.copy(rest); pos.x += Math.sin(t * 0.9) * 0.02; pos.z += Math.sin(t * 0.7) * 0.02; }
      bobber.position.copy(pos); bobber.rotation.set(Math.sin(t * 1.3) * 0.12, 0, state === 'bite' ? 0.35 : Math.sin(t) * 0.1); if (prize) { prize.position.set(pos.x, pos.y - 0.07, pos.z); prize.rotation.y = Math.sin(t * 0.8) * 0.45 + facing; }
      const p = lineGeo.attributes.position as THREE.BufferAttribute; for (let i = 0; i < N; i++) { const q = i / (N - 1); p.setXYZ(i, tip.x + (pos.x - tip.x) * q, tip.y + (pos.y + 0.07 - tip.y) * q - Math.sin(q * Math.PI) * sag, tip.z + (pos.z - tip.z) * q); } p.needsUpdate = true;
      rings.forEach((m, i) => { const q = (t * (splash > 0.5 ? 0.9 : 0.35) + i / 3) % 1; m.scale.setScalar(0.08 + q * (splash > 0.5 ? 0.8 : 0.5)); (m.material as THREE.MeshBasicMaterial).opacity = splash * (1 - q) * 0.45; });
    },
  };
  return me;
}
