import * as THREE from 'three';
import { BULB, CAMP, WATER, groundHeight } from './layout';
import { rng } from './util';

function softTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.4)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}

export function buildBulb() {
  const g = new THREE.Group(); g.position.set(...BULB);
  const glass = new THREE.Mesh(new THREE.LatheGeometry([[0, -0.2], [0.07, -0.19], [0.135, -0.13], [0.155, -0.05], [0.13, 0.04], [0.075, 0.12], [0.06, 0.19]].map(([x, y]) => new THREE.Vector2(x, y)), 28),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.62, 0.24).multiplyScalar(1.6), transparent: true, opacity: 0.55, fog: false }));
  const fil = new THREE.Mesh(new THREE.TorusKnotGeometry(0.035, 0.009, 60, 6, 2, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.78, 0.45).multiplyScalar(14), fog: false }));
  fil.position.y = -0.03;
  g.add(fil, glass);
  return g;
}

export function buildParticles(scene: THREE.Scene, time: { value: number }, smokes: THREE.Vector3[], dpr: number) {
  const r = rng(404), n = 220, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, d = 6 + r() * 34, x = (i % 5 < 3 ? 0 : CAMP.x) + Math.cos(a) * d, z = Math.sin(a) * d;
    pos.set([x, Math.max(WATER, groundHeight(x, z)) + 0.3 + r() * 1.5, z], i * 3); seed[i] = r() * 100;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const flies = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time, dpr: { value: dpr } },
    vertexShader: `attribute float seed; uniform float time, dpr; varying float b; void main(){ vec3 p = position; float t = time * 0.35 + seed;
      p += vec3(sin(t * 1.3) + sin(t * 0.7) * 0.6, sin(t * 1.9) * 0.35, cos(t * 1.1) + sin(t * 0.5) * 0.6) * 0.7;
      b = pow(max(0.0, sin(time * (0.7 + fract(seed) * 0.7) + seed)), 4.0); vec4 mv = viewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv; gl_PointSize = min(14.0, 42.0 / -mv.z) * dpr; }`,
    fragmentShader: `varying float b; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.85, 0.35) * b * (smoothstep(0.35, 0.0, d) * 3.0 + smoothstep(1.0, 0.0, d) * 0.2), 1.0); }`,
  }));
  flies.frustumCulled = false; scene.add(flies);

  const soft = softTexture();
  const smoke = smokes.flatMap((at) => Array.from({ length: 12 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: 0xb4a9cc, transparent: true, depthWrite: false })); s.userData.o = i / 12; s.userData.at = at; scene.add(s); return s;
  }));
  const mist = Array.from({ length: 34 }, (_, i) => {
    const a = r() * 6.283, d = 9 + r() * 34, s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: 0xc3b8e0, transparent: true, opacity: 0.13, depthWrite: false }));
    s.userData.a = a; s.userData.d = d; s.userData.x = i % 5 < 3 ? 0 : CAMP.x; s.scale.set(11 + r() * 8, 0.8 + r() * 0.5, 1); scene.add(s); return s;
  });
  return (t: number) => {
    for (const s of smoke) {
      const smokeAt = s.userData.at as THREE.Vector3, k = (t * 0.05 + s.userData.o) % 1, i = s.userData.o * 40;
      s.position.set(smokeAt.x + k * 1.5 + Math.sin(k * 7 + i) * 0.22 * k, smokeAt.y + k * 4.2, smokeAt.z + k * 0.6);
      s.scale.setScalar(0.35 + k * 1.9); s.material.opacity = 0.34 * Math.min(1, k * 7) * (1 - k) ** 1.4; s.material.rotation = i + t * 0.1;
    }
    for (const s of mist) { const a = s.userData.a + t * 0.004, x = s.userData.x + Math.cos(a) * s.userData.d, z = Math.sin(a) * s.userData.d; s.position.set(x, Math.max(WATER, groundHeight(x, z)) + s.scale.y * 0.42, z); }
  };
}
