import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Kit, Mats } from './kit';
import { BLOCKS, CAMP, DECK, GATE_Z, TRUNKS, WATER, gap, groundHeight, lakePath, openGround, pathMask } from './layout';
import { fbm, lerp, noise, rng, smooth } from './util';

const NORMAL_NO_FLIP = 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;';

export type Isle = 'town' | 'camp';
const ISLES = { town: { x: 0, z: 0, span: 122, size: 136, seg: 300, grow: 50 }, camp: { x: CAMP.x, z: CAMP.z, span: 100, size: 112, seg: 230, grow: 40 } };

export function buildGround(mats: Mats, isle: Isle) {
  const { x: X, z: Z, span: SPAN, size, seg } = ISLES[isle], N = 1024, px = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = X + ((i + 0.5) / N - 0.5) * SPAN, z = Z + ((j + 0.5) / N - 0.5) * SPAN, o = (j * N + i) * 4;
    px[o] = pathMask(x, z) * 255;
    px[o + 1] = smooth(0.56, 0.72, fbm(x * 0.55 + 31, z * 0.55 + 12)) * 255; // damp patches
    px[o + 2] = noise(x * 0.35, z * 0.35) * 255;                              // broad tint variation
    const edge = Math.hypot(x - X, z - Z) > size * 0.26;
    px[o + 3] = edge ? (1 - smooth(WATER + 0.3, WATER + 1.05, groundHeight(x, z) + (px[o + 2] / 255 - 0.5) * 0.5)) * 255 : 0; // beach
  }
  const mask = new THREE.DataTexture(px, N, N);
  mask.magFilter = THREE.LinearFilter; mask.minFilter = THREE.LinearMipmapLinearFilter; mask.generateMipmaps = true; mask.needsUpdate = true;

  const g = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2).translate(X, 0, Z);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, groundHeight(x, z) - pathMask(x, z) * 0.05);
    uv.setXY(i, x / 2.6, z / 2.6);
  }
  g.computeVertexNormals();
  const G = mats.grassTex, D = isle === 'town' ? mats.dirtTex : mats.earthTex;
  const m = new THREE.MeshStandardMaterial({ map: G.map, normalMap: G.normalMap, roughnessMap: G.arm });
  m.normalScale.set(1.2, 1.2);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      dMap: { value: D.map }, dNor: { value: D.normalMap }, dArm: { value: D.arm }, tMask: { value: mask },
      gInv: { value: G.inv.clone().multiply(new THREE.Color(0x7c9c50)) }, dInv: { value: D.inv.clone().multiply(new THREE.Color(isle === 'town' ? 0xa8988a : 0x8a6a4c)) },
    });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vMaskUv;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vMaskUv = (position.xz - vec2(${X.toFixed(1)}, ${Z.toFixed(1)})) / ${SPAN.toFixed(1)} + 0.5;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vMaskUv; uniform sampler2D dMap, dNor, dArm, tMask; uniform vec3 gInv, dInv; vec4 gm; float wet;`)
      .replace('#include <map_fragment>', `
        gm = texture2D(tMask, clamp(vMaskUv, 0.0, 1.0));
        vec4 gc = texture2D(map, vMapUv), dc = texture2D(dMap, vMapUv * 0.95);
        float edge = smoothstep(0.3, 0.7, gm.r + (dot(dc.rgb, vec3(0.5)) - 0.35) * 0.5);
        gm.r = edge; wet = gm.g * edge;
        diffuseColor.rgb = mix(gc.rgb * gInv * (0.7 + 0.65 * gm.b), dc.rgb * dInv, edge) * (1.0 - 0.3 * wet);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.44, 0.35, 0.25) * (0.82 + 0.3 * gm.b + 0.5 * (gc.g - 0.2)), smoothstep(0.25, 0.75, gm.a + (gc.g - 0.25) * 0.6));`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = mix(0.95, mix(texture2D(dArm, vMapUv * 0.95).g, 0.62, wet), edge);`)
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace(
        'texture2D( normalMap, vNormalMapUv ).xyz',
        'mix(mix(texture2D(normalMap, vNormalMapUv).xyz, texture2D(dNor, vMapUv * 0.95).xyz, edge), vec3(0.5, 0.5, 1.0), wet * 0.35)'));
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  return mesh;
}

const windGLSL = `
  uniform float time;
  vec2 gust(vec2 p) { float a = sin(p.x * 0.35 + p.y * 0.22 + time * 0.9), b = sin(p.x * 1.7 - p.y * 1.1 + time * 2.3);
    return vec2(0.7, 0.35) * (a * 0.6 + 0.35 + b * 0.25); }`;

export function buildGrass(count: number, time: { value: number }) {
  const r = rng(5), pos: number[] = [], nor: number[] = [], col: number[] = [];
  for (let b = 0; b < 7; b++) {
    const a = r() * 6.283, bx = Math.cos(a) * r() * 0.13, bz = Math.sin(a) * r() * 0.13, h = 0.5 + r() * 0.5, lean = 0.12 + r() * 0.3, face = r() * 6.283;
    const wx = Math.cos(face) * 0.011, wz = Math.sin(face) * 0.011, lx = -Math.sin(face) * lean, lz = Math.cos(face) * lean;
    const ring = [0, 0.45, 0.78, 1].map((t) => ({ x: bx + lx * t * t, y: h * t * (1 - lean * 0.25 * t), z: bz + lz * t * t, w: (1 - t * t) * 1.15, t }));
    const push = (q: typeof ring[0], side: number) => {
      pos.push(q.x + wx * q.w * side, q.y, q.z + wz * q.w * side);
      const n = new THREE.Vector3(wx * side * 28 + lx * 0.4, 1, wz * side * 28 + lz * 0.4).normalize();
      nor.push(n.x, n.y, n.z); const c = 0.62 + 0.6 * q.t; col.push(c * (0.9 + q.t * 0.2), c, c * 0.9);
    };
    for (let i = 0; i < 3; i++) {
      push(ring[i], -1); push(ring[i], 1); push(ring[i + 1], 1);
      if (i < 2) { push(ring[i], -1); push(ring[i + 1], 1); push(ring[i + 1], -1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, side: THREE.DoubleSide, vertexColors: true });
  mat.onBeforeCompile = (s) => {
    s.uniforms.time = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${windGLSL}`).replace('#include <begin_vertex>', `
      vec3 transformed = position; vec2 root = instanceMatrix[3].xz;
      transformed.xz += gust(root) * position.y * position.y * 0.16;`);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', NORMAL_NO_FLIP);
  };
  // Planted in patches, so only the ones near you and in view are drawn.
  const CELL = 14, cells = new Map<string, { m: THREE.Matrix4; c: THREE.Color }[]>(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), warm = new THREE.Color(0xa9b355), cool = new THREE.Color(0x669a52);
  for (const isle of ['town', 'camp'] as const) {
    const { x: X, z: Z, grow } = ISLES[isle], want = Math.round(count * (isle === 'town' ? 0.62 : 0.38));
    for (let tries = 0, n = 0; n < want && tries < want * 6; tries++) {
      const rad = 4.5 + Math.pow(r(), 0.6) * grow, a = r() * 6.283, x = X + Math.cos(a) * rad, z = Z + Math.sin(a) * rad;
      if (isle === 'town' && rad < DECK.radius + 1) continue;
      const clump = fbm(x * 0.6 + 50, z * 0.6); if (r() > 0.25 + smooth(0.35, 0.6, clump)) continue;
      const pm = pathMask(x, z); if (r() < pm * 1.25) continue;
      if (BLOCKS.some((b) => gap(b, x, z) < 0.1)) continue;
      const y = groundHeight(x, z); if (y < WATER + 0.7 + r() * 0.5) continue;
      const h = lerp(0.07, 0.24, smooth(0.35, 0.72, clump)) * (0.7 + r() * 0.6) * (1 - pm * 0.5), key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.02, z), q.setFromAxisAngle(up, r() * 6.283), new THREE.Vector3(0.9 + h, h * 1.25, 0.9 + h)), c: new THREE.Color().lerpColors(cool, warm, noise(x * 0.4, z * 0.4 + 90) * 0.8 + r() * 0.2).multiplyScalar(0.75 + r() * 0.5) });
      n++;
    }
  }
  const group = new THREE.Group();
  for (const list of cells.values()) {
    const mesh = new THREE.InstancedMesh(g, mat, list.length); list.forEach((e, i) => { mesh.setMatrixAt(i, e.m); mesh.setColorAt(i, e.c); });
    mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh);
  }
  return { group, update(cam: THREE.Vector3, reach: number) { for (const o of group.children as THREE.InstancedMesh[]) { const b = o.boundingSphere!; o.visible = b.center.distanceTo(cam) < reach + b.radius; } } };
}

/** Green channel is the cut-out; red is how brightly each needle catches the light. */
function needleTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const x = c.getContext('2d')!, r = rng(77);
  x.fillStyle = '#000'; x.fillRect(0, 0, 256, 512); x.strokeStyle = '#30ff00'; x.lineCap = 'round';
  const line = (ax: number, ay: number, bx: number, by: number, w: number) => { x.lineWidth = w; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke(); };
  line(128, 512, 128, 12, 7);
  // Uneven twigs with fine, scattered needles: anything regular shows up as a woven zigzag when you stand close.
  const needles = (ax: number, ay: number, bx: number, by: number, len: number, lit: number) => {
    const L = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / L, dy = (by - ay) / L;
    for (let t = 0; t < L; t += 1.5 + r() * 1.5) {
      const s = r() < 0.5 ? -1 : 1, k = len * (0.45 + r() * 0.75) * (1 - 0.4 * t / L), a = 0.35 + r() * 0.75, px = ax + dx * t, py = ay + dy * t, ca = Math.cos(a), sa = Math.sin(a) * s;
      x.strokeStyle = `rgb(${Math.round(Math.min(255, (30 + r() * 150) * lit))},255,0)`;
      line(px, py, px + (dx * ca - dy * sa) * k, py + (dy * ca + dx * sa) * k, 1.3 + r() * 1.1);
    }
  };
  const twigs = [-1, 1].flatMap((s) => { const list: [number, number][] = []; for (let y = 496 - r() * 14; y > 40; y -= 12 + r() * 14) list.push([y, s]); return list; }).sort(() => r() - 0.5);
  for (const [y, s] of twigs) {
    const w = 112 * Math.min(1, (y + 15) / 300) * (0.62 + r() * 0.42), ex = 128 + s * w, ey = y - w * (0.35 + r() * 0.5), mx = (128 + ex) / 2, my = (y + ey) / 2 + (r() - 0.3) * 16, lit = 0.65 + r() * 0.75;
    x.strokeStyle = '#18ff00'; line(128, y, mx, my, 3); line(mx, my, ex, ey, 2); needles(128, y, mx, my, 21, lit); needles(mx, my, ex, ey, 19, lit);
  }
  needles(128, 500, 128, 14, 26, 1);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8;
  return t;
}

function pineGeometry(seed: number) {
  const r = rng(seed), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [];
  const tiers = 9;
  for (let t = 0; t < tiers; t++) for (let layer = 0; layer < 2; layer++) {
    const f = (t + layer * 0.42) / tiers, y0 = 0.17 + f * 0.79, R = (0.265 * Math.pow(1 - f, 0.85) + 0.028) * (layer ? 0.76 : 1), n = Math.max(6, Math.round(13 - f * 6));
    for (let b = 0; b < n; b++) {
      const a = (b + (t % 2) * 0.5 + (r() - 0.5) * 0.55) / n * 6.283, len = R * (0.8 + r() * 0.36), droop = len * (0.42 + r() * 0.22), wid = len * 0.36 + 0.012, roll = (r() - 0.5) * 0.9;
      const ca = Math.cos(a), sa = Math.sin(a), shade = 0.8 + r() * 0.4;
      const at = (u: number, side: number) => {
        const d = len * u, lift = len * 0.2 * u - droop * u * u, w = side * wid * (side ? 1 : 0);
        const sag = Math.abs(side) * wid * 0.35;
        pos.push(ca * d - sa * w, y0 + lift - sag + roll * w, sa * d + ca * w);
        const nv = new THREE.Vector3(ca * 0.75 - sa * side * 0.5, 0.75, sa * 0.75 + ca * side * 0.5).normalize();
        nor.push(nv.x, nv.y, nv.z); uv.push(side * 0.5 + 0.5, u * 0.98 + 0.01);
        const k = lerp(0.16, 1.15, Math.pow(u, 1.25)) * shade * (layer ? 0.8 : 1); col.push(k * lerp(0.75, 1, u), k, k * 0.95);
      };
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
        const u0 = i / 3, u1 = (i + 1) / 3, q: [number, number][] = [[u0, 0], [u1, 0], [u1, s], [u0, 0], [u1, s], [u0, s]];
        if (s < 0) q.reverse();
        q.forEach(([u, k]) => at(u, k));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [k, d, s] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(d, s));
  return g;
}

function trunkGeometry() {
  const paint = (g: THREE.BufferGeometry, hex: number, k: number) => {
    const c = new THREE.Color(hex).multiplyScalar(k), n = g.attributes.position.count;
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3)); return g;
  };
  const trunk = paint(new THREE.CylinderGeometry(0.003, 0.026, 0.93, 9, 5).translate(0, 0.445, 0), 0x5b4230, 1);
  const uv = trunk.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1, uv.getY(i) * 5);
  // Dark inner cones stop you seeing straight through the crown.
  const core = paint(new THREE.ConeGeometry(0.105, 0.72, 9).translate(0, 0.56, 0), 0x101d16, 0.6);
  return mergeGeometries([trunk, core]);
}

export function buildPines(mats: Mats, time: { value: number }, n: number) {
  const group = new THREE.Group(), r = rng(21), alpha = needleTexture();
  const mat = new THREE.MeshStandardMaterial({ color: 0x4a8a68, alphaMap: alpha, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.82, vertexColors: true });
  mat.alphaToCoverage = true;
  mat.onBeforeCompile = (s) => {
    s.uniforms.time = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${windGLSL}`).replace('#include <begin_vertex>', `
      vec3 transformed = position; vec2 root = instanceMatrix[3].xz;
      transformed.xz += gust(root) * position.y * position.y * 0.008;
      transformed.y += sin(time * 1.6 + position.x * 40.0 + root.x) * length(position.xz) * 0.012;`);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', NORMAL_NO_FLIP)
      .replace('#include <alphamap_fragment>', 'vec2 needle = texture2D(alphaMap, vAlphaMapUv).rg; diffuseColor.a *= needle.g; diffuseColor.rgb *= 0.35 + 2.1 * needle.r;');
  };
  // Woods round the edge of each island, thinning toward the middle, and clear of the lanes, the pier and the views to the water.
  const spots: [number, number, number][] = [];
  for (const isle of ['town', 'camp'] as const) {
    const { x: X, z: Z, grow } = ISLES[isle], near = isle === 'town' ? 25 : 11, want = Math.round(n * (isle === 'town' ? 0.54 : 0.46)), mine: typeof spots = [];
    for (let t = 0; mine.length < want && t < 12000; t++) {
      const a = r() * 6.283, rad = near + Math.pow(r(), isle === 'town' ? 0.55 : 0.62) * (grow - near), x = X + Math.sin(a) * rad, z = Z + Math.cos(a) * rad;
      if (!openGround(x, z, 1.9) || (isle === 'town' && (lakePath(x, z) || (z > GATE_Z - 6 && Math.abs(x) < 6.5) || (x > 18 && Math.abs(z) < 4))) || (isle === 'camp' && x < X && Math.abs(z) < 5.5)) continue;
      if (mine.some((s) => Math.hypot(s[0] - x, s[1] - z) < 2.5) || TRUNKS.some((s) => Math.hypot(s[0] - x, s[1] - z) < 3)) continue;
      mine.push([x, z, (isle === 'town' ? 5 : 6) + r() * (rad > grow * 0.7 ? 5.5 : 3)]);
    }
    spots.push(...mine);
  }
  TRUNKS.push(...spots);
  const trunkGeo = trunkGeometry(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
  for (let v = 0; v < 6; v++) {
    const mine = spots.filter(([x], i) => i % 3 === v % 3 && (x > 80) === v > 2), leaves = new THREE.InstancedMesh(pineGeometry(v * 31 + 3), mat, mine.length), trunk = new THREE.InstancedMesh(trunkGeo, mats.bark, mine.length);
    mine.forEach(([x, z, h], i) => {
      const fat = 0.92 + r() * 0.3;
      m.compose(new THREE.Vector3(x, groundHeight(x, z) - 0.1, z), q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.05, r() * 6.283, (r() - 0.5) * 0.05)), new THREE.Vector3(h * fat, h, h * fat));
      leaves.setMatrixAt(i, m); trunk.setMatrixAt(i, m);
      leaves.setColorAt(i, c.setRGB(0.85 + r() * 0.35, 0.85 + r() * 0.3, 0.85 + r() * 0.35));
    });
    for (const o of [leaves, trunk]) { o.castShadow = true; o.receiveShadow = true; group.add(o); }
  }
  return group;
}

export function scatterRocks(kit: Kit) {
  const r = kit.rand;
  const rock = (x: number, z: number, s: number) => {
    const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, uv = g.attributes.uv, k = r() * 90, sx = s * (0.9 + r() * 0.5), sz = s * (0.8 + r() * 0.4);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const d = 0.72 + 0.5 * noise(v.x * 1.4 + k, v.y * 1.4 + v.z * 1.1 + k);
      // Planing the shape against a few directions gives chiselled faces.
      const cut = Math.min(d, 0.78 / Math.max(0.01, Math.max(v.y, v.x * 0.8 + v.y * 0.5, v.z * 0.85 - v.x * 0.4)));
      p.setXYZ(i, v.x * cut * sx, v.y * cut * s * 0.62, v.z * cut * sz); uv.setXY(i, v.x * s * 0.8 + v.y * 0.4, v.z * s * 0.8 + v.y * 0.4);
    }
    g.computeVertexNormals();
    kit.add('stone', g, 0x918b88, [x, groundHeight(x, z) + s * 0.12, z], [0, r() * 6, 0], 0.18);
  };
  for (let i = 0; i < 260; i++) {
    const X = i % 5 < 3 ? 0 : CAMP.x, a = r() * 6.283, d = 8 + r() * (X ? 34 : 44), x = X + Math.cos(a) * d, z = Math.sin(a) * d;
    if (openGround(x, z, 0.8)) rock(x, z, 0.05 + Math.pow(r(), 3) * 0.45);
  }
  // boulders where the land meets the lake
  for (let i = 0; i < 900; i++) {
    const X = i % 5 < 3 ? 0 : CAMP.x, a = r() * 6.283, d = 36 + r() * 24, x = X + Math.cos(a) * d, z = Math.sin(a) * d, h = groundHeight(x, z);
    if (h < WATER + 0.35 && h > WATER - 0.55 && Math.abs(z) > 5) rock(x, z, 0.16 + Math.pow(r(), 2.4) * 0.95);
  }
}
