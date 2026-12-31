import * as THREE from 'three';
import { ROUNDS, floorHeight } from './layout';
import { smooth } from './util';

/**
 * Milo, measured from his own turnaround drawing (1 unit = the width of his head):
 * one soft bean shape, plain flipper arms held a little forward, dot eyes, and a body that flows into
 * one thick tail curling under to a point, fading away toward the tip, with one faint wisp higher up his back. The warm edge light comes from the dusk turnaround.
 */
type P = [number, number, number];
type Ball = [number, number, number, number]; // x, y, z, radius
const blend = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const taper = (x: number, y: number, z: number, a: Ball, b: Ball) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - (a[3] + (b[3] - a[3]) * t);
};
const chain = (x: number, y: number, z: number, pts: Ball[], k: number) => {
  let d = 9; for (let i = 1; i < pts.length; i++) d = blend(d, taper(x, y, z, pts[i - 1], pts[i]), k); return d;
};
const BODY: Ball[] = [[0, 1.62, 0, 0.505], [0, 1.16, 0, 0.405], [0, 0.88, -0.03, 0.41]];
/** A smooth run of balls through a few hand-placed ones. */
const flowing = (pts: Ball[], n: number): Ball[] => {
  const at = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), thick = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(q[3], 0, 0)));
  return Array.from({ length: n + 1 }, (_, i) => { const c = at.getPoint(i / n); return [c.x, c.y, c.z, Math.max(0.006, thick.getPoint(i / n).x)]; });
};
/** Never pinched before the curl: a narrow waist with things fanning out of it looks like a fish. */
const TAIL = flowing([[0, 0.88, -0.03, 0.41], [0.03, 0.64, -0.12, 0.35], [0.09, 0.47, -0.29, 0.27], [0.18, 0.375, -0.5, 0.185], [0.27, 0.3, -0.69, 0.12], [0.31, 0.19, -0.79, 0.078], [0.28, 0.08, -0.78, 0.044], [0.19, 0.02, -0.7, 0.012]], 18);
/** Too fine to sculpt: a small wisp coming off his back, well short of the tail or the two would make a fork, and a loose hair close along the curl. Then thickness, and how faded each is at its fullest: they come in softly from the body and go out again. */
const WISPS: [P[], number, number][] = [
  [[[0.07, 0.8, -0.3], [0.105, 0.68, -0.47], [0.135, 0.61, -0.61], [0.155, 0.6, -0.72], [0.16, 0.66, -0.81]], 0.085, 0.3],
  [[[0.2, 0.42, -0.58], [0.3, 0.34, -0.77], [0.36, 0.22, -0.875], [0.355, 0.11, -0.885], [0.31, 0.04, -0.85]], 0.03, 0.6],
];
/** How freely each part drifts: 0 on the body, 1 at the tips. */
const loose = (y: number, z: number) => smooth(0.36, 0.98, -z) * (1 - smooth(0.72, 0.95, y));
/** How far along the tail a point is: 0 on the body, 1 at the very end, where he has faded to nothing. */
const faded = (x: number, y: number, z: number) => {
  if (y > 1.1 || z > 0.1) return 0; let best = 9, t = 0;
  for (let i = 1; i < TAIL.length; i++) {
    const a = TAIL[i - 1], b = TAIL[i], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], q = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)));
    const d = Math.hypot(x - a[0] - dx * q, y - a[1] - dy * q, z - a[2] - dz * q) - a[3] - (b[3] - a[3]) * q; if (d < best) { best = d; t = (i - 1 + q) / (TAIL.length - 1); }
  }
  return t;
};
const SHOULDER: P = [0.27, 1.12, 0.08];
/** One flipper, in shoulder coordinates, pointing along +x. */
const arm = (x: number, y: number, z: number) => blend(taper(x, y, z, [-0.05, 0, 0, 0.1], [0.24, 0, 0, 0.11]), taper(x, y, z, [0.24, 0, 0, 0.11], [0.43, 0.0, 0, 0.122]), 0.04);
const head = (x: number, y: number, z: number) => chain(x, y, z, BODY, 0.06);
const milo = (x: number, y: number, z: number) => {
  const top = head(x, y, z); return y > 1.45 ? top : blend(top, chain(x, y, z, TAIL, 0.02), 0.06);
};
type Shape = (x: number, y: number, z: number) => number;
const gradient = (f: Shape, x: number, y: number, z: number) => {
  const e = 0.004; return new THREE.Vector3(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).normalize();
};

/** Turns the blended volumes into a mesh (naive surface nets, then snapped onto the true surface). */
/** `traits` gives, per point, how much edge light it takes, how freely it drifts and how far it has faded. */
function sculpt(shape: Shape, h: number, lo: P, hi: P, traits: (x: number, y: number, z: number) => P) {
  const n = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / h)), [nx, ny, nz] = n;
  const id = (i: number, j: number, k: number) => i + nx * (j + ny * k), val = new Float32Array(nx * ny * nz), vert = new Int32Array(nx * ny * nz).fill(-1);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val[id(i, j, k)] = shape(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const pos: number[] = [], nor: number[] = [], limb: number[] = [], idx: number[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let c = 0, sx = 0, sy = 0, sz = 0;
    for (let ax = 0; ax < 3; ax++) for (let u = 0; u < 2; u++) for (let v = 0; v < 2; v++) {
      const o = [0, 0, 0]; o[(ax + 1) % 3] = u; o[(ax + 2) % 3] = v;
      const a = val[id(i + o[0], j + o[1], k + o[2])]; o[ax] = 1; const b = val[id(i + o[0], j + o[1], k + o[2])]; o[ax] = 0;
      if (a < 0 === b < 0) continue;
      o[ax] = a / (a - b); sx += o[0]; sy += o[1]; sz += o[2]; c++;
    }
    if (!c) continue;
    let x = lo[0] + (i + sx / c) * h, y = lo[1] + (j + sy / c) * h, z = lo[2] + (k + sz / c) * h, g = gradient(shape, x, y, z);
    for (let q = 0; q < 2; q++) { const d = shape(x, y, z); x -= g.x * d; y -= g.y * d; z -= g.z * d; g = gradient(shape, x, y, z); }
    vert[id(i, j, k)] = pos.length / 3; pos.push(x, y, z); nor.push(g.x, g.y, g.z);
    limb.push(...traits(x, y, z));
  }
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
  const tri = (a: number, b: number, c: number) => {
    A.fromArray(pos, a * 3); B.fromArray(pos, b * 3).sub(A); C.fromArray(pos, c * 3).sub(A); N.fromArray(nor, a * 3);
    if (B.cross(C).dot(N) >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) for (let ax = 0; ax < 3; ax++) {
    const e = [i, j, k]; e[ax]++;
    if (val[id(i, j, k)] < 0 === val[id(e[0], e[1], e[2])] < 0) continue;
    const at = (u: number, v: number) => { const o = [i, j, k]; o[(ax + 1) % 3] -= u; o[(ax + 2) % 3] -= v; return vert[id(o[0], o[1], o[2])]; };
    const a = at(0, 0), b = at(1, 0), c = at(1, 1), d = at(0, 1); tri(a, b, c); tri(a, c, d);
  }
  // Relax the mesh so the folds under the arms and tail stay soft instead of saw-toothed.
  const count = pos.length / 3, near: Set<number>[] = Array.from({ length: count }, () => new Set());
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { near[idx[t + e]].add(idx[t + (e + 1) % 3]); near[idx[t + (e + 1) % 3]].add(idx[t + e]); }
  const relax = (data: number[], amount: number) => {
    const old = data.slice();
    near.forEach((set, i) => { for (let a = 0; a < 3; a++) { let sum = 0; for (const q of set) sum += old[q * 3 + a]; data[i * 3 + a] += (sum / set.size - old[i * 3 + a]) * amount; } });
  };
  for (let q = 0; q < 8; q++) { relax(pos, 0.5); relax(pos, -0.52); relax(limb, 0.5); } // smooth, then restore the volume
  for (let q = 0; q < 3; q++) relax(pos, 0.4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const soft = Array.from(g.attributes.normal.array); for (let q = 0; q < 3; q++) relax(soft, 0.5);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(soft, 3)); g.setAttribute('limb', new THREE.Float32BufferAttribute(limb, 3));
  return g;
}

/** The face is wrapped around the head: horizontal is angle, vertical is height. */
const FACE = { angle: 1.05, y0: 1.2, y1: 1.76, r: 0.5 }, PX = 1024 / (2 * FACE.angle * FACE.r);
function facePatch() {
  const nu = 48, nv = 40, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const a = (i / nu * 2 - 1) * FACE.angle, y = FACE.y0 + (FACE.y1 - FACE.y0) * j / nv, s = Math.sin(a), c = Math.cos(a);
    let r0 = 0, r1 = 0.8; for (let q = 0; q < 24; q++) { const m = (r0 + r1) / 2; if (head(s * m, y, c * m) < 0) r0 = m; else r1 = m; }
    pos.push(s * (r0 + 0.007), y, c * (r0 + 0.007)); uv.push(i / nu, j / nv);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1; idx.push(a, b, c, b, c + 1, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

function faceTexture(open: boolean) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round((FACE.y1 - FACE.y0) * PX);
  const x = c.getContext('2d')!, U = (u: number) => 512 + u * PX, V = (y: number) => (FACE.y1 - y) * PX, L = (n: number) => n * PX;
  x.lineCap = 'round'; x.lineJoin = 'round';
  const oval = (cx: number, cy: number, rx: number, ry: number, fill: string | CanvasGradient) => { x.fillStyle = fill; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill(); };
  const arc = (cx: number, cy: number, rx: number, ry: number, w: number, color: string) => { x.strokeStyle = color; x.lineWidth = L(w); x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0.12 * Math.PI, 0.88 * Math.PI); x.stroke(); };
  for (const s of [-1, 1]) {
    const ex = U(s * 0.236), ey = V(1.546), rx = L(0.065), ry = L(0.099);
    x.save(); x.translate(U(s * 0.352), V(1.4)); x.scale(1, 0.52);
    const b = x.createRadialGradient(0, 0, 0, 0, 0, L(0.1)); b.addColorStop(0, 'rgba(250,150,168,0.85)'); b.addColorStop(0.45, 'rgba(250,150,168,0.6)'); b.addColorStop(1, 'rgba(250,150,168,0)');
    oval(0, 0, L(0.1), L(0.1), b); x.restore();
    if (!open) { arc(ex, ey - L(0.02), rx, L(0.045), 0.02, '#1b2c50'); continue; }
    const eye = x.createLinearGradient(0, ey - ry, 0, ey + ry); eye.addColorStop(0, '#0c1734'); eye.addColorStop(0.55, '#152548'); eye.addColorStop(1, '#34548a'); oval(ex, ey, rx, ry, eye);
    oval(ex + L(0.004), ey + L(0.012), rx * 0.5, ry * 0.52, '#0a1430');
    oval(ex + L(0.004), ey - L(0.042), L(0.018), L(0.025), '#ffffff');
  }
  arc(U(0), V(1.375), L(0.092), L(0.05), 0.019, '#4c7990');
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function strand([pts, thick, from]: [P[], number, number]) {
  const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q))), N = 40, M = 10, g = new THREE.TubeGeometry(curve, N, 1, M), p = g.attributes.position;
  const c = new THREE.Vector3(), v = new THREE.Vector3(), limb = new Float32Array(p.count * 3);
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
    const k = i * (M + 1) + j, t = i / N; curve.getPointAt(t, c); v.fromBufferAttribute(p, k).sub(c).multiplyScalar(thick * (1 - t) ** 0.85 + 0.002).add(c); p.setXYZ(k, v.x, v.y, v.z);
    limb.set([0.75, loose(c.y, c.z), THREE.MathUtils.lerp(1.12, from + (1 - from) * t, smooth(0.12, 0.55, t))], k * 3);
  }
  g.computeVertexNormals(); g.setAttribute('limb', new THREE.BufferAttribute(limb, 3)); g.deleteAttribute('uv');
  return g;
}

const POSE = /* glsl */ `
  uniform float time, flow; attribute vec3 limb;
  vec3 pose(vec3 p) {
    float k = limb.y, w = time * (1.6 + flow * 1.6) + p.z * 4.5;                // a ripple that runs down the tail
    p.x += sin(w) * (0.09 + 0.05 * flow) * k; p.y += cos(w * 0.8 + p.x * 3.0) * 0.05 * k; p.z -= flow * 0.16 * k; // streams out as he moves
    float up = smoothstep(0.45, 0.62, position.y) * smoothstep(0.42, 0.75, -position.z); p.y -= flow * 0.2 * up; p.z += flow * 0.1 * up; // the wisp on his back lies down behind him
    return p;
  }`;

/** Distance along the path of the point nearest to (x, z). */
function nearestAlong(path: THREE.CatmullRomCurve3, x: number, z: number) {
  const p = new THREE.Vector3(); let best = 0, d = 1e9;
  for (let i = 0; i < 800; i++) { path.getPointAt(i / 800, p); const q = Math.hypot(p.x - x, p.z - z); if (q < d - 1e-4) { d = q; best = i / 800; } }
  return best * path.getLength();
}

export function buildGhost(time: { value: number }) {
  const g = new THREE.Group(), flow = { value: 0 };
  g.rotation.order = 'YXZ';
  const piece = (geo: THREE.BufferGeometry, parent: THREE.Object3D, toBody: THREE.Matrix4) => {
    const uniforms = { time, flow, toBody: { value: toBody } };
    const depth = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms, colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
      vertexShader: `${POSE} varying float vFade; void main(){ vFade = limb.z; gl_Position = projectionMatrix * viewMatrix * (modelMatrix * vec4(pose(position), 1.0)); }`,
      fragmentShader: 'varying float vFade; void main(){ if (vFade > 0.42) discard; gl_FragColor = vec4(0.0); }' })); // the see-through part leaves no depth, or it would be shaded as if solid
    const skin = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false,
      vertexShader: `${POSE} uniform mat4 toBody; varying vec3 vN, vV, vP, vO; varying float vFade, vEdge; void main(){ vec4 w = modelMatrix * vec4(pose(position), 1.0);
        vFade = limb.z; vEdge = limb.x; vP = (toBody * vec4(position, 1.0)).xyz; vO = mat3(toBody) * normal; vN = mat3(modelMatrix) * normal; vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 vN, vV, vP, vO; varying float vFade, vEdge; void main(){ vec3 n = normalize(vN), v = normalize(vV), o = normalize(vO);
        float f = 1.0 - clamp(dot(n, v), 0.0, 1.0);
        float lit = smoothstep(-0.35, 1.0, 0.40 + 0.34 * o.y + 0.30 * o.z) * mix(0.45, 1.0, smoothstep(0.1, 1.1, vP.y));
        vec3 col = mix(vec3(0.055, 0.19, 0.35), vec3(0.34, 0.56, 0.64), lit);
        col += vec3(0.02, 0.10, 0.09) * exp(-dot(vP - vec3(0.0, 0.95, 0.3), vP - vec3(0.0, 0.95, 0.3)) * 4.0);       // faint light from within
        col += mix(vec3(0.55, 0.78, 0.85), vec3(1.25, 0.66, 0.26), smoothstep(0.1, 0.9, abs(n.x) + 0.25 * n.y)) * pow(f, 2.6) * 0.95 * vEdge;
        vec3 key = normalize(v + normalize(vec3(-0.4, 0.95, 0.45)));
        col += vec3(0.8, 0.9, 0.92) * pow(max(dot(n, key), 0.0), 26.0) * 0.12;
        // He thins out down the tail. Streaks run along it and give out at different lengths, so it frays instead of ending; the lit edge lasts longest.
        float a = atan(o.x, o.y), streak = 0.5 * sin(a * 5.0 + vFade * 4.0) + 0.3 * sin(a * 11.0 - vFade * 3.0 + 1.3) + 0.2 * sin(a * 19.0 + 0.7), t = vFade;
        float thin = smoothstep(0.38, 1.0, t + 0.12 * streak * smoothstep(0.4, 0.8, t));
        col += vec3(0.12, 0.17, 0.18) * max(streak, 0.0) * smoothstep(0.35, 0.7, t);
        gl_FragColor = vec4(col, 0.985 * (1.0 - thin) * mix(1.0, 0.7 + 0.3 * smoothstep(0.1, 0.8, f), smoothstep(0.35, 0.75, t))); }` }));
    depth.renderOrder = 1; skin.renderOrder = 2; parent.add(depth, skin);
  };
  const same = new THREE.Matrix4();
  piece(sculpt(milo, 0.024, [-0.6, -0.08, -1.0], [0.62, 2.22, 0.6], (x, y, z) => [1, loose(y, z), faded(x, y, z)]), g, same);
  WISPS.forEach((w) => piece(strand(w), g, same));

  // Flippers turn at the shoulder as solid pieces, so nothing stretches when he waves. No edge light where they leave the body.
  const flipper = sculpt(arm, 0.02, [-0.2, -0.17, -0.17], [0.6, 0.17, 0.17], (x) => [smooth(0.1, 0.32, x), 0, 0]);
  const arms = [-1, 1].map((s) => {
    const a = new THREE.Group(); a.position.set(s * SHOULDER[0], SHOULDER[1], SHOULDER[2]); a.scale.x = s; a.rotation.order = 'ZYX'; g.add(a);
    const m = new THREE.Matrix4(); piece(flipper, a, m); return { a, m, s };
  });
  /** lift: 0 = resting low and forward, 1 = held out to the side and up. swing: the wave itself, in radians. */
  const setArm = (i: number, lift: number, swing: number) => {
    const { a, m, s } = arms[i], up = THREE.MathUtils.lerp(-0.68, 0.62, lift) + swing;
    a.rotation.set(0, -s * THREE.MathUtils.lerp(0.5, 0.62, lift), s * up); a.updateMatrix(); m.copy(a.matrix);
  };

  const awake = faceTexture(true), blink = faceTexture(false), faceMat = new THREE.MeshBasicMaterial({ map: awake, transparent: true, depthWrite: false, fog: false });
  const face = new THREE.Mesh(facePatch(), faceMat); face.renderOrder = 3;

  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!, gr = x.createRadialGradient(64, 64, 8, 64, 64, 64);
  gr.addColorStop(0, 'rgba(150,215,235,0.55)'); gr.addColorStop(1, 'rgba(150,215,235,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  halo.scale.set(2.6, 3.4, 1); halo.position.set(0, 1.1, -0.3); halo.renderOrder = 0;
  const light = new THREE.PointLight(0xb5e2f0, 1.6, 4.5, 2); light.position.set(0, 0.3, 0.5);
  g.add(face, halo, light);
  g.scale.setScalar(0.79);

  // Where he is on his evening round, in metres along the path.
  const rounds = Object.fromEntries(Object.entries(ROUNDS).map(([k, r]) => [k, { path: r.path, total: r.path.getLength(), stops: r.stops.map((s) => ({ at: nearestAlong(r.path, s.x, s.z), wait: s.wait })) }])) as Record<keyof typeof ROUNDS, { path: THREE.CatmullRomCurve3; total: number; stops: { at: number; wait: number }[] }>;
  let where: keyof typeof ROUNDS = 'town', { path, total, stops } = rounds.town;
  const me = { along: 0, speed: 0, wait: stops[0].wait, next: 1, greet: 0, rest: 0, lift: 0 };
  const at = new THREE.Vector3(), ahead = new THREE.Vector3();
  const put = () => { path.getPointAt(THREE.MathUtils.euclideanModulo(me.along, total) / total, at); g.position.x = at.x; g.position.z = at.z; };
  put();
  return {
    group: g, me, setArm,
    get path() { return path; }, get total() { return total; }, get where() { return where; },
    /** Follows the live town: he is either at home or on holiday at the camp. */
    goTo(w: keyof typeof ROUNDS) {
      if (w === where) return; where = w; ({ path, total, stops } = rounds[w]);
      Object.assign(me, { along: 0, speed: 0, wait: stops[0].wait, next: 1, greet: 0, rest: 0 }); put(); g.position.y = floorHeight(at.x, at.z) + 0.27;
    },
    update(t: number, dt: number, cam: THREE.Vector3) {
      const dx = cam.x - g.position.x, dz = cam.z - g.position.z, close = Math.hypot(dx, dz) < 3.2;
      // Someone is near: stop for a few seconds and say hello, then carry on.
      me.rest = Math.max(0, me.rest - dt);
      if (close && me.greet <= 0 && me.rest <= 0) { me.greet = 6; me.rest = 24; }
      me.greet = Math.max(0, me.greet - dt);
      const goal = stops[me.next % stops.length].at + Math.floor(me.next / stops.length) * total, left = goal - me.along;
      if (me.speed < 0.02) me.wait = Math.max(0, me.wait - dt);
      const want = me.greet > 0 || me.wait > 0 ? 0 : Math.min(0.85, Math.sqrt(2 * 0.35 * Math.max(0, left)) + 0.03);
      me.speed += THREE.MathUtils.clamp(want - me.speed, -dt * 0.9, dt * 0.45);
      me.along += me.speed * dt;
      if (left < 0.03) { me.wait = stops[me.next % stops.length].wait; me.next++; me.speed = 0; }
      put(); path.getPointAt(((me.along + 0.5) % total) / total, ahead);

      const moving = smooth(0.05, 0.45, me.speed);
      let face = moving > 0.3 ? Math.atan2(ahead.x - at.x, ahead.z - at.z) : Math.atan2(dx, dz) - 0.2; // three-quarter, so the tail shows
      face -= g.rotation.y; face -= Math.round(face / (Math.PI * 2)) * Math.PI * 2;
      const turn = face * (1 - Math.exp(-dt * 2)); g.rotation.y += turn;
      flow.value += (moving - flow.value) * (1 - Math.exp(-dt * 2));

      const hello = me.greet > 0.8 || (moving < 0.1 && Math.sin(t * 0.55) > 0.45);
      me.lift += ((hello ? 1 : 0) - me.lift) * (1 - Math.exp(-dt * 5));
      setArm(0, me.lift, Math.sin(t * 8.5) * 0.24 * me.lift + Math.sin(t * 1.4) * 0.05);
      setArm(1, 0, Math.sin(t * 1.3 + 1) * 0.06 - flow.value * 0.12);
      g.position.y = floorHeight(at.x, at.z) + 0.27 + Math.sin(t * 1.1) * 0.05 + flow.value * 0.06;
      g.rotation.x = flow.value * 0.24; // leans into it
      g.rotation.z = Math.sin(t * 0.8) * 0.03 - me.lift * 0.05 - THREE.MathUtils.clamp(turn / Math.max(dt, 0.001), -1, 1) * 0.1 * flow.value;
      const beat = t % 4.3; faceMat.map = beat > 4.16 || (beat > 3.8 && beat < 3.9 && t % 12.9 > 8.6) ? blink : awake;
    },
  };
}
