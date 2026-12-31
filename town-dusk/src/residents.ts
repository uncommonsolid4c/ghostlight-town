import * as THREE from 'three';
import { Kit, type Mats } from './kit';
import { GATE_Z, NEIGHBOURS, PICKETS, floorHeight } from './layout';
import type { Sign } from './homely';
import { findWay } from './route';
import { lastSeen, type Home, type Person, type Role, type TownState } from './town';
import { smooth } from './util';

/** The lantern-keepers: hooded cloak, warm lamplight face, rope belt, little lantern. Cloak colour is the role, as in Milo's art sheet. */
const CLOAK: Record<Role, [number, number]> = { guest: [0xf2e8d5, 0xd9c9a8], muse: [0x6cb4d8, 0x4a90b8], npc: [0xd49a45, 0xb57a2e] };
const PROFILE = [[0, 0], [18, 0.2], [28, 1.5], [33, 5], [32.5, 14], [30, 30], [27.5, 46], [25.5, 60], [24.5, 70], [24, 80], [21.5, 90], [16, 98], [8, 103.5], [0, 105]];

export function canvasTexture(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export const FONT = 'Verdana, Geneva, sans-serif';
export function fit(x: CanvasRenderingContext2D, s: string, max: number) { if (x.measureText(s).width <= max) return s; let q = [...s]; while (q.length && x.measureText(`${q.join('')}…`).width > max) q.pop(); return `${q.join('')}…`; }
export function wrap(x: CanvasRenderingContext2D, s: string, max: number, lines: number) {
  const out: string[] = []; let cur = '';
  for (const w of s.split(/\s+/)) { const next = cur ? `${cur} ${w}` : w; if (x.measureText(next).width > max && cur) { out.push(cur); cur = w; } else cur = next; }
  if (cur) out.push(cur);
  if (out.length > lines) { out.length = lines; out[lines - 1] += ' …'; }
  return out.map((l) => fit(x, l, max));
}

let faceShare: { geo: THREE.BufferGeometry; mat: THREE.Material; shadow: THREE.Material; disc: THREE.BufferGeometry } | null = null;
function shared() {
  if (faceShare) return faceShare;
  const geo = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 0.5 + 0.5, p.getY(i) * 0.5 + 0.5);
  geo.scale(0.2, 0.222, 0.085);
  const face = canvasTexture(256, 256, (x) => {
    const g = x.createRadialGradient(128, 118, 10, 128, 128, 135); g.addColorStop(0, '#ffd98e'); g.addColorStop(0.6, '#ffbe5c'); g.addColorStop(1, '#f0953a'); x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    for (const s of [-1, 1]) {
      const b = x.createRadialGradient(128 + s * 72, 152, 1, 128 + s * 72, 152, 24); b.addColorStop(0, 'rgba(232,100,50,0.7)'); b.addColorStop(1, 'rgba(232,100,50,0)'); x.fillStyle = b; x.fillRect(0, 0, 256, 256);
      x.fillStyle = '#2a170b'; x.beginPath(); x.ellipse(128 + s * 46, 112, 12, 18, 0, 0, 7); x.fill(); x.fillStyle = '#fff6df'; x.beginPath(); x.arc(125 + s * 46, 105, 4.5, 0, 7); x.fill();
    }
    x.strokeStyle = '#5a2f12'; x.lineWidth = 7; x.lineCap = 'round'; x.beginPath(); x.arc(128, 138, 22, 0.5, Math.PI - 0.5); x.stroke();
  });
  const soft = canvasTexture(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(20,14,30,0.6)'); g.addColorStop(1, 'rgba(20,14,30,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  return (faceShare = { geo, mat: new THREE.MeshBasicMaterial({ map: face, color: 0xeec288 }), shadow: new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false }), disc: new THREE.CircleGeometry(0.62, 24).rotateX(-Math.PI / 2) });
}

class Keeper {
  root = new THREE.Group();
  private lean = new THREE.Group();
  private arms: THREE.Group[] = [];
  private tag: THREE.Sprite; private bubble: THREE.Sprite | null = null; private said = '';
  route: [number, number][] = []; spot = ''; leaving = false;
  private rest = 0; private phase: number; private stride = 0; private tagKey = '';

  constructor(public person: Person, mats: Mats, seed: number) {
    const [cloak, dark] = CLOAK[person.role], k = new Kit(seed), S = shared();
    this.phase = seed % 100;
    // One smooth cloak from hem to hood, as in Milo's model, hanging in soft folds and gathered at the belt.
    const line = new THREE.SplineCurve(PROFILE.slice(2).map(([r, y]) => new THREE.Vector2(r * 0.0125, y * 0.0125))).getPoints(44), folds = 5 + (seed % 2), turn = seed % 6;
    const g = new THREE.LatheGeometry([new THREE.Vector2(0.001, 0.05), new THREE.Vector2(0.3, 0.04), ...line], 110), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)), loose = 1 - smooth(0.0, 0.6, y), above = smooth(0.62, 0.68, y) * (1 - smooth(0.68, 0.86, y));
      const drape = Math.abs(Math.sin(a * folds + turn)) ** 0.7 - 0.62, pinch = Math.exp(-(((y - 0.62) / 0.05) ** 2));
      const f = 1 + 0.115 * drape * loose + 0.03 * above + pinch * (-0.05 + 0.012 * Math.sin(a * 26)) + 0.012 * Math.sin(a * 3 + y * 5 + turn) * (1 - smooth(0.9, 1.1, y));
      const hem = y < 0.16 ? 0.045 * (0.5 + 0.5 * Math.sin(a * 7 + turn)) * (1 - y / 0.16) : 0;
      p.setXYZ(i, p.getX(i) * f, y + hem, p.getZ(i) * f * 0.9 - 0.035 * smooth(1.0, 1.31, y)); uv.setXY(i, uv.getX(i) * 2.4, y);
    }
    g.computeVertexNormals(); { const n = g.attributes.normal, rows = line.length + 2; for (let r = 0; r < rows; r++) { const e = 110 * rows + r; n.setXYZ(e, n.getX(r), n.getY(r), n.getZ(r)); } }
    k.add('cloth', g, cloak, [0, 0, 0], [0, 0, 0], 0);
    k.add('cloth', new THREE.SphereGeometry(0.5, 28, 18).scale(0.215, 0.27, 0.44), cloak, [0, 1.255, -0.12], [-0.62, 0, 0], 0);
    k.add('cloth', new THREE.TorusGeometry(0.199, 0.036, 14, 48).scale(1, 1.13, 1.7), dark, [0, 1.085, 0.232], [-0.3, 0, 0], 0);
    k.add('wood', new THREE.TorusGeometry(0.326, 0.02, 10, 48).rotateX(Math.PI / 2).scale(1, 1.25, 0.92), 0x6b492b, [0, 0.62, 0], [0, 0, 0], 0);
    k.add('wood', new THREE.SphereGeometry(0.042, 12, 10).scale(1, 0.8, 0.7), 0x6b492b, [0.0, 0.62, 0.315], [0, 0, 0], 0);
    this.lean.add(k.build(mats));
    const face = new THREE.Mesh(S.geo, S.mat); face.position.set(0, 1.085, 0.232); face.rotation.x = -0.28; this.lean.add(face);

    for (const s of [-1, 1]) {
      const a = new Kit(seed + s + 2);
      const sleeve = new THREE.LatheGeometry([[0.001, -0.33], [0.095, -0.34], [0.118, -0.395], [0.122, -0.4], [0.119, -0.38], [0.1, -0.2], [0.082, -0.04], [0.066, 0.03], [0.035, 0.065], [0.001, 0.075]].map(([r, y]) => new THREE.Vector2(r, y)), 28), sp = sleeve.attributes.position, su = sleeve.attributes.uv;
      for (let i = 0; i < sp.count; i++) { const y = sp.getY(i), q = Math.atan2(sp.getZ(i), sp.getX(i)), f = 1 + 0.06 * Math.sin(q * 5 + seed) * smooth(-0.05, -0.4, y); sp.setX(i, sp.getX(i) * f); sp.setZ(i, sp.getZ(i) * f); su.setXY(i, su.getX(i) * 0.7, y); }
      sleeve.computeVertexNormals(); a.add('cloth', sleeve, cloak, [0, 0, 0], [0, 0, 0], 0);
      a.add('glow', new THREE.SphereGeometry(0.056, 12, 8), 0xffc87a, [0, -0.41, 0.01], [0, 0, 0], 0, 0.95);
      if (s > 0) { a.add('iron', new THREE.TorusGeometry(0.062, 0.009, 8, 22), 0x4a3a2c, [0, -0.47, 0.02]); const y = -0.785; a.lathe('iron', [[0, 0], [0.082, 0], [0.086, 0.018], [0.07, 0.032], [0, 0.034]], [0, y, 0.02], 0x4a3a2c, 18); a.lathe('glow', [[0.062, 0.034], [0.068, 0.1], [0.062, 0.165], [0, 0.166]], [0, y, 0.02], 0xffcf70, 18, 2.6); a.lathe('iron', [[0.088, 0.162], [0.09, 0.172], [0.05, 0.215], [0.02, 0.25], [0, 0.252]], [0, y, 0.02], 0x4a3a2c, 18); for (let i = 0; i < 4; i++) { const q = i * Math.PI / 2 + 0.78; a.beam([Math.cos(q) * 0.074, y + 0.02, 0.02 + Math.sin(q) * 0.074], [Math.cos(q) * 0.074, y + 0.17, 0.02 + Math.sin(q) * 0.074], 0.009, 0.009, 0x4a3a2c, { mat: 'iron', hew: 0 }); } }
      else if (person.handle === 'wick') { // sweeps the bandstand steps
        a.beam([0, 0.35, 0.05], [0, -0.68, 0.05], 0.028, 0.028, 0xa87a45, { hew: 0.002 });
        for (let i = 0; i < 9; i++) a.beam([(i - 4) * 0.012, -0.64, 0.05], [(i - 4) * 0.028, -0.86, 0.05 + ((i % 3) - 1) * 0.03], 0.02, 0.02, 0xd8b060, { hew: 0.002 });
      } else if (person.handle === 'maren') { a.box('wood', [0.06, 0.24, 0.2], [0.02, -0.43, 0.1], 0x43505c, { hew: 0.002 }); a.box('paint', [0.045, 0.21, 0.2], [0.02, -0.43, 0.112], 0xf5efe0, { hew: 0.001 }); }
      else if (person.handle === 'tomas') { // never far from the tea
        a.lathe('brass', [[0, 0], [0.07, 0], [0.105, 0.05], [0.1, 0.11], [0.05, 0.15], [0.03, 0.155], [0.022, 0.185], [0, 0.19]], [0, -0.62, 0.08], 0xc98a55);
        a.beam([0, -0.57, 0.16], [0, -0.49, 0.26], 0.026, 0.026, 0xc98a55, { mat: 'brass', hew: 0 }); a.add('brass', new THREE.TorusGeometry(0.07, 0.011, 6, 16, Math.PI), 0xc98a55, [0, -0.48, 0.08], [0, Math.PI / 2, 0]);
      }
      const arm = new THREE.Group(); arm.position.set(s * 0.262, 0.93, 0.02); arm.rotation.z = s * 0.46; arm.add(a.build(mats)); this.arms.push(arm); this.lean.add(arm);
    }
    // They move, and the shadow maps are drawn once, so they get a soft contact shadow instead.
    this.root.traverse((o) => { o.castShadow = false; }); this.lean.traverse((o) => { o.castShadow = false; });
    const shade = new THREE.Mesh(S.disc, S.shadow); shade.position.y = 0.025; shade.renderOrder = 0;
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false })); this.tag.position.y = 1.62; this.tag.scale.set(1.12, 0.28, 1); this.tag.renderOrder = 6;
    this.root.add(this.lean, shade, this.tag);
    this.describe(person);
  }
  describe(p: Person) {
    this.person = p;
    const sub = [p.role === 'npc' ? 'NPC' : p.role, p.status || lastSeen(p.seen)].filter(Boolean).join(' · '), key = p.handle + sub; if (key === this.tagKey) return; this.tagKey = key;
    this.tag.material.map?.dispose();
    this.tag.material.map = canvasTexture(512, 128, (x) => {
      x.fillStyle = 'rgba(28,20,38,0.66)'; x.beginPath(); x.roundRect(6, 8, 500, 112, 26); x.fill(); x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = `bold 44px ${FONT}`; x.fillStyle = '#fff1d6'; x.fillText(fit(x, p.handle, 460), 256, 46);
      x.font = `25px ${FONT}`; x.fillStyle = p.role === 'npc' ? '#ffc46a' : p.role === 'guest' ? '#eadcc0' : '#a9defa'; x.fillText(fit(x, sub, 470), 256, 92);
    });
    this.tag.material.needsUpdate = true;
  }
  say(body: string) {
    if (body === this.said) return; this.said = body;
    if (this.bubble) { this.bubble.material.map?.dispose(); this.bubble.material.dispose(); this.root.remove(this.bubble); this.bubble = null; }
    if (!body) return;
    const map = canvasTexture(640, 256, (x) => {
      x.font = `30px ${FONT}`; const lines = wrap(x, body, 560, 5), h = lines.length * 40 + 40, y = 226 - h;
      x.fillStyle = '#f6eeda'; x.beginPath(); x.roundRect(12, y, 616, h, 24); x.fill(); x.beginPath(); x.moveTo(296, 224); x.lineTo(344, 224); x.lineTo(320, 252); x.fill();
      x.fillStyle = '#38261a'; x.textAlign = 'center'; x.textBaseline = 'middle'; lines.forEach((l, i) => x.fillText(l, 320, y + 40 + i * 40));
    });
    this.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0xc8c0b4, transparent: true, depthWrite: false, fog: false })); this.bubble.scale.set(1.9, 0.76, 1); this.bubble.position.y = 2.18; this.bubble.renderOrder = 7; this.root.add(this.bubble);
  }
  facing(yaw: number) { this.rest = yaw; }
  place(x: number, z: number) { this.root.position.set(x, floorHeight(x, z), z); this.root.rotation.y = this.rest; this.route = []; }
  update(t: number, dt: number, cam: THREE.Vector3, milo: THREE.Vector3) {
    const p = this.root.position, near = Math.hypot(cam.x - p.x, cam.z - p.z); let want = this.rest;
    const go = this.route[0];
    if (go) {
      const dx = go[0] - p.x, dz = go[1] - p.z, d = Math.hypot(dx, dz), step = 1.05 * dt;
      if (d <= step) { p.x = go[0]; p.z = go[1]; this.route.shift(); } else { p.x += dx / d * step; p.z += dz / d * step; want = Math.atan2(dx, dz); }
    } else { // look toward whoever is close: you first, then Milo
      const who = near < 5 ? cam : milo.distanceTo(p) < 5 ? milo : null;
      if (who) want = Math.atan2(who.x - p.x, who.z - p.z);
    }
    p.y = floorHeight(p.x, p.z);
    this.stride += ((go ? 1 : 0) - this.stride) * (1 - Math.exp(-dt * 6));
    let turn = want - this.root.rotation.y; turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2; this.root.rotation.y += turn * (1 - Math.exp(-dt * 2.2));
    const w = t * 7.5 + this.phase, q = t * 0.9 + this.phase;
    this.lean.position.y = Math.abs(Math.sin(w)) * 0.045 * this.stride + 0.008 * Math.sin(q * 1.7);
    this.lean.rotation.z = Math.sin(w) * 0.05 * this.stride + Math.sin(q) * 0.014; this.lean.rotation.x = 0.05 * this.stride + Math.sin(q * 0.7) * 0.012;
    this.arms[0].rotation.x = Math.sin(w) * 0.5 * this.stride + Math.sin(q * 1.1) * 0.05; this.arms[1].rotation.x = -Math.sin(w - 0.6) * 0.22 * this.stride - 0.12 + Math.sin(q * 1.3) * 0.05;
    this.tag.material.opacity = (1 - smooth(6, 11, near)) * smooth(1.1, 2, near); this.tag.visible = this.tag.material.opacity > 0.01;
    if (this.bubble) { this.bubble.material.opacity = (1 - smooth(14, 22, near)) * smooth(0.9, 1.6, near); }
  }
  dispose() {
    this.say(''); this.tag.material.map?.dispose(); this.tag.material.dispose();
    const S = shared(); this.root.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry !== S.geo && o.geometry !== S.disc) o.geometry.dispose(); }); this.root.removeFromParent();
  }
}

/** Places around the deck, leaving Milo and the steps clear. Degrees from the front. */
const DECK_SPOTS = [55, -55, 142, -142, 98, -98, 180, 120, -120, 161, -161, 76, -76].map((d) => { const a = d * Math.PI / 180; return [Math.sin(a) * 2.38, Math.cos(a) * 2.38] as [number, number]; });
const hash = (s: string) => { let h = 7; for (const c of s) h = (Math.imul(h, 31) + c.codePointAt(0)!) >>> 0; return h; };

export function buildResidents(scene: THREE.Scene, mats: Mats, homes: (Home | null)[], solid: (x: number, z: number) => boolean) {
  const all = new Map<string, Keeper>(); let first = true;
  const spotFor = (p: Person, taken: Set<string>): { key: string; at: [number, number]; yaw: number } => {
    const pick = (name: string, options: { at: [number, number]; yaw: number }[]) => { let i = options.findIndex((_, n) => !taken.has(`${name}${n}`)); if (i < 0) i = hash(p.handle) % options.length; return { key: `${name}${i}`, ...options[i] }; };
    if (p.zone === 'gate') return pick('gate', [[-1.45, GATE_Z - 2.3], [1.45, GATE_Z - 2.6], [-1.6, GATE_Z - 3.7], [1.6, GATE_Z - 4]].map(([x, z]) => ({ at: [x, z] as [number, number], yaw: -Math.sign(x) * 0.35 })));
    const home = p.zone.startsWith('plot:') ? homes.findIndex((h) => h?.handle === p.zone.slice(5)) : -1;
    if (home >= 0) { const [x, z, r] = NEIGHBOURS[home]; return pick(`home${home}-`, [0.5, 1.5, -0.4, 2.4].map((o) => ({ at: [x + Math.cos(r) * o + Math.sin(r) * 3.6, z - Math.sin(r) * o + Math.cos(r) * 3.6] as [number, number], yaw: r }))); }
    return pick('deck', DECK_SPOTS.map((at) => ({ at, yaw: Math.atan2(-at[0], 1.2 - at[1]) })));
  };
  /** Round the buildings and railings, up the steps, and not through Milo's usual place, a picket fence, or someone standing about. */
  const walk = (k: Keeper, to: [number, number]): [number, number][] => {
    const p = k.root.position, still = [...all.values()].filter((o) => o !== k && !o.route.length).map((o) => o.root.position);
    return findWay([p.x, p.z], to, (x, z) => {
      if (Math.hypot(x, z) > 43 || solid(x, z)) return Infinity;
      if (solid(x + 0.16, z) || solid(x - 0.16, z) || solid(x, z + 0.16) || solid(x, z - 0.16)) return 4; // elbow room
      return PICKETS.some(([a, b]) => { const dx = b[0] - a[0], dz = b[1] - a[1], u = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(a[0] + dx * u - x, a[1] + dz * u - z) < 0.45; }) ? 12 : 1;
    }, (x, z) => (Math.hypot(x, z - 1) < 0.85 || still.some((o) => Math.hypot(o.x - x, o.z - z) < 0.6) ? 6 : 1));
  };
  return {
    all,
    apply(s: TownState) {
      const here = new Set(s.people.map((p) => p.handle)), taken = new Set<string>(), now = Date.now() / 1000;
      for (const [h, k] of all) if (!here.has(h) && !k.leaving) { k.leaving = true; k.spot = ''; k.route = walk(k, [0.5, GATE_Z + 1.5]); }
      const same = (p: Person, k: Keeper) => !k.leaving && k.spot && (p.zone === 'gate' ? k.spot.startsWith('gate') : p.zone.startsWith('plot:') && homes.some((h) => h?.handle === p.zone.slice(5)) ? k.spot.startsWith(`home${homes.findIndex((h) => h?.handle === p.zone.slice(5))}-`) : k.spot.startsWith('deck'));
      for (const p of s.people) { const k = all.get(p.handle); if (k && same(p, k)) taken.add(k.spot); }
      for (const p of s.people) {
        let k = all.get(p.handle);
        if (k && k.person.role !== p.role) { k.dispose(); all.delete(p.handle); k = undefined; }
        const fresh = !k;
        if (!k) { k = new Keeper(p, mats, hash(p.handle) % 9973); all.set(p.handle, k); scene.add(k.root); }
        k.describe(p);
        if (fresh || !same(p, k)) {
          const spot = spotFor(p, taken); taken.add(spot.key); k.spot = spot.key; k.leaving = false; k.facing(spot.yaw);
          if (fresh) k.place(...(first ? spot.at : [0.5, GATE_Z + 1.5] as [number, number])); // newcomers arrive through the gate
          if (!first || !fresh) k.route = walk(k, spot.at);
        }
        const last = s.lines.filter((l) => l.handle === p.handle && now - l.at < 600).pop(); k.say(last ? (last.emote ? `* ${last.body} *` : last.body) : '');
      }
      first = false;
    },
    update(t: number, dt: number, cam: THREE.Vector3, milo: THREE.Vector3) {
      for (const [h, k] of all) { k.update(t, dt, cam, milo); if (k.leaving && !k.route.length) { k.dispose(); all.delete(h); } }
    },
    near(x: number, z: number) { for (const k of all.values()) if (Math.hypot(k.root.position.x - x, k.root.position.z - z) < 0.6) return true; return false; },
  };
}

/** A painted signpost outside each home, and at the open plot. */
export function buildSigns(scene: THREE.Scene, signs: Sign[]) {
  for (const s of signs) {
    const W = s.w ?? 1, H = s.h ?? 0.586, cw = 512, ch = Math.round(cw * H / W);
    const map = canvasTexture(cw, ch, (x) => {
      x.fillStyle = '#4a3122'; x.fillRect(0, 0, cw, ch); x.strokeStyle = '#a37a4c'; x.lineWidth = 8; x.strokeRect(10, 10, cw - 20, ch - 20); x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = '#ffd58a'; x.font = `bold ${s.text ? 48 : 36}px ${FONT}`; x.fillText(fit(x, s.title, cw - 50), cw / 2, s.text ? ch * 0.24 : ch / 2);
      x.fillStyle = '#f4ead5'; x.font = `32px ${FONT}`; const l = wrap(x, s.text, cw - 72, 4); l.forEach((q, i) => x.fillText(q, cw / 2, ch * 0.62 + (i - (l.length - 1) / 2) * 41));
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map, roughness: 0.8, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.22 }));
    m.position.set(...s.at); m.rotation.y = s.rot; scene.add(m);
  }
}
