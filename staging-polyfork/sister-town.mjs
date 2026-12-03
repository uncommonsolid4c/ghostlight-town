// Starlight Camp — Sister vacation island east of Ghostlight Town across the strait,
// furnished with the Polyfork Campground & Lake kit (campground-lake-ad32b0).
// Pure ES module (THREE and kit modules passed in; no top-level document/window access)
// so Node tests can verify layout geometry, non-overlap, and terrain parameters directly.

export const SISTER_CAMP_PART_NAMES = [
  'a-frame-cabin',
  'porch-log-cabin',
  'hip-roof-ranger-station',
  'splay-leg-lookout-tower',
  'timber-wash-house',
  'canvas-wall-tent',
  'dome-tent',
  'canvas-ridge-tent',
  'stone-ring-campfire',
  'heavy-timber-picnic-table',
  'split-log-bench',
  'folding-camp-chair',
  'hammock-on-posts',
  'camping-lantern',
  'string-light-run',
  'canoe-rack',
  'trailhead-sign',
  'cordwood-pile',
  'camp-cooler',
  'lakeside-swing-tree',
  'camp-notice-board',
];

export const SISTER_TOWN_LAYOUT = {
  name: 'Starlight Camp',
  origin: { x: 136, y: 0, z: 0 },
  terrain: {
    span: 2,
    cx: -4,
    cz: 3,
    clearing: 34,
    flatten: 0.48,
    lake: 0,
    colorway: 'golden-evening',
    edges: 'island',
  },
  // World center of (cx=-4, cz=3, span=2, CHUNK=64): ox=-256, oz=192, mid=64 => (-192, 256)
  padOffset: { x: -192, z: 256 },
  station: { x: -30.0, z: 0 },
  campfire: { x: 0, z: 0 },
  buildings: [
    {
      id: 'aframe',
      part: 'a-frame-cabin',
      name: 'Pinecone A-Frame Cabin',
      x: 15,
      z: -10,
      padW: 11,
      padD: 11,
      params: { colorway: 'forest-green' },
      note: 'A cozy timber A-frame cabin tucked under the pines with glowing loft windows and views back toward the central campfire.',
    },
    {
      id: 'logcabin',
      part: 'porch-log-cabin',
      name: 'Cedar Porch Log Cabin',
      x: -10,
      z: -15,
      padW: 12,
      padD: 11,
      params: { colorway: 'golden-pine' },
      note: 'Hand-notched log cabin with a wide front porch, hanging porch lantern, and room for visiting muses on vacation.',
    },
    {
      id: 'lodge',
      part: 'hip-roof-ranger-station',
      name: 'Starlight Welcome Lodge',
      x: -14,
      z: 13,
      padW: 12,
      padD: 11,
      params: { colorway: 'forest-green' },
      note: 'Trail maps, ferry departure times, extra blankets, and hot cocoa for travelers stepping off the Lantern Ferry.',
    },
    {
      id: 'lookout',
      part: 'splay-leg-lookout-tower',
      name: 'Starlight Fire Lookout Tower',
      x: 16,
      z: 10,
      padW: 10,
      padD: 10,
      params: { colorway: 'forest-green', height: 6 },
      note: 'A splay-leg timber lookout tower rising above the pines — its glowing watch-cab lantern shines across the strait toward Ghostlight Town.',
    },
    {
      id: 'washhouse',
      part: 'timber-wash-house',
      name: 'Timber Bathhouse',
      x: 2,
      z: -20,
      padW: 10,
      padD: 9,
      params: { colorway: 'log-brown' },
      note: 'Warm timber wash house with glowing eaves on the quiet north edge of the campground.',
    },
  ],
  tents: [
    {
      id: 'walltent',
      part: 'canvas-wall-tent',
      name: 'Canvas Wall Tent',
      x: 4,
      z: 14,
      rotY: Math.PI * 0.9,
      params: { colorway: 'sand' },
      note: 'A roomy canvas wall tent glowing warmly from an interior lantern — the heart of Starlight Camp’s glamping meadow.',
    },
    {
      id: 'dometent1',
      part: 'dome-tent',
      name: 'Tomato Dome Tent',
      x: -4,
      z: 16,
      rotY: 0.45,
      params: { colorway: 'tomato', size: 'two-berth', fly: true },
      note: 'A pitched two-berth weekend dome tent steps from the welcome lodge and campfire ring.',
    },
    {
      id: 'dometent2',
      part: 'dome-tent',
      name: 'Turquoise Dome Tent',
      x: 11,
      z: 16,
      rotY: -0.55,
      params: { colorway: 'turquoise', size: 'four-berth', fly: true },
      note: 'A four-berth camp tent pitched beneath the lookout tower pines.',
    },
    {
      id: 'ridgetent',
      part: 'canvas-ridge-tent',
      name: 'Canvas Ridge Tent',
      x: 18,
      z: -1,
      rotY: -Math.PI / 2,
      params: { colorway: 'khaki', pitch: 1 },
      note: 'A classic pitched khaki canvas ridge tent overlooking the eastern pines.',
    },
  ],
  picnicTables: [
    { x: -7.5, z: 6.0, rotY: 0.25, lanternColor: 'forest-green', coolerColor: 'forest' },
    { x: 8.0, z: -6.5, rotY: -0.4, lanternColor: 'canyon-red', coolerColor: 'canyon-red' },
  ],
  stringLights: [
    { x: -18, z: -3.2, rotY: 0, params: { length: 4, piece: 'middle', colorway: 'campfire-amber' } },
    { x: -14, z: -3.2, rotY: 0, params: { length: 4, piece: 'middle', colorway: 'campfire-amber' } },
    { x: -10, z: -3.2, rotY: 0, params: { length: 4, piece: 'end', colorway: 'campfire-amber' } },
    { x: -18, z: 3.2, rotY: 0, params: { length: 4, piece: 'middle', colorway: 'campfire-amber' } },
    { x: -14, z: 3.2, rotY: 0, params: { length: 4, piece: 'end', colorway: 'campfire-amber' } },
  ],
};

// Exact night-glow color pairs from kit-campground/kit.json so every cabin,
// tent, campfire, string light, and lantern glows warmly at twilight.
export const CAMPGROUND_NIGHT_PAIRS = {
  'a-frame-cabin': [{ from: '#394c59', to: '#ffb347', intensity: 0.9 }],
  'porch-log-cabin': [
    { from: '#38617b', to: '#ffc46b', intensity: 0.9 },
    { from: '#dcaa42', to: '#ffd38a', intensity: 1.1 },
  ],
  'hip-roof-ranger-station': [{ from: '#38617b', to: '#ffb347', intensity: 0.85 }],
  'splay-leg-lookout-tower': [{ from: '#394c59', to: '#ffb85c', intensity: 0.95 }],
  'timber-wash-house': [{ from: '#dcaa42', to: '#ffcf8a', intensity: 0.9 }],
  'canvas-wall-tent': [
    { from: '#dcaa42', to: '#ffb347', intensity: 1.1 },
    { from: '#9b8c73', to: '#f8a639', intensity: 0.6 },
  ],
  'dome-tent': [
    { from: '#c87738', to: '#ffb347', intensity: 1.0 },
    { from: '#e5d5c4', to: '#f8a639', intensity: 0.55 },
  ],
  'canvas-ridge-tent': [
    { from: '#dcaa42', to: '#ffb347', intensity: 1.0 },
    { from: '#715540', to: '#f8a639', intensity: 0.55 },
  ],
  'stone-ring-campfire': [
    { from: '#dcaa42', to: '#ffc46a', intensity: 1.6 },
    { from: '#9c471c', to: '#ff6a2c', intensity: 1.2 },
  ],
  'string-light-run': [{ from: '#dcaa42', to: '#ffc46b', intensity: 1.0 }],
  'camping-lantern': [
    { from: '#dcaa42', to: '#ffb347', intensity: 1.15 },
    { from: '#e5d5c4', to: '#ffd9a0', intensity: 0.5 },
  ],
};

/**
 * World-space obstacle rects { x, z, w, d } for Starlight Camp first-person collision.
 * Body radius = 0.35 m added on each side (+0.70 m to full width/depth).
 */
export const SISTER_TOWN_OBSTACLES = [
  // camp-notice-board SPECS: 2.24 x 2.4 x 0.5 m (width 2.24, depth 0.5), placed at local (-21.0, -4.4)
  // with rotY = -Math.PI / 2 (swaps local width/depth axes: depth 0.5 -> world X, width 2.24 -> world Z).
  // Center world: (136 + (-21.0), -4.4) = (115, -4.4); w = 0.5 + 2*0.35 = 1.2, d = 2.24 + 2*0.35 = 2.94.
  {
    x: SISTER_TOWN_LAYOUT.origin.x + (-21.0),
    z: -4.4,
    w: 0.5 + 2 * 0.35,
    d: 2.24 + 2 * 0.35,
  },
  // trailhead-sign SPECS (kit-campground/trailhead-sign.mjs:52): 1.97 x 2.4 x 0.69 m (width 1.97, depth 0.69),
  // placed at local (-21.0, 4.2) (sister-town.mjs:424) with rotY = -Math.PI / 2 (swaps local width/depth axes:
  // depth 0.69 -> world X, width 1.97 -> world Z).
  // Center world: (136 + (-21.0), 4.2) = (115, 4.2); w = 0.69 + 2*0.35 = 1.39, d = 1.97 + 2*0.35 = 2.67.
  {
    x: SISTER_TOWN_LAYOUT.origin.x + (-21.0),
    z: 4.2,
    w: 0.69 + 2 * 0.35,
    d: 1.97 + 2 * 0.35,
  },
];

/**
 * Build terrain pad list in world coordinates for Starlight Camp's terrain block.
 */
export function buildSisterTerrainPads(layout = SISTER_TOWN_LAYOUT) {
  const ox = layout.padOffset.x;
  const oz = layout.padOffset.z;
  const pad = (lx, lz, w, d) => ({
    x: +(lx + ox).toFixed(3),
    z: +(lz + oz).toFixed(3),
    w,
    d,
  });

  return [
    pad(layout.campfire.x, layout.campfire.z, 12, 12),
    pad(layout.station.x, layout.station.z, 10, 9),
    ...layout.buildings.map((b) => pad(b.x, b.z, b.padW, b.padD)),
    ...layout.tents.map((t) => pad(t.x, t.z, 7, 7)),
  ];
}

/**
 * Build a seamless wide circular twilight lake plane that surrounds both islands
 * and blends softly into the horizon fog (zero rectangular edges).
 */
export function buildStraitWater(THREE, {
  centerX = 68,
  centerZ = 0,
  radius = 540,
  waterY = -2.0,
} = {}) {
  const geom = new THREE.CircleGeometry(radius, 72);
  const mat = new THREE.MeshStandardMaterial({
    color: '#1b3142',
    emissive: '#091522',
    emissiveIntensity: 0.35,
    roughness: 0.42,
    metalness: 0.12,
    transparent: true,
    opacity: 0.9,
    fog: true,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = 'strait_water';
  mesh.rotation.x = -Math.PI / 2;
  // Sit 3 cm below local island coastal water sheets to prevent z-fighting
  mesh.position.set(centerX, waterY - 0.03, centerZ);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Assemble Starlight Camp (Campground Vacation Island) using Campground & Lake kit parts.
 */
export function buildSisterTown(THREE, {
  createTerrain,
  campParts = {},
  tallPine,
  youngPine,
  lightPairs,
  waterY = -2.0,
  makeTextTexture,
} = {}) {
  const layout = SISTER_TOWN_LAYOUT;
  const origin = layout.origin;
  const root = new THREE.Group();
  root.name = 'sister_town_starlight_camp';

  // 1. Build the vacation island terrain and position it across the eastern strait.
  const terrain = createTerrain({
    ...layout.terrain,
    pads: buildSisterTerrainPads(layout),
  });
  terrain.position.x += origin.x;
  terrain.position.y += origin.y;
  terrain.position.z += origin.z;
  terrain.name = 'sister_town_terrain';
  terrain.updateMatrixWorld(true);
  root.add(terrain);

  const terrainBox = new THREE.Box3().setFromObject(terrain);
  const terrainFoot = terrainBox.min.y;
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);

  function groundAt(worldX, worldZ) {
    ray.set(new THREE.Vector3(worldX, 500, worldZ), down);
    const hits = ray.intersectObject(terrain, true);
    return hits.length ? hits[0].point.y : terrainFoot;
  }

  const faceCampfire = (lx, lz) => Math.atan2(-lx, -lz);

  function placePart(partKey, params, lx, lz, opts = {}) {
    const mod = campParts[partKey];
    if (!mod || typeof mod.createAsset !== 'function') return null;
    const wx = origin.x + lx;
    const wz = origin.z + lz;
    const obj = mod.createAsset(params || {});
    const gy = groundAt(wx, wz);
    obj.position.set(wx, gy + (opts.yOffset || 0), wz);
    obj.rotation.y = opts.rotY ?? faceCampfire(lx, lz);
    if (opts.scale) obj.scale.setScalar(opts.scale);
    root.add(obj);

    const pairs = CAMPGROUND_NIGHT_PAIRS[partKey];
    if (pairs && typeof lightPairs === 'function') {
      lightPairs(obj, pairs);
    }
    return obj;
  }

  // 2. Central Campfire Clearing (0, 0) — crackling fire + split-log benches + camp chairs + cordwood
  const campfire = placePart('stone-ring-campfire', { fire: 0.92, colorway: 'granite-grey' }, 0, 0, { rotY: 0.3 });
  if (campfire) {
    campfire.name = 'starlight_campfire';
    campfire.userData = {
      clickable: true,
      kind: 'sister_landmark',
      title: 'Starlight Campfire Ring',
      body: 'The warm heart of Starlight Camp. Pull up a split-log bench or folding camp chair, toast a marshmallow, and listen to the Lantern Ferry bell across the water.',
    };
  }
  const fireLight = new THREE.PointLight('#ff8f3a', 6.5, 36, 1.35);
  fireLight.name = 'starlight_campfire_light';
  fireLight.position.set(origin.x, groundAt(origin.x, origin.z) + 1.35, origin.z);
  root.add(fireLight);

  // Benches & colorful folding camp chairs encircling the campfire
  placePart('split-log-bench', { colorway: 'seasoned-pine' }, -3.0, -1.8, { rotY: Math.atan2(3.0, 1.8) });
  placePart('split-log-bench', { colorway: 'dark-oak', length: 2.4 }, 2.9, -2.0, { rotY: Math.atan2(-2.9, 2.0) });
  placePart('folding-camp-chair', { colorway: 'tomato' }, -2.6, 2.4, { rotY: Math.atan2(2.6, -2.4) });
  placePart('folding-camp-chair', { colorway: 'sunflower' }, 0.3, 3.3, { rotY: Math.PI });
  placePart('folding-camp-chair', { colorway: 'turquoise' }, 2.9, 2.1, { rotY: Math.atan2(-2.9, -2.1) });
  placePart('cordwood-pile', { height: 0.9, colorway: 'pine' }, -5.4, -4.2, { rotY: 0.8 });

  // 3. Vacation Buildings (A-frame, Porch Log Cabin, Welcome Lodge, Lookout Tower, Wash House)
  for (const b of layout.buildings) {
    const obj = placePart(b.part, b.params, b.x, b.z);
    if (!obj) continue;
    obj.name = `vacation_${b.id}`;
    obj.userData = {
      clickable: true,
      kind: 'sister_landmark',
      title: b.name,
      body: b.note,
    };
    // Add a warm beacon light inside the Fire Lookout Tower's cab so it shines across the strait
    if (b.id === 'lookout') {
      const wx = origin.x + b.x;
      const wz = origin.z + b.z;
      const cabLight = new THREE.PointLight('#ffbe5c', 4.2, 30, 1.35);
      cabLight.name = 'lookout_beacon_light';
      cabLight.position.set(wx, groundAt(wx, wz) + 8.0, wz);
      root.add(cabLight);
    }
  }

  // 4. Glamping & Tent Meadow (Canvas Wall Tent, Dome Tents, Ridge Tent)
  for (const t of layout.tents) {
    const obj = placePart(t.part, t.params, t.x, t.z, { rotY: t.rotY });
    if (!obj) continue;
    obj.name = `vacation_${t.id}`;
    obj.userData = {
      clickable: true,
      kind: 'sister_landmark',
      title: t.name,
      body: t.note,
    };
  }

  // 5. Picnic tables topped with lit camping lanterns + camp coolers
  for (const pt of layout.picnicTables) {
    placePart('heavy-timber-picnic-table', { colorway: 'park-brown' }, pt.x, pt.z, { rotY: pt.rotY });
    placePart('camping-lantern', { colorway: pt.lanternColor, lit: true }, pt.x + 0.15, pt.z + 0.1, {
      rotY: pt.rotY + 0.3,
      yOffset: 0.76,
    });
    placePart('camp-cooler', { colorway: pt.coolerColor, lid: 'open' }, pt.x - 1.9, pt.z + 0.8, {
      rotY: pt.rotY + 0.5,
    });
  }

  // 6. String lights lining the arrival walk from Starlight Pier to the campfire
  // Exempt the whole run from shadow casting via the kit's glow flag
  // (look.shadows sets castShadow = !material.userData.glow). Nov 30 walk found
  // string-light shadows stretching across camp (night throw 3.3 m, dusk throw 17.7 m).
  for (const sl of layout.stringLights) {
    const run = placePart('string-light-run', sl.params, sl.x, sl.z, { rotY: sl.rotY });
    if (!run) continue;
    run.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        m.userData = m.userData || {};
        m.userData.glow = true;
      }
    });
  }
  const pathLight = new THREE.PointLight('#ffc266', 2.6, 22, 1.4);
  pathLight.position.set(origin.x - 15, groundAt(origin.x - 15, origin.z) + 3.0, origin.z);
  root.add(pathLight);

  // 7. Vacation lakeside props: hammock, canoe rack, welcome signs, swing tree
  const hammock = placePart('hammock-on-posts', { colorway: 'faded-orange' }, -14, -6.5, { rotY: 0.4 });
  if (hammock) {
    hammock.userData = {
      clickable: true,
      kind: 'sister_landmark',
      title: 'Lakeside Hammock',
      body: 'Slung between two cedar posts overlooking the pines — perfect for an afternoon nap between ferry crossings.',
    };
  }
  placePart('canoe-rack', { count: 3, colorway: 'lakeside' }, -22.5, 7.2, { rotY: 1.35 });
  placePart('trailhead-sign', { colorway: 'cedar-moss' }, -21.0, 4.2, { rotY: -Math.PI / 2 });
  const noticeBoard = placePart('camp-notice-board', { colorway: 'trail-brown' }, -21.0, -4.4, { rotY: -Math.PI / 2 });
  if (noticeBoard) {
    noticeBoard.name = 'starlight_notice_board';
    noticeBoard.userData = {
      clickable: true,
      kind: 'sister_landmark',
      title: 'Starlight Notice Board',
      body: "Trail maps and ferry times, the logbook at the water's edge, and blankets and hot cocoa at the Welcome Lodge — everything a traveler stepping off the Lantern Ferry needs.",
    };

    // When makeTextTexture is absent (headless/tests), skip canvas textures and fall back to plain board/paper materials so layout meshes still exist.
    const hasText = typeof makeTextTexture === 'function';
    const mapMat = hasText
      ? new THREE.MeshStandardMaterial({
          map: makeTextTexture(THREE, [
            'STARLIGHT CAMP',
            'Lantern Ferry to Ghostlight Town',
            "Logbook at the water's edge",
            'Trail maps & cocoa at the lodge',
          ], {
            width: 512,
            height: 384,
            titleSize: 38,
            subSize: 20,
            bg: '#3b2b1d',
            border: '#7d5a3c',
          }),
          roughness: 0.85,
        })
      : new THREE.MeshStandardMaterial({ color: '#3b2b1d', roughness: 0.85 });
    const mapPlate = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.9), mapMat);
    mapPlate.name = 'starlight_notice_map';
    mapPlate.position.set(0, 1.33, 0.031);
    noticeBoard.add(mapPlate);
    const backMapPlate = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.9), mapMat);
    backMapPlate.name = 'starlight_notice_map_back';
    backMapPlate.position.set(0, 1.33, -0.031);
    backMapPlate.rotation.y = Math.PI;
    noticeBoard.add(backMapPlate);

    // Heading-only strips sized to the flat upper region of each notice (above the bottom curl, inside notice-1..notice-4 so they ride the pin flutter).
    const stripGeo = new THREE.PlaneGeometry(0.12, 0.08);
    const noticeHeadings = ['FERRY', 'TRAILS', 'LOGBOOK', 'COCOA'];
    for (let i = 0; i < noticeHeadings.length; i++) {
      const noticeGroup = noticeBoard.getObjectByName(`notice-${i + 1}`);
      if (!noticeGroup) continue;
      const stripMat = hasText
        ? new THREE.MeshStandardMaterial({
            map: makeTextTexture(THREE, [noticeHeadings[i]], {
              width: 256,
              height: 170,
              titleSize: 44,
              bg: '#f5efe0',
              fg: '#2e2218',
              border: '#8b6a4b',
            }),
            roughness: 0.9,
          })
        : new THREE.MeshStandardMaterial({ color: '#f5efe0', roughness: 0.9 });
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.name = `starlight_notice_strip_${i + 1}`;
      strip.position.set(0, -0.025, 0.004);
      noticeGroup.add(strip);
    }
  }
  placePart('lakeside-swing-tree', { limb: false, colorway: 'lakeside-oak', lean: 6, seed: 7 }, -19.5, 16.5, { rotY: 0.9 });

  // 8. Deterministic pine ring framing the campground clearing
  let sSeed = 20261129;
  const rnd = () => ((sSeed = (sSeed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const keepClear = [
    [0, 0, 9],
    [layout.station.x, layout.station.z, 9],
    ...layout.buildings.map((b) => [b.x, b.z, 9]),
    ...layout.tents.map((t) => [t.x, t.z, 6.5]),
    [-22.5, 7.2, 6],
    [-19.5, 16.5, 7],
    [-14, -6.5, 6],
  ];

  let pineCount = 0;
  let attempts = 0;
  while (pineCount < 28 && attempts++ < 200) {
    const a = rnd() * Math.PI * 2;
    const r = 24 + rnd() * 11;
    const lx = Math.cos(a) * r;
    const lz = Math.sin(a) * r;
    if (lx < -4 && Math.abs(lz) < 7.0) continue; // keep western ferry walk open
    if (keepClear.some(([bx, bz, d]) => Math.hypot(lx - bx, lz - bz) < d)) continue;
    const wx = origin.x + lx;
    const wz = origin.z + lz;
    const y = groundAt(wx, wz);
    if (y <= terrainFoot + 0.05) continue;
    const make = pineCount % 2 === 0 ? tallPine : youngPine;
    const tree = make({});
    tree.position.set(wx, y, wz);
    tree.rotation.y = rnd() * Math.PI * 2;
    tree.scale.setScalar(0.85 + rnd() * 0.45);
    root.add(tree);
    pineCount++;
  }

  // 9. Wide seamless circular twilight lake spanning out to the horizon fog
  const straitWater = buildStraitWater(THREE, { waterY });
  root.add(straitWater);

  // Subtle flickering campfire glow animation
  let fireClock = 0;
  function update(dt) {
    fireClock += dt;
    fireLight.intensity = 6.2 + Math.sin(fireClock * 7.3) * 0.6 + Math.sin(fireClock * 13.1) * 0.35;
  }

  return {
    group: root,
    terrain,
    terrainFoot,
    groundAt,
    straitWater,
    origin,
    pineCount,
    buildingCount: layout.buildings.length + layout.tents.length,
    obstacles: SISTER_TOWN_OBSTACLES,
    update,
  };
}
