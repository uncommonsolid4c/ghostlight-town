import * as THREE from 'three';
import { barrel, bush, dwelling, flowers, gableRoof, pane, stringLights, type Sign } from './homely';
import { Kit, PAL } from './kit';
import { CAMP, CAMPFIRE, CAMP_SPOTS, PIER, groundHeight } from './layout';
import type { LampPool } from './lights';
import { pier } from './village';
type V3 = [number, number, number]; type P = [number, number];

const LOG = 0x9a6a3e, PINE = 0xc08a4c, GREEN = 0x4d6b4a;
const site = ([x, z]: P): [number, number, number] => [CAMP.x + x, CAMP.z + z, Math.atan2(-x, -z)];

/** A sheet of canvas between four corners, seen from both sides and sagging a little in the middle. */
function sheet(k: Kit, c: [V3, V3, V3, V3], color: number, sag = 0.06, gain = 1) {
  const N = 8, [a, b, d, e] = c.map((p) => new THREE.Vector3(...p)), n = b.clone().sub(a).cross(e.clone().sub(a)).normalize(), w = a.distanceTo(b), h = a.distanceTo(e);
  for (const flip of [false, true]) {
    const g = new THREE.PlaneGeometry(1, 1, N, N), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5, q = a.clone().lerp(b, u).lerp(e.clone().lerp(d, u), v).addScaledVector(n, -sag * 4 * u * (1 - u) * Math.min(1, v * (1 - v) * 4 + 0.25)); p.setXYZ(i, q.x, q.y, q.z); uv.setXY(i, u * w, v * h); }
    if (flip) { const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, t); } }
    g.computeVertexNormals(); k.add('cloth', g, color, [0, 0, 0], [0, 0, 0], 0.02, gain);
  }
}
function canvasTent(k: Kit, lamps: LampPool, p: P, W: number, D: number, wall: number, ridge: number, color: number) {
  const [x, z, rot] = site(p), y = groundHeight(x, z);
  k.within([x, y, z], [0, rot, 0], () => {
    const w = W / 2, d = D / 2, over = 0.22, cut = (ridge - wall) / w, eave: V3[] = [[-w - over, wall - over * cut, -d - 0.1], [w + over, wall - over * cut, -d - 0.1]];
    for (const s of [-1, 1]) { const e = s < 0 ? eave[0] : eave[1]; sheet(k, s < 0 ? [[e[0], e[1], -d - 0.1], [e[0], e[1], d + 0.25], [0, ridge, d + 0.25], [0, ridge, -d - 0.1]] : [[e[0], e[1], d + 0.25], [e[0], e[1], -d - 0.1], [0, ridge, -d - 0.1], [0, ridge, d + 0.25]], color, 0.1); if (wall > 0.3) sheet(k, s < 0 ? [[-w, 0, -d], [-w, 0, d], [-w, wall, d], [-w, wall, -d]] : [[w, 0, d], [w, 0, -d], [w, wall, -d], [w, wall, d]], color, 0.04); }
    sheet(k, [[w, 0, -d], [-w, 0, -d], [-w * 0.96, wall, -d], [w * 0.96, wall, -d]], color, 0); sheet(k, [[w * 0.98, wall, -d], [-w * 0.98, wall, -d], [-0.03, ridge - 0.05, -d], [0.03, ridge - 0.05, -d]], color, 0);
    for (const s of [-1, 1]) { sheet(k, s < 0 ? [[-w, 0, d], [-w * 0.55, 0, d + 0.12], [-0.05, ridge - 0.08, d], [-w, wall, d]] : [[w * 0.55, 0, d + 0.12], [w, 0, d], [w, wall, d], [0.05, ridge - 0.08, d]], color, 0.12); }
    k.box('wood', [0.09, ridge, 0.09], [0, ridge / 2, d - 0.05], PAL.cedarDark); k.box('glow', [W * 0.8, wall + (ridge - wall) * 0.16, 0.02], [0, (wall + (ridge - wall) * 0.16) / 2, -d + 0.08], 0xd97a2c, { hew: 0, vary: 0 });
    k.box('cloth', [W * 0.42, 0.28, D * 0.62], [-w * 0.45, 0.3, -d * 0.2], 0xb5452f, { hew: 0.03, bevel: 0.08 }); k.box('cloth', [W * 0.3, 0.14, 0.42], [-w * 0.45, 0.5, -d * 0.7], 0xf3ead6, { hew: 0.03, bevel: 0.06 }); k.box('wood', [W * 0.44, 0.16, D * 0.66], [-w * 0.45, 0.12, -d * 0.2], PAL.cedar);
    for (const s of [-1, 1]) for (const e of [-1, 1]) { const at: V3 = [s * (w + 1.0), 0.02, e * d * 0.85]; k.beam([s * (w + over), wall - over * cut, e * d * 0.85], at, 0.018, 0.018, 0xd8c8a0, { hew: 0 }); k.box('wood', [0.05, 0.26, 0.05], at, PAL.cedarDark, { rot: [0, 0, s * 0.3] }); }
    lamps.add(k.lantern([0, ridge * 0.6, d - 0.25], 0.9), 5, 6.5); barrel(k, [w + 0.45, 0, d + 0.2], 0.72, true); barrel(k, [-w - 0.45, 0, d + 0.1], 0.7);
  });
}
function domeTent(k: Kit, lamps: LampPool, p: P, R: number, color: number) {
  const [x, z, rot] = site(p);
  k.within([x, groundHeight(x, z), z], [0, rot, 0], () => {
    // panels stretched between poles; the door is cut from the same curve so it lies flush
    const skin = (g: THREE.BufferGeometry, out: number) => { const q = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < q.count; i++) { const a = Math.atan2(q.getZ(i), q.getX(i)), f = out * (1 - 0.09 * Math.abs(Math.sin(a * 3)) * Math.sin(Math.acos(Math.min(1, q.getY(i) / R)))); uv.setXY(i, uv.getX(i) * R * 6, uv.getY(i) * R * 2); q.setXYZ(i, q.getX(i) * f * 1.12, q.getY(i) * 0.86 * out, q.getZ(i) * f); } g.computeVertexNormals(); return g; };
    k.add('cloth', skin(new THREE.SphereGeometry(R, 60, 16, 0, Math.PI * 2, 0, Math.PI / 2), 1), color, [0, 0, 0], [0, 0, 0], 0);
    const patch = (half: number, top: number, out: number) => skin(new THREE.SphereGeometry(R, 20, 14, Math.PI / 2 - half, half * 2, top, Math.PI / 2 - top), out);
    k.add('cloth', patch(0.5, 0.66, 1.012), 0xf3ead6, [0, 0, 0], [0, 0, 0], 0); k.add('glow', patch(0.4, 0.78, 1.024), 0xd97a2c, [0, 0, 0], [0, 0, 0], 0);
    k.box('cloth', [0.03, R * 0.62, 0.02], [0, R * 0.33, R * 0.97], 0xf3ead6, { rot: [-0.36, 0, 0], hew: 0 });
    for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3, n = 16; for (let j = 0; j < n; j++) { const at = (t: number): V3 => { const c = Math.cos(t * Math.PI / n) * R * 1.012; return [Math.cos(a) * c * 1.12, Math.sin(t * Math.PI / n) * R * 0.875, Math.sin(a) * c]; }; k.beam(at(j), at(j + 1), 0.035, 0.035, 0xf3ead6, { mat: 'cloth', hew: 0 }); } }
    for (const s of [-1, 1]) k.beam([s * R * 1.05, R * 0.4, 0], [s * (R + 0.8), 0, 0.1], 0.016, 0.016, 0xd8c8a0, { hew: 0 }); lamps.add(k.lantern([R * 0.8, 0, R * 1.05], 0.8), 3, 5);
  });
}
function aFrame(k: Kit, lamps: LampPool) {
  const [x, z, rot] = site(CAMP_SPOTS.aframe), W = 5.4, D = 5.2, H = 0.35, RISE = 5.2;
  k.within([x, groundHeight(x, z), z], [0, rot, 0], () => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(0, RISE)]), { depth: D, bevelEnabled: false }).translate(0, H, -D / 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 0.6, uv.getX(i) * 0.6);
    k.add('wood', g, PINE, [0, 0, 0], [0, 0, 0], 0); gableRoof(k, W, D + 1.5, H, RISE, 0.2, GREEN, 9, 8);
    k.box('wood', [W + 0.6, 0.3, D + 2], [0, 0.12, 0.6], PAL.cedarDark, { hew: 0.02 }); k.box('wood', [W, 0.16, 0.2], [0, 2.75, D / 2 + 0.05], PAL.cedarDark);
    pane(k, -1.2, 1.45, 0.75, 1.1, D / 2 + 0.02, PAL.trim, false); pane(k, 1.2, 1.45, 0.75, 1.1, D / 2 + 0.02, PAL.trim, false); pane(k, 0, 3.55, 0.95, 1.0, D / 2 + 0.02, PAL.trim, true); k.box('wood', [0.95, 1.95, 0.12], [0, 1.3, D / 2 + 0.04], 0x7a4a2c);
    lamps.add(k.lantern([0.7, 2.0, D / 2 + 0.2], 0.9), 4, 6); lamps.add([...new THREE.Vector3(0, 1.8, D / 2 + 1.2).applyMatrix4(k.matrix()).toArray()] as V3, 3, 6);
  });
}
function lookout(k: Kit, lamps: LampPool) {
  const [x, z, rot] = site(CAMP_SPOTS.lookout), H = 6;
  k.within([x, groundHeight(x, z), z], [0, rot, 0], () => {
    const c: P[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]], leg = (p: P, h: number): V3 => { const r = 1.95 - 0.65 * h / H; return [p[0] * r, h, p[1] * r]; };
    c.forEach((p, i) => { k.beam(leg(p, -0.2), leg(p, H), 0.24, 0.24, LOG, { hew: 0.03 }); const n = c[(i + 1) % 4]; for (const [a, b] of [[0.3, 2.9], [3.1, 5.7]]) { k.beam(leg(p, a), leg(n, b), 0.1, 0.13, PAL.cedar); k.beam(leg(n, a), leg(p, b), 0.1, 0.13, PAL.cedar); } k.beam(leg(p, 3), leg(n, 3), 0.13, 0.15, PAL.cedarDark); });
    k.box('wood', [4.2, 0.18, 4.2], [0, H + 0.05, 0], PAL.cedar, { hew: 0.02 });
    for (let s = 0; s < 4; s++) k.within([0, H, 0], [0, s * Math.PI / 2, 0], () => { for (const y of [0.55, 0.95]) k.beam([-2.05, y, 2.03], [2.05, y, 2.03], 0.07, 0.09, PAL.cedar); for (const u of [-2.03, -0.7, 0.7]) k.box('wood', [0.1, 1.0, 0.1], [u, 0.5, 2.03], PAL.cedarDark); k.box('wood', [2.7, 0.95, 0.1], [0, 0.55, 1.32], LOG); k.box('glow', [2.4, 0.95, 0.04], [0, 1.55, 1.32], 0xffa93e, { hew: 0, vary: 0.05 }); for (const u of [-1.3, -0.43, 0.43, 1.3]) k.box('wood', [0.12, 1.1, 0.13], [u, 1.55, 1.34], PAL.trim); k.box('wood', [2.8, 0.14, 0.16], [0, 2.1, 1.34], PAL.trim); });
    k.add('wood', new THREE.ConeGeometry(2.75, 1.5, 4).rotateY(Math.PI / 4), GREEN, [0, H + 2.85, 0]); k.lathe('brass', [[0.1, 0], [0.05, 0.2], [0, 0.6]], [0, H + 3.55, 0], PAL.brass);
    for (let i = 0; i < 17; i++) k.box('wood', [0.62, 0.06, 0.08], [0, 0.3 + i * 0.35, 2.15 - i * 0.015], PAL.cedar); for (const s of [-1, 1]) k.beam([s * 0.32, 0, 2.2], [s * 0.32, H + 0.9, 1.95], 0.07, 0.08, PAL.cedarDark);
    lamps.add([...new THREE.Vector3(0, H + 1.5, 2).applyMatrix4(k.matrix()).toArray()] as V3, 7, 10);
  });
}
function log(k: Kit, x: number, z: number, rot: number, len: number, r: number) {
  k.within([CAMP.x + x, groundHeight(CAMP.x + x, CAMP.z + z) + r * 0.85, CAMP.z + z], [0, rot, 0], () => {
    const g = new THREE.CylinderGeometry(r, r * 1.04, len, 16, 4, true).rotateZ(Math.PI / 2), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * len * 0.7); k.add('bark', g, 0x8a6444);
    for (const s of [-1, 1]) for (const [q, c] of [[1, 0xd0a468], [0.72, 0xb98a50], [0.42, 0xd6ac70]] as const) k.add('paint', new THREE.CircleGeometry(r * q, 18).rotateY(s * Math.PI / 2), c, [s * (len / 2 + 0.002 * (2 - q)), 0, 0], [0, 0, 0], 0);
  });
}

export function buildCamp(k: Kit, lamps: LampPool): Sign[] {
  const [fx, , fz] = CAMPFIRE, gy = groundHeight(CAMP.x, CAMP.z);
  for (let i = 0; i < 13; i++) { const a = i / 13 * 6.283, s = 0.2 + k.rand() * 0.08; k.add('stone', new THREE.IcosahedronGeometry(1, 2).scale(s * 1.2, s, s), 0x8d8790, [fx + Math.sin(a) * 1.02, gy + 0.08, fz + Math.cos(a) * 1.02], [k.rand(), a, k.rand()], 0.2); }
  k.add('paint', new THREE.CircleGeometry(0.95, 24).rotateX(-Math.PI / 2), 0x1c1411, [fx, gy + 0.03, fz], [0, 0, 0], 0);
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.3; k.beam([fx + Math.sin(a) * 0.62, gy + 0.08, fz + Math.cos(a) * 0.62], [fx - Math.sin(a) * 0.05, gy + 0.72, fz - Math.cos(a) * 0.05], 0.15, 0.15, 0x4a2f1e, { hew: 0.02, bevel: 0.05 }); } k.add('glow', new THREE.SphereGeometry(0.34, 14, 8).scale(1, 0.35, 1), 0xff5a18, [fx, gy + 0.1, fz], [0, 0, 0], 0, 1.8);
  lamps.add(CAMPFIRE, 38, 19, 0xff8a3c, 0.12);
  for (const [a, d, len] of [[0.75, 3.5, 2.3], [2.5, 3.5, 2.2], [3.9, 3.6, 2.4], [5.45, 3.6, 2.0]]) log(k, Math.sin(a) * d, Math.cos(a) * d, a, len, 0.3);

  const home = (p: P, kind: 'gable' | 'cabin', wall: number, roof: number, handle: string, sign: string) => { const h = (n: number) => `#${n.toString(16).padStart(6, '0')}`; return dwelling(k, lamps, site(p), { kind, wall: h(wall), roof: h(roof), trim: '#5a3d26', handle, sign, props: [] }); };
  const signs = [
    home(CAMP_SPOTS.lodge, 'gable', PINE, GREEN, 'Welcome Lodge', 'Trail maps, ferry times, blankets and hot cocoa.'), home(CAMP_SPOTS.logcabin, 'cabin', PINE, 0x7a5340, 'Cedar Cabin', 'Room for visiting muses on holiday.'), home(CAMP_SPOTS.bathhouse, 'cabin', LOG, 0x5e6a62, 'Bathhouse', 'Warm water, warm eaves.'),
  ];
  aFrame(k, lamps); lookout(k, lamps);
  canvasTent(k, lamps, CAMP_SPOTS.walltent, 3.6, 3.8, 1.35, 2.75, 0xdcc598); canvasTent(k, lamps, CAMP_SPOTS.ridge, 2.7, 3.2, 0.1, 2.05, 0xb9ad80); domeTent(k, lamps, CAMP_SPOTS.dome1, 1.5, 0xd8583c); domeTent(k, lamps, CAMP_SPOTS.dome2, 1.75, 0x3fa6a4);
  pier(k, lamps, PIER.camp.from, PIER.camp.to);
  for (const [x, z, r] of [[-7.8, 4.2, 0.25], [8.6, -6.8, -0.4]]) k.within([CAMP.x + x, groundHeight(CAMP.x + x, CAMP.z + z), CAMP.z + z], [0, r, 0], () => {
    for (let i = 0; i < 5; i++) k.box('wood', [1.9, 0.06, 0.17], [0, 0.76, (i - 2) * 0.18], PAL.cedar, { hew: 0.008, vary: 0.2 }); for (const s of [-1, 1]) { for (const q of [0, 1]) k.box('wood', [1.9, 0.05, 0.14], [0, 0.45, s * (0.68 + q * 0.15)], PAL.cedar, { hew: 0.008 }); for (const e of [-1, 1]) k.beam([e * 0.65, 0, s * 0.62], [e * 0.65, 0.74, s * 0.2], 0.08, 0.1, PAL.cedarDark); } for (const e of [-1, 1]) k.beam([e * 0.65, 0.4, -0.8], [e * 0.65, 0.4, 0.8], 0.07, 0.09, PAL.cedarDark);
    lamps.add(k.lantern([0.3, 0.79, 0], 0.85), 3.5, 6); k.box('paint', [0.5, 0.3, 0.32], [-1.4, 0.15, 0.3], r > 0 ? 0x4d6b4a : 0xb8443a, { hew: 0.01, bevel: 0.03 }); k.box('paint', [0.52, 0.08, 0.34], [-1.4, 0.33, 0.3], 0xf5efe0, { hew: 0.01 });
  });
  // lights along the walk in, then swagged round the fire
  const pole = (x: number, z: number): V3 => { const X = CAMP.x + x, Z = CAMP.z + z, y = groundHeight(X, Z); k.box('wood', [0.13, 3.5, 0.13], [X, y + 1.7, Z], PAL.cedar, { hew: 0.02 }); return [X, y + 3.35, Z]; };
  for (const s of [-1, 1]) { const w = [-22, -16.5, -11, -5.8].map((x) => pole(x, s * (x < -6 ? 2.7 : 5.2))); for (let i = 1; i < w.length; i++) { stringLights(k, w[i - 1], w[i], 0.45, 0.5); if (i < 3) lamps.add([(w[i][0] + w[i - 1][0]) / 2, gy + 2.7, w[i][2]], 3, 7, 0xffb866); } const e = pole(5.8, s * 6.0); stringLights(k, w[3], e, 0.7, 0.5); }
  for (let i = 0; i < 26; i++) { const a = k.rand() * 6.283, d = 8 + k.rand() * 18, x = CAMP.x + Math.sin(a) * d, z = Math.cos(a) * d; if (Math.abs(z) > 4 && groundHeight(x, z) > -0.3) { if (i % 2) bush(k, [x, groundHeight(x, z) + 0.12, z], 0.35 + k.rand() * 0.3); else flowers(k, [x, groundHeight(x, z), z], 0.9, 0.7, 10, 0.06); } }
  return signs;
}

/** One sheet of flame, 2.2 m tall, standing on its origin. */
export function flame(time: { value: number }) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float time;
      float h(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ vec2 p = vUv; float q = n(vec2(p.x * 3.5, p.y * 2.6 - time * 2.3)) * 0.65 + n(vec2(p.x * 8.0, p.y * 5.0 - time * 4.0)) * 0.35; float x = (p.x - 0.5) * 2.0 + (n(vec2(p.y * 2.0 - time * 1.5, 3.0)) - 0.5) * 0.55 * p.y;
        float body = 1.0 - abs(x) / (0.72 * pow(1.0 - p.y, 0.6) * smoothstep(-0.12, 0.16, p.y) + 0.02); float f = smoothstep(0.0, 0.75, body + (q - 0.55) * (0.6 + 1.5 * p.y)) * smoothstep(1.0, 0.7, p.y) * smoothstep(0.0, 0.05, p.y);
        vec3 c = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.72, 0.2), smoothstep(0.15, 0.85, f - p.y * 0.35)); gl_FragColor = vec4(c * f * 2.6, 1.0); }` });
  const fire = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 2.2).translate(0, 1.0, 0), m); fire.renderOrder = 4; return fire;
}

/** Flames and sparks. The fire always turns to face you. */
export function buildFire(scene: THREE.Scene, time: { value: number }, dpr: number) {
  const fire = flame(time); fire.position.set(CAMPFIRE[0], CAMPFIRE[1] - 0.72, CAMPFIRE[2]); scene.add(fire);
  const n = 40, seed = new Float32Array(n).map((_, i) => i * 1.37), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const sparks = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time, dpr: { value: dpr } },
    vertexShader: `attribute float seed; uniform float time, dpr; varying float b; void main(){ float k = fract(time * (0.16 + 0.1 * fract(seed * 3.3)) + seed), a = seed * 7.0; vec3 p = vec3(${CAMPFIRE.map((v) => v.toFixed(2)).join(',')}); p += vec3(sin(a + k * 5.0) * (0.25 + k * 0.7), k * 4.2, cos(a * 1.3 + k * 4.0) * (0.25 + k * 0.7)); b = (1.0 - k) * step(0.02, k); vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(9.0, 26.0 / -mv.z) * dpr; }`,
    fragmentShader: 'varying float b; void main(){ gl_FragColor = vec4(vec3(1.0, 0.5, 0.14) * smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * b * 3.5, 1.0); }' }));
  sparks.frustumCulled = false; scene.add(sparks);
  return (cam: THREE.Vector3) => { fire.rotation.y = Math.atan2(cam.x - fire.position.x, cam.z - fire.position.z); };
}
