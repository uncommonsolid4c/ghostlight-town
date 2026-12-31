import * as THREE from 'three';
import type { Kit } from './kit';
import { PAL } from './kit';
import { COTTAGE, GATE_Z, LANTERN_LOCAL, fromCottage, groundHeight } from './layout';
import { buildDoorstep, flowerBox } from './homely';
import { rng } from './util';

function windowTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 320;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(140, 130, 10, 128, 150, 230);
  g.addColorStop(0, '#fff0b8'); g.addColorStop(0.35, '#ffcf62'); g.addColorStop(0.75, '#f59a35'); g.addColorStop(1, '#c2621c');
  x.fillStyle = g; x.fillRect(0, 0, 256, 320);
  for (const s of [0, 1]) { // curtains
    x.save(); if (s) { x.translate(256, 0); x.scale(-1, 1); }
    for (let i = 0; i < 6; i++) {
      x.fillStyle = `rgba(${150 + (i % 2) * 60},${70 + (i % 2) * 35},25,0.42)`;
      x.beginPath(); x.moveTo(i * 13, 0); x.lineTo(i * 13 + 14, 0); x.quadraticCurveTo(i * 9 + 8, 170, i * 6 + 12, 320); x.lineTo(i * 6, 320); x.quadraticCurveTo(i * 9, 170, i * 13, 0); x.fill();
    }
    x.restore();
  }
  x.fillStyle = 'rgba(60,22,8,0.75)'; // a plant on the sill
  x.beginPath(); x.moveTo(166, 276); x.lineTo(212, 276); x.lineTo(205, 320); x.lineTo(173, 320); x.fill();
  for (let i = -3; i <= 3; i++) { x.save(); x.translate(189, 278); x.rotate(i * 0.33); x.beginPath(); x.ellipse(0, -30, 7, 32 - Math.abs(i) * 3, 0, 0, 7); x.fill(); x.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** Milo's cottage, from concept/milos-cottage.webp. */
export function buildCottage(k: Kit, scene: THREE.Scene) {
  const { w: W, d: D } = COTTAGE, LOW = 2.35, TOP = 4.45, RISE = 2.0, trim = PAL.trim, r = rng(8);
  const base = groundHeight(COTTAGE.x, COTTAGE.z) - 0.06;
  const glass = new THREE.MeshStandardMaterial({ color: 0x120a05, roughness: 0.18, emissive: 0xffffff, emissiveMap: windowTexture(), emissiveIntensity: 1.45, envMapIntensity: 2 });
  const windowLights: THREE.Vector3[] = [];
  const frame = new THREE.Group();
  frame.position.set(COTTAGE.x, base, COTTAGE.z); frame.rotation.y = COTTAGE.rot; scene.add(frame);

  k.within([COTTAGE.x, base, COTTAGE.z], [0, COTTAGE.rot, 0], () => {
    k.box('plaster', [W, LOW, D], [0, LOW / 2, 0], PAL.ice, { hew: 0.01 });
    k.box('plaster', [W - 0.02, TOP - LOW, D - 0.02], [0, (TOP + LOW) / 2, 0], PAL.cream, { hew: 0.01, vary: 0.02 });
    // gable ends
    const tri = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, RISE)]);
    const gable = new THREE.ExtrudeGeometry(tri, { depth: W - 0.02, bevelEnabled: false }).translate(0, 0, -(W - 0.02) / 2).rotateY(Math.PI / 2);
    const uv = gable.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.55, uv.getY(i) * 0.55);
    k.add('plaster', gable, PAL.cream, [0, TOP - 0.02, 0], [0, 0, 0], 0.02);

    type Hole = [number, number, number, number]; // centre x, centre y, width, height
    const wall = (span: number, depth: number, rot: number, windows: Hole[], door?: Hole) => k.within([0, 0, 0], [0, rot, 0], () => {
      const face = depth / 2, holes = door ? [...windows, door] : windows;
      for (const [hue, y0, y1, keep] of [[PAL.ice, 0, LOW, 0.97], [PAL.cream, LOW, TOP, 0.62]] as const) {
        const rows = 5, rh = (y1 - y0) / rows;
        for (let j = 0; j < rows; j++) for (let x = -span / 2; x < span / 2 - 0.05;) {
          let bw = 0.42 + r() * 0.62; if (span / 2 - x - bw < 0.35) bw = span / 2 - x;
          const cx = x + bw / 2, cy = y0 + (j + 0.5) * rh, corner = Math.abs(cx) + bw / 2 > span / 2 - 0.05; x += bw;
          if (!corner && r() > keep) continue;
          let l = cx - bw / 2, rr = cx + bw / 2, skip = false;
          for (const [hx, hy, hw, hh] of holes) if (Math.abs(cy - hy) < (hh + rh) / 2 && rr > hx - hw / 2 && l < hx + hw / 2) {
            if (cx < hx) rr = Math.min(rr, hx - hw / 2); else l = Math.max(l, hx + hw / 2); // trim the block to the opening
            if (rr - l < 0.13) skip = true;
          }
          if (skip) continue;
          const out = 0.1 + r() * 0.09 + (corner ? 0.05 : 0) + (hue === PAL.ice ? 0.02 : 0);
          k.box('plaster', [rr - l - 0.012 + (corner ? 0.03 : 0), rh - 0.012 + (r() - 0.6) * 0.05, out], [(l + rr) / 2, cy, face + out / 2 - 0.05], hue, { hew: 0.022, bevel: 0.03, vary: 0.075 });
        }
      }
      for (const [x, y, w, h] of windows) {
        const iw = w - 0.26, ih = h - 0.26, z = face + 0.1;
        for (const s of [-1, 1]) {
          k.box('wood', [0.12, h - 0.06, 0.2], [x + s * (iw / 2 + 0.05), y, z], trim);
          k.box('wood', [w - 0.02, 0.12, 0.2], [x, y + s * (ih / 2 + 0.05), z], trim);
        }
        k.box('wood', [w + 0.16, 0.09, 0.32], [x, y - h / 2 + 0.03, z + 0.05], trim, { bevel: 0.03 });
        if (rot !== Math.PI && !(y < 2 && x < -1)) flowerBox(k, [x, y - h / 2 - 0.12, z + 0.16], w + 0.05);
        k.box('wood', [0.045, ih, 0.06], [x, y, face + 0.1], trim, { hew: 0.004 });
        k.box('wood', [iw, 0.045, 0.06], [x, y + 0.03, face + 0.1], trim, { hew: 0.004 });
        const p = new THREE.Mesh(new THREE.PlaneGeometry(iw, ih), glass);
        const holder = new THREE.Group(); holder.rotation.y = rot; holder.add(p); p.position.set(x, y, face + 0.075); frame.add(holder);
        frame.updateWorldMatrix(true, true);
        windowLights.push(p.localToWorld(new THREE.Vector3(0, -0.1, 0.62)));
      }
      if (door) {
        const [x, y, w, h] = door, z = face;
        for (const s of [-1, 1]) k.box('wood', [0.15, h, 0.24], [x + s * (w / 2 - 0.08), y, z + 0.08], trim, { hew: 0.02 });
        k.box('wood', [w + 0.12, 0.18, 0.28], [x, y + h / 2 - 0.05, z + 0.09], trim, { hew: 0.02 });
        k.box('wood', [w - 0.28, h - 0.16, 0.05], [x, y - 0.04, z + 0.045], 0x2b1d13, { hew: 0 });
        const pw = (w - 0.3) / 4;
        for (let i = 0; i < 4; i++) k.box('wood', [pw - 0.012, h - 0.18, 0.08], [x + (i - 1.5) * pw, y - 0.04, z + 0.07], 0x6b4630, { vary: 0.18 });
        for (const dy of [-0.55, 0.5]) k.box('iron', [w - 0.42, 0.06, 0.02], [x - 0.04, y + dy, z + 0.12], 0x2a2624);
        k.add('brass', new THREE.SphereGeometry(0.045, 14, 10), PAL.brass, [x + w / 2 - 0.27, y - 0.05, z + 0.16]);
        k.box('stone', [w + 0.35, 0.16, 0.62], [x, 0.06, z + 0.38], 0x7c8288, { hew: 0.03, bevel: 0.04 });
      }
    });
    wall(W, D, 0, [[-1.75, 1.3, 0.98, 1.22], [1.55, 1.3, 1.12, 1.22], [-1.6, 3.35, 0.95, 1.1], [1.45, 3.35, 1.05, 1.1]], [-0.35, 1.05, 1.12, 2.1]);
    wall(W, D, Math.PI, [[0, 3.3, 1, 1.1]]);
    wall(D, W, Math.PI / 2, [[0.2, 1.3, 0.95, 1.2], [0.1, 3.4, 0.9, 1.15]]);
    wall(D, W, -Math.PI / 2, [[0.1, 1.3, 0.95, 1.2], [0, 3.4, 0.9, 1.15]]);

    // roof: chunky overlapping shingles on both slopes
    const over = 0.55, ang = Math.atan2(RISE, D / 2), SL = Math.hypot(RISE, D / 2) + over, RW = W + 0.9;
    for (const back of [0, 1]) k.within([0, TOP + RISE + 0.03, 0], [0, back * Math.PI, 0], () => k.within([0, 0, 0], [ang, 0, 0], () => {
      k.box('wood', [RW - 0.12, 0.08, SL], [0, 0.03, SL / 2], 0x3a281c);
      const rows = 6, step = SL / rows;
      for (let j = 0; j < rows; j++) for (let x = -RW / 2 - (j % 2) * 0.12; x < RW / 2 - 0.1;) {
        let sw = 0.5 + r() * 0.5; if (RW / 2 - x - sw < 0.25) sw = RW / 2 - x;
        k.box('wood', [sw - 0.014, 0.085 + r() * 0.035, step * 1.42], [x + sw / 2, 0.135 + r() * 0.022, (j + 0.5) * step + 0.03], PAL.roof, { rot: [0.085, (r() - 0.5) * 0.035, (r() - 0.5) * 0.04], hew: 0.022, bevel: 0.02, vary: 0.24 });
        x += sw;
      }
      for (const s of [-1, 1]) k.box('wood', [0.11, 0.24, SL + 0.04], [s * (RW / 2 - 0.03), -0.02, SL / 2], trim, { hew: 0.02 });
      for (let i = 0; i < 5; i++) k.box('wood', [0.14, 0.16, 0.95], [(i - 2) * W / 4.3, -0.09, SL - 0.52], trim, { hew: 0.015 });
    }));
    for (let i = 0; i < 7; i++) k.box('wood', [RW / 7 - 0.012, 0.13, 0.4], [(i - 3) * RW / 7, TOP + RISE + 0.23, 0], PAL.roof, { hew: 0.03, vary: 0.2 });

    // widow's walk on the ridge
    const wy = TOP + RISE + 0.42;
    k.box('plaster', [1.9, 1.0, 1.0], [-0.3, wy - 0.4, 0], PAL.cream);
    k.box('wood', [2.3, 0.13, 1.36], [-0.3, wy + 0.13, 0], trim, { hew: 0.02 });
    for (const x of [-1.36, -0.3, 0.76]) for (const z of [-0.58, 0.58]) k.box('wood', [0.13, 0.72, 0.13], [x, wy + 0.5, z], trim, { hew: 0.02 });
    for (const y of [0.45, 0.72]) {
      for (const z of [-0.58, 0.58]) k.beam([-1.36, wy + y, z], [0.76, wy + y, z], 0.06, 0.08, trim);
      for (const x of [-1.36, 0.76]) k.beam([x, wy + y, -0.58], [x, wy + y, 0.58], 0.06, 0.08, trim);
    }
    // chimney
    for (let j = 0; j < 8; j++) for (const s of [-1, 1]) for (const t of [-1, 1])
      k.box('stone', [0.36 + (j % 2 ? 0.05 * s : 0), 0.25, 0.34], [1.95 + s * 0.17, TOP + 0.75 + j * 0.25, -0.85 + t * 0.16], 0x747a80, { hew: 0.025, bevel: 0.035, vary: 0.25 });
    k.box('stone', [0.86, 0.12, 0.82], [1.95, TOP + 2.72, -0.85], 0x5f656b, { hew: 0.025, bevel: 0.035 });

    buildDoorstep(k, D / 2);
    // bench under the left window
    k.within([-1.85, 0.04, D / 2 + 0.72], [0, 0.04, 0], () => {
      for (const z of [-0.11, 0.11]) k.box('wood', [1.45, 0.07, 0.2], [0, 0.46, z], PAL.cedar);
      for (const y of [0.68, 0.88]) k.box('wood', [1.45, 0.15, 0.05], [0, y, -0.25], PAL.cedar, { rot: [-0.1, 0, 0] });
      for (const x of [-0.56, 0.56]) { k.box('wood', [0.12, 0.45, 0.36], [x, 0.21, 0], PAL.cedarDark); k.box('wood', [0.1, 0.95, 0.09], [x, 0.48, -0.31], PAL.cedarDark); }
    });
  });

  // lantern post beside the house
  const [lx, lz] = fromCottage(...LANTERN_LOCAL);
  k.within([lx, groundHeight(lx, lz) - 0.05, lz], [0, COTTAGE.rot, 0], () => {
    k.box('wood', [0.17, 2.4, 0.17], [0, 1.2, 0], PAL.cedar, { hew: 0.025, bevel: 0.03 });
    k.beam([-0.22, 2.15, 0], [0.75, 2.15, 0], 0.13, 0.14, PAL.cedar);
    k.beam([0.06, 1.72, 0], [0.45, 2.1, 0], 0.08, 0.09, PAL.cedar);
  });
  k.within([lx, 0, lz], [0, COTTAGE.rot, 0], () => {
    k.beam([0.55, 1.85, 0], [0.55, 2.1 + groundHeight(lx, lz), 0], 0.018, 0.018, 0x2a2624, { mat: 'iron', hew: 0 });
    k.lantern([0.55, 1.35, 0], 1.45);
  });
  const smoke = new THREE.Vector3(1.95, TOP + 2.85, -0.85).applyMatrix4(frame.matrixWorld);
  return { windowLights, smoke };
}

/** The timber gate you arrive through, and split-rail fences either side of the path. */
export function buildGateAndFences(k: Kit) {
  const y = groundHeight(0, GATE_Z);
  for (const s of [-1, 1]) {
    k.box('wood', [0.34, 4.3, 0.34], [s * 2.25, y + 2.05, GATE_Z], PAL.cedar, { hew: 0.04, bevel: 0.04 });
    k.beam([s * 2.2, y + 2.9, GATE_Z], [s * 1.3, y + 3.72, GATE_Z], 0.17, 0.2, PAL.cedarDark);
  }
  k.beam([-3.0, y + 3.9, GATE_Z], [3.0, y + 3.9, GATE_Z], 0.32, 0.36, PAL.cedar, { hew: 0.035, bevel: 0.04 });
  const lights = [-1, 1].map((s) => {
    k.beam([s * 1.75, y + 3.1, GATE_Z], [s * 1.75, y + 3.74, GATE_Z], 0.016, 0.016, 0x2a2624, { mat: 'iron', hew: 0 });
    return k.lantern([s * 1.75, y + 2.56, GATE_Z], 1.4);
  });
  const run = (pts: [number, number][]) => pts.forEach(([x, z], i) => {
    const h = groundHeight(x, z);
    k.box('wood', [0.19, 1.15, 0.19], [x, h + 0.42, z], PAL.cedarDark, { hew: 0.045, bevel: 0.03, rot: [(k.rand() - 0.5) * 0.1, k.rand(), (k.rand() - 0.5) * 0.1] });
    const n = pts[i + 1]; if (!n) return;
    for (const e of [0.42, 0.78]) k.beam([x, h + e + (k.rand() - 0.5) * 0.07, z], [n[0], groundHeight(...n) + e + (k.rand() - 0.5) * 0.07, n[1]], 0.08, 0.12, PAL.cedar, { hew: 0.035 });
  });
  for (const s of [-1, 1]) run([[2.6, 0], [4.7, -0.2], [6.9, -0.7], [9, -1.5], [11, -2.6], [12.9, -4]].map(([x, z]) => [s * x, GATE_Z + z] as [number, number]).filter(([x]) => x > -8));
  return lights;
}
