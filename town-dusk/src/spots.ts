import * as THREE from 'three';
/** Something in the world you can use by walking up to it: tap it, tap its label, or press E. */
export interface Spot { at: THREE.Vector3; readonly label: string; reach: number; size: number; act: () => void; /** The way it faces, if it can only be used from the front. */ facing?: number; /** Metres to hang the label below it, so it doesn't cover what it names. */ drop?: number; /** Whether it is there at all just now. */ there?: () => boolean }

/** Shows one small label, on the nearest usable thing in view. This is how features open, instead of more buttons on the screen. */
export class Spots {
  private near: Spot | null = null;
  private v = new THREE.Vector3();
  constructor(private tag: HTMLButtonElement) { tag.addEventListener('click', () => { tag.blur(); this.use(); }); }
  use() { this.near?.act(); }
  /** How far you are from the thing you last used, sideways. */
  static away(at: THREE.Vector3, cam: THREE.Camera) { return Math.hypot(at.x - cam.position.x, at.z - cam.position.z); }
  /** A tap on the scene itself, in screen pixels. */
  tap(x: number, y: number, cam: THREE.PerspectiveCamera) {
    if (!this.near) return;
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), cam);
    if (ray.ray.distanceToPoint(this.near.at) < this.near.size) this.near.act();
  }
  update(list: Spot[], cam: THREE.PerspectiveCamera) {
    let best: Spot | null = null, least = Infinity; cam.updateMatrixWorld();
    for (const s of list) {
      if (s.there && !s.there()) continue;
      const dx = cam.position.x - s.at.x, dz = cam.position.z - s.at.z, d = Math.hypot(dx, dz); if (d > s.reach || Math.abs(s.at.y - cam.position.y) > 3) continue;
      if (s.facing !== undefined && dx * Math.sin(s.facing) + dz * Math.cos(s.facing) < d * 0.17) continue; // behind it, or too far round the side
      // only left and right matter: right up against a door its middle is below the view, but you are still facing it
      this.v.copy(s.at).applyMatrix4(cam.matrixWorldInverse); if (this.v.z > -0.1) continue;
      this.v.applyMatrix4(cam.projectionMatrix); if (Math.abs(this.v.x) > 0.95) continue;
      // several can be in range: favour what you are looking at, and don't flit between two
      const score = d * (1 + 2 * Math.abs(this.v.x)) * (s === this.near ? 0.8 : 1); if (score < least) { best = s; least = score; }
    }
    if (best !== this.near) { this.near = best; this.tag.hidden = !best; }
    if (!best) return; if (this.tag.textContent !== best.label) this.tag.textContent = best.label;
    this.v.copy(best.at); this.v.y -= best.drop ?? 0; this.v.project(cam);
    const px = THREE.MathUtils.clamp((this.v.x + 1) / 2 * innerWidth, 70, innerWidth - 70), py = THREE.MathUtils.clamp((1 - this.v.y) / 2 * innerHeight, 80, innerHeight - 80);
    this.tag.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -50%)`;
  }
}
