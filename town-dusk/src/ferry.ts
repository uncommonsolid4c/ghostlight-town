import * as THREE from 'three';
import { stringLights } from './homely';
import { Kit, PAL, type Mats } from './kit';
import { FERRY, WATER } from './layout';
import type { LampPool } from './lights';

/** The Lantern Ferry: a small roofed wooden boat that goes back and forth by itself. */
export function buildFerry(mats: Mats, lamps: LampPool) {
  const k = new Kit(77), L = 3.7, B = 1.38, deck = FERRY.deck - WATER;
  // hull: ribs along the length, swept from keel to gunwale
  const beam = (u: number) => B * Math.pow(1 - Math.pow(Math.abs(u), 2.7), 0.62), sheer = (u: number) => deck + 0.3 + 0.62 * Math.pow(Math.abs(u), 3.2);
  const pos: number[] = [], uv: number[] = [], NU = 28, NV = 7;
  const pt = (i: number, j: number, s: number, inset: number) => { const u = i / NU * 2 - 1, v = j / NV, w = Math.max(0.02, beam(u) * Math.pow(Math.sin(v * Math.PI / 2), 0.55) - inset); return [u * L * (0.86 + 0.14 * v), -0.5 + (sheer(u) + 0.5) * v, s * w, u * L, v * 1.6]; };
  for (const s of [-1, 1]) for (const inside of [0, 1]) for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const q = [pt(i, j, s, inside * 0.06), pt(i + 1, j, s, inside * 0.06), pt(i + 1, j + 1, s, inside * 0.06), pt(i, j + 1, s, inside * 0.06)], o = (s > 0) === !inside ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const n of o) { pos.push(q[n][0], q[n][1], q[n][2]); uv.push(q[n][3] * 0.8, q[n][4] * 0.8); }
  }
  const hull = new THREE.BufferGeometry(); hull.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hull.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); hull.computeVertexNormals();
  k.add('wood', hull, 0x8a5230, [0, 0, 0], [0, 0, 0], 0);
  for (const s of [-1, 1]) for (let i = 1; i < NU - 1; i++) { const a = i / NU * 2 - 1, b = (i + 1) / NU * 2 - 1; k.beam([a * L, sheer(a), s * beam(a)], [b * L, sheer(b), s * beam(b)], 0.11, 0.09, PAL.cedarDark, { hew: 0.002 }); }
  for (const s of [-1, 1]) k.beam([s * L * 0.85, -0.45, 0], [s * (L + 0.06), sheer(1) + 0.14, 0], 0.17, 0.2, PAL.cedarDark, { hew: 0.006 });
  for (let i = 0; i < 26; i++) { const x = (i - 12.5) * 0.235, w = 2 * beam(x / L) - 0.12; k.box('wood', [0.225, 0.06, w], [x, deck - 0.03, 0], PAL.cedar, { hew: 0.003, vary: 0.2 }); }
  const top = deck + 2.15;
  for (const x of [-1.55, 1.25]) for (const z of [-0.95, 0.95]) { k.box('wood', [0.12, 2.15, 0.12], [x, deck + 1.07, z], 0xb07a42, { hew: 0.01 }); k.beam([x, top - 0.5, z], [x + (x < 0 ? 0.45 : -0.45), top - 0.03, z], 0.07, 0.08, PAL.cedarDark); }
  for (const s of [-1, 1]) k.within([-0.15, top + 0.62, 0], [s * 0.5, 0, 0], () => { for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) k.box('plaster', [0.4, 0.05, 0.74], [(i - 4) * 0.41, 0.02 - j * 0.03, s * (0.34 + j * 0.62)], 0x6f9bb4, { hew: 0.012, vary: 0.16 }); });
  for (const s of [-1, 1]) k.within([-0.15, top + 0.55, 0], [s * 0.5, 0, 0], () => { for (let j = 0; j < 5; j++) k.box('wood', [3.6, 0.03, 0.27], [0, 0, s * (0.15 + j * 0.275)], PAL.cedar, { hew: 0.004, vary: 0.2 }); });
  k.beam([-2.05, top + 0.68, 0], [1.75, top + 0.68, 0], 0.12, 0.1, PAL.cedarDark);
  for (const z of [-1.0, 1.0]) stringLights(k, [-1.95, top - 0.02, z * 1.08], [1.65, top - 0.02, z * 1.08], 0.16, 0.42);
  k.box('wood', [2.3, 0.07, 0.36], [-0.15, deck + 0.44, 0.82], PAL.cedar); k.box('wood', [2.3, 0.3, 0.05], [-0.15, deck + 0.72, 1.0], PAL.cedar); for (const x of [-1.1, 0.8]) k.box('wood', [0.08, 0.42, 0.3], [x, deck + 0.21, 0.82], PAL.cedarDark);
  for (let i = 0; i < 8; i++) k.add('paint', new THREE.TorusGeometry(0.24, 0.07, 8, 6, Math.PI / 4), i % 2 ? 0xf2ead8 : 0xd8542e, [-1.0, deck + 0.4, -beam(-0.27) - 0.06], [0, 0, i * Math.PI / 4], 0);
  const flames = [[-1.75, top - 0.62, -1.05], [1.45, top - 0.62, -1.05], [1.45, top - 0.62, 1.05], [2.95, deck + 0.62, 0]].map((p) => k.lantern(p as [number, number, number], 0.95));
  const group = k.build(mats); group.traverse((o) => { o.castShadow = false; });
  // glow that seems to lie on the water beneath the lanterns
  const lamp = lamps.add(new THREE.Vector3(), 9, 11, 0xffb054, 0.06), local = new THREE.Vector3(-0.1, top - 0.35, 0);
  const [A, Z] = FERRY.docks, span = Z - A, CROSS = 17, REST = 11;
  const me = { x: A, moving: false, east: true, clock: 0 };
  const place = (t: number) => {
    group.position.set(me.x, WATER + Math.sin(t * 1.1) * 0.03, FERRY.z); group.rotation.set(Math.sin(t * 0.9) * 0.018, 0, Math.sin(t * 0.7) * 0.01);
    lamp.at.copy(local).add(group.position);
  };
  place(0);
  return {
    group, me, flames,
    /** Moves the boat; returns how far it went, so passengers can be carried along. */
    update(t: number, dt: number) {
      me.clock += dt; const cycle = 2 * (REST + CROSS), c = me.clock % cycle, was = me.x;
      const go = c < REST ? 0 : c < REST + CROSS ? (c - REST) / CROSS : c < 2 * REST + CROSS ? 1 : 1 - (c - 2 * REST - CROSS) / CROSS;
      me.x = A + span * (go * go * go * (go * (go * 6 - 15) + 10)); me.moving = go > 0 && go < 1; me.east = c < REST + CROSS;
      place(t); return me.x - was;
    },
    /** Standing room on deck. */
    holds: (x: number, z: number) => Math.abs(x - me.x) < 2.35 && z > FERRY.z - 1.5 && z < FERRY.z + 0.75,
  };
}
export type Ferry = ReturnType<typeof buildFerry>;
