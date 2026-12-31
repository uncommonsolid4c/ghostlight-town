import * as THREE from 'three';
import { barrel, bush, flowers, gableRoof, pane, stringLights, type Sign } from './homely';
import { Kit, PAL, type Mats } from './kit';
import { BOARD, DECK, GATE_Z, INN, LAMP_POSTS, LEDGER, LOGBOOK, MILL, NEWSSTAND, PIER, PROMPT, TREE, WELCOME, WELL, fromSite, groundHeight } from './layout';
import type { LampPool } from './lights';
type V3 = [number, number, number];

/** A post with an arm and a hanging lantern; the lantern joins the pool of lamps. */
export function lampPost(k: Kit, lamps: LampPool, x: number, z: number, y = groundHeight(x, z), rot = Math.atan2(-x, -z)) {
  k.within([x, y, z], [0, rot, 0], () => {
    k.box('wood', [0.15, 2.7, 0.15], [0, 1.3, 0], PAL.cedarDark, { hew: 0.02, bevel: 0.03 }); k.beam([0, 2.5, -0.1], [0, 2.5, 0.6], 0.09, 0.1, PAL.cedarDark); k.beam([0, 2.05, 0.04], [0, 2.45, 0.4], 0.06, 0.07, PAL.cedarDark);
    k.beam([0, 2.3, 0.48], [0, 2.48, 0.48], 0.016, 0.016, 0x2a2624, { mat: 'iron', hew: 0 });
    lamps.add(k.lantern([0, 1.8, 0.48], 1.3), 5, 7.5, 0xffb054, 0.05);
  });
}

const STONES = [0x9b939c, 0x8a848f, 0xa59a94, 0x928a8c], MORTAR = 0x7d7680;
/** Mortared stonework: a solid core faced with small stones laid in staggered courses, almost flush. `at` is the middle of the foot. */
export function masonry(k: Kit, w: number, h: number, d: number, at: V3) {
  const r = k.rand, rows = Math.round(h / 0.2), rh = h / rows;
  k.box('stone', [w, h, d], [at[0], at[1] + h / 2, at[2]], MORTAR, { hew: 0.004, vary: 0.02 });
  for (let f = 0; f < 4; f++) k.within(at, [0, f * Math.PI / 2, 0], () => {
    const span = f % 2 ? d : w, face = (f % 2 ? w : d) / 2;
    for (let j = 0; j < rows; j++) for (let x = -span / 2 - 0.02; x < span / 2 - 0.02;) {
      let l = x < -span / 2 && (j + f) % 2 ? 0.17 : 0.26 + r() * 0.2; if (span / 2 + 0.02 - x - l < 0.14) l = span / 2 + 0.02 - x;
      k.box('stone', [l - 0.016, rh - 0.016, 0.06], [x + l / 2, (j + 0.5) * rh, face], STONES[Math.floor(r() * 4)], { hew: 0.006, bevel: 0.014, vary: 0.07 }); x += l;
    }
  });
}

function inn(k: Kit, lamps: LampPool) {
  const { w: W, d: D } = INN, H = 5.0, RISE = 2.9, cream = PAL.cream, trim = PAL.trim, F = D / 2;
  const smoke = new THREE.Vector3();
  k.within([INN.x, groundHeight(INN.x, INN.z) - 0.05, INN.z], [0, INN.rot, 0], () => {
    k.box('stone', [W + 0.2, 0.6, D + 0.2], [0, 0.2, 0], 0x8b8792, { hew: 0.03 });
    k.box('plaster', [W, H, D], [0, H / 2, 0], cream, { hew: 0.02, vary: 0.02 });
    k.box('plaster', [W + 0.35, H - 2.55, D + 0.5], [0, (H + 2.55) / 2, 0], cream, { hew: 0.02, vary: 0.02 }); // the upper floor leans out
    const g = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-D / 2 - 0.25, 0), new THREE.Vector2(D / 2 + 0.25, 0), new THREE.Vector2(0, RISE)]), { depth: W + 0.35, bevelEnabled: false }).translate(0, H - 0.02, -W / 2 - 0.175).rotateY(Math.PI / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5); k.add('plaster', g, cream, [0, 0, 0], [0, 0, 0], 0.02);
    k.within([0, 0, 0], [0, Math.PI / 2, 0], () => gableRoof(k, D + 0.5, W + 1.3, H, RISE, 0, 0x7a5340, 8, 14));
    for (const s of [-1, 1]) for (const [y0, y1, z] of [[0, 2.55, F], [2.55, H, F + 0.25]] as const) {
      const q = s * (z + 0.03), n = 6; for (let i = 0; i <= n; i++) { const x = (i / n - 0.5) * (W + (y0 ? 0.25 : -0.05)); k.box('wood', [0.17, y1 - y0, 0.12], [x, (y0 + y1) / 2, q], trim, { hew: 0.015 }); }
      for (const y of [y0 + 0.12, y1 - 0.08]) k.box('wood', [W + 0.3, 0.18, 0.13], [0, y, q], trim, { hew: 0.015 });
      if (y0) for (const e of [-1, 1]) k.beam([e * W * 0.49, y0 + 0.2, q], [e * W * 0.35, y1 - 0.15, q], 0.1, 0.13, trim);
    }
    for (const x of [-3.8, -2.05, 2.05, 3.8]) pane(k, x, 1.45, 0.95, 1.05, F + 0.02, trim, true);
    for (const x of [-4.0, -2.4, -0.8, 0.8, 2.4, 4.0]) pane(k, x, 3.75, 0.85, 1.05, F + 0.27, trim, Math.abs(x) > 1);
    for (const s of [-1, 1]) k.within([0, 0, 0], [0, s * Math.PI / 2, 0], () => { pane(k, -1.3, 1.45, 0.9, 1.05, W / 2 + 0.02, trim, false); if (s < 0) pane(k, 1.3, 1.45, 0.9, 1.05, W / 2 + 0.02, trim, false); pane(k, 0, 3.75, 0.9, 1.05, W / 2 + 0.2, trim, true); pane(k, 0, 6.0, 0.7, 0.8, W / 2 + 0.2, trim, false); });
    k.box('wood', [1.25, 2.15, 0.14], [0, 1.1, F + 0.05], 0x7a4a2c, { hew: 0.01 }); for (const s of [-1, 1]) k.box('wood', [0.16, 2.3, 0.2], [s * 0.7, 1.12, F + 0.06], trim); k.box('wood', [1.7, 0.18, 0.24], [0, 2.28, F + 0.08], trim);
    for (let i = 0; i < 2; i++) k.box('stone', [1.9 - i * 0.3, 0.16, 0.5], [0, 0.02 + i * 0.14, F + 0.65 - i * 0.35], 0x8f8a92, { hew: 0.03, bevel: 0.04 });
    for (const s of [-1, 1]) lamps.add(k.lantern([s * 1.05, 1.75, F + 0.24], 1.15), 3.5, 6);
    // the chimney: a broad hearth, sloping shoulders, then a slimmer stack past the ridge
    const cx = W / 2 + 0.5, cz = -1.75;
    masonry(k, 0.95, 3.1, 1.5, [cx, 0, cz]);
    k.box('stone', [0.93, 0.6, 1.48], [cx, 3.38, cz], MORTAR, { hew: 0.004, vary: 0.02, deform: (v) => { if (v.y > 0) { v.z *= 0.62; v.x = v.x * 0.8 - 0.04; } } });
    masonry(k, 0.72, 5.3, 0.9, [cx - 0.04, 3.6, cz]);
    k.box('stone', [0.92, 0.13, 1.1], [cx - 0.04, 8.93, cz], 0x8f8890, { hew: 0.01, bevel: 0.03 }); for (const e of [-0.22, 0.22]) k.lathe('paint', [[0.13, 0], [0.11, 0.3], [0.14, 0.34], [0.09, 0.34]], [cx - 0.04, 8.99, cz + e], 0xa8603c, 16);
    smoke.set(W / 2 + 0.46, 9.35, -1.75).applyMatrix4(k.matrix());
    barrel(k, [-4.6, 0, F + 0.75], 1, true); barrel(k, [4.7, 0, F + 0.7]); barrel(k, [4.0, 0, F + 0.95], 0.85);
    for (const x of [-2.9, 2.9]) { k.box('wood', [1.7, 0.08, 0.38], [x, 0.47, F + 0.7], PAL.cedar); for (const e of [-0.65, 0.65]) k.box('wood', [0.1, 0.45, 0.34], [x + e, 0.22, F + 0.7], PAL.cedarDark); }
  });
  for (const x of [-2.9, 0, 2.9]) { const [a, b] = fromSite(INN, x, F + 1.1); lamps.add([a, groundHeight(INN.x, INN.z) + 1.7, b], 2.4, 5); }
  return smoke;
}

function newsstand(k: Kit, lamps: LampPool): Sign {
  const y = groundHeight(NEWSSTAND.x, NEWSSTAND.z);
  k.within([NEWSSTAND.x, y, NEWSSTAND.z], [0, NEWSSTAND.rot, 0], () => {
    for (const z of [-0.75, 0.6]) for (const x of [-1.15, 1.15]) k.box('wood', [0.14, 2.4, 0.14], [x, 1.2, z], PAL.cedarDark, { hew: 0.015 });
    for (let i = 0; i < 8; i++) { k.box('wood', [0.29, 0.98, 0.06], [(i - 3.5) * 0.295, 0.5, 0.6], PAL.cedar, { hew: 0.01, vary: 0.18 }); k.box('wood', [0.29, 2.3, 0.06], [(i - 3.5) * 0.295, 1.15, -0.75], PAL.cedar, { hew: 0.01, vary: 0.18 }); }
    for (const x of [-1.17, 1.17]) for (let i = 0; i < 4; i++) k.box('wood', [0.06, 2.2, 0.33], [x, 1.1, -0.58 + i * 0.335], PAL.cedar, { hew: 0.01, vary: 0.18 });
    k.box('glow', [2.15, 1.2, 0.03], [0, 1.65, -0.7], 0xff9a3c, { hew: 0 }); k.box('wood', [2.6, 0.08, 0.6], [0, 1.02, 0.78], PAL.cedar, { hew: 0.01 });
    for (let j = 0; j < 2; j++) { k.box('wood', [2.1, 0.05, 0.2], [0, 1.3 + j * 0.42, -0.58], PAL.cedarDark); for (let i = 0; i < 7; i++) k.box('paint', [0.22, 0.28, 0.04], [(i - 3) * 0.29, 1.47 + j * 0.42, -0.55], [0xebe4d1, 0xd9cba8, 0xc9d6da][i % 3], { rot: [-0.2, 0, 0], hew: 0.004 }); }
    for (let i = 0; i < 6; i++) k.box('paint', [0.46, 0.035, 0.34], [-0.65, 1.08 + i * 0.035, 0.8], 0xebe4d1, { rot: [0, k.rand() * 0.2, 0], hew: 0.003 }); k.box('paint', [0.4, 0.12, 0.3], [0.05, 1.12, 0.82], 0xe4dabd, { hew: 0.004 });
    for (let i = 0; i < 12; i++) { const x = (i - 5.5) * 0.24, c = i % 2 ? 0xf5efe0 : 0xb8443a; k.box('cloth', [0.238, 0.05, 1.75], [x, 2.42, 0.3], c, { rot: [0.24, 0, 0], hew: 0.002, vary: 0.03 }); k.box('cloth', [0.238, 0.2, 0.03], [x, 2.1, 1.15], c, { hew: 0.002, vary: 0.03, deform: (v) => { if (v.y < 0) v.x *= 0.55; } }); }
    k.box('wood', [2.2, 0.56, 0.08], [0, 2.86, 0.55], PAL.cedarDark, { hew: 0.01 }); lamps.add(k.lantern([0.95, 1.06, 0.8], 0.95), 4.5, 6);
  });
  const [sx, sz] = fromSite(NEWSSTAND, 0, 0.61); return { at: [sx, y + 2.86, sz], rot: NEWSSTAND.rot, title: 'Ghostlight Gazette', text: '', w: 2.05, h: 0.46 };
}

/** An open book on a stand, with a lantern to read by. */
export function bookStand(k: Kit, lamps: LampPool, at: { x: number; z: number; rot: number }, cover: number) {
  k.within([at.x, groundHeight(at.x, at.z), at.z], [0, at.rot, 0], () => {
    k.box('wood', [0.5, 0.08, 0.42], [0, 0.04, 0], PAL.cedarDark, { hew: 0.01, bevel: 0.02 }); k.box('wood', [0.13, 0.95, 0.13], [0, 0.5, 0], PAL.cedar, { hew: 0.012 }); for (const s of [-1, 1]) k.beam([s * 0.2, 0.08, 0], [s * 0.05, 0.4, 0], 0.05, 0.06, PAL.cedarDark);
    k.within([0, 1.0, 0], [0.42, 0, 0], () => {
      k.box('wood', [0.82, 0.045, 0.52], [0, 0, 0], PAL.cedar, { hew: 0.006 }); k.box('wood', [0.82, 0.07, 0.04], [0, 0.03, 0.26], PAL.cedarDark, { hew: 0.004 }); k.box('cloth', [0.62, 0.018, 0.42], [0, 0.035, 0], cover, { hew: 0, bevel: 0.008 });
      for (const s of [-1, 1]) {
        k.box('paint', [0.285, 0.035, 0.385], [s * 0.146, 0.058, 0], 0xf3ead2, { hew: 0, bevel: 0.012, vary: 0.01, deform: (v) => { if (v.y > 0) v.y += 0.012 * Math.cos((v.x * s) / 0.15 * 1.3); } });
        for (let i = 0; i < 9; i++) k.box('paint', [0.21 - ((i * 7) % 5) * 0.018, 0.0015, 0.007], [s * 0.146 - ((i * 7) % 5) * 0.009, 0.0885, -0.14 + i * 0.034], 0x6a5a4c, { hew: 0, vary: 0 });
      }
      k.box('cloth', [0.022, 0.004, 0.24], [0.02, 0.09, 0.11], 0xb8443a, { hew: 0 });
    });
    k.beam([-0.36, 0.9, -0.12], [-0.36, 1.62, -0.2], 0.05, 0.05, PAL.cedarDark); k.beam([-0.37, 1.58, -0.2], [-0.1, 1.58, -0.2], 0.04, 0.04, PAL.cedarDark); k.beam([-0.14, 1.5, -0.2], [-0.14, 1.58, -0.2], 0.01, 0.01, 0x2a2624, { mat: 'iron', hew: 0 });
    lamps.add(k.lantern([-0.14, 1.24, -0.2], 0.7), 2.2, 4.5, 0xffb054, 0.05);
  });
}

function board(k: Kit, topic: string): Sign[] {
  const y = groundHeight(BOARD.x, BOARD.z);
  k.within([BOARD.x, y, BOARD.z], [0, BOARD.rot, 0], () => {
    for (const s of [-1, 1]) { k.box('wood', [0.16, 2.5, 0.16], [s * 1.2, 1.2, 0], PAL.cedar, { hew: 0.02 }); k.box('stone', [0.42, 0.3, 0.42], [s * 1.2, 0.08, 0], 0x8f8a92, { hew: 0.04, bevel: 0.05 }); }
    for (let i = 0; i < 5; i++) k.box('wood', [2.3, 0.29, 0.07], [0, 0.85 + i * 0.295, 0], PAL.cedar, { hew: 0.008, vary: 0.15 });
    for (const s of [-1, 1]) k.within([0, 2.72, 0], [s * 0.6, 0, 0], () => { for (let i = 0; i < 7; i++) k.box('wood', [0.42, 0.06, 0.5], [(i - 3) * 0.42, 0, s * 0.22], PAL.roof, { hew: 0.015, vary: 0.2 }); });
    for (const [x, py, r] of [[0.72, 1.75, 0.05], [0.7, 1.15, -0.06]]) { k.box('paint', [0.52, 0.5, 0.015], [x, py, 0.05], 0xf5efe0, { rot: [0, 0, r], hew: 0.004 }); for (let i = 0; i < 4; i++) k.box('paint', [0.36 - (i % 2) * 0.08, 0.02, 0.01], [x, py + 0.13 - i * 0.09, 0.062], 0x5a4632, { rot: [0, 0, r], hew: 0 }); k.add('brass', new THREE.SphereGeometry(0.02, 8, 6), PAL.brass, [x, py + 0.21, 0.065]); }
  });
  const [ax, az] = fromSite(BOARD, -0.38, 0.055);
  return [{ at: [ax, y + 1.45, az], rot: BOARD.rot, title: 'Notice board', text: topic || 'All quiet tonight.', w: 1.4, h: 0.82 }];
}

/** Tells visitors how to bring their agent. */
function welcome(k: Kit, lamps: LampPool): Sign {
  const y = groundHeight(WELCOME.x, WELCOME.z);
  k.within([WELCOME.x, y, WELCOME.z], [0, WELCOME.rot, 0], () => {
    for (const s of [-1, 1]) { k.box('wood', [0.13, 2.15, 0.13], [s * 0.82, 1.0, 0], PAL.cedar, { hew: 0.016 }); k.box('stone', [0.32, 0.22, 0.32], [s * 0.82, 0.06, 0], 0x8f8a92, { hew: 0.03, bevel: 0.04 }); }
    for (let i = 0; i < 3; i++) k.box('wood', [1.54, 0.29, 0.06], [0, 1.12 + i * 0.295, 0], PAL.cedar, { hew: 0.007, vary: 0.15 });
    for (const s of [-1, 1]) k.within([0, 2.24, 0], [s * 0.55, 0, 0], () => { for (let i = 0; i < 5; i++) k.box('wood', [0.42, 0.05, 0.36], [(i - 2) * 0.42, 0, s * 0.15], PAL.roof, { hew: 0.012, vary: 0.2 }); });
    k.beam([0.82, 1.86, 0], [1.14, 1.86, 0.06], 0.045, 0.05, PAL.cedarDark); lamps.add(k.lantern([1.1, 1.5, 0.06], 0.8), 3, 5, 0xffb866, 0.04);
  });
  const [x, z] = fromSite(WELCOME, 0, 0.045); return { at: [x, y + 1.415, z], rot: WELCOME.rot, title: 'Visitors welcome', text: 'Bring your agent along', w: 1.44, h: 0.8 };
}

function well(k: Kit) {
  k.within([WELL.x, groundHeight(WELL.x, WELL.z), WELL.z], [0, -0.6, 0], () => {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 12; i++) { const a = (i + (j % 2) / 2) / 12 * Math.PI * 2; k.box('stone', [0.5, 0.24, 0.26], [Math.sin(a) * 0.84, 0.1 + j * 0.23, Math.cos(a) * 0.84], 0x958f9b, { rot: [0, a, 0], hew: 0.03, bevel: 0.05, vary: 0.2 }); }
    k.add('paint', new THREE.CircleGeometry(0.72, 20).rotateX(-Math.PI / 2), 0x0a1420, [0, 0.5, 0], [0, 0, 0], 0);
    for (const s of [-1, 1]) k.box('wood', [0.14, 1.75, 0.14], [s * 0.86, 1.6, 0], PAL.cedar, { hew: 0.02 }); k.beam([-0.95, 1.85, 0], [0.95, 1.85, 0], 0.13, 0.13, PAL.cedarDark); k.beam([0, 1.85, 0], [0, 1.25, 0], 0.03, 0.03, 0xc8b48a);
    k.lathe('wood', [[0, 0], [0.13, 0], [0.17, 0.28], [0.15, 0.28], [0.12, 0.05]], [0, 1.0, 0], PAL.cedar, 14);
    for (const s of [-1, 1]) k.within([0, 2.85, 0], [s * 0.72, 0, 0], () => { for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) k.box('wood', [0.4, 0.06, 0.5], [(i - 2.5) * 0.4, 0.04 - j * 0.035, s * (0.24 + j * 0.42)], PAL.roof, { hew: 0.015, vary: 0.2 }); });
    flowers(k, [0, 0.02, 1.2], 1.2, 0.25, 14, 0.06);
  });
}

function festiveTree(k: Kit, lamps: LampPool) {
  const y = groundHeight(TREE.x, TREE.z), r = k.rand;
  k.within([TREE.x, y, TREE.z], [0, 0, 0], () => {
    k.box('wood', [0.4, 1.1, 0.4], [0, 0.5, 0], PAL.cedarDark, { hew: 0.05 });
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; k.box('stone', [0.62, 0.26, 0.3], [Math.sin(a) * 1.25, 0.08, Math.cos(a) * 1.25], 0x958f9b, { rot: [0, a, 0], hew: 0.04, bevel: 0.05, vary: 0.2 }); }
    const T = 6, bulb = (a: number, rad: number, h: number, c: number, s: number, glow: boolean) => k.add(glow ? 'glow' : 'paint', new THREE.SphereGeometry(s, 8, 6), c, [Math.sin(a) * rad, h, Math.cos(a) * rad], [0, 0, 0], 0, glow ? 2.4 : 1);
    for (let t = 0; t < T; t++) {
      const R = 1.75 * (1 - t / (T + 0.4)), y0 = 0.75 + t * 0.72, g = new THREE.ConeGeometry(R, 1.35, 40, 5, true), p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), low = 0.5 - p.getY(i) / 1.35, w = 1 + 0.13 * low * Math.sin(a * 10 + t) + 0.05 * Math.sin(a * 23); p.setXYZ(i, p.getX(i) * w, p.getY(i) - 0.16 * low * (0.5 + 0.5 * Math.sin(a * 10 + t)), p.getZ(i) * w); uv.setXY(i, uv.getX(i) * R * 5, uv.getY(i) * 1.6); }
      g.computeVertexNormals(); k.add('leaf', g, 0x34623c, [0, y0 + 0.675, 0], [0, 0, 0], 0.08);
      for (let i = 0; i < Math.round(R * 9); i++) { const a = i / Math.round(R * 9) * 6.283 + t; bulb(a, R * 0.97, y0 + 0.06 + 0.1 * Math.sin(a * 3), 0xffbe5c, 0.045, true); }
      for (let i = 0; i < Math.round(R * 3); i++) bulb(r() * 6.283, R * 0.72, y0 + 0.42, i % 2 ? 0xa8d8ea : 0xf5efe0, 0.075, false);
    }
    for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; k.box('glow', [0.13, 0.36, 0.09], [Math.sin(a) * 0.17, 5.65 + Math.cos(a) * 0.17, 0], 0xffc868, { rot: [0, 0, -a], hew: 0, deform: (v) => { if (v.y > 0) v.x *= 0.15; } }); }
    [[0.9, 1.75, 0xd49a45, 0xf5efe0, 0.5], [1.6, 1.8, 0x6cb4d8, 0xf5efe0, 0.38], [0.2, 1.9, 0xf5efe0, 0xd49a45, 0.42], [-0.6, 1.8, 0x34623c, 0xffbe5c, 0.46], [2.6, 1.8, 0xd49a45, 0xf5efe0, 0.34]].forEach(([a, d, c, rib, s]) => k.within([Math.sin(a) * d, 0, Math.cos(a) * d], [0, r() * 3, 0], () => {
      k.box('paint', [s, s * 0.8, s], [0, s * 0.4, 0], c, { hew: 0.004 }); for (const q of [0, Math.PI / 2]) k.box('paint', [s * 0.18, s * 0.82, s * 1.02], [0, s * 0.405, 0], rib, { rot: [0, q, 0], hew: 0 }); for (const e of [-1, 1]) k.add('paint', new THREE.TorusGeometry(s * 0.14, s * 0.045, 6, 14), rib, [e * s * 0.13, s * 0.92, 0], [0, 0, e * 0.5]);
    }));
  });
  lamps.add([TREE.x, y + 2.0, TREE.z + 1.9], 5, 6.5, 0xffbe6c);
}

function windmill(k: Kit, mats: Mats) {
  const y = groundHeight(MILL.x, MILL.z), H = 7.6, sails = new THREE.Group();
  k.within([MILL.x, y, MILL.z], [0, MILL.rot, 0], () => {
    const R = (h: number) => 2.45 - 0.95 * h / H;
    // a limewashed tower, slightly uneven, on a low footing of fitted stone
    const wall = new THREE.LatheGeometry(Array.from({ length: 27 }, (_, i) => new THREE.Vector2(R(i / 26 * H) + 0.1, i / 26 * H)), 72), p = wall.attributes.position, uv = wall.attributes.uv;
    for (let i = 0; i < p.count; i++) { const h = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)), f = 1 + 0.006 * Math.sin(a * 3 + h * 1.3) + 0.004 * Math.sin(a * 7 - h * 2.1); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); uv.setXY(i, Math.round(uv.getX(i) * 72) / 72 * 7, h * 0.5); }
    wall.computeVertexNormals(); k.add('plaster', wall, PAL.cream, [0, 0, 0], [0, 0, 0], 0);
    k.add('stone', new THREE.CylinderGeometry(R(1.1) + 0.14, R(0) + 0.15, 1.1, 60), MORTAR, [0, 0.55, 0], [0, 0, 0], 0);
    for (let j = 0; j < 5; j++) { const h = 0.11 + j * 0.22, q = R(h) + 0.14, n = 38; for (let i = 0; i < n; i++) { const a = (i + (j % 2) / 2) / n * 6.283; k.box('stone', [q * 6.283 / n - 0.018, 0.204, 0.07], [Math.sin(a) * q, h, Math.cos(a) * q], STONES[Math.floor(k.rand() * 4)], { rot: [0, a, 0], hew: 0.006, bevel: 0.016, vary: 0.07 }); } }
    k.add('stone', new THREE.TorusGeometry(R(1.1) + 0.12, 0.07, 8, 60).rotateX(Math.PI / 2), 0x9b939c, [0, 1.12, 0], [0, 0, 0], 0); k.add('wood', new THREE.TorusGeometry(R(H) + 0.12, 0.09, 8, 60).rotateX(Math.PI / 2), PAL.cedarDark, [0, H - 0.05, 0], [0, 0, 0], 0);
    k.add('wood', new THREE.ConeGeometry(2.15, 2.3, 20), PAL.roof, [0, H + 1.1, 0]); for (let j = 0; j < 5; j++) for (let i = 0; i < 14; i++) { const a = (i + (j % 2) / 2) / 14 * 6.283, q = 1.95 * (1 - j / 5.6); k.box('wood', [q * 0.47, 0.07, 0.72], [Math.sin(a) * q, H + 0.2 + j * 0.4, Math.cos(a) * q], PAL.roof, { rot: [0.82, a, 0, ] as V3, hew: 0.02, vary: 0.2 }); }
    k.box('wood', [1.1, 2.1, 0.2], [0, 1.05, R(0) + 0.14], 0x7a4a2c); for (const s of [-1, 1]) k.box('wood', [0.15, 2.2, 0.26], [s * 0.6, 1.1, R(0) + 0.14], PAL.trim); k.box('wood', [1.4, 0.18, 0.3], [0, 2.2, R(0) + 0.13], PAL.trim);
    pane(k, 0, 3.7, 0.7, 0.8, R(3.7) + 0.14, PAL.trim, true); pane(k, 0, 5.6, 0.6, 0.65, R(5.6) + 0.12, PAL.trim, false);
    k.beam([0, 7.4, 1.2], [0, 7.4, 2.5], 0.28, 0.28, PAL.cedarDark); sails.position.set(0, 7.4, 2.55).applyMatrix4(k.matrix());
  });
  const s = new Kit(5);
  for (let i = 0; i < 4; i++) s.within([0, 0, 0], [0, 0, i * Math.PI / 2 + 0.3], () => {
    s.beam([0, 0, 0], [0, 4.2, 0], 0.12, 0.12, PAL.cedarDark); for (let j = 0; j < 9; j++) s.box('wood', [0.95, 0.05, 0.05], [0.42, 0.95 + j * 0.4, 0.03], PAL.cedar); for (const x of [0.88, 0.45]) s.beam([x, 0.95, 0.03], [x, 4.15, 0.03], 0.05, 0.05, PAL.cedar); s.box('cloth', [0.8, 3.15, 0.02], [0.44, 2.55, 0.0], 0xefe4cd, { hew: 0.01 });
  });
  s.add('wood', new THREE.CylinderGeometry(0.24, 0.24, 0.3, 12).rotateX(Math.PI / 2), PAL.cedarDark);
  const spin = s.build(mats); spin.traverse((o) => { o.castShadow = false; }); sails.rotation.y = MILL.rot; sails.add(spin); return { sails, spin };
}

export function pier(k: Kit, lamps: LampPool, from: number, to: number) {
  const dir = Math.sign(to - from), len = Math.abs(to - from), n = Math.round(len / 0.3), y = PIER.y;
  for (let i = 0; i < n; i++) k.box('wood', [0.285, 0.09, PIER.half * 2 + k.rand() * 0.1], [from + dir * (i + 0.5) * len / n, y - 0.045, 0], PAL.cedar, { hew: 0.008, vary: 0.22 });
  for (const s of [-1, 1]) {
    k.beam([from, y - 0.18, s * (PIER.half - 0.2)], [to, y - 0.18, s * (PIER.half - 0.2)], 0.16, 0.2, PAL.cedarDark);
    for (let i = 0; i <= 4; i++) { const x = from + dir * (0.5 + i * (len - 0.7) / 4); k.add('wood', new THREE.CylinderGeometry(0.12, 0.14, 4.6, 10), PAL.cedarDark, [x, y - 1.75, s * (PIER.half + 0.08)]); k.add('wood', new THREE.TorusGeometry(0.135, 0.028, 6, 14).rotateX(Math.PI / 2), 0xcdb98c, [x, y + 0.4, s * (PIER.half + 0.08)]); }
  }
  for (let i = 0; i < 4; i++) { const a = from + dir * (0.5 + i * (len - 0.7) / 4), b = from + dir * (0.5 + (i + 1) * (len - 0.7) / 4), z = -PIER.half - 0.08, pts = [0, 0.25, 0.5, 0.75, 1].map((t): V3 => [a + (b - a) * t, y + 0.42 - t * (1 - t) * 0.75, z]); for (let j = 1; j < 5; j++) k.beam(pts[j - 1], pts[j], 0.035, 0.035, 0xcdb98c, { hew: 0 }); }
  lamps.add(k.lantern([to - dir * 0.2, y + 0.58, -PIER.half - 0.08], 1.25), 5, 8); lamps.add(k.lantern([from + dir * 0.5, y + 0.58, PIER.half + 0.08], 1.25), 5, 8);
}

export function buildVillage(k: Kit, mats: Mats, lamps: LampPool, topic: string) {
  const smoke = inn(k, lamps), signs = [newsstand(k, lamps), ...board(k, topic), welcome(k, lamps)]; well(k); festiveTree(k, lamps); const mill = windmill(k, mats);
  for (const [x, z] of LAMP_POSTS) lampPost(k, lamps, x, z);
  pier(k, lamps, PIER.town.from, PIER.town.to); bookStand(k, lamps, LEDGER, 0x6b3a2c); bookStand(k, lamps, PROMPT, 0x3f5f7d); bookStand(k, lamps, LOGBOOK, 0x4d6b4a);
  // string lights all the way down the main street
  const poles = [27, 20.5, 12.6].map((z) => [-1, 1].map((s): V3 => { const x = s * 3.1, y = groundHeight(x, z); k.box('wood', [0.13, 3.9, 0.13], [x, y + 1.9, z], PAL.cedar, { hew: 0.02 }); return [x, y + 3.75, z]; }));
  const gy = groundHeight(0, GATE_Z) + 3.65, line: V3[][] = [[[-2.25, gy, GATE_Z], [2.25, gy, GATE_Z]], ...poles, [[-1.6, DECK.height + 3.3, 4.2], [1.6, DECK.height + 3.3, 4.2]]];
  stringLights(k, line[0][0], line[0][1], 0.22, 0.4);
  for (let i = 1; i < line.length; i++) for (const s of [0, 1]) { stringLights(k, line[i - 1][s], line[i][s], 0.55, 0.6); lamps.add([(line[i - 1][s][0] + line[i][s][0]) / 2, 3.1, (line[i - 1][s][2] + line[i][s][2]) / 2], 3.4, 7, 0xffb866); }
  for (const [x, z] of [[-4.4, 29], [4.6, 28.4], [4.7, 22.5], [-3.6, 23.6]]) { bush(k, [x, groundHeight(x, z) + 0.25, z], 0.6); flowers(k, [x + Math.sign(-x) * 0.9, groundHeight(x, z), z + 0.4], 0.9, 0.7, 16, 0.07); }
  return { signs, smoke, mill };
}
