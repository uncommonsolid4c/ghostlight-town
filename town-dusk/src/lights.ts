import * as THREE from 'three';
export interface Lamp { at: THREE.Vector3; power: number; reach: number; color?: number; flicker?: number }

/** There are far more lamps than a graphics card should light at once, so the nearest ones share a few real lights and fade over. */
export class LampPool {
  lamps: Lamp[] = [];
  private slots: { light: THREE.PointLight; lamp: Lamp | null; level: number }[];
  private want = new Set<Lamp>(); private next = 0; private last = new THREE.Vector3(1e6, 0, 0);
  constructor(scene: THREE.Scene, size: number) {
    this.slots = Array.from({ length: size }, () => { const light = new THREE.PointLight(0xffb054, 0, 5, 2); scene.add(light); return { light, lamp: null, level: 0 }; });
  }
  add(at: THREE.Vector3 | [number, number, number], power: number, reach: number, color?: number, flicker = 0) {
    const l: Lamp = { at: at instanceof THREE.Vector3 ? at : new THREE.Vector3(...at), power, reach, color, flicker }; this.lamps.push(l); return l;
  }
  update(t: number, dt: number, cam: THREE.Vector3) {
    const jump = cam.distanceTo(this.last) > 6;
    if (jump || t > this.next) {
      this.next = t + 0.3; this.want = new Set(this.lamps.map((l) => ({ l, d: l.at.distanceTo(cam) - l.reach })).sort((a, b) => a.d - b.d).slice(0, this.slots.length).map((q) => q.l));
    }
    this.last.copy(cam);
    const held = new Set(this.slots.map((s) => s.lamp)), waiting = [...this.want].filter((l) => !held.has(l));
    this.slots.forEach((s, i) => {
      const keep = s.lamp !== null && this.want.has(s.lamp);
      s.level = jump ? (keep ? 1 : 0) : THREE.MathUtils.clamp(s.level + (keep ? dt : -dt) * 3, 0, 1);
      if (!keep && s.level <= 0) { s.lamp = waiting.pop() ?? null; if (jump) s.level = 1; if (s.lamp) { s.light.color.set(s.lamp.color ?? 0xffb054); s.light.distance = s.lamp.reach; } }
      if (s.lamp) { const f = s.lamp.flicker ?? 0; s.light.position.copy(s.lamp.at); s.light.intensity = s.level * s.lamp.power * (1 - f + f * Math.sin(t * 9 + i * 2) * Math.sin(t * 5.3 + i)); } else s.light.intensity = 0;
    });
  }
}
