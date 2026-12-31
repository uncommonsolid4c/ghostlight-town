import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './util';

export type Mats = Awaited<ReturnType<typeof loadMaterials>>;
export type MatName = 'wood' | 'plaster' | 'stone' | 'brass' | 'iron' | 'glow' | 'leaf' | 'paint' | 'cloth' | 'bark';

export const PAL = {
  ice: 0x8ccdea, // the art sheet's #a8d8ea, a touch deeper so it still reads blue under amber light
  cream: 0xf5efe0, roof: 0x7a5340, cedar: 0xa87a45, cedarDark: 0x7d5a36, trim: 0x533a22,
  brass: 0xb59449, window: 0xffc25e, stone: 0x6e7278, dark: 0x2b1d13,
};

async function texSet(loader: THREE.TextureLoader, name: string, aniso: number) {
  const [map, normalMap, arm] = await Promise.all(['diff', 'nor', 'arm'].map((s) => loader.loadAsync(`./textures/${name}_${s}.webp`)));
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, normalMap, arm]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; }
  // Dividing by the average colour lets the texture add detail while the palette stays in charge of hue.
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(map.image as HTMLImageElement, 0, 0, 16, 16);
  const d = ctx.getImageData(0, 0, 16, 16).data, mean = new THREE.Color(0, 0, 0), p = new THREE.Color();
  for (let i = 0; i < d.length; i += 4) mean.add(p.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace));
  mean.multiplyScalar(1 / 256);
  return { map, normalMap, arm, inv: new THREE.Color(1 / mean.r, 1 / mean.g, 1 / mean.b) };
}

/** Smooth woven cloth: a fine weave that only shows up close, and a soft bloom at the edges. Its uv is in metres. */
function clothMaterial() {
  const n = 64, px = new Uint8Array(n * n * 4);
  const h = (x: number, y: number) => { const u = ((x + n) % n) / 8, v = ((y + n) % n) / 8, over = (Math.floor(u) + Math.floor(v)) % 2; return over ? Math.sin((u % 1) * Math.PI) : Math.sin((v % 1) * Math.PI); };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = h(x + 1, y) - h(x - 1, y), dy = h(x, y + 1) - h(x, y - 1), v = new THREE.Vector3(-dx, -dy, 1.4).normalize(); px.set([v.x * 127 + 128, v.y * 127 + 128, v.z * 127 + 128, 255], (y * n + x) * 4); }
  const t = new THREE.DataTexture(px, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(17, 17); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return new THREE.MeshPhysicalMaterial({ roughness: 0.92, normalMap: t, normalScale: new THREE.Vector2(0.2, 0.2), vertexColors: true, sheen: 0.35, sheenRoughness: 0.55, sheenColor: new THREE.Color(0xffe9d2) });
}

export async function loadMaterials(renderer: THREE.WebGLRenderer) {
  const loader = new THREE.TextureLoader(), an = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const [wood, plaster, grass, dirt, bark] = await Promise.all(
    ['rough_wood', 'grey_plaster_03', 'leafy_grass', 'cobblestone_floor_08', 'pine_bark'].map((n) => texSet(loader, n, an)));
  const std = (t: typeof wood, normal: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({
    map: t.map, normalMap: t.normalMap, roughnessMap: t.arm, color: t.inv, normalScale: new THREE.Vector2(normal, normal), vertexColors: true, ...extra,
  });
  return {
    wood: std(wood, 1.1), plaster: std(plaster, 1.3), stone: std(plaster, 2.2), bark: std(bark, 1.2),
    brass: new THREE.MeshStandardMaterial({ metalness: 0.92, roughness: 0.34, vertexColors: true }),
    iron: new THREE.MeshStandardMaterial({ metalness: 0.7, roughness: 0.55, vertexColors: true }),
    leaf: std(grass, 1.6), paint: new THREE.MeshStandardMaterial({ roughness: 0.65, vertexColors: true }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    cloth: clothMaterial(), earthTex: plaster,
    grassTex: grass, dirtTex: dirt,
  };
}

type V3 = [number, number, number];
export interface BoxOpts { rot?: V3; hew?: number; bevel?: number; vary?: number; deform?: (v: THREE.Vector3) => void }

/** Collects hand-hewn pieces and merges them into one mesh per material. */
export class Kit {
  private parts = new Map<MatName, THREE.BufferGeometry[]>();
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  rand: () => number;
  constructor(seed: number) { this.rand = rng(seed); }

  within(pos: V3, rot: V3, fn: () => void) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(1, 1, 1));
    this.stack.push(this.top.clone().multiply(m)); fn(); this.stack.pop();
  }
  /** Where the current `within` block sits in the world. */
  matrix() { return this.top.clone(); }
  private get top() { return this.stack[this.stack.length - 1]; }

  add(mat: MatName, geo: THREE.BufferGeometry, color: number | THREE.Color, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], vary = 0.08, gain = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const n = g.attributes.position.count, c = new THREE.Color(color).multiplyScalar(gain * (1 + (this.rand() - 0.5) * 2 * vary));
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    g.clearGroups();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(1, 1, 1)));
    g.applyMatrix4(this.top);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat)!.push(g);
  }

  /** A bevelled box whose corners are nudged, with wood grain running along its longest side. */
  box(mat: MatName, size: V3, pos: V3, color: number, o: BoxOpts = {}) {
    const [w, h, d] = size, min = Math.min(w, h, d), r = this.rand;
    const g = new RoundedBoxGeometry(w, h, d, 1, Math.min(o.bevel ?? 0.022, min * 0.3));
    const hew = o.hew ?? Math.min(0.018, min * 0.12);
    const off = Array.from({ length: 8 }, () => new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(hew * 2));
    const p = g.attributes.position, nr = g.attributes.normal, uv = g.attributes.uv;
    const long = w >= h && w >= d ? 0 : h >= d ? 1 : 2, scale = mat === 'wood' ? 0.8 : 0.55, uo = r() * 9, vo = r() * 9;
    const v = new THREE.Vector3(), q = new THREE.Vector3();
    for (let t = 0; t < p.count; t += 3) {
      q.set(0, 0, 0);
      for (let k = 0; k < 3; k++) q.add(v.fromBufferAttribute(nr, t + k));
      const ax = Math.abs(q.x) > Math.abs(q.y) && Math.abs(q.x) > Math.abs(q.z) ? 0 : Math.abs(q.y) > Math.abs(q.z) ? 1 : 2;
      let a = (ax + 1) % 3, b = (ax + 2) % 3;
      if (a === long) [a, b] = [b, a];
      for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, t + k); uv.setXY(t + k, v.getComponent(a) * scale + uo, v.getComponent(b) * scale + vo); }
    }
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const fx = v.x / w + 0.5, fy = v.y / h + 0.5, fz = v.z / d + 0.5;
      q.set(0, 0, 0);
      for (let c = 0; c < 8; c++) q.addScaledVector(off[c], (c & 1 ? fx : 1 - fx) * (c & 2 ? fy : 1 - fy) * (c & 4 ? fz : 1 - fz));
      v.add(q);
      o.deform?.(v);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    this.add(mat, g, color, pos, o.rot ?? [0, 0, 0], o.vary ?? 0.14);
  }

  /** A timber running from a to b. */
  beam(a: V3, b: V3, w: number, h: number, color: number, o: BoxOpts & { mat?: MatName } = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), dir = B.clone().sub(A), len = dir.length();
    const m = new THREE.Matrix4().lookAt(B, A, Math.abs(dir.y / len) > 0.98 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0));
    const e = new THREE.Euler().setFromRotationMatrix(m), mid = A.add(B).multiplyScalar(0.5);
    this.box(o.mat ?? 'wood', [w, h, len], [mid.x, mid.y, mid.z], color, { ...o, rot: [e.x, e.y, e.z] });
  }

  lathe(mat: MatName, pts: [number, number][], pos: V3, color: number, seg = 20, gain = 1) {
    this.add(mat, new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), color, pos, [0, 0, 0], 0, gain);
  }

  /** An oil lantern. Returns the world position of its flame. */
  lantern(pos: V3, s = 1) {
    this.lathe('brass', [[0, 0], [0.11, 0], [0.12, 0.02], [0.1, 0.06], [0.06, 0.08], [0.06, 0.1], [0, 0.1]].map(([a, b]) => [a * s, b * s]), pos, PAL.brass);
    this.lathe('glow', [[0.045, 0.1], [0.07, 0.15], [0.072, 0.2], [0.05, 0.27], [0, 0.28]].map(([a, b]) => [a * s, b * s]), pos, PAL.window, 14, 3.4);
    this.lathe('brass', [[0.05, 0.275], [0.095, 0.28], [0.09, 0.3], [0.035, 0.35], [0.03, 0.39], [0, 0.4]].map(([a, b]) => [a * s, b * s]), pos, PAL.brass);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + 0.78, x = Math.cos(a) * 0.09 * s, z = Math.sin(a) * 0.09 * s;
      this.beam([pos[0] + x, pos[1] + 0.05 * s, pos[2] + z], [pos[0] + x, pos[1] + 0.29 * s, pos[2] + z], 0.012 * s, 0.012 * s, PAL.brass, { mat: 'brass', hew: 0 });
    }
    return new THREE.Vector3(pos[0], pos[1] + 0.19 * s, pos[2]).applyMatrix4(this.top);
  }

  build(mats: Mats): THREE.Group {
    const group = new THREE.Group();
    for (const [name, list] of this.parts) {
      const m = new THREE.Mesh(mergeGeometries(list), mats[name]);
      m.name = name; m.castShadow = name !== 'glow'; m.receiveShadow = name !== 'glow';
      group.add(m);
    }
    return group;
  }
}
