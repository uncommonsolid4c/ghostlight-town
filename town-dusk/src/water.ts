import * as THREE from 'three';
import { CAMP, WATER, groundHeight } from './layout';

/** The lake around both islands: drifting ripples, pale shallows and a soft line of foam along the beach. */
export function buildWater(time: { value: number }) {
  const W = 512, H = 288, X0 = -78, Z0 = -78, SX = CAMP.x + 60 - X0, SZ = 156, px = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) px[(j * W + i) * 4] = THREE.MathUtils.clamp((WATER - groundHeight(X0 + (i + 0.5) / W * SX, Z0 + (j + 0.5) / H * SZ)) / 3.4, 0, 1) * 255;
  const deep = new THREE.DataTexture(px, W, H); deep.magFilter = deep.minFilter = THREE.LinearFilter; deep.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0, envMapIntensity: 0.85 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { time, deep: { value: deep } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform float time; uniform sampler2D deep; float dep;
      vec2 wave(vec2 p, vec2 d, float k, float sp, float a) { return d * cos(dot(p, d) * k + time * sp) * a; }
      float h2(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
        vec2 uv = (vW.xz - vec2(${X0.toFixed(1)}, ${Z0.toFixed(1)})) / vec2(${SX.toFixed(1)}, ${SZ.toFixed(1)});
        dep = any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))) ? 1.0 : texture2D(deep, uv).r;
        diffuseColor.rgb = mix(vec3(0.10, 0.22, 0.24), vec3(0.012, 0.035, 0.085), smoothstep(0.0, 0.55, dep));
        float lap = dep * 9.0 - 0.32 - 0.22 * sin(time * 0.7 + vn(vW.xz * 0.35) * 5.0), foam = smoothstep(0.24, 0.0, abs(lap)) * smoothstep(0.25, 0.75, vn(vW.xz * 2.3 + time * 0.12));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.55, 0.64), foam * 0.55);`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        { vec2 p = vW.xz + 0.5 * vec2(vn(vW.xz * 0.4 + time * 0.1), vn(vW.zx * 0.4 - time * 0.08)); float D = length(vViewPosition), far = 1.0 / (1.0 + D * 0.05), mid = 1.0 / (1.0 + D * D * 0.00035); float patchy = 0.45 + 1.1 * vn(vW.xz * 0.045 + time * 0.02);
          vec2 g = (wave(p + 3.0 * vn(p * 0.11), vec2(0.8, 0.6), 0.9, 1.0, 0.03) + wave(p + 2.0 * vn(p.yx * 0.17), vec2(-0.5, 0.86), 1.7, 1.4, 0.03)) * mid * patchy + (wave(p, vec2(0.2, 0.98), 3.7, 2.1, 0.03) + wave(p, vec2(-0.93, 0.36), 5.9, 2.9, 0.025) + (vec2(vn(p * 5.0 + time * 0.6), vn(p.yx * 5.0 - time * 0.5)) - 0.5) * 0.1) * far;
          normal = normalize((viewMatrix * vec4(-g.x, 1.0, -g.y, 0.0)).xyz); }`);
  };
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(3000, 96).rotateX(-Math.PI / 2), m); mesh.position.set(CAMP.x / 2, WATER, 0); mesh.receiveShadow = true;
  return mesh;
}
