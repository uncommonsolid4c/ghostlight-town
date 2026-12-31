import * as THREE from 'three';
import type { Ferry } from './ferry';
import { CAMP, FERRY, GATE_Z, LANDING, floorHeight, fromCottage as ends, groundHeight, solid } from './layout';

type View = { pos: [number, number, number]; look: [number, number, number] };
export const VIEWS: Record<string, View> = {
  1: { pos: [0.4, 1.9, GATE_Z + 4.6], look: [0.6, 2.5, 0] },         // through the gate, as in the concept art
  2: { pos: [1.0, 1.75, 10.2], look: [0, 2.4, 0] },                  // the bandstand
  3: { pos: [...ends(3.2, 10.2), 2.0], look: [...ends(-0.2, 0), 2.7] } as unknown as View, // Milo's cottage (x, z, y; sorted out below)
  4: { pos: [2.5, 2.3, 12.6], look: [-10, 2.2, -12] },               // the square and the homes round it
  5: { pos: [-12, 30, 62], look: [2, -2, 2] },                       // the whole town island
  8: { pos: [CAMP.x - 14.5, 2.0, 1.1], look: [CAMP.x + 2, 2.1, -0.4] }, // Starlight Camp
  9: { pos: [44, 44, 104], look: [72, -8, 0] },                      // both islands
};
{ const d = Math.SQRT1_2, u = LANDING.from - 3.4, x = u * d, z = u * d; VIEWS.lake = { pos: [x, floorHeight(x, z) + 1.7, z], look: [LANDING.x, LANDING.y + 0.7, LANDING.z] }; } // the landing at the lake's edge
{ const v = VIEWS[3] as unknown as { pos: number[]; look: number[] }; v.pos = [v.pos[0], groundHeight(v.pos[0], v.pos[1]) + 1.7, v.pos[1]]; v.look = [v.look[0], v.look[2], v.look[1]]; }
VIEWS[6] = VIEWS[2]; // Milo and the ferry move, so view() places these
VIEWS[7] = VIEWS[8];
const EYE = 1.65;
/** While you are writing, letters are letters and not steps. */
const typing = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;

/** Somewhere indoors, with its own floor plan. */
export interface Indoors { eye: number; solid: (x: number, z: number) => boolean }

export class Walker {
  yaw = 0; pitch = 0; walking = false; inside: Indoors | null = null;
  private keys = new Set<string>();
  private vel = new THREE.Vector3();
  private stick = { x: 0, y: 0 };
  constructor(private cam: THREE.PerspectiveCamera, el: HTMLElement, private milo: THREE.Object3D, private crowd: (x: number, z: number) => boolean, private ferry: Ferry, onKey: (k: string) => void, onTap: (x: number, y: number) => void) {
    const move = /^(Key[WASD]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/;
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (typing(e.target) && e.key !== 'Escape')) return;
      if (move.test(e.code)) { this.keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); }
      else if (!e.repeat) onKey(e.key.toLowerCase());
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear()); addEventListener('focusin', (e) => { if (typing(e.target)) this.keys.clear(); });
    // Only the first finger on the scene looks around; positions are tracked here because touch screens report movement unevenly.
    let look: { id: number; x: number; y: number; moved: number; at: number } | null = null;
    el.addEventListener('pointerdown', (e) => { if (look) return; look = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, at: performance.now() }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => {
      if (look?.id !== e.pointerId) return;
      look.moved += Math.hypot(e.clientX - look.x, e.clientY - look.y);
      const k = e.pointerType === 'touch' ? 0.0052 : 0.0032;
      this.yaw += (e.clientX - look.x) * k; this.pitch = THREE.MathUtils.clamp(this.pitch + (e.clientY - look.y) * k, -1.3, 1.3); look.x = e.clientX; look.y = e.clientY; this.aim();
    });
    el.addEventListener('pointerup', (e) => { if (look?.id === e.pointerId && look.moved < 9 && performance.now() - look.at < 450) onTap(e.clientX, e.clientY); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(n, (e) => { if (look?.id === e.pointerId) look = null; });
    this.thumbstick(document.getElementById('stick')!);
  }
  /** Puts you somewhere exact, standing still. */
  place(at: [number, number, number], yaw: number, pitch = 0) { this.cam.position.set(...at); this.walking = false; this.vel.set(0, 0, 0); this.yaw = yaw; this.pitch = pitch; this.aim(); }
  view(id: string) {
    const v = VIEWS[id]; if (!v) return;
    this.cam.position.set(...v.pos);
    const look = new THREE.Vector3(...v.look);
    if (id === '6') { // in front of Milo, wherever he has got to
      const m = this.milo, a = m.rotation.y + 0.3, h = m.position.y + 0.86;
      look.set(m.position.x, h, m.position.z); this.cam.position.set(look.x + Math.sin(a) * 2.75, h, look.z + Math.cos(a) * 2.75);
    }
    if (id === '7') { const e = this.ferry.me.east ? 1 : -1; this.cam.position.set(this.ferry.me.x - e * 1.2, FERRY.deck + EYE, FERRY.z - 0.35); look.copy(this.cam.position).add(new THREE.Vector3(e * 10, -0.7, -1.5)); }
    this.walking = false; this.vel.set(0, 0, 0);
    const d = look.sub(this.cam.position).normalize();
    this.yaw = Math.atan2(-d.x, -d.z); this.pitch = Math.asin(d.y); this.aim();
  }
  /** On-screen stick for touch: how far you push sets how fast you go. */
  private thumbstick(pad: HTMLElement) {
    const knob = pad.firstElementChild as HTMLElement; let id = -1;
    const set = (x: number, y: number) => { this.stick.x = x; this.stick.y = y; knob.style.transform = `translate(${x * 36}px, ${y * 36}px)`; };
    const move = (e: PointerEvent) => { const b = pad.getBoundingClientRect(), x = (e.clientX - b.left - b.width / 2) / 44, y = (e.clientY - b.top - b.height / 2) / 44, l = Math.max(1, Math.hypot(x, y)), dead = Math.hypot(x, y) < 0.14; set(dead ? 0 : x / l, dead ? 0 : y / l); };
    pad.addEventListener('pointerdown', (e) => { if (id >= 0) return; id = e.pointerId; pad.setPointerCapture(id); e.preventDefault(); move(e); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const end = () => { id = -1; set(0, 0); };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) pad.addEventListener(n, (e) => { if (e.pointerId === id) end(); });
    addEventListener('blur', end);
  }
  private aim() { this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); }
  solid(x: number, z: number) { return solid(x, z); }
  get aboard() { if (this.inside) return false; const p = this.cam.position; return this.ferry.holds(p.x, p.z) && Math.abs(p.y - FERRY.deck - EYE) < 0.7; }
  /** Carried along when the ferry moves. */
  ride(dx: number) { if (dx && this.aboard) this.cam.position.x += dx; }
  private blocked(x: number, z: number) { return this.inside ? this.inside.solid(x, z) : (solid(x, z) && !this.ferry.holds(x, z)) || this.crowd(x, z) || Math.hypot(x - this.milo.position.x, z - this.milo.position.z) < 0.95; }
  update(dt: number) {
    const k = (...c: string[]) => c.some((n) => this.keys.has(n)) ? 1 : 0;
    const f = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), s = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
    const push = Math.hypot(this.stick.x, this.stick.y);
    if (f || s || push) this.walking = true;
    const slow = this.inside ? 0.5 : 1, speed = (k('ShiftLeft', 'ShiftRight') ? 6.5 : 3.2) * slow, want = new THREE.Vector3(s, 0, -f);
    if (push) want.set(this.stick.x, 0, this.stick.y).multiplyScalar(4.6 * slow).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    else if (want.lengthSq()) want.normalize().multiplyScalar(speed).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    this.vel.lerp(want, 1 - Math.exp(-dt * 9));
    if (!this.walking) return;
    const p = this.cam.position, nx = p.x + this.vel.x * dt, nz = p.z + this.vel.z * dt, stuck = this.blocked(p.x, p.z);
    if (stuck || !this.blocked(nx, p.z)) p.x = nx;
    if (stuck || !this.blocked(p.x, nz)) p.z = nz;
    if (this.inside) { p.y = this.inside.eye; return; }
    p.y += ((this.ferry.holds(p.x, p.z) ? FERRY.deck : floorHeight(p.x, p.z)) + EYE - p.y) * (1 - Math.exp(-dt * 8));
  }
}
