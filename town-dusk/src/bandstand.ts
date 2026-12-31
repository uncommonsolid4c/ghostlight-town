import type { Kit } from './kit';
import { CylinderGeometry } from 'three';
import { PAL } from './kit';
import { BULB, DECK } from './layout';
import { stringLights } from './homely';

/** Octagonal bandstand with a shingled roof and string lights, as in Milo's town videos. */
export function buildBandstand(k: Kit) {
  const R = DECK.radius, H = DECK.height, S = Math.PI / 8, apo = R * Math.cos(S), half = Math.tan(S), wood = PAL.cedar, dark = PAL.cedarDark, cream = 0xf2e4c8;
  const lamps: { x: number; y: number; z: number }[] = [], postR = R - 0.42, postApo = postR * Math.cos(S), top = H + 3.3;
  const footlight: [number, number][] = [[0, 0], [0.1, 0], [0.1, 0.02], [0.05, 0.04], [0.045, 0.1], [0.07, 0.125], [0.07, 0.145], [0, 0.15]];

  for (let s = 0; s < 8; s++) k.within([0, 0, 0], [0, s * Math.PI / 4, 0], () => {
    const rows = 13, first = 0.42, step = (apo - first) / rows;
    for (let i = 0; i < rows; i++) {
      const c = first + (i + 0.5) * step, w = 2 * c * half;
      k.box('wood', [w - 0.012, 0.07, step - 0.014], [0, H - 0.035, c], wood, { hew: 0.004, bevel: 0.009, vary: 0.2, deform: (v) => { v.x *= (c + v.z) / c; } });
    }
    const L = 2 * apo * half, P = 2 * postApo * half;
    k.box('wood', [L + 0.1, 0.2, 0.13], [0, H - 0.15, apo + 0.02], dark, { hew: 0.012 });
    for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) k.box('stone', [L / 6 - 0.015, 0.24, 0.16], [(i - 2.5) * L / 6 + (j ? 0.06 : -0.03), 0.12 + j * 0.24, apo - 0.08], 0x968f9c, { hew: 0.025, bevel: 0.035, vary: 0.2 });
    for (const x of [0.75, -0.75]) k.lathe('brass', footlight, [x, H, apo - 0.2], PAL.brass);

    // eaves, brackets and a swag of lights on every side
    k.box('plaster', [P + 0.1, 0.22, 0.18], [0, top + 0.06, postApo], cream, { hew: 0.015 });
    for (const e of [-1, 1]) k.beam([e * (P / 2 - 0.04), top - 0.75, postApo], [e * (P / 2 - 0.68), top - 0.02, postApo], 0.1, 0.12, cream, { mat: 'plaster' });
    stringLights(k, [-P / 2, top - 0.08, postApo + 0.14], [P / 2, top - 0.08, postApo + 0.14], 0.3, 0.38);

    // roof
    const rise = 2.35, eave = postApo + 0.85, ang = Math.atan2(rise, eave), SL = Math.hypot(rise, eave), n = 8, st = SL / n, wide = Math.cos(ang) * half;
    k.within([0, top + 0.1 + rise, 0], [ang, 0, 0], () => {
      k.box('wood', [2 * SL / 2 * wide, 0.07, SL - 0.05], [0, 0, SL / 2], 0x7a5534, { hew: 0, deform: (v) => { v.x *= Math.max(0.02, (SL / 2 + v.z) / (SL / 2)); } });
      for (let j = 0; j < n; j++) {
        const c = (j + 0.5) * st, w = 2 * c * wide, q = Math.max(1, Math.round(w / 0.6));
        for (let i = 0; i < q; i++) {
          const ox = (i - (q - 1) / 2) * w / q;
          k.box('wood', [w / q - 0.012, 0.09, st * 1.36], [ox, 0.1 + k.rand() * 0.02, c], PAL.roof, { rot: [0.075, 0, 0], hew: 0.02, bevel: 0.02, vary: 0.22, deform: (v) => { v.x = (ox + v.x) * Math.max(0.05, (c + v.z) / c) - ox; } });
        }
      }
    });
    k.within([0, 0, 0], [0, S, 0], () => k.beam([0, top + 0.24 + rise, 0.05], [0, top + 0.17, eave / Math.cos(S)], 0.13, 0.13, PAL.roof, { hew: 0.015 }));

    if (s === 0) return; // front stays open for the steps
    const z = postApo;
    for (const [y, h] of [[0.16, 0.09], [0.86, 0.11]]) k.beam([-P / 2 + 0.1, H + y, z], [P / 2 - 0.1, H + y, z], 0.08, h, cream, { mat: 'plaster', hew: 0.01 });
    k.box('plaster', [0.09, 0.66, 0.08], [0, H + 0.51, z], cream);
    for (const e of [-1, 1]) for (const f of [-1, 1]) k.beam([e * P / 4 - 0.55, H + 0.5 - f * 0.3, z], [e * P / 4 + 0.55, H + 0.5 + f * 0.3, z], 0.05, 0.06, cream, { mat: 'plaster', hew: 0.006 });
    if (s % 2 === 0) { // benches inside the rail
      k.box('wood', [1.7, 0.07, 0.36], [0, H + 0.44, z - 0.35], wood); k.box('wood', [1.7, 0.2, 0.05], [0, H + 0.72, z - 0.14], wood);
      for (const x of [-0.7, 0.7]) k.box('wood', [0.09, 0.42, 0.32], [x, H + 0.21, z - 0.35], dark);
    }
  });

  for (let c = 0; c < 8; c++) {
    const a = S + c * Math.PI / 4;
    k.within([Math.sin(a) * postR, 0, Math.cos(a) * postR], [0, a, 0], () => {
      k.box('plaster', [0.2, 3.3, 0.2], [0, H + 1.65, 0], cream, { hew: 0.012, bevel: 0.03 });
      k.box('plaster', [0.29, 0.24, 0.29], [0, H + 0.12, 0], cream, { hew: 0.01, bevel: 0.03 });
      if ([0, 7, 2, 5].includes(c)) {
        k.box('brass', [0.05, 0.04, 0.16], [0, H + 1.5, 0.16], PAL.brass, { hew: 0 });
        lamps.push(k.lantern([0, H + 1.51, 0.24], 1.1));
      }
    });
  }
  for (let i = 0; i < 3; i++) k.box('stone', [2.5, 0.2, 0.42], [0, H - 0.12 - i * 0.2, apo + 0.26 + i * 0.36], 0xa09aa6, { hew: 0.025, bevel: 0.04, vary: 0.1 });
  k.add('wood', new CylinderGeometry(0.5, 0.5, 0.06, 8).rotateY(S), dark, [0, H - 0.02, 0]);
  for (const r of [0, Math.PI / 2]) k.box('plaster', [postApo * 2, 0.16, 0.14], [0, top + 0.06, 0], cream, { rot: [0, r, 0] });
  k.lathe('brass', [[0.16, 0], [0.1, 0.12], [0.05, 0.2], [0.09, 0.28], [0.05, 0.36], [0.012, 0.8], [0, 0.82]], [0, top + 2.45, 0], PAL.brass);

  // The Ghostlight
  const [bx, by, bz] = BULB;
  k.lathe('iron', [[0.014, by + 0.4], [0.014, top]], [bx, 0, bz], 0x3a2c20, 8);
  k.lathe('iron', [[0.0, 0.17], [0.27, 0.2], [0.275, 0.215], [0.15, 0.3], [0.09, 0.32], [0.085, 0.42], [0.05, 0.46], [0, 0.46]], [bx, by, bz], 0x6a5228, 32);
  return lamps;
}
