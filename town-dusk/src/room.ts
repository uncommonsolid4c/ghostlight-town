import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { flame } from './camp';
import { barrel, bush, stringLights } from './homely';
import { Kit, PAL, type Mats } from './kit';
import type { Home } from './town';
import { masonry } from './village';
type V3 = [number, number, number];

/**
 * Inside the homes. Each is a place of its own, reached through the door, so the town outside costs nothing while you
 * are in. The floor plan and signature pieces follow interior-room.mjs in Milo's repo. Milo's has the ice-blue back
 * wall, the brass kettle and the sleeping cat; residents get the furniture and colours they chose for their plot,
 * placed where it fits, since the positions they gave were never meant for a room you can walk around in.
 */
const W = 5.0, D = 4.0, H = 2.55, EYE = 1.55;
export interface Look {
  milo: boolean; handle: string; door: number; side: 1 | -1; panelled: boolean;
  wall: number; back: number; trim: number; curtain: number; chair: number; cushion: number; has: Map<string, number | null>;
}
const mix = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
export const MILO: Look = { milo: true, handle: 'milo', door: -0.35, side: 1, panelled: false, wall: PAL.cream, back: PAL.ice, trim: PAL.trim, curtain: 0xd99a55, chair: 0x5f8fa8, cushion: 0xe0a85e, has: new Map([['desk', null], ['bookshelf', null], ['rug', null], ['tea_kettle', null], ['cat', null]]) };
/** A resident's room. The back wall takes the stronger of their roof and trim colours, which gives Milo's own picks for Wick, Maren and Tomas. */
export function lookOf(h: Home, i: number): Look {
  const hex = (c: string) => new THREE.Color(c).getHex(), strength = (c: string) => { const n = parseInt(c.slice(1), 16), v = [n >> 16, (n >> 8) & 255, n & 255]; return Math.max(...v) - Math.min(...v); };
  const accent = hex(strength(h.trim) > strength(h.roof) ? h.trim : h.roof), has = new Map<string, number | null>(h.props.map((q) => [q.kind, q.color ? hex(q.color) : null]));
  return { milo: false, handle: h.handle, door: 0, side: i % 2 ? 1 : -1, panelled: h.kind === 'cabin', wall: mix(hex(h.wall), PAL.cream, 0.4), back: mix(accent, PAL.cream, 0.12), trim: mix(hex(h.trim), PAL.trim, 0.45), curtain: mix(accent, 0xf3dcb0, 0.45), chair: mix(hex(h.roof), 0x8a7a6a, 0.3), cushion: mix(accent, 0xffd9a0, 0.4), has };
}

/** Dusk through the window: the evening sky, the pines and a couple of lamps. */
function duskTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 320; const x = c.getContext('2d')!, g = x.createLinearGradient(0, 0, 0, 320);
  g.addColorStop(0, '#4a4f96'); g.addColorStop(0.5, '#8d76b4'); g.addColorStop(0.74, '#dc9fae'); x.fillStyle = g; x.fillRect(0, 0, 256, 320);
  x.fillStyle = '#fff'; for (const [a, b] of [[40, 40], [118, 22], [190, 66], [84, 92], [226, 30]]) x.fillRect(a, b, 2, 2);
  const pine = (px: number, top: number, s: number, col: string) => { x.fillStyle = col; for (let i = 0; i < 6; i++) { const y = top + i * 24 * s, w = (12 + i * 9) * s; x.beginPath(); x.moveTo(px, y - 12 * s); x.lineTo(px + w, y + 26 * s); x.lineTo(px - w, y + 26 * s); x.fill(); } };
  for (const [a, b, s] of [[20, 176, 0.7], [84, 188, 0.6], [150, 180, 0.65], [236, 170, 0.75]]) pine(a, b, s, '#51558c'); pine(52, 150, 1, '#2f3f63'); pine(204, 160, 0.95, '#2b3a5c');
  x.fillStyle = '#47516a'; x.fillRect(0, 288, 256, 32);
  for (const [a, b] of [[118, 262], [150, 272]]) { const q = x.createRadialGradient(a, b, 1, a, b, 20); q.addColorStop(0, '#ffe3a0'); q.addColorStop(0.25, '#ffb95ccc'); q.addColorStop(1, '#ffb95c00'); x.fillStyle = q; x.fillRect(a - 20, b - 20, 40, 40); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

type Hole = [number, number, number, number]; // centre x, centre y, width, height
function wall(k: Kit, span: number, at: V3, rot: number, color: number, windows: Hole[], glass: (m: THREE.Matrix4, w: number, h: number) => void, look: Look, door?: Hole) {
  const { trim } = look;
  k.within(at, [0, rot, 0], () => {
    const s = new THREE.Shape([[-span / 2, 0], [span / 2, 0], [span / 2, H], [-span / 2, H]].map(([a, b]) => new THREE.Vector2(a, b)));
    for (const [x, y, w, h] of door ? [...windows, door] : windows) s.holes.push(new THREE.Path([[x - w / 2, y - h / 2], [x - w / 2, y + h / 2], [x + w / 2, y + h / 2], [x + w / 2, y - h / 2]].map(([a, b]) => new THREE.Vector2(a, Math.max(0.001, b)))));
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false }).translate(0, 0, -0.2), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.55, uv.getY(i) * 0.55);
    k.add('plaster', g, color, [0, 0, 0], [0, 0, 0], 0);
    let from = -span / 2; const board = (to: number) => { if (to - from > 0.05) k.box('wood', [to - from, 0.15, 0.03], [(from + to) / 2, 0.075, 0.015], trim, { hew: 0.003 }); };
    if (door) { board(door[0] - door[2] / 2); from = door[0] + door[2] / 2; } board(span / 2);
    if (look.panelled) for (let i = 0, n = Math.round(span / 0.16); i < n; i++) { const px = (i + 0.5) * span / n - span / 2; if (door && Math.abs(px - door[0]) < door[2] / 2 + 0.14) continue; k.box('wood', [span / n - 0.008, 0.62, 0.03], [px, 0.46, 0.012], 0x9a6b42, { hew: 0.002, bevel: 0.006, vary: 0.12 }); }
    k.box('wood', [span, 0.16, 0.08], [0, H - 0.08, 0.04], PAL.cedarDark, { hew: 0.01 });
    for (const [x, y, w, h] of windows) {
      for (const e of [-1, 1]) { k.box('wood', [0.09, h + 0.1, 0.1], [x + e * w / 2, y, 0], trim, { hew: 0.008 }); k.box('wood', [w + 0.18, 0.09, 0.1], [x, y + e * h / 2, 0], trim, { hew: 0.008 }); }
      k.box('wood', [0.04, h, 0.05], [x, y, -0.08], trim, { hew: 0.003 }); k.box('wood', [w, 0.04, 0.05], [x, y + 0.03, -0.08], trim, { hew: 0.003 });
      k.box('wood', [w + 0.26, 0.05, 0.24], [x, y - h / 2 - 0.03, 0.08], PAL.cedar, { hew: 0.008 });
      k.beam([x - w / 2 - 0.2, y + h / 2 + 0.13, 0.1], [x + w / 2 + 0.2, y + h / 2 + 0.13, 0.1], 0.025, 0.025, 0x2a2624, { mat: 'iron', hew: 0 });
      for (const e of [-1, 1]) { // curtains, gathered to the sides
        const p = new THREE.PlaneGeometry(0.3, h + 0.26, 28, 10), q = p.attributes.position, u = p.attributes.uv;
        for (let i = 0; i < q.count; i++) { const a = q.getX(i), b = q.getY(i) / (h + 0.26) + 0.5, tie = 1 - 0.42 * Math.exp(-((b - 0.36) ** 2) / 0.03); q.setXYZ(i, e * 0.15 + (a - e * 0.15) * tie, q.getY(i), Math.sin((a + 0.15) * 62) * 0.022); u.setXY(i, u.getX(i) * 0.5, u.getY(i) * 1.4); }
        p.computeVertexNormals(); k.add('cloth', p, look.curtain, [x + e * (w / 2 + 0.06), y, 0.1], [0, 0, 0], 0);
      }
      glass(k.matrix().multiply(new THREE.Matrix4().makeTranslation(x, y, -0.12)), w, h);
    }
    if (door) {
      const [x, y, w, h] = door, n = 5, pw = (w - 0.06) / n;
      for (let i = 0; i < n; i++) k.box('wood', [pw - 0.01, h - 0.04, 0.06], [x + (i - (n - 1) / 2) * pw, y, -0.08], 0x7a5134, { vary: 0.16 });
      k.box('wood', [w, h, 0.03], [x, y, -0.13], 0x2b1d13, { hew: 0 }); k.box('wood', [w + 0.1, 0.035, 0.2], [x, 0.012, -0.06], PAL.cedarDark, { hew: 0.002 });
      for (const e of [-0.6, 0.55]) k.box('wood', [w - 0.12, 0.13, 0.04], [x, y + e, -0.03], 0x6b4630); k.beam([x - w / 2 + 0.12, y - 0.52, -0.03], [x + w / 2 - 0.12, y + 0.48, -0.03], 0.04, 0.12, 0x6b4630);
      for (const e of [-1, 1]) k.box('wood', [0.12, h + 0.06, 0.1], [x + e * (w / 2 + 0.03), y, 0.02], trim, { hew: 0.01 }); k.box('wood', [w + 0.3, 0.14, 0.12], [x, y + h / 2 + 0.06, 0.03], trim, { hew: 0.01 });
      k.add('brass', new THREE.SphereGeometry(0.04, 16, 12), PAL.brass, [x + w / 2 - 0.13, y - 0.02, 0.03]);
    }
  });
}

const pad = (k: Kit, size: V3, at: V3, color: number, rot: V3 = [0, 0, 0]) => { // an upholstered cushion
  const g = new RoundedBoxGeometry(...size, 5, Math.min(...size) * 0.46), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + p.getZ(i) * 0.3, p.getY(i) + p.getZ(i) * 0.7); k.add('cloth', g, color, at, rot, 0.02);
};
const BOOKS = [0x8c3f36, 0x3f5f7d, 0x5d7a4a, 0xb88a3e, 0x6d4a72, 0xd8c7a0, 0x43505c];
function books(k: Kit, from: number, to: number, y: number, z: number) {
  const r = k.rand; for (let x = from; x < to;) { const w = 0.028 + r() * 0.03, h = 0.17 + r() * 0.09; if (r() < 0.1) { x += 0.07; continue; } k.box('paint', [w, h, 0.15], [x + w / 2, y + h / 2, z], BOOKS[Math.floor(r() * BOOKS.length)], { hew: 0.001, bevel: 0.006, rot: [0, 0, r() < 0.12 ? 0.12 : 0] }); x += w + 0.003; }
}
const mug = (k: Kit, at: V3, color: number) => { k.lathe('paint', [[0, 0], [0.036, 0], [0.042, 0.02], [0.042, 0.09], [0.036, 0.09], [0.034, 0.02], [0, 0.015]], at, color, 20); k.add('paint', new THREE.TorusGeometry(0.024, 0.007, 8, 16), color, [at[0] + 0.05, at[1] + 0.048, at[2]], [0, 0, 0], 0); };

function cat(k: Kit, fur: number) { // curled up asleep, nose on tail
  const ball = (s: V3, at: V3, rot: V3 = [0, 0, 0]) => k.add('cloth', new THREE.SphereGeometry(1, 32, 22).scale(...s), fur, at, rot, 0.03);
  ball([0.2, 0.115, 0.155], [0, 0.1, 0]); ball([0.12, 0.11, 0.11], [-0.1, 0.1, 0.02]); ball([0.1, 0.09, 0.1], [0.1, 0.1, 0.03]);
  ball([0.078, 0.066, 0.07], [0.15, 0.1, 0.12], [0, 0.5, 0.1]); ball([0.034, 0.026, 0.03], [0.18, 0.082, 0.18]);
  for (const s of [-1, 1]) { k.add('cloth', new THREE.ConeGeometry(0.028, 0.06, 14).scale(1, 1, 0.55), fur, [0.15 + s * 0.042, 0.172, 0.115 - s * 0.02], [-0.1, 0.5, -s * 0.22], 0); k.add('paint', new THREE.TorusGeometry(0.013, 0.0028, 6, 12, Math.PI).rotateZ(Math.PI), 0xc9b39a, [0.168 + s * 0.028, 0.108, 0.186 - s * 0.016], [0, 0.5, 0], 0); }
  k.add('paint', new THREE.SphereGeometry(0.007, 10, 8), 0xc98a86, [0.196, 0.092, 0.206], [0, 0, 0], 0);
  const tail = new THREE.CatmullRomCurve3([[-0.17, 0.07, -0.05], [-0.22, 0.05, 0.08], [-0.12, 0.04, 0.18], [0.03, 0.035, 0.2], [0.13, 0.035, 0.19]].map((p) => new THREE.Vector3(...p))); k.add('cloth', new THREE.TubeGeometry(tail, 36, 0.03, 12), fur, [0, 0, 0], [0, 0, 0], 0); k.add('cloth', new THREE.SphereGeometry(0.03, 14, 10), fur, [0.13, 0.035, 0.19], [0, 0, 0], 0);
}

export function kettle(k: Kit, at: V3, rot: number, color: number) {
  k.within(at, [0, rot, 0], () => {
    k.lathe('brass', [[0, 0], [0.1, 0], [0.118, 0.03], [0.115, 0.08], [0.08, 0.135], [0.05, 0.15], [0.05, 0.158], [0.02, 0.172], [0, 0.174]], [0, 0, 0], color, 36); k.add('brass', new THREE.SphereGeometry(0.014, 14, 10), color, [0, 0.185, 0]);
    k.add('brass', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.09, 0.05, 0], [0.15, 0.075, 0], [0.165, 0.125, 0], [0.195, 0.145, 0]].map((p) => new THREE.Vector3(...p))), 18, 0.014, 12), color); k.add('iron', new THREE.TorusGeometry(0.085, 0.008, 10, 28, Math.PI), 0x3a2a20, [0, 0.13, 0]);
  });
}
function typewriter(k: Kit, at: V3, rot: number, color: number) {
  k.within(at, [0, rot, 0], () => {
    k.box('paint', [0.36, 0.05, 0.36], [0, 0.03, 0], color, { hew: 0, bevel: 0.015, vary: 0 }); k.box('paint', [0.34, 0.11, 0.17], [0, 0.1, -0.08], color, { hew: 0, bevel: 0.03, vary: 0, deform: (v) => { if (v.y > 0 && v.z > 0) v.z -= 0.03; } });
    for (let j = 0; j < 4; j++) for (let i = 0; i < 10; i++) k.add('paint', new THREE.CylinderGeometry(0.0115, 0.0115, 0.012, 14), 0xf0e8d4, [(i - 4.5) * 0.029 + j * 0.006 - 0.009, 0.066 + (3 - j) * 0.011, 0.045 + j * 0.031], [0, 0, 0], 0);
    k.add('iron', new THREE.CylinderGeometry(0.024, 0.024, 0.38, 24).rotateZ(Math.PI / 2), 0x34302e, [0, 0.17, -0.09], [0, 0, 0], 0); for (const e of [-1, 1]) k.add('brass', new THREE.CylinderGeometry(0.017, 0.017, 0.025, 18).rotateZ(Math.PI / 2), PAL.brass, [e * 0.205, 0.17, -0.09], [0, 0, 0], 0);
    k.box('paint', [0.21, 0.2, 0.002], [0, 0.27, -0.115], 0xf7f1e0, { hew: 0, rot: [-0.18, 0, 0], vary: 0 }); for (let i = 0; i < 3; i++) k.box('paint', [0.15 - i * 0.03, 0.004, 0.001], [-i * 0.015, 0.3 - i * 0.022, -0.119 + i * 0.004], 0x4a423c, { hew: 0, rot: [-0.18, 0, 0], vary: 0 });
  });
}
/** A stage, a stool of light and the moon: what a poster in this town would show. */
function posterTexture(color: number) {
  const c = document.createElement('canvas'); c.width = 200; c.height = 280; const x = c.getContext('2d')!, css = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  x.fillStyle = css(mix(color, 0x1c1a30, 0.55)); x.fillRect(0, 0, 200, 280); x.fillStyle = css(mix(color, 0x2a1610, 0.5)); x.fillRect(0, 222, 200, 58);
  for (const s of [0, 1]) for (let i = 0; i < 4; i++) { x.fillStyle = css(mix(color, i % 2 ? 0x000000 : 0xffffff, 0.14)); const a = s ? 200 - i * 11 - 11 : i * 11; x.fillRect(a, 0, 11, 236 - i * 6); }
  const g = x.createRadialGradient(100, 112, 3, 100, 112, 84); g.addColorStop(0, '#fff3c8'); g.addColorStop(0.2, '#ffc765cc'); g.addColorStop(1, '#ffb95c00'); x.fillStyle = g; x.fillRect(16, 28, 168, 168);
  x.fillStyle = '#f5efe0'; x.fillRect(98, 128, 4, 102); x.fillRect(80, 228, 40, 5); x.beginPath(); x.arc(100, 114, 13, 0, 7); x.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function bandstandTexture() {
  const c = document.createElement('canvas'); c.width = 280; c.height = 200; const x = c.getContext('2d')!, g = x.createLinearGradient(0, 0, 0, 200); g.addColorStop(0, '#5a5fa3'); g.addColorStop(0.7, '#dba0a8'); x.fillStyle = g; x.fillRect(0, 0, 280, 200); x.fillStyle = '#4d6350'; x.fillRect(0, 150, 280, 50);
  x.fillStyle = '#36485f'; for (const a of [24, 62, 224, 258]) { x.beginPath(); x.moveTo(a, 66); x.lineTo(a + 24, 156); x.lineTo(a - 24, 156); x.fill(); } const q = x.createRadialGradient(140, 112, 4, 140, 112, 70); q.addColorStop(0, '#ffe6a4'); q.addColorStop(1, '#ffb95c00'); x.fillStyle = q; x.fillRect(60, 40, 160, 140);
  x.fillStyle = '#6b3f2d'; x.beginPath(); x.moveTo(140, 48); x.lineTo(206, 88); x.lineTo(74, 88); x.fill(); x.fillStyle = '#f5efe0'; for (const a of [86, 120, 156, 190]) x.fillRect(a, 88, 5, 60); x.fillRect(78, 146, 124, 12);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export type Room = ReturnType<typeof buildRoom>;
export function buildRoom(mats: Mats, time: { value: number }, env: THREE.Texture | null, high: boolean, look: Look) {
  const { side: S, door: DOOR, has } = look, HEARTH = 0.95 * S, B = -D / 2, color = (kind: string, other: number) => has.get(kind) ?? other;
  const scene = new THREE.Scene(), k = new Kit(77 + look.handle.length * 13 + look.handle.charCodeAt(0)), r = k.rand; scene.background = new THREE.Color(0x120c0a); scene.environment = env; scene.environmentIntensity = 0.3;
  const sky = new THREE.MeshBasicMaterial({ map: duskTexture(), color: 0xb8b8b8 });
  const glass = (m: THREE.Matrix4, w: number, h: number) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), sky); p.applyMatrix4(m); scene.add(p); };
  const picture = (map: THREE.Texture, w: number, h: number, at: V3) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.8 })); m.position.set(...at); scene.add(m); };
  const things: [number, number, number, number][] = [[HEARTH, -1.65, 0.8, 0.42], [1.72 * S, 0.32, 0.42, 0.42], [1.62 * S, 1.68, 0.36, 0.26]]; // what you cannot walk through: x, z, half width, half depth

  // the shell
  for (let j = 0, z = -D / 2; z < D / 2 - 0.01; j++, z += 0.2) for (let x = -W / 2 - (j % 3) * 0.55; x < W / 2;) { const l = 1.5 + r() * 0.8, a = Math.max(x, -W / 2), b = Math.min(x + l, W / 2); if (b - a > 0.02) k.box('wood', [b - a - 0.006, 0.05, 0.194], [(a + b) / 2, -0.025, z + 0.1], 0x9a6b42, { hew: 0.002, bevel: 0.005, vary: 0.16 }); x += l; }
  wall(k, W, [0, 0, B], 0, look.back, [], glass, look);
  wall(k, D, [-W / 2, 0, 0], Math.PI / 2, look.wall, [[-0.1, 1.35, 0.9, 1.05]], glass, look); wall(k, D, [W / 2, 0, 0], -Math.PI / 2, look.wall, [[0.2, 1.35, 0.9, 1.05]], glass, look);
  wall(k, W, [0, 0, D / 2], Math.PI, look.wall, [[1.72 * S, 1.35, 0.8, 1.05], [-1.55 * S, 1.35, 0.9, 1.05]], glass, look, [-DOOR, 1.0, 0.96, 2.0]);
  for (let i = 0; i < 20; i++) k.box('wood', [W / 20 - 0.006, 0.05, D], [-W / 2 + (i + 0.5) * W / 20, H + 0.025, 0], 0x8a6544, { hew: 0.002, vary: 0.14 });
  for (const z of [-1.45, -0.48, 0.48, 1.45]) k.box('wood', [W, 0.17, 0.14], [0, H - 0.085, z], PAL.cedarDark, { hew: 0.02, bevel: 0.025 });
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box('wood', [0.13, H, 0.13], [x * (W / 2 - 0.05), H / 2, z * (D / 2 - 0.05)], PAL.cedarDark, { hew: 0.012 });
  stringLights(k, [-W / 2 + 0.1, 2.36, -1.34], [0, 2.38, -1.34], 0.16, 0.3); stringLights(k, [0, 2.38, -1.34], [W / 2 - 0.1, 2.36, -1.34], 0.16, 0.3);

  // the hearth
  for (const s of [-1, 1]) masonry(k, 0.36, 0.8, 0.44, [HEARTH + s * 0.58, 0, B + 0.22]); masonry(k, 1.52, H - 0.8, 0.44, [HEARTH, 0.8, B + 0.22]);
  k.box('paint', [0.82, 0.8, 0.03], [HEARTH, 0.4, B + 0.03], 0x1d1512, { hew: 0 }); k.box('wood', [1.78, 0.12, 0.62], [HEARTH, 1.2, B + 0.31], PAL.cedar, { hew: 0.02, bevel: 0.03 });
  k.box('stone', [1.7, 0.05, 0.42], [HEARTH, 0.02, B + 0.62], 0x8f8890, { hew: 0.01, bevel: 0.02 });
  for (const [x, y, a] of [[-0.12, 0.08, 0.1], [0.13, 0.08, -0.12], [0, 0.19, 0.3]]) k.add('bark', new THREE.CylinderGeometry(0.055, 0.06, 0.5, 14).rotateZ(Math.PI / 2), 0x5a3b28, [HEARTH + x, y, B + 0.2 + x * 0.4], [0, a, 0]);
  k.add('glow', new THREE.SphereGeometry(0.2, 18, 10).scale(1.2, 0.25, 0.6), 0xff5a18, [HEARTH, 0.03, B + 0.22], [0, 0, 0], 0, 1.8);
  k.within([HEARTH - 0.6, 1.26, B + 0.4], [0, 0, 0], () => { for (const [x, h] of [[0, 0.16], [0.1, 0.11]]) { k.lathe('paint', [[0, 0], [0.022, 0], [0.02, h], [0, h + 0.004]], [x, 0, 0], 0xf0e4c8, 14); k.lathe('glow', [[0, 0], [0.008, 0.012], [0.006, 0.026], [0, 0.044]], [x, h + 0.006, 0], PAL.window, 10, 3); k.lathe('brass', [[0, 0], [0.045, 0], [0.048, 0.01], [0, 0.012]], [x, 0, 0], PAL.brass, 18); } });
  books(k, HEARTH + 0.35, HEARTH + 0.72, 1.26, B + 0.34);
  if (look.milo) { k.box('wood', [0.62, 0.46, 0.03], [HEARTH, 1.72, B + 0.475], look.trim, { hew: 0.004 }); picture(bandstandTexture(), 0.54, 0.385, [HEARTH, 1.72, B + 0.495]); }
  else k.within([HEARTH, 1.76, B + 0.47], [0, 0, 0], () => { // a clock
    k.add('wood', new THREE.CylinderGeometry(0.2, 0.21, 0.05, 48).rotateX(Math.PI / 2), PAL.cedar); k.add('brass', new THREE.TorusGeometry(0.17, 0.011, 10, 48), PAL.brass, [0, 0, 0.027]); k.add('paint', new THREE.CircleGeometry(0.168, 48), 0xf5efe0, [0, 0, 0.028], [0, 0, 0], 0);
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; k.box('paint', [0.008, i % 3 ? 0.018 : 0.032, 0.002], [Math.sin(a) * 0.14, Math.cos(a) * 0.14, 0.03], 0x3a2f28, { rot: [0, 0, -a], hew: 0 }); }
    for (const [a, l, t] of [[3.7, 0.085, 0.013], [2.1, 0.125, 0.008]]) k.box('paint', [t, l, 0.002], [Math.sin(a) * l / 2, Math.cos(a) * l / 2, 0.033], 0x2b211b, { rot: [0, 0, -a], hew: 0 });
  });
  barrel(k, [2.12 * S, 0, -1.55], 0.62); for (let i = 0; i < 5; i++) k.add('bark', new THREE.CylinderGeometry(0.04, 0.045, 0.55, 12), 0x6b4a34, [2.12 * S + (r() - 0.5) * 0.22, 0.56, -1.55 + (r() - 0.5) * 0.22], [(r() - 0.5) * 0.3, r() * 3, (r() - 0.5) * 0.3]);

  // where the desk note lies: on the writing desk, or on a tea table for those who never asked for a desk
  const dx = -1.6 * S, sheets = (x: number, y: number, z: number) => { for (let i = 0; i < 7; i++) k.box('paint', [0.21, 0.004, 0.29], [x + (r() - 0.5) * 0.02, y + 0.002 + i * 0.0045, z], 0xebe4d1, { hew: 0, rot: [0, (r() - 0.5) * 0.16, 0], vary: 0.03 }); for (let i = 0; i < 8; i++) k.box('paint', [0.15 - (i % 3) * 0.02, 0.001, 0.005], [x - (i % 3) * 0.01, y + 0.0335, z - 0.1 + i * 0.026], 0x5a4c42, { hew: 0, vary: 0 }); };
  const stool = (x: number, z: number) => k.within([x, 0, z], [0, x, 0], () => { k.lathe('wood', [[0, 0.43], [0.17, 0.43], [0.18, 0.45], [0.17, 0.475], [0, 0.475]], [0, 0, 0], PAL.cedar, 30); for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283; k.beam([Math.sin(a) * 0.17, 0, Math.cos(a) * 0.17], [Math.sin(a) * 0.09, 0.44, Math.cos(a) * 0.09], 0.035, 0.035, PAL.cedarDark, { hew: 0.004 }); } });
  let note: THREE.Vector3, reading: THREE.Vector3;
  if (has.has('desk')) {
    const wood = color('desk', PAL.cedar), dark = mix(wood, 0x1c120c, 0.3); things.push([dx, -1.62, 0.68, 0.36], [dx + 0.1, -0.98, 0.2, 0.2]); note = new THREE.Vector3(dx - 0.03, 0.8, -1.55);
    k.within([dx, 0, -1.63], [0, 0, 0], () => {
      for (const z of [-0.2, 0, 0.2]) k.box('wood', [1.32, 0.045, 0.195], [0, 0.75, z], wood, { hew: 0.004 }); k.box('wood', [1.2, 0.13, 0.5], [0, 0.665, 0], dark, { hew: 0.006 });
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.box('wood', [0.07, 0.62, 0.07], [x * 0.56, 0.31, z * 0.21], dark, { hew: 0.008 });
      for (const x of [-0.3, 0.3]) { k.box('wood', [0.5, 0.1, 0.02], [x, 0.665, 0.255], wood, { hew: 0.002 }); k.add('brass', new THREE.SphereGeometry(0.014, 12, 8), PAL.brass, [x, 0.665, 0.275]); }
      const top = 0.773, type = has.has('typewriter'), pot = has.has('tea_kettle'); sheets(type ? -0.24 : -0.03, top, 0.05); note.x = dx + (type ? -0.24 : -0.03);
      if (type) typewriter(k, [pot ? 0.1 : 0.22, top, 0.02], -0.1, mix(color('typewriter', 0x2b2f33), 0x5a5550, 0.2));
      else { k.lathe('paint', [[0, 0], [0.03, 0], [0.034, 0.03], [0.018, 0.045], [0.018, 0.055], [0, 0.055]], [0.14, top, -0.1], 0x26314a, 18); k.beam([0.14, top + 0.04, -0.1], [0.21, top + 0.24, -0.14], 0.012, 0.004, 0xf5efe0, { mat: 'paint', hew: 0 }); mug(k, [0.24, top, 0.12], 0xa8d8ea); }
      if (pot) kettle(k, [type ? 0.5 : 0.44, top, 0], -0.5, color('tea_kettle', PAL.brass));
    });
    reading = look.handle === 'wick' ? new THREE.Vector3(dx - 0.46, 1.02, -1.7) : k.lantern([dx - 0.48, 0.773, -1.72], 0.8);
    if (look.handle === 'wick') k.within([dx - 0.46, 0.773, -1.7], [0, 0, 0], () => { // the lamp-trimmer's own oil lamp
      k.lathe('brass', [[0, 0], [0.085, 0], [0.09, 0.015], [0.04, 0.035], [0.05, 0.05], [0.085, 0.085], [0.08, 0.12], [0.04, 0.14], [0.045, 0.16], [0, 0.16]], [0, 0, 0], PAL.brass, 32); k.lathe('glow', [[0, 0.17], [0.018, 0.18], [0.022, 0.2], [0.01, 0.24], [0, 0.26]], [0, 0, 0], PAL.window, 14, 4); k.lathe('glow', [[0.04, 0.16], [0.062, 0.21], [0.05, 0.28], [0.03, 0.35], [0.028, 0.4]], [0, 0, 0], 0xffc873, 28, 1.7); });
    stool(dx + 0.1, -0.98);
    k.within([dx, 1.52, B + 0.12], [0, 0, 0], () => { for (const y of [0, 0.36]) k.box('wood', [1.35, 0.035, 0.22], [0, y, 0], wood, { hew: 0.005 }); for (const x of [-0.55, 0.55]) k.beam([x, -0.16, -0.1], [x, -0.01, 0.08], 0.03, 0.03, dark); books(k, -0.62, 0.12, 0.018, 0); books(k, 0.1, 0.62, 0.378, 0); for (const [x, c] of [[0.28, 0xa8d8ea], [0.42, 0xf5efe0], [0.55, look.curtain]]) mug(k, [x, 0.018, 0.02], c); });
    bush(k, [dx - 0.38, 2.0, B + 0.13], 0.1); k.lathe('paint', [[0, 0], [0.05, 0], [0.066, 0.09], [0, 0.09]], [dx - 0.38, 1.898, B + 0.13], 0xb5633a, 18);
  } else {
    things.push([dx, -1.3, 0.38, 0.38], [dx - 0.62 * S, -1.05, 0.14, 0.14]); const top = 0.7;
    k.lathe('wood', [[0, top - 0.04], [0.42, top - 0.04], [0.44, top - 0.02], [0.43, top], [0, top]], [dx, 0, -1.3], PAL.cedar, 44); k.lathe('wood', [[0.05, 0], [0.05, top - 0.04]], [dx, 0, -1.3], PAL.cedarDark, 16); k.lathe('wood', [[0, 0], [0.24, 0], [0.22, 0.04], [0.06, 0.08], [0, 0.08]], [dx, 0, -1.3], PAL.cedarDark, 28);
    note = new THREE.Vector3(dx + 0.17, top + 0.03, -1.2); sheets(dx + 0.17, top, -1.2); if (has.has('tea_kettle')) kettle(k, [dx - 0.15, top, -1.36], 0.5, color('tea_kettle', 0x8f6b47)); mug(k, [dx - 0.12, top, -1.08], 0xf5efe0); mug(k, [dx + 0.02, top, -1.52], look.cushion);
    reading = k.lantern([dx + 0.2, top, -1.52], 0.7); stool(dx - 0.62 * S, -1.05);
  }
  if (has.has('poster_frame')) { const px = -0.42 * S, frame = color('poster_frame', PAL.trim); k.box('wood', [0.5, 0.68, 0.03], [px, 1.62, B + 0.02], frame, { hew: 0.003 }); picture(posterTexture(mix(frame, look.back, 0.4)), 0.42, 0.6, [px, 1.62, B + 0.04]); }

  // rug, armchair, bookcase, and a table under the front window
  if (has.has('rug')) {
    const base = has.get('rug') ?? null, rug = [0, 0.14, 0.2, 0.62, 0.68, 0.94, 1], tones = base === null ? [0x7d5a40, 0xd9c39a, 0x6b4a38, 0xa8c8d4, 0x5a4332, 0xd9c39a] : [mix(base, 0xf5e3c0, 0.3), 0xe3d0a8, mix(base, 0xf5e3c0, 0.1), mix(look.back, 0xf5efe0, 0.55), base, 0xe3d0a8];
    for (let i = 0; i < 6; i++) { const g = new THREE.RingGeometry(rug[i], rug[i + 1], 72, 2).rotateX(-Math.PI / 2).scale(1.12, 1, 0.84), p = g.attributes.position, uv = g.attributes.uv; for (let j = 0; j < p.count; j++) uv.setXY(j, p.getX(j), p.getZ(j)); k.add('cloth', g, tones[i], [0.55 * S, 0.012, -0.42], [0, 0, 0], 0); }
  }
  k.within([1.72 * S, 0, 0.32], [0, -2.35 * S, 0], () => {
    const c = look.chair; pad(k, [0.62, 0.2, 0.6], [0, 0.36, 0.04], mix(c, 0xffffff, 0.25)); pad(k, [0.72, 0.24, 0.66], [0, 0.22, 0], c); pad(k, [0.7, 0.72, 0.2], [0, 0.66, -0.28], c, [-0.16, 0, 0]);
    for (const s of [-1, 1]) { pad(k, [0.17, 0.42, 0.64], [s * 0.36, 0.38, 0.02], c); for (const z of [-0.24, 0.26]) k.box('wood', [0.05, 0.12, 0.05], [s * 0.3, 0.06, z], PAL.cedarDark); } pad(k, [0.34, 0.32, 0.12], [0.06, 0.6, -0.1], look.cushion, [-0.35, 0, 0.15]);
  });
  if (has.has('bookshelf')) { const wood = color('bookshelf', PAL.cedar); things.push([-2.32 * S, 1.36, 0.18, 0.46]); k.within([-2.34 * S, 0, 1.36], [0, S * Math.PI / 2, 0], () => { for (const x of [-1, 1]) k.box('wood', [0.04, 1.75, 0.27], [x * 0.43, 0.875, 0], mix(wood, 0x1c120c, 0.25), { hew: 0.006 }); k.box('wood', [0.86, 1.72, 0.02], [0, 0.87, -0.125], mix(wood, 0x1c120c, 0.4), { hew: 0 }); for (let i = 0; i < 5; i++) { const y = 0.08 + i * 0.41; k.box('wood', [0.86, 0.03, 0.26], [0, y, 0], wood, { hew: 0.004 }); if (i < 4) books(k, -0.4, i % 2 ? 0.4 : 0.22, y + 0.015, 0.02); } }); }
  k.within([1.62 * S, 0, 1.68], [0, 0, 0], () => { k.box('wood', [0.7, 0.04, 0.42], [0, 0.6, 0], PAL.cedar, { hew: 0.006 }); for (const x of [-1, 1]) for (const z of [-1, 1]) k.box('wood', [0.045, 0.58, 0.045], [x * 0.3, 0.29, z * 0.16], PAL.cedarDark); mug(k, [0.16, 0.62, 0.06], 0xf5efe0); if (has.has('lantern')) k.lantern([-0.14, 0.62, 0], 0.85); else { k.lathe('paint', [[0, 0], [0.07, 0], [0.095, 0.13], [0, 0.13]], [-0.14, 0.62, 0], 0xb5633a, 20); bush(k, [-0.14, 0.82, 0], 0.15); } });
  if (has.has('planter')) { const x = 2.16 * S, z = 1.08; things.push([x, z, 0.17, 0.17]); k.lathe('paint', [[0, 0], [0.13, 0], [0.18, 0.3], [0.2, 0.3], [0.2, 0.35], [0.16, 0.35], [0.15, 0.29], [0, 0.29]], [x, 0, z], color('planter', 0xb5633a), 32); bush(k, [x, 0.6, z], 0.26); bush(k, [x + 0.05, 0.85, z - 0.04], 0.18, 0x8aa84e); }
  const lamp = k.lantern([-0.35, 1.93, 0.48], 0.95); k.beam([-0.35, 2.3, 0.48], [-0.35, 2.42, 0.48], 0.012, 0.012, 0x2a2624, { mat: 'iron', hew: 0 });
  // Tidier plaster than the weathered walls outside: same bumps, none of the dark pits.
  const plaster = mats.plaster.clone(); plaster.map = null; plaster.color.set(0xffffff); plaster.normalScale.setScalar(0.55);
  scene.add(k.build({ ...mats, plaster }));

  let pet: THREE.Group | null = null;
  if (has.has('cat')) { const ck = new Kit(5); cat(ck, mix(color('cat', 0x46403f), 0x6a5a50, 0.15)); pet = ck.build(mats); pet.position.set(0.5 * S, 0.012, -0.72); pet.rotation.y = S > 0 ? -0.55 : 0.1; scene.add(pet); things.push([0.5 * S, -0.72, 0.24, 0.2]); }
  const fire = flame(time); fire.scale.setScalar(0.3); fire.position.set(HEARTH, 0.05, B + 0.3); scene.add(fire);

  scene.add(new THREE.HemisphereLight(0xffe2c0, 0x6b4a38, 0.75));
  const lights: THREE.PointLight[] = [], light = (color: number, power: number, reach: number, at: V3 | THREE.Vector3, shadow: boolean) => { const l = new THREE.PointLight(color, power, reach, 2); l.position.set(...(Array.isArray(at) ? at : at.toArray() as V3)); l.castShadow = shadow; if (shadow) { l.shadow.mapSize.setScalar(high ? 1024 : 512); l.shadow.bias = -0.002; l.shadow.normalBias = 0.02; l.shadow.radius = 3; l.shadow.camera.near = 0.18; } scene.add(l); lights.push(l); return l; };
  light(0xffc070, 4.2, 9, lamp, true); const glow = light(0xff8a3c, 4.5, 7, [HEARTH, 0.42, B + 0.62], high); light(0xffb45a, look.handle === 'wick' ? 1.7 : 1.1, 4, reading, false);
  return {
    scene, note, eye: EYE, enter: [DOOR, EYE, 1.5] as V3, door: new THREE.Vector3(DOOR, 1.1, D / 2), shaded: false,
    solid(x: number, z: number) { const m = 0.24; return Math.abs(x) > W / 2 - m || Math.abs(z) > D / 2 - m || things.some(([a, b, w, d]) => Math.hypot(Math.max(0, Math.abs(x - a) - w), Math.max(0, Math.abs(z - b) - d)) < m); },
    update(t: number) {
      const b = Math.sin(t * 1.5); pet?.scale.set(1 + b * 0.006, 1 + b * 0.02, 1 + b * 0.008);
      glow.intensity = 4.5 * (1 + 0.1 * Math.sin(t * 9) * Math.sin(t * 5.3) + 0.05 * Math.sin(t * 17));
    },
    /** Frees everything made for this room alone; the town's own materials stay. */
    dispose() {
      const shared = new Set<unknown>(Object.values(mats));
      scene.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; o.geometry.dispose(); const m = o.material as THREE.Material & { map?: THREE.Texture | null }; if (shared.has(m)) return; if (m !== plaster) m.map?.dispose(); m.dispose(); });
      for (const l of lights) l.dispose();
    },
  };
}
