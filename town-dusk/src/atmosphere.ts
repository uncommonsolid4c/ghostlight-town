import * as THREE from 'three';
import { BULB, CAMPFIRE, LANTERN_FLAME } from './layout';

/**
 * Every material gets ground-hugging fog plus analytic light scattering, so the lamps glow in the
 * night air instead of only on surfaces. It is a closed-form integral, so it costs no extra passes.
 */
const v3 = (a: number[]) => `vec3(${a.map((n) => n.toFixed(4)).join(',')})`;
export const SCATTER_GLSL = /* glsl */ `
  float lampScatter(vec3 o, vec3 d, float s, vec3 p) {
    vec3 q = o - p;
    float b = dot(d, q);
    float h = sqrt(max(dot(q, q) - b * b, 0.03));
    return (atan((s + b) / h) - atan(b / h)) / h;
  }
  vec3 nightScatter(vec3 o, vec3 d, float s) {
    return vec3(1.0, 0.58, 0.22) * (0.012 * lampScatter(o, d, s, ${v3(BULB)})
      + 0.0045 * lampScatter(o, d, s, ${v3(LANTERN_FLAME)})) + vec3(1.0, 0.42, 0.12) * 0.009 * lampScatter(o, d, s, ${v3(CAMPFIRE)});
  }`;

export function installFog() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vFogWorld;\n#endif`;
  C.fog_vertex = `#ifdef USE_FOG\n vFogWorld = (inverse(viewMatrix) * mvPosition).xyz;\n#endif`;
  C.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform float fogDensity;
  varying vec3 vFogWorld;
  ${SCATTER_GLSL}
#endif`;
  C.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  {
    vec3 ray = vFogWorld - cameraPosition;
    float dist = max(length(ray), 0.001);
    vec3 dir = ray / dist;
    float k = 1.5 * (abs(dir.y) < 0.001 ? 0.001 : dir.y);
    float low = exp(-1.5 * max(cameraPosition.y - 0.1, 0.0)) * (1.0 - exp(-clamp(dist * k, -20.0, 20.0))) / k;
    float f = 1.0 - exp(-fogDensity * (dist * 0.42 + min(max(low, 0.0), 30.0) * 2.2));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, f) + nightScatter(cameraPosition, dir, dist);
  }
#endif`;
}

export const MOON_DIR = new THREE.Vector3(0.12, 0.36, -0.85).normalize();
export const HORIZON = new THREE.Color(0x7a6da6);

const skyFragment = /* glsl */ `
  uniform float boost; uniform float full; uniform vec3 moonDir; uniform vec3 horizon;
  varying vec3 vDir;
  ${SCATTER_GLSL}
  float h31(vec3 p){ p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
  float ridge(float a, float f, float s) { return n3(vec3(cos(a) * f, sin(a) * f, s)) * 0.7 + n3(vec3(cos(a) * f * 2.7, sin(a) * f * 2.7, s)) * 0.3; }
  void main() {
    vec3 d = normalize(vDir);
    float up = max(d.y, 0.0), az = atan(d.x, -d.z);
    float west = 0.5 + 0.5 * cos(az + 0.55);                    // where the sun went down
    vec3 col = mix(horizon, vec3(0.105, 0.135, 0.36), smoothstep(0.0, 0.32, up));
    col = mix(col, vec3(0.026, 0.046, 0.175), smoothstep(0.18, 0.85, up));
    col = mix(col, vec3(0.95, 0.44, 0.31), exp(-up * 6.0) * (0.3 + 0.6 * west * west));
    float cloud = n3(d * vec3(3.0, 13.0, 3.0)) * 0.6 + n3(d * vec3(7.0, 30.0, 7.0) + 4.0) * 0.4;
    col = mix(col, mix(vec3(0.30, 0.27, 0.52), vec3(0.85, 0.42, 0.42), exp(-up * 5.0) * west), smoothstep(0.52, 0.8, cloud) * 0.6 * smoothstep(0.02, 0.12, up));
    float m = max(dot(d, moonDir), 0.0);
    col += vec3(0.5, 0.42, 0.38) * (pow(m, 500.0) * 0.35 + pow(m, 40.0) * 0.06);
    if (full > 0.5) {
      vec3 cut = normalize(moonDir + vec3(-0.0135, 0.007, 0.0));
      float disc = smoothstep(0.99972, 0.99980, m) * (1.0 - smoothstep(0.99972, 0.99980, dot(d, cut)));
      col = mix(col, vec3(1.9, 1.75, 1.35), disc);
    }
    // low hills on the far shore of the lake
    float far = 0.012 + 0.085 * ridge(az, 2.4, 1.0), near = 0.002 + 0.045 * ridge(az, 3.4, 7.0);
    col = mix(col, vec3(0.25, 0.20, 0.40), smoothstep(far + 0.003, far - 0.003, d.y));
    col = mix(col, vec3(0.15, 0.155, 0.32), smoothstep(near + 0.003, near - 0.003, d.y));
    if (full > 0.5) col += nightScatter(cameraPosition, d, 200.0);
    gl_FragColor = vec4(col * boost, 1.0);
  }`;

function skyMesh(full: boolean) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { boost: { value: full ? 1 : 1.5 }, full: { value: full ? 1 : 0 }, moonDir: { value: MOON_DIR }, horizon: { value: HORIZON } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + (${full ? 'cameraPosition' : 'vec3(0.0)'}), 1.0); }`,
    fragmentShader: skyFragment,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(180, 48, 24), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

export function buildSky(scene: THREE.Scene, renderer: THREE.WebGLRenderer, time: { value: number }) {
  scene.fog = new THREE.FogExp2(new THREE.Color(0x7a6f9e), 0.0072);
  scene.add(skyMesh(true));

  // The environment map is rendered from our own sky, so reflections and ambient light match it.
  const envScene = new THREE.Scene();
  envScene.add(skyMesh(false));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(150, 24), new THREE.MeshBasicMaterial({ color: 0x3a3c34, fog: false }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -3;
  envScene.add(floor);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0, 0.1, 400).texture;
  pmrem.dispose();

  const n = 2600, pos = new Float32Array(n * 3), data = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + Math.sin(i * 91.7) * 1.3, y = 0.03 + 0.97 * (Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1), r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(a) * r * 170, y * 170, Math.sin(a) * r * 170], i * 3);
    const mag = Math.abs(Math.sin(i * 78.233) * 9631.17) % 1;
    data.set([Math.pow(mag, 7), i], i * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('data', new THREE.BufferAttribute(data, 2));
  const stars = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time, dpr: { value: renderer.getPixelRatio() } },
    vertexShader: `attribute vec2 data; uniform float time, dpr; varying float b; varying float s;
      void main(){ s = data.y; b = (0.3 + data.x * 2.2) * (0.8 + 0.2 * sin(time * (1.0 + fract(s * 0.37) * 2.0) + s)) * smoothstep(32.0, 105.0, position.y);
      gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); gl_PointSize = (1.7 + data.x * 3.0) * dpr; }`,
    fragmentShader: `varying float b; varying float s; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0;
      gl_FragColor = vec4(mix(vec3(0.7,0.82,1.0), vec3(1.0,0.86,0.66), step(0.75, fract(s * 0.173))) * b * smoothstep(1.0, 0.1, r), 1.0); }`,
  }));
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  scene.add(stars);
}
