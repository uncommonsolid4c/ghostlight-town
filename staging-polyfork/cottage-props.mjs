// Staging-local cottage plot props builder (Slice 69).
// No top-level THREE or document access so unit tests can run headless in Node.

// Verbatim from town-3d/town.js (:182-198)
const VALID_PROP_KINDS = new Set([
  'desk',
  'bookshelf',
  'rug',
  'tea_kettle',
  'typewriter',
  'cat',
  'poster_frame',
  'lantern',
  'planter',
  'boot_planter',
]);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function safeColor(hex, fallback) {
  return typeof hex === 'string' && HEX_COLOR_RE.test(hex) ? hex : fallback;
}

// Verbatim from town-3d/town.js (:455-596)
function buildProp(THREE, prop) {
  if (!prop || typeof prop !== 'object') return null;
  if (!VALID_PROP_KINDS.has(prop.kind)) return null;

  for (const axis of ['x', 'y', 'z']) {
    if (typeof prop[axis] !== 'number' || !Number.isFinite(prop[axis]) || prop[axis] < -12 || prop[axis] > 12) {
      return null;
    }
  }
  if (typeof prop.rot_y !== 'number' || !Number.isFinite(prop.rot_y) || prop.rot_y < 0 || prop.rot_y >= 360) {
    return null;
  }

  // Cottages are solid boxes/shells, so interior z props would be invisible inside them.
  // Unfold interior z onto a front porch band [PORCH_NEAR, PORCH_FAR]; props already >= PORCH_NEAR pass through.
  const PORCH_NEAR = 2.05;
  const PORCH_FAR = 3.45;
  const INTERIOR_HALF = 2.0;
  const PORCH_FLOOR_Y = 0.18;
  let propZ = prop.z;
  if (propZ < PORCH_NEAR) {
    const clampedZ = Math.max(-INTERIOR_HALF, Math.min(INTERIOR_HALF, propZ));
    propZ = PORCH_NEAR + ((INTERIOR_HALF - clampedZ) / (2 * INTERIOR_HALF)) * (PORCH_FAR - PORCH_NEAR);
  }
  const baseY = prop.y + (propZ >= PORCH_NEAR ? PORCH_FLOOR_Y : 0);

  const color = safeColor(prop.color, '#8a6240');
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  let mesh;

  switch (prop.kind) {
    case 'desk':
      mesh = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.72, 0.6), mat);
      mesh.position.set(prop.x, baseY + 0.36, propZ);
      break;
    case 'bookshelf':
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.4, 0.35), mat);
      mesh.position.set(prop.x, baseY + 0.7, propZ);
      break;
    case 'rug':
      mesh = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 1.1), mat);
      mesh.position.set(prop.x, baseY + 0.02, propZ);
      break;
    case 'tea_kettle':
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.24, 8), mat);
      mesh.position.set(prop.x, baseY + 0.12, propZ);
      break;
    case 'typewriter':
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.3), mat);
      mesh.position.set(prop.x, baseY + 0.09, propZ);
      break;
    case 'cat':
      mesh = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 6), mat);
      mesh.position.set(prop.x, baseY + 0.18, propZ);
      break;
    case 'poster_frame':
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.06), mat);
      mesh.position.set(prop.x, PORCH_FLOOR_Y + 0.45, propZ); // stands on the porch deck; prop.y is interior wall height, ignored
      break;
    case 'lantern': {
      mesh = new THREE.Group();
      mesh.position.set(prop.x, baseY, propZ);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.08), mat);
      post.name = 'prop_lantern_post';
      post.position.set(0, 0.45, 0);
      mesh.add(post);
      const glassMat = new THREE.MeshStandardMaterial({
        color: '#ffbe5c',
        emissive: '#ffbe5c',
        emissiveIntensity: 1.4,
      });
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.16), glassMat);
      glass.name = 'prop_lantern_glass';
      glass.position.set(0, 0.78, 0);
      mesh.add(glass);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.2), mat);
      cap.name = 'prop_lantern_cap';
      cap.position.set(0, 0.93, 0);
      mesh.add(cap);
      break;
    }
    case 'planter': {
      mesh = new THREE.Group();
      mesh.position.set(prop.x, baseY, propZ);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.4), mat);
      box.name = 'prop_planter_box';
      box.position.set(0, 0.15, 0);
      mesh.add(box);
      const soilMat = new THREE.MeshStandardMaterial({ color: '#4d3522', roughness: 0.95 });
      const soil = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.04, 0.34), soilMat);
      soil.name = 'prop_planter_soil';
      soil.position.set(0, 0.30, 0);
      mesh.add(soil);
      const foliageMat = new THREE.MeshStandardMaterial({ color: '#1f3f26', roughness: 0.9 });
      for (const fx of [-0.18, 0, 0.18]) {
        const foliage = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.35, 6), foliageMat);
        foliage.name = 'prop_planter_foliage';
        foliage.position.set(fx, 0.48, 0);
        mesh.add(foliage);
      }
      break;
    }
    case 'boot_planter': {
      mesh = new THREE.Group();
      mesh.position.set(prop.x, baseY, propZ);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.17), mat);
      sole.name = 'prop_boot_planter_sole';
      sole.position.set(0, 0.035, 0);
      mesh.add(sole);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.16), mat);
      foot.name = 'prop_boot_planter_foot';
      foot.position.set(-0.04, 0.13, 0);
      mesh.add(foot);
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.16), mat);
      shaft.name = 'prop_boot_planter_shaft';
      shaft.position.set(0.12, 0.24, 0);
      mesh.add(shaft);
      const soilMat = new THREE.MeshStandardMaterial({ color: '#4d3522', roughness: 0.95 });
      const soil = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.12), soilMat);
      soil.name = 'prop_boot_planter_soil';
      soil.position.set(0.12, 0.41, 0);
      mesh.add(soil);
      const stemMat = new THREE.MeshStandardMaterial({ color: '#1f3f26', roughness: 0.9 });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 6), stemMat);
      stem.name = 'prop_boot_planter_stem';
      stem.position.set(0.12, 0.53, 0);
      mesh.add(stem);
      const bloomMat = new THREE.MeshStandardMaterial({ color: '#ff9a3c', roughness: 0.75 });
      const bloom = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 6), bloomMat);
      bloom.name = 'prop_boot_planter_bloom';
      bloom.position.set(0.12, 0.68, 0);
      mesh.add(bloom);
      break;
    }
    default:
      return null;
  }

  mesh.name = `prop_${prop.kind}`;
  mesh.rotation.y = (prop.rot_y * Math.PI) / 180;
  return mesh;
}

// Verbatim from town-npc/plots/milo/manifest.json props
export const MILO_PLOT_PROPS = [
  { kind: 'desk', x: -1.2, y: 0, z: 2.2, rot_y: 180, color: '#7a5230' },
  { kind: 'tea_kettle', x: -1.0, y: 0.78, z: 2.2, rot_y: 45, color: '#b87333' },
  { kind: 'cat', x: 1.3, y: 0, z: 2.1, rot_y: 210, color: '#2b2b2b' },
];

/**
 * Build and attach valid plot props to a cottage group in cottage-local coordinates.
 * Skips invalid props (null from buildProp) and returns the number attached.
 */
export function attachPlotProps(THREE, cottage, props) {
  if (!cottage || !Array.isArray(props)) return 0;
  let count = 0;
  for (const prop of props) {
    const mesh = buildProp(THREE, prop);
    if (mesh) {
      cottage.add(mesh);
      count++;
    }
  }
  return count;
}

/**
 * Attach a wooden porch deck slab (4.8 × 0.18 × 1.2, top y = 0.18, z ∈ [2.3, 3.5])
 * to a cottage group in cottage-local coordinates.
 */
export function attachPorchDeck(THREE, cottage) {
  if (!cottage) return null;
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 0.18, 1.2),
    new THREE.MeshStandardMaterial({ color: '#6b492b', roughness: 0.9 })
  );
  deck.name = 'cottage_porch_deck';
  deck.position.set(0, 0.09, 2.9);
  cottage.add(deck);
  return deck;
}

function buildPorchTrim(THREE) {
  const group = new THREE.Group();
  group.name = 'cottage_porch_trim';
  const mat = new THREE.MeshStandardMaterial({ color: '#6b492b', roughness: 0.9 });

  for (const x of [-2.3, 2.3]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.82, 0.12), mat);
    post.name = 'cottage_porch_post';
    post.position.set(x, 1.09, 3.44);
    group.add(post);
  }

  const step = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.09, 0.3), mat);
  step.name = 'cottage_porch_step';
  step.position.set(0, 0.045, 3.65);
  group.add(step);

  for (const x of [-1.5, 1.5]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.08), mat);
    rail.name = 'cottage_porch_rail';
    rail.position.set(x, 0.95, 3.44);
    group.add(rail);

    const baluster = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.73, 0.05), mat);
    baluster.name = 'cottage_porch_baluster';
    baluster.position.set(x, 0.545, 3.44);
    group.add(baluster);
  }

  return group;
}

/**
 * Attach porch trim (two posts, front step, front rails + balusters) to a
 * cottage group in cottage-local coordinates.
 */
export function attachPorchTrim(THREE, cottage) {
  if (!cottage) return null;
  const trim = buildPorchTrim(THREE);
  cottage.add(trim);
  return trim;
}

export { VALID_PROP_KINDS, HEX_COLOR_RE, safeColor, buildProp };
