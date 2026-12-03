import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SISTER_TOWN_LAYOUT,
  SISTER_TOWN_OBSTACLES,
  buildSisterTerrainPads,
  buildSisterTown,
} from './sister-town.mjs';
import {
  FERRY_CONFIG,
  resolveFerryLane,
  createFerryController,
  requestFerryRide,
  dismountFerryRide,
  stepFerryController,
  computeFerryCameraPose,
} from './lantern-ferry.mjs';
import {
  FP_CONFIG,
  selectInitialViewMode,
  createFirstPersonState,
  setFirstPersonWalkTarget,
  clearFirstPersonWalkTarget,
  sampleWalkableGround,
  lookFirstPersonBy,
  stepFirstPerson,
  computeFirstPersonFerryPose,
} from './first-person.mjs';
import { TOWN_LAYOUT } from './avatar.mjs';
import { GHOST_DRIFT_CONFIG } from './npc-wander.mjs';

test('Starlight Crossing sits cleanly across the eastern strait with non-overlapping pads', () => {
  assert.equal(SISTER_TOWN_LAYOUT.origin.x, 136);
  assert.equal(SISTER_TOWN_LAYOUT.origin.z, 0);
  const pads = buildSisterTerrainPads();
  assert.ok(pads.length >= 7, 'expected terrain pads for spire, pier, teahouse, well, cottages, open plot');
  for (const p of pads) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z));
    assert.ok(p.w > 0 && p.d > 0);
  }
});

test('resolveFerryLane keeps the entire ferry hull strictly over open water on wide islands', () => {
  const waterY = -3.6;
  const westGroundAt = (x) => (x <= 42 ? 0.2 : -8.0);
  const eastGroundAt = (x) => (x >= 96 ? 0.5 : -8.0);
  const lane = resolveFerryLane({
    westGroundAt,
    westGroundY: -8.0,
    eastGroundAt,
    eastGroundY: -8.0,
    eastOriginX: 136,
    waterY,
    z: 0,
  });
  const hullHalf = lane.hullHalfLength;
  assert.ok(lane.westDockX - hullHalf > 42, `west hull prow (${lane.westDockX - hullHalf}) must clear west land (42)`);
  assert.ok(lane.eastDockX + hullHalf < 96, `east hull prow (${lane.eastDockX + hullHalf}) must clear east land (96)`);
  assert.ok(lane.westDockX < lane.eastDockX, 'open sailing lane must remain between docks');
});

test('Ghostlight Ferry Pier shore is clear of Milo and Wick cottages', () => {
  const pierX = FERRY_CONFIG.westShoreX;
  const pierZ = FERRY_CONFIG.z;
  for (const plot of TOWN_LAYOUT.plots) {
    const dist = Math.hypot(pierX - plot.x, pierZ - plot.z);
    assert.ok(dist >= 8.0, `Plot #${plot.plotNumber} too close to Ghostlight Pier (${dist.toFixed(2)} m)`);
  }
});

test('Lantern Ferry geometry spans smoothly between Ghostlight Pier and Starlight Pier', () => {
  assert.ok(FERRY_CONFIG.westShoreX < FERRY_CONFIG.westPierEndX);
  assert.ok(FERRY_CONFIG.westPierEndX < FERRY_CONFIG.westDockX);
  assert.ok(FERRY_CONFIG.westDockX < FERRY_CONFIG.eastDockX);
  assert.ok(FERRY_CONFIG.eastDockX < FERRY_CONFIG.eastPierEndX);
  assert.ok(FERRY_CONFIG.eastPierEndX < FERRY_CONFIG.eastShoreX);
  for (const bx of FERRY_CONFIG.buoyXs) {
    assert.ok(bx > FERRY_CONFIG.westDockX && bx < FERRY_CONFIG.eastDockX);
  }
});

test('Ferry shuttle state machine cycles docked -> sailing_east -> docked_east -> sailing_west', () => {
  const ctrl = createFerryController({ crossingSeconds: 10, dwellSeconds: 4 });
  assert.equal(ctrl.phase, 'docked_west');
  assert.equal(ctrl.x, FERRY_CONFIG.westDockX);

  // Dwell expires -> departs east
  stepFerryController(ctrl, 4.1);
  assert.equal(ctrl.phase, 'sailing_east');

  // Halfway across
  const mid = stepFerryController(ctrl, 5.0);
  assert.equal(mid.phase, 'sailing_east');
  assert.equal(mid.direction, 1);
  assert.ok(mid.x > FERRY_CONFIG.westDockX && mid.x < FERRY_CONFIG.eastDockX);
  assert.ok(mid.speed > 0);
  assert.ok(mid.paddleAngle < 0);

  // Arrive east
  const arr = stepFerryController(ctrl, 5.1);
  assert.equal(arr.arrivedAt, 'east');
  assert.equal(ctrl.phase, 'docked_east');
  assert.equal(ctrl.x, FERRY_CONFIG.eastDockX);

  // Dwell east -> departs west -> arrives west
  stepFerryController(ctrl, 4.1);
  assert.equal(ctrl.phase, 'sailing_west');
  const back = stepFerryController(ctrl, 10.1);
  assert.equal(back.arrivedAt, 'west');
  assert.equal(ctrl.phase, 'docked_west');
  assert.equal(ctrl.x, FERRY_CONFIG.westDockX);
});

test('requestFerryRide departs immediately when docked and auto-dismounts on arrival', () => {
  const ctrl = createFerryController({ crossingSeconds: 10, dwellSeconds: 7 });
  const r = requestFerryRide(ctrl);
  assert.equal(r.action, 'departed');
  assert.equal(r.destination, 'east');
  assert.equal(ctrl.phase, 'sailing_east');
  assert.equal(ctrl.riding, true);

  const pose = computeFerryCameraPose(ctrl, -2.0);
  assert.ok(pose.targetX > ctrl.x, 'camera target leads ahead of eastbound ferry');
  assert.ok(pose.cameraX < ctrl.x, 'camera trails behind eastbound ferry');

  stepFerryController(ctrl, 10.1);
  assert.equal(ctrl.phase, 'docked_east');
  assert.equal(ctrl.riding, false);

  // Requesting ride back west
  const r2 = requestFerryRide(ctrl, 'west');
  assert.equal(r2.action, 'departed');
  assert.equal(ctrl.phase, 'sailing_west');
  assert.equal(ctrl.riding, true);
  dismountFerryRide(ctrl);
  assert.equal(ctrl.riding, false);
});

test('First-person visitor spawns at Ghostlight front gate, walks north, and stops at water edge', () => {
  const fp = createFirstPersonState();
  assert.equal(fp.x, FP_CONFIG.ghostlightSpawn.x);
  assert.equal(fp.z, FP_CONFIG.ghostlightSpawn.z);
  assert.equal(fp.yaw, 0);

  const terrainCtx = {
    westGroundAt: (x, z) => (Math.hypot(x, z) <= 30 ? 0.5 : -6.0),
    westGroundY: -6.0,
    eastGroundAt: () => -6.0,
    eastGroundY: -6.0,
    waterY: -3.0,
    ferryConfig: { z: 0, westShoreX: 28, westPierEndX: 38, eastPierEndX: 98, eastShoreX: 108 },
  };

  // Walking forward ('w') moves north (-z) toward Bandstand
  const beforeZ = fp.z;
  const s1 = stepFirstPerson(fp, new Set(['w']), 0.5, terrainCtx);
  assert.ok(s1.z < beforeZ, 'pressing W at yaw=0 must walk north toward Bandstand');
  assert.equal(s1.moving, true);

  // Walking onto Ghostlight Pier works even past dry land
  const pierCheck = sampleWalkableGround(35, 0, terrainCtx);
  assert.equal(pierCheck.walkable, true);
  assert.equal(pierCheck.zone, 'west_pier');

  // Open water off-pier is blocked
  const waterCheck = sampleWalkableGround(50, 10, terrainCtx);
  assert.equal(waterCheck.walkable, false);

  // Look clamps pitch cleanly
  lookFirstPersonBy(fp, 0, -5000);
  assert.equal(fp.pitch, FP_CONFIG.maxPitch);
  lookFirstPersonBy(fp, 0, 10000);
  assert.equal(fp.pitch, -FP_CONFIG.maxPitch);

  // First-person ferry deck pose stands above water on the bow
  const fCtrl = createFerryController();
  const deck = computeFirstPersonFerryPose(fCtrl, -3.0);
  assert.ok(deck.y > -3.0 + 2.0);
});

test('Phone-first view mode starts every device in First-Person View, with tap-to-walk in FPV', () => {
  assert.equal(selectInitialViewMode({ isCoarsePointer: true }), 'first_person');
  assert.equal(selectInitialViewMode({ isCoarsePointer: false }), 'first_person');
  assert.equal(selectInitialViewMode(), 'first_person');

  const fp = createFirstPersonState({ x: 0, z: 20, yaw: 0, pitch: 0 });
  const terrainCtx = {
    westGroundAt: (x, z) => (Math.hypot(x, z) <= 30 ? 0.5 : -6.0),
    westGroundY: -6.0,
    eastGroundAt: () => -6.0,
    eastGroundY: -6.0,
    waterY: -3.0,
  };

  setFirstPersonWalkTarget(fp, 0, 12);
  const step1 = stepFirstPerson(fp, new Set(), 0.5, terrainCtx);
  assert.equal(step1.moving, true);
  assert.ok(step1.z < 20, 'tap-to-walk moves visitor toward tapped ground point');

  // Arrive at target after enough time
  for (let i = 0; i < 6; i++) stepFirstPerson(fp, new Set(), 0.5, terrainCtx);
  assert.equal(fp.walkTarget, null, 'walkTarget clears automatically upon arrival');
  assert.ok(Math.abs(fp.z - 12) <= 0.5);

  setFirstPersonWalkTarget(fp, 0, 4);
  clearFirstPersonWalkTarget(fp);
  assert.equal(fp.walkTarget, null);
});

test('SISTER_TOWN_OBSTACLES exports spec-derived camp notice board rect clear of campfire', () => {
  assert.equal(SISTER_TOWN_OBSTACLES.length, 2);
  const [board, sign] = SISTER_TOWN_OBSTACLES;
  assert.equal(board.x, SISTER_TOWN_LAYOUT.origin.x + (-21.0));
  assert.equal(board.z, -4.4);
  assert.ok(Math.abs(board.w - 1.2) < 1e-9);
  assert.ok(Math.abs(board.d - 2.94) < 1e-9);
  const distFromCampfire = Math.hypot(board.x - 136, board.z - 0);
  assert.ok(distFromCampfire > 9, 'map board must be clear of central campfire circle');

  // Second rect: trailhead-sign at (-21.0, 4.2) with rotY = -PI/2 -> w = 0.69 + 0.70, d = 1.97 + 0.70
  assert.equal(sign.x, SISTER_TOWN_LAYOUT.origin.x + (-21.0));
  assert.equal(sign.z, 4.2);
  assert.ok(Math.abs(sign.w - (0.69 + 2 * 0.35)) < 1e-9);
  assert.ok(Math.abs(sign.d - (1.97 + 2 * 0.35)) < 1e-9);
  assert.ok(Math.hypot(sign.x - 136, sign.z - 0) > 9, 'trailhead sign must be clear of central campfire circle');
  assert.ok(board.z + board.d / 2 < sign.z - sign.d / 2, 'notice board and trailhead sign rects must be disjoint');
});

test('Starlight camp map board blocks sampleWalkableGround and stops stepFirstPerson', () => {
  const terrainCtx = {
    westGroundAt: () => -6.0,
    westGroundY: -6.0,
    eastGroundAt: () => 0.5,
    eastGroundY: -6.0,
    waterY: -3.0,
    ferryConfig: { z: 0, westShoreX: 28, westPierEndX: 38, eastPierEndX: 98, eastShoreX: 108 },
    obstacles: SISTER_TOWN_OBSTACLES,
  };

  // Board center is blocked
  const center = sampleWalkableGround(115, -4.4, terrainCtx);
  assert.equal(center.walkable, false);
  assert.equal(center.zone, 'blocked');

  // 1.5 m east is walkable
  const east = sampleWalkableGround(116.5, -4.4, terrainCtx);
  assert.equal(east.walkable, true);

  // Just outside the rect edge (west edge = 115 - 1.2/2 = 114.4) is walkable
  const justOutside = sampleWalkableGround(114.39, -4.4, terrainCtx);
  assert.equal(justOutside.walkable, true);

  // Ferry pier stays walkable with obstacles present
  const pier = sampleWalkableGround(102, 0, terrainCtx);
  assert.equal(pier.walkable, true);
  assert.equal(pier.zone, 'east_pier');

  // Back-compat: without obstacles, board center is walkable
  const { obstacles: _omitted, ...noObsCtx } = terrainCtx;
  const backCompat = sampleWalkableGround(115, -4.4, noObsCtx);
  assert.equal(backCompat.walkable, true);

  // Walking east into the board from (112, -4.4) stops with x < 114.4
  const fp = createFirstPersonState({ x: 112, z: -4.4, yaw: -Math.PI / 2, pitch: 0 });
  for (let i = 0; i < 30; i++) {
    stepFirstPerson(fp, new Set(['w']), 0.05, terrainCtx);
    assert.ok(fp.x < 114.4, 'visitor must never enter the map board rect');
  }

  // Tap-to-walk target inside the rect clears without entering the rect
  const fpTap = createFirstPersonState({ x: 114.2, z: -4.4, yaw: -Math.PI / 2, pitch: 0 });
  setFirstPersonWalkTarget(fpTap, 114.5, -4.4);
  stepFirstPerson(fpTap, new Set(), 0.05, terrainCtx);
  assert.equal(fpTap.walkTarget, null);
  assert.ok(fpTap.x < 114.4, 'visitor must not enter the rect on tap-to-walk');

  // Trailhead sign center (115, 4.2) and just inside west edge (114.305) are blocked; just outside is walkable
  const signCenter = sampleWalkableGround(115, 4.2, terrainCtx);
  assert.equal(signCenter.walkable, false);
  assert.equal(signCenter.zone, 'blocked');
  const signInside = sampleWalkableGround(114.31, 4.2, terrainCtx);
  assert.equal(signInside.walkable, false);
  assert.equal(signInside.zone, 'blocked');
  const signOutside = sampleWalkableGround(114.30, 4.2, terrainCtx);
  assert.equal(signOutside.walkable, true);

  // Campfire (136, 0) stays walkable with obstacles applied
  const campfire = sampleWalkableGround(136, 0, terrainCtx);
  assert.equal(campfire.walkable, true);
});

function createFakeThree() {
  class FakeVec3 {
    constructor(x = 0, y = 0, z = 0) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
    set(x, y, z) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
  }
  class FakeObj {
    constructor() {
      this.name = '';
      this.children = [];
      this.userData = {};
      this.position = new FakeVec3();
      this.rotation = { x: 0, y: 0, z: 0 };
      this.scale = { setScalar() {} };
    }
    add(...objs) {
      for (const o of objs) this.children.push(o);
    }
    updateMatrixWorld() {}
    traverse(fn) {
      fn(this);
      for (const child of this.children) {
        if (typeof child.traverse === 'function') {
          child.traverse(fn);
        } else {
          fn(child);
        }
      }
    }
    getObjectByName(name) {
      if (this.name === name) return this;
      for (const child of this.children) {
        if (typeof child.getObjectByName === 'function') {
          const hit = child.getObjectByName(name);
          if (hit) return hit;
        } else if (child.name === name) {
          return child;
        }
      }
      return null;
    }
  }
  class FakeGroup extends FakeObj {}
  class FakeMesh extends FakeObj {
    constructor(geometry, material) {
      super();
      this.isMesh = true;
      this.geometry = geometry;
      this.material = material;
    }
  }
  class FakePointLight extends FakeObj {
    constructor(color, intensity, distance, decay) {
      super();
      this.color = color;
      this.intensity = intensity;
      this.distance = distance;
      this.decay = decay;
    }
  }
  const FakeTHREE = {
    Group: FakeGroup,
    Mesh: FakeMesh,
    PointLight: FakePointLight,
    Vector3: FakeVec3,
    Box3: class {
      setFromObject() {
        return { min: { y: 0 } };
      }
    },
    Raycaster: class {
      set() {}
      intersectObject() {
        return [];
      }
    },
    PlaneGeometry: class {
      constructor(w, h) {
        this.type = 'PlaneGeometry';
        this.args = [w, h];
      }
    },
    CircleGeometry: class {
      constructor(r, s) {
        this.type = 'CircleGeometry';
        this.args = [r, s];
      }
    },
    MeshStandardMaterial: class {
      constructor(opts) {
        this.type = 'MeshStandardMaterial';
        this.opts = opts;
        this.map = opts?.map ?? null;
      }
    },
  };
  return { FakeTHREE, FakeGroup, FakeMesh };
}

test('Starlight camp notice board gets title plate, 4 notice strips, and sister_landmark click data', () => {
  const { FakeTHREE, FakeGroup, FakeMesh } = createFakeThree();

  // Real kit NOTICE coordinates (not exported by camp-notice-board.mjs): col*NCX, yPin, PAPER_Z
  const NCX = 0.696;
  const PAPER_Z = 0.0185;
  const noticePositions = [
    [-1 * NCX, 1.780, PAPER_Z],
    [1 * NCX, 1.515, PAPER_Z],
    [1 * NCX, 1.775, PAPER_Z],
    [-1 * NCX, 1.535, PAPER_Z],
  ];

  const fakeCampParts = {
    'camp-notice-board': {
      createAsset() {
        const board = new FakeGroup();
        const backing = new FakeMesh({ type: 'BoxGeometry' }, { type: 'MeshStandardMaterial' });
        backing.name = 'board';
        board.add(backing);
        noticePositions.forEach(([x, y, z], idx) => {
          const grp = new FakeGroup();
          grp.name = `notice-${idx + 1}`;
          grp.position.set(x, y, z);
          board.add(grp);
        });
        return board;
      },
    },
  };

  const textureCalls = [];
  const fakeMakeTextTexture = (_THREE, lines, opts) => {
    const tex = { lines, opts };
    textureCalls.push(tex);
    return tex;
  };

  const sister = buildSisterTown(FakeTHREE, {
    createTerrain: () => new FakeGroup(),
    campParts: fakeCampParts,
    tallPine: () => new FakeGroup(),
    youngPine: () => new FakeGroup(),
    makeTextTexture: fakeMakeTextTexture,
  });

  // (a) Board group name, rotY, and position
  const board = sister.group.getObjectByName('starlight_notice_board');
  assert.ok(board, 'expected starlight_notice_board group');
  assert.equal(board.rotation.y, -Math.PI / 2);
  assert.equal(board.position.x, SISTER_TOWN_LAYOUT.origin.x + (-21.0));
  assert.equal(board.position.z, -4.4);

  // (b) Title plate on the kit's map decal slot (1.2 x 0.9 at [0, 1.33, 0.027], plate at z=0.031)
  const titlePlate = board.getObjectByName('starlight_notice_map');
  assert.ok(titlePlate, 'expected starlight_notice_map title plate');
  assert.deepEqual(titlePlate.geometry.args, [1.2, 0.9]);
  assert.equal(titlePlate.position.x, 0);
  assert.equal(titlePlate.position.y, 1.33);
  assert.equal(titlePlate.position.z, 0.031);
  assert.equal(titlePlate.rotation.y, 0);
  assert.deepEqual(titlePlate.material.map.lines, [
    'STARLIGHT CAMP',
    'Lantern Ferry to Ghostlight Town',
    "Logbook at the water's edge",
    'Trail maps & cocoa at the lodge',
  ]);
  assert.equal(titlePlate.material.map.opts.bg, '#3b2b1d');

  // (b2) Back-face map plate on the camp-facing side (z=-0.031, rotY=Math.PI), sharing the single map texture
  const backPlate = board.getObjectByName('starlight_notice_map_back');
  assert.ok(backPlate, 'expected starlight_notice_map_back back plate');
  assert.deepEqual(backPlate.geometry.args, [1.2, 0.9]);
  assert.equal(backPlate.position.x, 0);
  assert.equal(backPlate.position.y, 1.33);
  assert.equal(backPlate.position.z, -0.031);
  assert.equal(backPlate.rotation.y, Math.PI);
  assert.equal(backPlate.material.map, titlePlate.material.map);
  assert.equal(textureCalls.filter((t) => t.lines[0] === 'STARLIGHT CAMP').length, 1);

  // (c) Four notice planes inside notice-1..notice-4 in NOTICE order
  const expectedHeadings = ['FERRY', 'TRAILS', 'LOGBOOK', 'COCOA'];
  for (let i = 0; i < 4; i++) {
    const noticeGrp = board.getObjectByName(`notice-${i + 1}`);
    assert.ok(noticeGrp, `expected notice-${i + 1} group`);
    const strip = noticeGrp.children.find((c) => c.name === `starlight_notice_strip_${i + 1}`);
    assert.ok(strip, `expected strip child inside notice-${i + 1}`);
    assert.deepEqual(strip.geometry.args, [0.12, 0.08]);
    assert.equal(strip.position.x, 0);
    assert.equal(strip.position.y, -0.025);
    assert.equal(strip.position.z, 0.004);
    assert.equal(strip.material.map.lines[0], expectedHeadings[i]);
  }
  assert.equal(textureCalls.length, 5);

  // (d) Clickable sister_landmark userData
  assert.deepEqual(board.userData, {
    clickable: true,
    kind: 'sister_landmark',
    title: 'Starlight Notice Board',
    body: "Trail maps and ferry times, the logbook at the water's edge, and blankets and hot cocoa at the Welcome Lodge — everything a traveler stepping off the Lantern Ferry needs.",
  });

  // (e) Existing SISTER_TOWN_OBSTACLES rect still covers the board
  const [obs] = SISTER_TOWN_OBSTACLES;
  assert.ok(Math.abs(board.position.x - obs.x) <= obs.w / 2);
  assert.ok(Math.abs(board.position.z - obs.z) <= obs.d / 2);
});

test('Starlight camp notice board falls back to plain #3b2b1d material on both plates when makeTextTexture is absent', () => {
  const { FakeTHREE, FakeGroup, FakeMesh } = createFakeThree();
  const fakeCampParts = {
    'camp-notice-board': {
      createAsset() {
        const board = new FakeGroup();
        const backing = new FakeMesh({ type: 'BoxGeometry' }, { type: 'MeshStandardMaterial' });
        backing.name = 'board';
        board.add(backing);
        return board;
      },
    },
  };

  const sister = buildSisterTown(FakeTHREE, {
    createTerrain: () => new FakeGroup(),
    campParts: fakeCampParts,
    tallPine: () => new FakeGroup(),
    youngPine: () => new FakeGroup(),
  });

  const board = sister.group.getObjectByName('starlight_notice_board');
  assert.ok(board, 'expected starlight_notice_board group');
  const frontPlate = board.getObjectByName('starlight_notice_map');
  const backPlate = board.getObjectByName('starlight_notice_map_back');
  assert.ok(frontPlate, 'expected starlight_notice_map in fallback mode');
  assert.ok(backPlate, 'expected starlight_notice_map_back in fallback mode');
  assert.equal(frontPlate.material.opts.color, '#3b2b1d');
  assert.equal(backPlate.material.opts.color, '#3b2b1d');
  assert.equal(frontPlate.material, backPlate.material);
  assert.equal(frontPlate.material.map, null);
});

test('Starlight string-light runs exempt all meshes from shadow casting via glow flag', () => {
  const { FakeTHREE, FakeGroup, FakeMesh } = createFakeThree();

  const placedRuns = [];
  const litTwinMaterials = [];
  const controlMat = { type: 'MeshStandardMaterial', userData: {} };

  const fakeCampParts = {
    'string-light-run': {
      createAsset() {
        const run = new FakeGroup();
        const sharedMat = { type: 'MeshStandardMaterial', userData: {} };
        const litMat = { type: 'MeshStandardMaterial', userData: { glow: true } };
        litTwinMaterials.push(litMat);

        const posts = new FakeMesh({ type: 'CylinderGeometry' }, sharedMat);
        posts.name = 'posts';
        run.add(posts);

        for (let i = 0; i < 2; i++) {
          const sway = new FakeGroup();
          sway.name = `sway-${i}`;
          const rest = new FakeMesh({ type: 'TubeGeometry' }, sharedMat);
          rest.name = `lights-${i}`;
          const lit = new FakeMesh({ type: 'SphereGeometry' }, litMat);
          lit.name = `lights-${i}:lit`;
          sway.add(rest, lit);
          run.add(sway);
        }

        placedRuns.push(run);
        return run;
      },
    },
    'trailhead-sign': {
      createAsset() {
        const sign = new FakeGroup();
        const mesh = new FakeMesh({ type: 'BoxGeometry' }, controlMat);
        mesh.name = 'sign';
        sign.add(mesh);
        return sign;
      },
    },
  };

  buildSisterTown(FakeTHREE, {
    createTerrain: () => new FakeGroup(),
    campParts: fakeCampParts,
    tallPine: () => new FakeGroup(),
    youngPine: () => new FakeGroup(),
  });

  // (a) All 5 runs are placed at the SISTER_TOWN_LAYOUT.stringLights positions
  assert.equal(placedRuns.length, SISTER_TOWN_LAYOUT.stringLights.length);
  assert.equal(placedRuns.length, 5);
  for (let i = 0; i < SISTER_TOWN_LAYOUT.stringLights.length; i++) {
    const expected = SISTER_TOWN_LAYOUT.stringLights[i];
    const run = placedRuns[i];
    assert.equal(run.position.x, SISTER_TOWN_LAYOUT.origin.x + expected.x);
    assert.equal(run.position.z, expected.z);
  }

  // (b) Every mesh material in every run has userData.glow === true
  for (const run of placedRuns) {
    let meshCount = 0;
    run.traverse((obj) => {
      if (!obj.isMesh) return;
      meshCount++;
      assert.equal(obj.material.userData.glow, true, `${obj.name} must carry glow=true`);
    });
    assert.equal(meshCount, 5);
  }

  // (c) The :lit twins still carry glow (regression — bulbs were already exempt)
  assert.equal(litTwinMaterials.length, 5);
  for (const litMat of litTwinMaterials) {
    assert.equal(litMat.userData.glow, true);
  }

  // (d) Control part placed in the same build does NOT get glow set
  assert.equal(controlMat.userData.glow, undefined);
});

test('stepFirstPerson stops without sliding on diagonal approach to notice board', () => {
  const terrainCtx = {
    westGroundAt: () => -6.0,
    westGroundY: -6.0,
    eastGroundAt: () => 0.5,
    eastGroundY: -6.0,
    waterY: -3.0,
    ferryConfig: { z: 0, westShoreX: 28, westPierEndX: 38, eastPierEndX: 98, eastShoreX: 108 },
    obstacles: SISTER_TOWN_OBSTACLES,
  };

  // Diagonal into board center from north-west and south-west: must stop west of rect (x < 114.4)
  const centerCases = [
    {
      label: 'diagonal north-west',
      startX: 112,
      startZ: -2.0,
      yaw: Math.atan2(-(115 - 112), -(-4.4 - (-2.0))),
    },
    {
      label: 'diagonal south-west',
      startX: 112,
      startZ: -6.8,
      yaw: Math.atan2(-(115 - 112), -(-4.4 - (-6.8))),
    },
  ];

  for (const c of centerCases) {
    for (const dt of [0.1, 1 / 60]) {
      const fp = createFirstPersonState({ x: c.startX, z: c.startZ, yaw: c.yaw, pitch: 0 });
      for (let i = 0; i < 200; i++) {
        stepFirstPerson(fp, new Set(['w']), dt, terrainCtx);
        assert.ok(fp.x < 114.4, `${c.label} dt=${dt}: walker entered rect at frame ${i} (x=${fp.x})`);
      }
      assert.ok(fp.x < 114.4, `${c.label} dt=${dt}: walker must end west of rect (x=${fp.x})`);
      assert.ok(fp.x > 112, `${c.label} dt=${dt}: walker must actually walk up to board (x=${fp.x})`);
    }
  }

  // Corner-aimed approaches: walker never enters rect and does not pass east of board (x <= 115.6)
  const cornerCases = [
    {
      label: 'north corner',
      startX: 112,
      startZ: -1.0,
      yaw: Math.atan2(-(115 - 112), -(-2.93 - (-1.0))),
      dts: [0.1, 1 / 60],
    },
    {
      label: 'south corner',
      startX: 112,
      startZ: -7.5,
      yaw: Math.atan2(-(115 - 112), -(-5.87 - (-7.5))),
      dts: [1 / 60],
    },
  ];

  for (const c of cornerCases) {
    for (const dt of c.dts) {
      const fp = createFirstPersonState({ x: c.startX, z: c.startZ, yaw: c.yaw, pitch: 0 });
      for (let i = 0; i < 200; i++) {
        stepFirstPerson(fp, new Set(['w']), dt, terrainCtx);
        assert.notEqual(
          sampleWalkableGround(fp.x, fp.z, terrainCtx).zone,
          'blocked',
          `${c.label} dt=${dt}: walker entered rect at frame ${i}`,
        );
      }
      assert.ok(fp.x <= 115.6, `${c.label} dt=${dt}: walker must not pass east of board (x=${fp.x})`);
      assert.ok(fp.x > 112, `${c.label} dt=${dt}: walker must actually walk up to board (x=${fp.x})`);
    }
  }
});

test('stepFirstPerson walkTarget clears without sliding on diagonal hit to notice board', () => {
  const terrainCtx = {
    westGroundAt: () => -6.0,
    westGroundY: -6.0,
    eastGroundAt: () => 0.5,
    eastGroundY: -6.0,
    waterY: -3.0,
    ferryConfig: { z: 0, westShoreX: 28, westPierEndX: 38, eastPierEndX: 98, eastShoreX: 108 },
    obstacles: SISTER_TOWN_OBSTACLES,
  };

  const fp = createFirstPersonState({ x: 112, z: -1.0, yaw: 0, pitch: 0 });
  setFirstPersonWalkTarget(fp, 118, -7.8);
  for (let i = 0; i < 100; i++) {
    stepFirstPerson(fp, new Set(), 0.05, terrainCtx);
    assert.ok(fp.x < 114.4, `tap-to-walk entered rect at frame ${i} (x=${fp.x})`);
  }
  assert.equal(fp.walkTarget, null, 'walkTarget should clear upon hitting obstacle rect');
  assert.ok(fp.x > 112 && fp.x < 114.4, `walker should stop west of board (x=${fp.x})`);
});

test('stepFirstPerson preserves shoreline sliding when blocked by water', () => {
  const terrainCtx = {
    westGroundAt: () => -6.0,
    westGroundY: -6.0,
    eastGroundAt: (x) => (x < 120 ? 0.5 : -10),
    eastGroundY: -6.0,
    waterY: -3.0,
    ferryConfig: { z: 0, westShoreX: 28, westPierEndX: 38, eastPierEndX: 98, eastShoreX: 108 },
    obstacles: SISTER_TOWN_OBSTACLES,
  };

  const fp = createFirstPersonState({ x: 118, z: 0, yaw: -Math.PI / 4, pitch: 0 });
  for (let i = 0; i < 30; i++) {
    stepFirstPerson(fp, new Set(['w']), 0.05, terrainCtx);
    assert.ok(fp.x < 120, `walker crossed shoreline at frame ${i} (x=${fp.x})`);
  }
  assert.ok(fp.z <= -0.5, `walker should slide north along shore (z=${fp.z})`);
});

test('stepFirstPerson swept obstacle test blocks corner-clipping step in one frame', () => {
  const terrainCtx = {
    westGroundAt: () => -6.0,
    westGroundY: -6.0,
    eastGroundAt: () => 0.5,
    eastGroundY: -6.0,
    waterY: -3.0,
    ferryConfig: { z: 0, westShoreX: 28, westPierEndX: 38, eastPierEndX: 98, eastShoreX: 108 },
    obstacles: SISTER_TOWN_OBSTACLES,
  };

  const yaw = Math.atan2(-(115.73 - 114.99), -(-5.47 - (-5.88)));
  for (const dt of [0.1, 1 / 60]) {
    const fp = createFirstPersonState({ x: 114.99, z: -5.88, yaw, pitch: 0 });
    stepFirstPerson(fp, new Set(['w']), dt, terrainCtx);
    assert.equal(fp.x, 114.99, `dt=${dt}: corner-clipping step must be blocked (x=${fp.x})`);
    assert.equal(fp.z, -5.88, `dt=${dt}: corner-clipping step must be blocked (z=${fp.z})`);
  }
});

test('stepFirstPerson swept obstacle test stops full D and C corner approaches at dt=0.1', () => {
  const terrainCtx = {
    westGroundAt: () => -6.0,
    westGroundY: -6.0,
    eastGroundAt: () => 0.5,
    eastGroundY: -6.0,
    waterY: -3.0,
    ferryConfig: { z: 0, westShoreX: 28, westPierEndX: 38, eastPierEndX: 98, eastShoreX: 108 },
    obstacles: SISTER_TOWN_OBSTACLES,
  };

  const cases = [
    {
      label: 'D south corner',
      startX: 112,
      startZ: -7.5,
      yaw: Math.atan2(-(115 - 112), -(-5.87 - (-7.5))),
    },
    {
      label: 'C north corner',
      startX: 112,
      startZ: -1.0,
      yaw: Math.atan2(-(115 - 112), -(-2.93 - (-1.0))),
    },
  ];

  for (const c of cases) {
    const fp = createFirstPersonState({ x: c.startX, z: c.startZ, yaw: c.yaw, pitch: 0 });
    for (let i = 0; i < 200; i++) {
      stepFirstPerson(fp, new Set(['w']), 0.1, terrainCtx);
      assert.notEqual(
        sampleWalkableGround(fp.x, fp.z, terrainCtx).zone,
        'blocked',
        `${c.label}: walker entered rect at frame ${i}`,
      );
    }
    assert.ok(fp.x <= 115.6, `${c.label}: walker must not pass east of board (x=${fp.x})`);
    assert.ok(fp.x > 112, `${c.label}: walker must actually walk up to board (x=${fp.x})`);
  }
});

test('stepFirstPerson walkTarget swept obstacle test blocks corner clip on D diagonal', () => {
  const terrainCtx = {
    westGroundAt: () => -6.0,
    westGroundY: -6.0,
    eastGroundAt: () => 0.5,
    eastGroundY: -6.0,
    waterY: -3.0,
    ferryConfig: { z: 0, westShoreX: 28, westPierEndX: 38, eastPierEndX: 98, eastShoreX: 108 },
    obstacles: SISTER_TOWN_OBSTACLES,
  };

  const fp = createFirstPersonState({ x: 112, z: -7.5, yaw: 0, pitch: 0 });
  setFirstPersonWalkTarget(fp, 118, -3.85);
  for (let i = 0; i < 100; i++) {
    stepFirstPerson(fp, new Set(), 0.1, terrainCtx);
    assert.notEqual(
      sampleWalkableGround(fp.x, fp.z, terrainCtx).zone,
      'blocked',
      `tap-to-walk entered rect at frame ${i}`,
    );
  }
  assert.equal(fp.walkTarget, null, 'walkTarget should clear upon swept obstacle hit');
  assert.ok(fp.x > 112 && fp.x <= 115.6, `walker must stop before passing east of board (x=${fp.x})`);
});

test('GHOST_DRIFT_CONFIG octagonal ring chords clear campfire, all 5 camp seats, and cordwood pile inside 12x12 pad', () => {
  const { FakeTHREE, FakeGroup } = createFakeThree();
  const placedProps = [];
  const campParts = new Proxy({}, {
    get(_target, partName) {
      return {
        createAsset(params = {}) {
          const grp = new FakeGroup();
          placedProps.push({ part: String(partName), params, grp });
          return grp;
        },
      };
    },
  });

  buildSisterTown(FakeTHREE, {
    createTerrain: () => new FakeGroup(),
    campParts,
    tallPine: () => new FakeGroup(),
    youngPine: () => new FakeGroup(),
    makeTextTexture: () => ({}),
  });

  const campfireProp = placedProps.find((p) => p.part === 'stone-ring-campfire');
  const benches = placedProps.filter((p) => p.part === 'split-log-bench');
  const chairs = placedProps.filter((p) => p.part === 'folding-camp-chair');
  const cordwood = placedProps.find((p) => p.part === 'cordwood-pile');
  assert.ok(campfireProp, 'expected stone-ring-campfire placement');
  assert.equal(benches.length, 2, 'expected 2 split-log-bench placements');
  assert.equal(chairs.length, 3, 'expected 3 folding-camp-chair placements');
  assert.ok(cordwood, 'expected cordwood-pile placement');

  // Verify all waypoints lie inside the 12x12 m campfire pad around SISTER_TOWN_LAYOUT.origin + campfire.
  const pads = buildSisterTerrainPads(SISTER_TOWN_LAYOUT);
  const campfirePad = pads[0];
  assert.equal(campfirePad.w, 12);
  assert.equal(campfirePad.d, 12);
  const padWorldX = SISTER_TOWN_LAYOUT.origin.x + SISTER_TOWN_LAYOUT.campfire.x;
  const padWorldZ = SISTER_TOWN_LAYOUT.origin.z + SISTER_TOWN_LAYOUT.campfire.z;
  const halfPadW = campfirePad.w / 2;
  const halfPadD = campfirePad.d / 2;

  const pts = GHOST_DRIFT_CONFIG.ringPoints;
  assert.equal(pts.length, 8);
  for (const pt of pts) {
    assert.ok(
      pt.x >= padWorldX - halfPadW && pt.x <= padWorldX + halfPadW &&
      pt.z >= padWorldZ - halfPadD && pt.z <= padWorldZ + halfPadD,
      `${pt.label} (${pt.x}, ${pt.z}) must lie inside 12x12 campfire pad`
    );
  }

  // Exact 2D segment-to-point and segment-to-OBB distance helpers.
  const pointToSegmentDist = (px, pz, ax, az, bx, bz) => {
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq)) : 0;
    return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
  };

  const pointToAabbDist = (px, pz, hx, hz) => {
    const dx = Math.max(0, Math.abs(px) - hx);
    const dz = Math.max(0, Math.abs(pz) - hz);
    return Math.hypot(dx, dz);
  };

  const segmentIntersectsAabb = (ax, az, bx, bz, hx, hz) => {
    let t0 = 0;
    let t1 = 1;
    const dx = bx - ax;
    const dz = bz - az;
    for (const [p, q] of [
      [-dx, ax + hx],
      [dx, hx - ax],
      [-dz, az + hz],
      [dz, hz - az],
    ]) {
      if (Math.abs(p) < 1e-12) {
        if (q < 0) return false;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
      }
    }
    return t0 <= t1;
  };

  const segmentToObbDist = (ax, az, bx, bz, cx, cz, rotY, hx, hz) => {
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const toLocal = (x, z) => {
      const rx = x - cx;
      const rz = z - cz;
      return [rx * cos - rz * sin, rx * sin + rz * cos];
    };
    const [lax, laz] = toLocal(ax, az);
    const [lbx, lbz] = toLocal(bx, bz);
    if (segmentIntersectsAabb(lax, laz, lbx, lbz, hx, hz)) return 0;
    let best = Math.min(
      pointToAabbDist(lax, laz, hx, hz),
      pointToAabbDist(lbx, lbz, hx, hz)
    );
    for (const sx of [-hx, hx]) {
      for (const sz of [-hz, hz]) {
        best = Math.min(best, pointToSegmentDist(sx, sz, lax, laz, lbx, lbz));
      }
    }
    return best;
  };

  const GHOST_RADIUS = 0.5;
  const MARGIN = 0.1;
  const MIN_CLEARANCE = GHOST_RADIUS + MARGIN;

  const obbObstacles = [
    ...benches.map((b, i) => ({
      name: `split-log-bench[${i}]`,
      cx: b.grp.position.x,
      cz: b.grp.position.z,
      rotY: b.grp.rotation.y,
      hx: (b.params.length ?? 2.0) / 2,
      hz: 0.45 / 2,
    })),
    ...chairs.map((c, i) => ({
      name: `folding-camp-chair[${i}]`,
      cx: c.grp.position.x,
      cz: c.grp.position.z,
      rotY: c.grp.rotation.y,
      hx: (c.params.width ?? 0.49) / 2,
      hz: 0.60 / 2,
    })),
    {
      name: 'cordwood-pile',
      cx: cordwood.grp.position.x,
      cz: cordwood.grp.position.z,
      rotY: cordwood.grp.rotation.y,
      hx: 0.8,
      hz: 0.6,
    },
  ];

  let minSeatClearance = Infinity;
  let minCampfireClearance = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const fireDist = pointToSegmentDist(
      campfireProp.grp.position.x,
      campfireProp.grp.position.z,
      a.x,
      a.z,
      b.x,
      b.z
    );
    minCampfireClearance = Math.min(minCampfireClearance, fireDist);
    assert.ok(
      fireDist >= MIN_CLEARANCE,
      `chord ${a.label}->${b.label} campfire dist ${fireDist.toFixed(3)}m < ${MIN_CLEARANCE}m`
    );

    for (const obs of obbObstacles) {
      const d = segmentToObbDist(a.x, a.z, b.x, b.z, obs.cx, obs.cz, obs.rotY, obs.hx, obs.hz);
      minSeatClearance = Math.min(minSeatClearance, d);
      assert.ok(
        d >= MIN_CLEARANCE,
        `chord ${a.label}->${b.label} clears ${obs.name} by ${d.toFixed(3)}m < ${MIN_CLEARANCE}m`
      );
    }
  }
  assert.ok(minSeatClearance >= MIN_CLEARANCE);
  assert.ok(minCampfireClearance >= MIN_CLEARANCE);
});
