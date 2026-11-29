// Lantern Ferry & Twin Timber Piers connecting Ghostlight Town <-> Starlight Crossing.
// Pure ES module (THREE passed in; no top-level document/window access) so Node tests
// can exercise the ferry shuttle state machine, water bobbing, paddlewheel spin,
// and click-to-ride camera pose directly.

const CEDAR = '#6b492b';
const DARK_WOOD = '#3f2b1c';
const HULL_WOOD = '#543421';
const CREAM = '#f3ead6';
const SLATE = '#374859';
const BRASS = '#d0a74e';
const AMBER_GLOW = '#ffbe5c';
const RUBY_GLOW = '#ff5c4d';
const SEA_FOAM = '#cde4f0';

export const FERRY_CONFIG = {
  z: 0,
  westShoreX: 34.0,   // fallback Ghostlight Town pier root on dry land
  westPierEndX: 43.0, // fallback tip of Ghostlight Pier over open water
  westDockX: 46.8,    // fallback ferry center moored clear of Ghostlight land
  eastDockX: 89.2,    // fallback ferry center moored clear of Starlight land
  eastPierEndX: 93.0, // fallback tip of Starlight Pier over open water
  eastShoreX: 102.0,  // fallback Starlight Crossing pier root on dry land
  hullHalfLength: 2.85,
  crossingSeconds: 15,
  dwellSeconds: 7,
  paddleRadius: 0.65,
  buoyXs: [56, 68, 80],
};

/**
 * Probe both island heightfields along z so the piers reach cleanly past each
 * island's actual land/cliff edge and the ferry hull NEVER touches dry ground.
 */
export function resolveFerryLane({
  westGroundAt,
  westGroundY = -Infinity,
  eastGroundAt,
  eastGroundY = -Infinity,
  eastOriginX = 136,
  waterY = -2.0,
  z = 0,
  baseConfig = FERRY_CONFIG,
} = {}) {
  const hullHalf = baseConfig.hullHalfLength ?? 2.85;
  const clearance = hullHalf + 1.4; // ensures bow/stern stay well clear of land & pier tip

  // Scan east from Ghostlight (x = 20 .. 64) to find where dry land & above-water ground end.
  let westLastDryX = baseConfig.westShoreX;
  let westClearWaterX = baseConfig.westPierEndX;
  if (typeof westGroundAt === 'function') {
    let lastDry = 24;
    let lastAboveWater = 24;
    for (let x = 20; x <= 64; x += 0.5) {
      const y = westGroundAt(x, z);
      const onIsland = Number.isFinite(y) && y > westGroundY + 0.05;
      if (onIsland && y > waterY + 0.25) lastDry = x;
      if (onIsland && y > waterY - 0.35) lastAboveWater = x;
    }
    westLastDryX = lastDry;
    westClearWaterX = Math.max(lastDry + 4.5, lastAboveWater + 2.5);
  }

  // Scan west from Starlight Crossing (x = eastOriginX - 20 .. eastOriginX - 64).
  let eastLastDryX = baseConfig.eastShoreX;
  let eastClearWaterX = baseConfig.eastPierEndX;
  if (typeof eastGroundAt === 'function') {
    let lastDry = eastOriginX - 24;
    let lastAboveWater = eastOriginX - 24;
    for (let x = eastOriginX - 20; x >= eastOriginX - 64; x -= 0.5) {
      const y = eastGroundAt(x, z);
      const onIsland = Number.isFinite(y) && y > eastGroundY + 0.05;
      if (onIsland && y > waterY + 0.25) lastDry = x;
      if (onIsland && y > waterY - 0.35) lastAboveWater = x;
    }
    eastLastDryX = lastDry;
    eastClearWaterX = Math.min(lastDry - 4.5, lastAboveWater - 2.5);
  }

  const westShoreX = +(westLastDryX - 1.5).toFixed(2);
  const westPierEndX = +Math.max(westShoreX + 9.2, westClearWaterX).toFixed(2);
  const westDockX = +(westPierEndX + clearance).toFixed(2);

  const eastShoreX = +(eastLastDryX + 1.5).toFixed(2);
  const eastPierEndX = +Math.min(eastShoreX - 9.2, eastClearWaterX).toFixed(2);
  const eastDockX = +(eastPierEndX - clearance).toFixed(2);

  // Evenly place 3 channel buoys across the open sailing lane
  const laneSpan = Math.max(8, eastDockX - westDockX);
  const buoyXs = [0.25, 0.5, 0.75].map((f) => +(westDockX + laneSpan * f).toFixed(2));

  return {
    ...baseConfig,
    z,
    westShoreX,
    westPierEndX,
    westDockX,
    eastDockX,
    eastPierEndX,
    eastShoreX,
    buoyXs,
  };
}

const smoothstep = (t) => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};

/**
 * Pure shuttle state machine for the Lantern Ferry.
 * Phases: 'docked_west' -> 'sailing_east' -> 'docked_east' -> 'sailing_west'
 */
export function createFerryController(config = FERRY_CONFIG) {
  const cfg = { ...FERRY_CONFIG, ...config };
  return {
    config: cfg,
    phase: 'docked_west',
    timer: 0,
    x: cfg.westDockX,
    direction: 1, // +1 eastbound (to Starlight), -1 westbound (to Ghostlight)
    speed: 0,
    paddleAngle: 0,
    waveClock: 0,
    riding: false,
    rideDestination: null, // 'west' | 'east' | null
  };
}

/**
 * Board the Lantern Ferry. If moored at a pier, immediately casts off toward the
 * opposite town (unless already at the requested destination). If underway, joins mid-crossing.
 */
export function requestFerryRide(ctrl, destination = null) {
  const target = destination === 'west' || destination === 'east' ? destination : null;
  if (ctrl.phase === 'docked_west') {
    if (target === 'west') {
      ctrl.riding = false;
      ctrl.rideDestination = null;
      return { action: 'already_here', destination: 'west' };
    }
    ctrl.phase = 'sailing_east';
    ctrl.timer = 0;
    ctrl.direction = 1;
    ctrl.riding = true;
    ctrl.rideDestination = 'east';
    return { action: 'departed', destination: 'east' };
  }
  if (ctrl.phase === 'docked_east') {
    if (target === 'east') {
      ctrl.riding = false;
      ctrl.rideDestination = null;
      return { action: 'already_here', destination: 'east' };
    }
    ctrl.phase = 'sailing_west';
    ctrl.timer = 0;
    ctrl.direction = -1;
    ctrl.riding = true;
    ctrl.rideDestination = 'west';
    return { action: 'departed', destination: 'west' };
  }
  ctrl.riding = true;
  ctrl.rideDestination = ctrl.phase === 'sailing_east' ? 'east' : 'west';
  return { action: 'boarded_in_transit', destination: ctrl.rideDestination };
}

/**
 * Step off the ferry ride camera without interrupting the autonomous crossing.
 */
export function dismountFerryRide(ctrl) {
  ctrl.riding = false;
  ctrl.rideDestination = null;
}

/**
 * Advance the Lantern Ferry shuttle by dt seconds.
 */
export function stepFerryController(ctrl, dt) {
  if (!Number.isFinite(dt) || dt <= 0) {
    return {
      x: ctrl.x,
      direction: ctrl.direction,
      speed: ctrl.speed,
      phase: ctrl.phase,
      paddleAngle: ctrl.paddleAngle,
      heave: 0,
      roll: 0,
      pitch: 0,
      arrivedAt: null,
    };
  }

  const { westDockX, eastDockX, crossingSeconds, dwellSeconds, paddleRadius } = ctrl.config;
  const span = eastDockX - westDockX;
  const prevX = ctrl.x;
  let arrivedAt = null;

  ctrl.timer += dt;
  ctrl.waveClock += dt;

  if (ctrl.phase === 'docked_west') {
    ctrl.x = westDockX;
    ctrl.direction = 1;
    ctrl.speed = 0;
    if (ctrl.timer >= dwellSeconds) {
      ctrl.phase = 'sailing_east';
      ctrl.timer = 0;
    }
  } else if (ctrl.phase === 'docked_east') {
    ctrl.x = eastDockX;
    ctrl.direction = -1;
    ctrl.speed = 0;
    if (ctrl.timer >= dwellSeconds) {
      ctrl.phase = 'sailing_west';
      ctrl.timer = 0;
    }
  } else if (ctrl.phase === 'sailing_east') {
    ctrl.direction = 1;
    const u = ctrl.timer / crossingSeconds;
    if (u >= 1) {
      ctrl.x = eastDockX;
      ctrl.phase = 'docked_east';
      ctrl.timer = 0;
      ctrl.speed = 0;
      arrivedAt = 'east';
      if (ctrl.riding && ctrl.rideDestination === 'east') {
        ctrl.riding = false;
        ctrl.rideDestination = null;
      }
    } else {
      ctrl.x = westDockX + span * smoothstep(u);
      ctrl.speed = (ctrl.x - prevX) / dt;
    }
  } else if (ctrl.phase === 'sailing_west') {
    ctrl.direction = -1;
    const u = ctrl.timer / crossingSeconds;
    if (u >= 1) {
      ctrl.x = westDockX;
      ctrl.phase = 'docked_west';
      ctrl.timer = 0;
      ctrl.speed = 0;
      arrivedAt = 'west';
      if (ctrl.riding && ctrl.rideDestination === 'west') {
        ctrl.riding = false;
        ctrl.rideDestination = null;
      }
    } else {
      ctrl.x = eastDockX - span * smoothstep(u);
      ctrl.speed = (ctrl.x - prevX) / dt;
    }
  }

  const dx = ctrl.x - prevX;
  ctrl.paddleAngle -= dx / Math.max(0.1, paddleRadius);
  const speedNorm = Math.min(1, Math.abs(ctrl.speed) / 3.5);
  const heave = Math.sin(ctrl.waveClock * 1.9) * (0.045 + 0.03 * speedNorm);
  const roll = Math.sin(ctrl.waveClock * 1.45 + 0.6) * (0.024 + 0.015 * speedNorm);
  const pitch = ctrl.direction * 0.018 * speedNorm + Math.cos(ctrl.waveClock * 1.7) * 0.012;

  return {
    x: ctrl.x,
    direction: ctrl.direction,
    speed: ctrl.speed,
    phase: ctrl.phase,
    paddleAngle: ctrl.paddleAngle,
    heave,
    roll,
    pitch,
    arrivedAt,
  };
}

/**
 * Compute a scenic 3/4 over-the-water camera pose while riding the Lantern Ferry.
 */
export function computeFerryCameraPose(ctrl, waterY) {
  const lead = ctrl.direction * 4.5;
  return {
    targetX: ctrl.x + lead,
    targetY: waterY + 1.6,
    targetZ: ctrl.config.z,
    cameraX: ctrl.x - ctrl.direction * 11.5,
    cameraY: waterY + 7.2,
    cameraZ: ctrl.config.z + 15.0,
  };
}

/**
 * Build a cedar timber ferry pier with pilings, shore ramp, waiting shelter, bollards, and pier lantern.
 */
function buildFerryPier(THREE, {
  name,
  pierId,
  title,
  subtitle,
  shoreX,
  tipX,
  shoreGroundY,
  waterY,
  z = 0,
  makeTextTexture,
}) {
  const group = new THREE.Group();
  group.name = name;
  group.userData = {
    clickable: true,
    kind: 'ferry_pier',
    pier: pierId,
    label: title,
  };

  const dir = tipX > shoreX ? 1 : -1;
  const deckY = waterY + 0.65; // matches Ghostlight's DECK = 0.6 m above water
  const rampRun = 4.0;
  const deckStartX = shoreX + dir * rampRun;
  const pierLen = Math.max(5.2, Math.abs(tipX - deckStartX));
  const actualTipX = deckStartX + dir * pierLen;
  const pierMidX = (deckStartX + actualTipX) / 2;

  const woodMat = new THREE.MeshStandardMaterial({ color: CEDAR, roughness: 0.88 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: DARK_WOOD, roughness: 0.92 });
  const roofMat = new THREE.MeshStandardMaterial({ color: SLATE, roughness: 0.82 });
  const brassMat = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.35, metalness: 0.65 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: '#fff2cc',
    emissive: AMBER_GLOW,
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });

  // Main level cedar pier deck strictly over the water
  const deck = new THREE.Mesh(new THREE.BoxGeometry(pierLen, 0.22, 3.4), woodMat);
  deck.position.set(pierMidX, deckY - 0.11, z);
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  // Sloped timber gangway descending cleanly from dry shore bank down to pier deckStartX
  const rise = shoreGroundY - deckY;
  const rampHyp = Math.hypot(rampRun, rise);
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(rampHyp, 0.18, 2.5), woodMat);
  ramp.position.set((shoreX + deckStartX) / 2, (shoreGroundY + deckY) / 2 - 0.06, z);
  ramp.rotation.z = dir * Math.atan2(-rise, rampRun);
  ramp.castShadow = true;
  ramp.receiveShadow = true;
  group.add(ramp);

  // Heavy cylindrical timber pilings plunging into the strait bed
  const pileBottom = waterY - 2.4;
  const pileH = deckY + 0.55 - pileBottom;
  const pileGeo = new THREE.CylinderGeometry(0.16, 0.18, pileH, 8);
  const pileSteps = 3;
  for (let i = 0; i <= pileSteps; i++) {
    const px = deckStartX + dir * (i / pileSteps) * pierLen;
    for (const pz of [-1.55, 1.55]) {
      const pile = new THREE.Mesh(pileGeo, darkWoodMat);
      pile.position.set(px, pileBottom + pileH / 2, z + pz);
      pile.castShadow = true;
      group.add(pile);
    }
  }

  // Side rope-and-timber railing along the north (-z) edge of the pier deck
  const railBeam = new THREE.Mesh(new THREE.BoxGeometry(pierLen - 0.4, 0.08, 0.08), woodMat);
  railBeam.position.set(pierMidX, deckY + 0.72, z - 1.55);
  group.add(railBeam);

  // Mooring bollards at the pier tip
  const bollardGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.42, 8);
  for (const bz of [-1.25, 1.25]) {
    const b = new THREE.Mesh(bollardGeo, darkWoodMat);
    b.position.set(actualTipX - dir * 0.45, deckY + 0.21, z + bz);
    group.add(b);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 8), brassMat);
    cap.position.set(actualTipX - dir * 0.45, deckY + 0.43, z + bz);
    group.add(cap);
  }

  // Pier waiting shelter / ticket awning on the level water pier
  const shelterX = actualTipX - dir * 3.0;
  const postGeo = new THREE.BoxGeometry(0.16, 2.4, 0.16);
  for (const sx of [-1.25, 1.25]) {
    for (const sz of [-1.4, 1.4]) {
      const p = new THREE.Mesh(postGeo, darkWoodMat);
      p.position.set(shelterX + sx, deckY + 1.2, z + sz);
      group.add(p);
    }
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 3.4), roofMat);
  roof.position.set(shelterX, deckY + 2.48, z);
  roof.castShadow = true;
  group.add(roof);

  // Tall brass-armed pier beacon lantern at the water tip
  const lampX = actualTipX - dir * 0.55;
  const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 2.7, 8), darkWoodMat);
  lampPost.position.set(lampX, deckY + 1.35, z - 1.35);
  group.add(lampPost);
  const lampArm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.08), brassMat);
  lampArm.position.set(lampX + dir * 0.22, deckY + 2.65, z - 1.35);
  group.add(lampArm);
  const lampGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), glowMat);
  lampGlobe.position.set(lampX + dir * 0.45, deckY + 2.48, z - 1.35);
  group.add(lampGlobe);

  const pierLight = new THREE.PointLight(AMBER_GLOW, 3.0, 20, 1.4);
  pierLight.position.set(lampX + dir * 0.45, deckY + 2.35, z - 0.6);
  group.add(pierLight);

  // Pier signboard
  if (typeof makeTextTexture === 'function') {
    const tex = makeTextTexture(THREE, [title, subtitle], {
      width: 512,
      height: 160,
      titleSize: 30,
      subSize: 20,
      bg: '#1b2232',
      fg: '#f6ebd5',
      border: BRASS,
    });
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.9, 0.68, 0.1),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78 })
    );
    board.position.set(shelterX, deckY + 2.95, z + 1.4);
    group.add(board);
  }

  return group;
}

/**
 * Build bobbing wooden channel lantern buoys marking the ferry lane across the strait.
 */
function buildChannelBuoys(THREE, { buoyXs, waterY, z = 0 }) {
  const buoys = [];
  const woodMat = new THREE.MeshStandardMaterial({ color: DARK_WOOD, roughness: 0.9 });
  const brassMat = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.35, metalness: 0.6 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: '#fff1cc',
    emissive: AMBER_GLOW,
    emissiveIntensity: 1.5,
    roughness: 0.3,
  });

  buoyXs.forEach((bx, idx) => {
    const side = idx % 2 === 0 ? -1 : 1;
    const g = new THREE.Group();
    g.name = `ferry_buoy_${idx}`;
    g.position.set(bx, waterY, z + side * 4.4);

    const floatBase = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.36, 0.32, 8), woodMat);
    floatBase.position.y = 0.06;
    g.add(floatBase);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.35, 6), woodMat);
    mast.position.y = 0.8;
    g.add(mast);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.18, 6), brassMat);
    cap.position.y = 1.6;
    g.add(cap);

    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), glowMat);
    lamp.position.y = 1.42;
    g.add(lamp);

    g.userData.phase = idx * 1.7;
    buoys.push(g);
  });

  return buoys;
}

/**
 * Build the double-ended wooden Lantern Ferryboat with twin side paddlewheels,
 * glowing cabin, brass smokestack, directional bow/stern lanterns, and wake ripples.
 */
function buildFerryBoat(THREE, config = FERRY_CONFIG) {
  const boat = new THREE.Group();
  boat.name = 'lantern_ferry_boat';
  boat.userData = {
    clickable: true,
    kind: 'ferry',
    label: 'The Lantern Ferry — click to board',
  };

  const hullMat = new THREE.MeshStandardMaterial({ color: HULL_WOOD, roughness: 0.85 });
  const deckMat = new THREE.MeshStandardMaterial({ color: CEDAR, roughness: 0.88 });
  const trimMat = new THREE.MeshStandardMaterial({ color: CREAM, roughness: 0.82 });
  const roofMat = new THREE.MeshStandardMaterial({ color: SLATE, roughness: 0.78 });
  const brassMat = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.3, metalness: 0.7 });
  const winGlowMat = new THREE.MeshStandardMaterial({
    color: '#fff4d4',
    emissive: AMBER_GLOW,
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });

  // Main wooden hull + tapered double-ended bow/stern prows
  const hullMid = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.72, 2.2), hullMat);
  hullMid.position.y = 0.22;
  hullMid.castShadow = true;
  boat.add(hullMid);

  for (const end of [-1, 1]) {
    const prow = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.05, 0.72, 4), hullMat);
    prow.rotation.y = Math.PI / 4;
    prow.scale.set(1.15, 1, 1.45);
    prow.position.set(end * 2.25, 0.22, 0);
    prow.castShadow = true;
    boat.add(prow);
  }

  // Planked deck + cream gunwale rail
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 2.18), deckMat);
  deck.position.y = 0.62;
  deck.receiveShadow = true;
  boat.add(deck);

  for (const side of [-1, 1]) {
    const gunwale = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.28, 0.1), trimMat);
    gunwale.position.set(0, 0.78, side * 1.06);
    boat.add(gunwale);
  }

  // Cozy wooden cabin & wheelhouse midship
  const cabinLower = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.75, 1.65), deckMat);
  cabinLower.position.y = 1.05;
  cabinLower.castShadow = true;
  boat.add(cabinLower);

  const cabinUpper = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.78, 1.6), trimMat);
  cabinUpper.position.y = 1.8;
  cabinUpper.castShadow = true;
  boat.add(cabinUpper);

  // Glowing amber cabin windows (3 per side + front/rear)
  const winGeo = new THREE.BoxGeometry(0.54, 0.52, 0.06);
  for (const wx of [-0.72, 0, 0.72]) {
    for (const side of [-1, 1]) {
      const pane = new THREE.Mesh(winGeo, winGlowMat);
      pane.position.set(wx, 1.82, side * 0.81);
      boat.add(pane);
    }
  }
  const endWinGeo = new THREE.BoxGeometry(0.06, 0.52, 1.05);
  for (const end of [-1, 1]) {
    const pane = new THREE.Mesh(endWinGeo, winGlowMat);
    pane.position.set(end * 1.23, 1.82, 0);
    boat.add(pane);
  }

  // Cabin canopy roof extending over fore & aft seating
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 1.96), roofMat);
  canopy.position.y = 2.26;
  canopy.castShadow = true;
  boat.add(canopy);

  // Brass-rimmed smokestack + roof bell
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, 1.1, 10), roofMat);
  stack.position.set(0, 2.8, 0);
  stack.castShadow = true;
  boat.add(stack);
  const stackBand = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.14, 10), brassMat);
  stackBand.position.set(0, 3.15, 0);
  boat.add(stackBand);

  // Twin side paddlewheels (port & starboard) that spin as the ferry glides!
  const paddles = [];
  const hubGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.42, 10);
  const bladeGeo = new THREE.BoxGeometry(config.paddleRadius * 2, 0.14, 0.36);
  const ringGeo = new THREE.TorusGeometry(config.paddleRadius * 0.78, 0.04, 6, 14);
  for (const side of [-1, 1]) {
    const wheel = new THREE.Group();
    wheel.position.set(0, 0.42, side * 1.28);
    const hub = new THREE.Mesh(hubGeo, brassMat);
    hub.rotation.x = Math.PI / 2;
    wheel.add(hub);
    const ring = new THREE.Mesh(ringGeo, brassMat);
    wheel.add(ring);
    for (let b = 0; b < 4; b++) {
      const blade = new THREE.Mesh(bladeGeo, deckMat);
      blade.rotation.z = (b * Math.PI) / 4;
      wheel.add(blade);
    }
    boat.add(wheel);
    paddles.push(wheel);
  }

  // Hanging bow & stern lanterns on curved timber davits (auto-swaps warm bow / ruby stern)
  const eastLampMat = new THREE.MeshStandardMaterial({
    color: '#fff4d4',
    emissive: AMBER_GLOW,
    emissiveIntensity: 2.0,
    roughness: 0.2,
  });
  const westLampMat = new THREE.MeshStandardMaterial({
    color: '#ffb8ae',
    emissive: RUBY_GLOW,
    emissiveIntensity: 1.0,
    roughness: 0.2,
  });

  const makeDavitLantern = (end, mat) => {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.55, 6), hullMat);
    mast.position.set(end * 2.15, 1.38, 0);
    boat.add(mast);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.06), brassMat);
    arm.position.set(end * 2.34, 2.1, 0);
    boat.add(arm);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat);
    globe.position.set(end * 2.52, 1.94, 0);
    boat.add(globe);
  };
  makeDavitLantern(1, eastLampMat);
  makeDavitLantern(-1, westLampMat);

  // Subtle expanding wake ripple rings behind the ferry when underway
  const wakeMat = new THREE.MeshBasicMaterial({
    color: SEA_FOAM,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
  });
  const wakes = [];
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.56, 20), wakeMat.clone());
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(-2.9 - i * 1.1, 0.06, 0);
    ring.visible = false;
    boat.add(ring);
    wakes.push(ring);
  }

  // Warm traveling point light glowing across the twilight strait water
  const ferryLight = new THREE.PointLight(AMBER_GLOW, 4.2, 26, 1.35);
  ferryLight.position.set(0, 2.0, 0);
  boat.add(ferryLight);

  boat.userData.paddles = paddles;
  boat.userData.wakes = wakes;
  boat.userData.eastLampMat = eastLampMat;
  boat.userData.westLampMat = westLampMat;
  return boat;
}

/**
 * Assemble the complete Lantern Ferry, Twin Timber Piers, and Channel Buoys.
 */
export function buildLanternFerrySystem(THREE, {
  westGroundAt,
  westGroundY = -Infinity,
  eastGroundAt,
  eastGroundY = -Infinity,
  eastOriginX = 136,
  waterY = -2.0,
  makeTextTexture,
  config = FERRY_CONFIG,
} = {}) {
  const cfg = resolveFerryLane({
    westGroundAt,
    westGroundY,
    eastGroundAt,
    eastGroundY,
    eastOriginX,
    waterY,
    z: config.z ?? FERRY_CONFIG.z,
    baseConfig: { ...FERRY_CONFIG, ...config },
  });
  const root = new THREE.Group();
  root.name = 'lantern_ferry_system';

  const westShoreY = typeof westGroundAt === 'function' ? westGroundAt(cfg.westShoreX, cfg.z) : 0;
  const eastShoreY = typeof eastGroundAt === 'function' ? eastGroundAt(cfg.eastShoreX, cfg.z) : 0;

  // 1. Twin timber ferry piers
  const ghostlightPier = buildFerryPier(THREE, {
    name: 'pier_ghostlight',
    pierId: 'ghostlight',
    title: 'GHOSTLIGHT PIER',
    subtitle: 'Lantern Ferry → Starlight Camp',
    shoreX: cfg.westShoreX,
    tipX: cfg.westPierEndX,
    shoreGroundY: westShoreY,
    waterY,
    z: cfg.z,
    makeTextTexture,
  });
  root.add(ghostlightPier);

  const starlightPier = buildFerryPier(THREE, {
    name: 'pier_starlight',
    pierId: 'starlight',
    title: 'STARLIGHT CAMP PIER',
    subtitle: 'Lantern Ferry ← Ghostlight Town',
    shoreX: cfg.eastShoreX,
    tipX: cfg.eastPierEndX,
    shoreGroundY: eastShoreY,
    waterY,
    z: cfg.z,
    makeTextTexture,
  });
  root.add(starlightPier);

  // 2. Bobbing channel lantern buoys
  const buoys = buildChannelBuoys(THREE, { buoyXs: cfg.buoyXs, waterY, z: cfg.z });
  for (const b of buoys) root.add(b);

  // 3. The Lantern Ferry boat + controller
  const ferry = buildFerryBoat(THREE, cfg);
  ferry.position.set(cfg.westDockX, waterY, cfg.z);
  root.add(ferry);

  const controller = createFerryController(cfg);

  function update(dt) {
    const step = stepFerryController(controller, dt);
    ferry.position.x = step.x;
    ferry.position.y = waterY + step.heave;
    ferry.rotation.x = step.roll;
    ferry.rotation.z = step.pitch;

    for (const p of ferry.userData.paddles || []) {
      p.rotation.z = step.paddleAngle;
    }

    // Swap bow amber headlamp & stern ruby lantern by sailing direction
    const eastBound = step.direction >= 0;
    if (ferry.userData.eastLampMat && ferry.userData.westLampMat) {
      ferry.userData.eastLampMat.emissive.set(eastBound ? AMBER_GLOW : RUBY_GLOW);
      ferry.userData.eastLampMat.emissiveIntensity = eastBound ? 2.0 : 0.9;
      ferry.userData.westLampMat.emissive.set(eastBound ? RUBY_GLOW : AMBER_GLOW);
      ferry.userData.westLampMat.emissiveIntensity = eastBound ? 0.9 : 2.0;
    }

    // Animate trailing wake rings when sailing
    const moving = Math.abs(step.speed) > 0.15;
    (ferry.userData.wakes || []).forEach((ring, i) => {
      ring.visible = moving;
      if (!moving) return;
      const cycle = ((controller.waveClock * 0.9 + i * 0.33) % 1);
      const trailDir = -step.direction;
      ring.position.x = trailDir * (2.8 + cycle * 4.2);
      const s = 0.7 + cycle * 1.9;
      ring.scale.set(s, s, 1);
      ring.material.opacity = (1 - cycle) * 0.38;
    });

    // Gentle buoy bobbing on the strait
    for (const b of buoys) {
      const ph = b.userData.phase || 0;
      b.position.y = waterY + Math.sin(controller.waveClock * 1.6 + ph) * 0.05;
      b.rotation.z = Math.sin(controller.waveClock * 1.2 + ph) * 0.06;
    }

    return step;
  }

  return {
    group: root,
    ferry,
    ghostlightPier,
    starlightPier,
    buoys,
    controller,
    waterY,
    update,
  };
}
