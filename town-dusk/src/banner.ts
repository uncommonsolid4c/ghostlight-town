import * as THREE from 'three';
import { DECK } from './layout';
import { FONT, canvasTexture, fit, wrap } from './residents';
import type { Happening } from './town';

const W = 3.1, H = 0.68, TOP = DECK.height + 3.38, Z = 4.3;
/** Where to stand and look to read it. */
export const BANNER = new THREE.Vector3(0, TOP - H / 2, Z);

/** A cloth banner along the front eave of the bandstand, hung only while the live town has something on or coming up. */
export function buildBanner() {
  const geo = new THREE.PlaneGeometry(W, H, 40, 8), p = geo.attributes.position as THREE.BufferAttribute, flat = Float32Array.from(p.array);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.2 }), group = new THREE.Group(), cloth = new THREE.Mesh(geo, mat); group.add(cloth);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, W + 0.24, 14).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6b4326, roughness: 0.8 })); rod.position.y = H / 2 + 0.015; group.add(rod);
  const knob = new THREE.SphereGeometry(0.05, 18, 12), brass = new THREE.MeshStandardMaterial({ color: 0xb59449, roughness: 0.35, metalness: 0.8 }); for (const s of [-1, 1]) { const k = new THREE.Mesh(knob, brass); k.position.set(s * (W / 2 + 0.13), H / 2 + 0.015, 0); group.add(k); }
  group.position.copy(BANNER); group.visible = false; let was = '';
  return {
    group,
    show(e: Happening | null, on: boolean) {
      group.visible = !!e; const now = e ? `${on}|${e.title}|${e.when}` : ''; if (!e || now === was) return; was = now; mat.map?.dispose();
      mat.map = mat.emissiveMap = canvasTexture(1536, Math.round(1536 * H / W), (x) => {
        const w = 1536, h = x.canvas.height; x.fillStyle = on ? '#8f3528' : '#34506b'; x.fillRect(0, 0, w, h); x.strokeStyle = '#e8c27a'; x.lineWidth = 7; x.strokeRect(20, 20, w - 40, h - 40); x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillStyle = '#ffd58a'; x.font = `bold 50px ${FONT}`; x.fillText(fit(x, on ? 'Happening now' : `Coming up: ${e.when}`, w - 130), w / 2, 76);
        x.fillStyle = '#fbf2de'; let size = 104, lines: string[] = []; for (; size > 60; size -= 8) { x.font = `bold ${size}px ${FONT}`; lines = wrap(x, e.title, w - 150, 9); if (lines.length * size * 1.12 < h - 145) break; }
        lines.slice(0, 2).forEach((l, i, a) => x.fillText(fit(x, l, w - 130), w / 2, 118 + (h - 150) / 2 + (i - (a.length - 1) / 2) * size * 1.12));
      }); mat.needsUpdate = true;
    },
    update(t: number) { // hangs from the rod and stirs a little toward the bottom
      if (!group.visible) return;
      for (let i = 0; i < p.count; i++) { const x = flat[i * 3], low = 0.5 - flat[i * 3 + 1] / H; p.setZ(i, low * (0.035 * Math.sin(x * 4 + t * 1.3) + 0.02 * Math.sin(x * 9 - t * 1.9))); } p.needsUpdate = true; geo.computeVertexNormals();
    },
  };
}
