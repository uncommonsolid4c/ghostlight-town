/**
 * Ghostlight Town — NPC wandering + Walk clip tests (Slice 71)
 *
 * Headless node --test suite: no browser, no network.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOWN_LAYOUT, SEED_HOME_PADS, getPlotTargetPosition } from './avatar.mjs';
import {
  SEED_WANDER_CONFIG,
  GHOST_DRIFT_CONFIG,
  GHOST_SPOTS,
  getStagingNewsstandFrontPosition,
  buildStagingWanderFigures,
  buildStagingGhostDrift,
  buildGhostSpotWaypoints,
  retargetGhostDrift,
  updateStagingWander,
} from './npc-wander.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const WALK_CLIP_SHA256 = '41a931b763a88061e49c2eac86cbd19d3f290ab509768496dde755939dbbf03a';

// All 22 Mixamo bone names built by kit-medieval/villager.mjs and tradesman.mjs
// (checked against clips.mjs required bones Hips, Spine2, LeftForeArm, RightUpLeg).
const MIXAMO_HUMANOID_BONES = new Set([
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'RightShoulder',
  'RightArm',
  'RightForeArm',
  'RightHand',
  'LeftUpLeg',
  'LeftLeg',
  'LeftFoot',
  'LeftToeBase',
  'RightUpLeg',
  'RightLeg',
  'RightFoot',
  'RightToeBase',
]);

function makeFakeGroup(x = 0, y = 0, z = 0, rotY = 0) {
  return {
    visible: true,
    position: {
      x,
      y,
      z,
      set(nx, ny, nz) {
        this.x = nx;
        this.y = ny;
        this.z = nz;
      },
    },
    rotation: { y: rotY },
  };
}

function makeFakeBandstandSpots() {
  return Array.from({ length: 10 }, (_, slot) => {
    const angle = (slot / 10) * Math.PI * 2;
    const x = +(Math.sin(angle) * 3.8).toFixed(4);
    const z = +(Math.cos(angle) * 3.8).toFixed(4);
    return {
      slot,
      x,
      y: 0.6,
      z,
      rotY: +Math.atan2(-x, -z).toFixed(4),
    };
  });
}

test('vendored anim-walk.json matches pinned sha256, schema, and villager/tradesman Mixamo bones', () => {
  const clipPath = path.join(__dirname, 'anim', 'anim-walk.json');
  const rawBytes = fs.readFileSync(clipPath);
  const sha256 = crypto.createHash('sha256').update(rawBytes).digest('hex');
  assert.equal(sha256, WALK_CLIP_SHA256, 'anim-walk.json sha256 must match vendored bytes');
  assert.ok(rawBytes.length <= 500 * 1024, 'anim-walk.json must stay under 500 KB');

  const data = JSON.parse(rawBytes.toString('utf8'));
  assert.ok(data && typeof data === 'object', 'clip JSON must parse to an object');
  assert.ok(Array.isArray(data.times) && data.times.length >= 2, 'times must be an array of length >= 2');
  assert.ok(
    Array.isArray(data.hips) && data.hips.length === data.times.length * 3,
    'hips length must equal times.length * 3'
  );
  assert.ok(
    data.tracks && typeof data.tracks === 'object' && !Array.isArray(data.tracks),
    'tracks must be a plain object'
  );
  const trackKeys = Object.keys(data.tracks);
  assert.ok(trackKeys.length > 0, 'tracks must be non-empty');

  const villagerSrc = fs.readFileSync(path.join(__dirname, 'kit-medieval', 'villager.mjs'), 'utf8');
  const tradesmanSrc = fs.readFileSync(path.join(__dirname, 'kit-medieval', 'tradesman.mjs'), 'utf8');
  for (const bone of trackKeys) {
    assert.ok(MIXAMO_HUMANOID_BONES.has(bone), `unexpected track bone "${bone}"`);
    assert.ok(villagerSrc.includes(bone), `villager.mjs must contain bone "${bone}"`);
    assert.ok(tradesmanSrc.includes(bone), `tradesman.mjs must contain bone "${bone}"`);
  }
});

test('SEED_WANDER_CONFIG pins live wander handles, slots, speeds, and linger durations', () => {
  assert.deepEqual(SEED_WANDER_CONFIG, [
    { handle: 'wick', bandstandSlot: 1, speed: 0.5, lingers: { home: 10, bandstand: 14, newsstand: 12 } },
    { handle: 'maren', bandstandSlot: 2, speed: 0.45, lingers: { home: 12, bandstand: 16, newsstand: 10 } },
    { handle: 'tomas', bandstandSlot: 3, speed: 0.6, lingers: { home: 9, bandstand: 12, newsstand: 15 } },
  ]);
});

test('buildStagingWanderFigures builds 3 figures with terrain-aware home, bandstand, and newsstand waypoints', () => {
  const groundAt = (x, z) => +(0.25 + x * 0.01 - z * 0.005).toFixed(4);
  const bandstandGroundY = groundAt(0, 0);
  const bandstandSpots = makeFakeBandstandSpots();
  const newsstandFront = getStagingNewsstandFrontPosition(TOWN_LAYOUT);

  const dx = TOWN_LAYOUT.bandstand.x - TOWN_LAYOUT.newsstand.x;
  const dz = TOWN_LAYOUT.bandstand.z - TOWN_LAYOUT.newsstand.z;
  const dist = Math.hypot(dx, dz) || 1;
  assert.equal(newsstandFront.x, +(TOWN_LAYOUT.newsstand.x + (dx / dist) * 2.0).toFixed(4));
  assert.equal(newsstandFront.z, +(TOWN_LAYOUT.newsstand.z + (dz / dist) * 2.0).toFixed(4));

  const standIns = new Map([
    ['wick', { group: makeFakeGroup(4.16, 0, 4.99), home: { x: 4.16, z: 4.99 }, anim: null }],
    ['maren', { group: makeFakeGroup(-3.53, 0, 5.46), home: { x: -3.53, z: 5.46 }, anim: null }],
    ['tomas', { group: makeFakeGroup(0.76, 0, -6.46), home: { x: 0.76, z: -6.46 }, anim: null }],
  ]);

  const figures = buildStagingWanderFigures({
    standIns,
    plots: TOWN_LAYOUT.plots,
    bandstandSpots,
    bandstandGroundY,
    newsstandFront,
    groundAt,
    getPlotTargetPosition,
    homePads: SEED_HOME_PADS,
  });

  assert.equal(figures.length, 3);
  for (let i = 0; i < SEED_WANDER_CONFIG.length; i += 1) {
    const cfg = SEED_WANDER_CONFIG[i];
    const fig = figures[i];
    assert.equal(fig.handle, cfg.handle);
    assert.equal(fig.speed, cfg.speed);
    assert.equal(fig.targetIndex, 1);
    assert.equal(fig.state, 'walking');
    assert.equal(fig.lingerRemaining, 0);
    assert.equal(fig.yielded, false);
    assert.deepEqual(
      fig.waypoints.map((w) => w.label),
      ['home', 'bandstand', 'newsstand']
    );

    const plotLayout = TOWN_LAYOUT.plots.find((pl) => pl.plotNumber === SEED_HOME_PADS[cfg.handle]);
    const expectedHome = getPlotTargetPosition(plotLayout, 0);
    assert.deepEqual(fig.waypoints[0], {
      x: expectedHome.x,
      y: groundAt(expectedHome.x, expectedHome.z),
      z: expectedHome.z,
      rotY: expectedHome.rotY,
      linger: cfg.lingers.home,
      label: 'home',
    });

    const spot = bandstandSpots[cfg.bandstandSlot];
    assert.deepEqual(fig.waypoints[1], {
      x: spot.x,
      y: bandstandGroundY + spot.y,
      z: spot.z,
      rotY: spot.rotY,
      linger: cfg.lingers.bandstand,
      label: 'bandstand',
    });

    assert.deepEqual(fig.waypoints[2], {
      x: newsstandFront.x,
      y: groundAt(newsstandFront.x, newsstandFront.z),
      z: newsstandFront.z,
      linger: cfg.lingers.newsstand,
      label: 'newsstand',
    });
    assert.equal('rotY' in fig.waypoints[2], false);
  }
});

test('updateStagingWander steps toward target, switches Walk/Idle clips, lingers, advances, and tolerates null anim', () => {
  const locoCalls = [];
  const group = makeFakeGroup(0, 0, 0, 0);
  const figure = {
    handle: 'wick',
    standIn: { anim: { locomotion: (speed) => locoCalls.push(speed) } },
    group,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: 2, rotY: Math.PI, linger: 14, label: 'bandstand' },
      { x: 2, y: 0, z: 2, linger: 12, label: 'newsstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  // Step 1: 1.0 s -> moves 0.5 m toward (0, 0, 2) and calls locomotion(0.5)
  updateStagingWander([figure], 1.0, new Map());
  assert.ok(Math.abs(group.position.z - 0.5) < 1e-6);
  assert.equal(group.position.x, 0);
  assert.ok(Math.abs(group.rotation.y) < 1e-6); // heading toward +z is atan2(0, 1.5) = 0
  assert.deepEqual(locoCalls, [0.5]);

  // Step 2: 3.0 s -> remaining distance 1.5 <= maxStep 1.5, snaps to target, enters lingering, calls locomotion(0)
  updateStagingWander([figure], 3.0, new Map());
  assert.equal(group.position.z, 2);
  assert.equal(figure.state, 'lingering');
  assert.equal(figure.lingerRemaining, 14);
  assert.deepEqual(locoCalls, [0.5, 0]);

  // Step 3: linger counts down without moving or calling locomotion
  updateStagingWander([figure], 5.0, new Map());
  assert.equal(figure.state, 'lingering');
  assert.equal(figure.lingerRemaining, 9);
  assert.equal(locoCalls.length, 2);

  // Step 4: linger expires -> advances targetIndex to 2 and returns to walking
  updateStagingWander([figure], 9.0, new Map());
  assert.equal(figure.state, 'walking');
  assert.equal(figure.targetIndex, 2);
  assert.equal(figure.lingerRemaining, 0);

  // Null anim figure walks without throwing
  const nullAnimGroup = makeFakeGroup(0, 0, 0, 0);
  const nullAnimFigure = {
    handle: 'maren',
    standIn: { anim: null },
    group: nullAnimGroup,
    speed: 0.45,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 12, label: 'home' },
      { x: 3, y: 0, z: 0, rotY: 0, linger: 16, label: 'bandstand' },
      { x: 3, y: 0, z: 3, linger: 10, label: 'newsstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };
  updateStagingWander([nullAnimFigure], 1.0, new Map());
  assert.ok(Math.abs(nullAnimGroup.position.x - 0.45) < 1e-6);
  assert.ok(nullAnimGroup.rotation.y > 0);
});

test('updateStagingWander yields to live presence, restores at waypoints[0], and ignores dt <= 0', () => {
  const locoCalls = [];
  const group = makeFakeGroup(5, 0.2, 5, 1.0);
  const figure = {
    handle: 'tomas',
    standIn: { anim: { locomotion: (speed) => locoCalls.push(speed) } },
    group,
    speed: 0.6,
    waypoints: [
      { x: -1, y: 0.3, z: -2, rotY: 0.75, linger: 9, label: 'home' },
      { x: 4, y: 0.6, z: 4, rotY: 0, linger: 12, label: 'bandstand' },
      { x: 5, y: 0.1, z: 12, linger: 15, label: 'newsstand' },
    ],
    targetIndex: 2,
    state: 'lingering',
    lingerRemaining: 4,
    yielded: false,
  };

  // dt <= 0 or non-finite is a no-op
  updateStagingWander([figure], 0, new Map([['tomas', {}]]));
  updateStagingWander([figure], -1, new Map([['tomas', {}]]));
  updateStagingWander([figure], Number.NaN, new Map([['tomas', {}]]));
  assert.equal(group.visible, true);
  assert.equal(figure.yielded, false);
  assert.equal(locoCalls.length, 0);

  // Live presence present -> hide, yielded=true, no movement, no locomotion call
  const liveAvatars = new Map([['tomas', {}]]);
  updateStagingWander([figure], 0.5, liveAvatars);
  assert.equal(group.visible, false);
  assert.equal(figure.yielded, true);
  assert.equal(group.position.x, 5);
  assert.equal(group.position.z, 5);
  assert.equal(locoCalls.length, 0);

  // Live presence cleared -> restore visible at waypoints[0], targetIndex=1, walking
  liveAvatars.delete('tomas');
  updateStagingWander([figure], 0.5, liveAvatars);
  assert.equal(group.visible, true);
  assert.equal(figure.yielded, false);
  assert.equal(group.position.x, -1);
  assert.equal(group.position.y, 0.3);
  assert.equal(group.position.z, -2);
  assert.equal(group.rotation.y, 0.75);
  assert.equal(figure.targetIndex, 1);
  assert.equal(figure.state, 'walking');
  assert.equal(figure.lingerRemaining, 0);
});

test('npc-wander.mjs contains no fetch(, no polyfork.dev, no Math.random, and no banned term', () => {
  const src = fs.readFileSync(path.join(__dirname, 'npc-wander.mjs'), 'utf8');
  assert.equal(src.includes('fetch('), false, 'npc-wander.mjs must not contain fetch(');
  assert.equal(src.includes('polyfork.dev'), false, 'npc-wander.mjs must not contain polyfork.dev');
  assert.equal(src.includes('Math.random'), false, 'npc-wander.mjs must not contain Math.random');
  assert.equal(new RegExp('camp' + 'fire', 'i').test(src), false, 'npc-wander.mjs must not contain banned term');
});

test('staging.js wires attachNpcAnimation, updateStagingWander, and removes stand-in yield from applyStagingPresence', () => {
  const src = fs.readFileSync(path.join(__dirname, 'staging.js'), 'utf8');
  const mapIdx = src.indexOf('const npcStandIns = new Map([');
  const attachIdx = src.indexOf('attachNpcAnimation(THREE, standIn.group');
  const buildIdx = src.indexOf('buildStagingWanderFigures({');
  const loopIdx = src.indexOf('(function loop() {');
  const wanderUpdateIdx = src.indexOf('updateStagingWander(wanderFigures, dt, liveStore.avatars);');

  assert.ok(mapIdx !== -1, 'staging.js must define npcStandIns');
  assert.ok(attachIdx > mapIdx, 'attachNpcAnimation must be called after npcStandIns is built');
  assert.ok(buildIdx > attachIdx, 'buildStagingWanderFigures must be called after attachNpcAnimation');
  assert.ok(loopIdx !== -1, 'staging.js must define the render loop');
  assert.ok(wanderUpdateIdx > loopIdx, 'updateStagingWander must be called inside the render loop');

  const presenceStart = src.indexOf('function applyStagingPresence(');
  const presenceEnd = src.indexOf('function applyStagingState(');
  assert.ok(presenceStart !== -1 && presenceEnd > presenceStart);
  const presenceBody = src.slice(presenceStart, presenceEnd);
  assert.equal(presenceBody.includes('standIn.group.visible'), false, 'applyStagingPresence must not touch standIn.group.visible');
  assert.equal(presenceBody.includes('standIn.group.position'), false, 'applyStagingPresence must not touch standIn.group.position');

  const ghostDriftCalls = src.match(/buildStagingGhostDrift\(/g) || [];
  assert.equal(ghostDriftCalls.length, 1, 'staging.js must have exactly ONE buildStagingGhostDrift( call site');
  const ghostBuildIdx = src.indexOf('buildStagingGhostDrift(');
  const ghostPosStmt = 'ghost.position.set(ghostDrift.waypoints[0].x, ghostDrift.waypoints[0].y, ghostDrift.waypoints[0].z)';
  const ghostPosIdx = src.indexOf(ghostPosStmt);
  assert.ok(ghostPosIdx !== -1, 'staging.js must position ghost at ghostDrift.waypoints[0]');
  assert.ok(ghostPosIdx > ghostBuildIdx, 'ghost.position.set must appear after buildStagingGhostDrift');
  assert.ok(ghostPosIdx < loopIdx, 'ghost.position.set must appear before the render loop');
});

test('GHOST_DRIFT_CONFIG pins live Milo ghost drift speed, lingers, and camp ring points', () => {
  assert.deepEqual(GHOST_DRIFT_CONFIG, {
    handle: 'milo',
    speed: 0.35,
    lingers: { ring0: 25, ring1: 8, ring2: 10, ring3: 8, ring4: 8, ring5: 10, ring6: 8, ring7: 8 },
    ringPoints: [
      { x: 141.0, z: 0, label: 'ring0' },
      { x: 139.54, z: 3.54, label: 'ring1' },
      { x: 136, z: 5.0, label: 'ring2' },
      { x: 132.46, z: 3.54, label: 'ring3' },
      { x: 131.0, z: 0, label: 'ring4' },
      { x: 132.46, z: -3.54, label: 'ring5' },
      { x: 136, z: -5.0, label: 'ring6' },
      { x: 139.54, z: -3.54, label: 'ring7' },
    ],
  });
});

test('buildStagingGhostDrift derives waypoint y from groundAt(x, z), omits rotY/standIn, and returns null when inputs are missing', () => {
  const groundAt = (x, z) => +(1.0 + (x - 136) * 0.05 + z * 0.02).toFixed(4);
  const ghost = makeFakeGroup(141.0, groundAt(141.0, 0), 0);

  const fig = buildStagingGhostDrift({ ghost, groundAt });
  assert.ok(fig);
  assert.equal(fig.handle, 'milo');
  assert.equal(fig.group, ghost);
  assert.equal(fig.speed, 0.35);
  assert.equal(fig.targetIndex, 1);
  assert.equal(fig.state, 'walking');
  assert.equal(fig.lingerRemaining, 0);
  assert.equal(fig.yielded, false);
  assert.equal('standIn' in fig, false);

  assert.deepEqual(fig.waypoints, [
    { x: 141.0, y: groundAt(141.0, 0), z: 0, linger: 25, label: 'ring0' },
    { x: 139.54, y: groundAt(139.54, 3.54), z: 3.54, linger: 8, label: 'ring1' },
    { x: 136, y: groundAt(136, 5.0), z: 5.0, linger: 10, label: 'ring2' },
    { x: 132.46, y: groundAt(132.46, 3.54), z: 3.54, linger: 8, label: 'ring3' },
    { x: 131.0, y: groundAt(131.0, 0), z: 0, linger: 8, label: 'ring4' },
    { x: 132.46, y: groundAt(132.46, -3.54), z: -3.54, linger: 10, label: 'ring5' },
    { x: 136, y: groundAt(136, -5.0), z: -5.0, linger: 8, label: 'ring6' },
    { x: 139.54, y: groundAt(139.54, -3.54), z: -3.54, linger: 8, label: 'ring7' },
  ]);
  for (const wp of fig.waypoints) {
    assert.equal('rotY' in wp, false, `waypoint ${wp.label} must not define rotY`);
  }

  assert.equal(buildStagingGhostDrift(), null);
  assert.equal(buildStagingGhostDrift({ ghost: null, groundAt }), null);
  assert.equal(buildStagingGhostDrift({ ghost, groundAt: null }), null);
  assert.equal(buildStagingGhostDrift({ ghost }), null);
});

test('updateStagingWander steps ghost drift through a full cycle without standIn and ignores dt <= 0', () => {
  const groundAt = () => 1.25;
  const ring0 = GHOST_DRIFT_CONFIG.ringPoints[0];
  const ring1 = GHOST_DRIFT_CONFIG.ringPoints[1];
  const ghost = makeFakeGroup(ring0.x, groundAt(ring0.x, ring0.z), ring0.z, 0);
  const fig = buildStagingGhostDrift({ ghost, groundAt });

  // dt <= 0 or non-finite is a no-op
  updateStagingWander([fig], 0, new Map());
  updateStagingWander([fig], -0.5, new Map());
  updateStagingWander([fig], Number.NaN, new Map());
  assert.equal(ghost.position.x, ring0.x);
  assert.equal(ghost.position.z, ring0.z);
  assert.equal(fig.targetIndex, 1);

  // Step 1.0 s toward ring1 (139.54, 3.54) at speed 0.35
  const startDx = ring1.x - ring0.x;
  const startDz = ring1.z - ring0.z;
  const startDist = Math.hypot(startDx, startDz);
  updateStagingWander([fig], 1.0, new Map());
  const moved = Math.hypot(ghost.position.x - ring0.x, ghost.position.z - ring0.z);
  assert.ok(Math.abs(moved - 0.35) < 1e-6);
  assert.equal(ghost.position.y, 1.25);
  const expectedHeading = Math.atan2(startDx, startDz);
  assert.ok(Math.abs(ghost.rotation.y - expectedHeading) < 1e-6);
  assert.equal(fig.state, 'walking');

  // Arrive at ring1, linger 8s, then advance through ring2..ring7 -> ring0 -> ring1
  const remainingToRing1 = startDist - 0.35;
  updateStagingWander([fig], remainingToRing1 / 0.35 + 0.01, new Map());
  assert.equal(fig.state, 'lingering');
  assert.equal(fig.lingerRemaining, 8);
  assert.equal(ghost.position.x, ring1.x);
  assert.equal(ghost.position.z, ring1.z);

  updateStagingWander([fig], 8.0, new Map());
  assert.equal(fig.state, 'walking');
  assert.equal(fig.targetIndex, 2);

  // Advance through ring2..ring7 and back to ring0 (linger 25)
  for (const [expectedIdx, expectedLinger] of [[2, 10], [3, 8], [4, 8], [5, 10], [6, 8], [7, 8], [0, 25]]) {
    assert.equal(fig.targetIndex, expectedIdx);
    const wp = fig.waypoints[expectedIdx];
    const d = Math.hypot(wp.x - ghost.position.x, wp.y - ghost.position.y, wp.z - ghost.position.z);
    updateStagingWander([fig], d / 0.35 + 0.01, new Map());
    assert.equal(fig.state, 'lingering');
    assert.equal(fig.lingerRemaining, expectedLinger);
    assert.equal(ghost.position.x, wp.x);
    assert.equal(ghost.position.z, wp.z);
    updateStagingWander([fig], expectedLinger, new Map());
    assert.equal(fig.state, 'walking');
  }
  assert.equal(fig.targetIndex, 1);
});

test('updateStagingWander yields ghost drift when milo is in liveAvatars and restores at ring0', () => {
  const groundAt = (x, z) => (x === 141.0 && z === 0 ? 1.4 : 1.0);
  const ghost = makeFakeGroup(136, 1.0, 2.0, 0.5);
  const fig = buildStagingGhostDrift({ ghost, groundAt });
  fig.targetIndex = 2;
  fig.state = 'lingering';
  fig.lingerRemaining = 4;

  const liveAvatars = new Map([['milo', {}]]);
  updateStagingWander([fig], 0.5, liveAvatars);
  assert.equal(ghost.visible, false);
  assert.equal(fig.yielded, true);
  assert.equal(ghost.position.x, 136);
  assert.equal(ghost.position.z, 2.0);

  liveAvatars.delete('milo');
  updateStagingWander([fig], 0.5, liveAvatars);
  assert.equal(ghost.visible, true);
  assert.equal(fig.yielded, false);
  assert.equal(ghost.position.x, 141.0);
  assert.equal(ghost.position.y, 1.4);
  assert.equal(ghost.position.z, 0);
  assert.equal(fig.targetIndex, 1);
  assert.equal(fig.state, 'walking');
  assert.equal(fig.lingerRemaining, 0);
});

test('staging.js wires buildStagingGhostDrift into wanderFigures after sisterTown while keeping ghost creation unchanged', () => {
  const src = fs.readFileSync(path.join(__dirname, 'staging.js'), 'utf8');
  const importIdx = src.indexOf('buildStagingGhostDrift,');
  const ghostCreateIdx = src.indexOf('const ghost = createConceptMiloGhost(THREE, {');
  const ghostAddIdx = src.indexOf('bandstandBuilt.group.add(ghost);');
  const buildWanderIdx = src.indexOf('const wanderFigures = buildStagingWanderFigures({');
  const sisterTownIdx = src.indexOf('sisterTown = buildSisterTown(');
  const reparentRemoveIdx = src.indexOf('bandstandBuilt.group.remove(ghost);');
  const reparentAddIdx = src.indexOf('scene.add(ghost);');
  const buildGhostIdx = src.indexOf('const ghostDrift = buildStagingGhostDrift({ ghost, groundAt: sisterTown.groundAt });');
  const pushGhostIdx = src.indexOf('wanderFigures.push(ghostDrift);');

  assert.ok(importIdx !== -1, 'staging.js must import buildStagingGhostDrift');
  assert.ok(ghostCreateIdx !== -1, 'staging.js must keep createConceptMiloGhost call');
  assert.ok(ghostAddIdx > ghostCreateIdx, 'staging.js must keep bandstandBuilt.group.add(ghost)');
  assert.ok(buildWanderIdx !== -1, 'staging.js must build wanderFigures');
  assert.ok(sisterTownIdx > buildWanderIdx, 'sisterTown must be built after wanderFigures');
  assert.ok(reparentRemoveIdx > sisterTownIdx, 'ghost must be removed from bandstandBuilt.group after sisterTown');
  assert.ok(reparentAddIdx > reparentRemoveIdx, 'ghost must be added to scene after removal');
  assert.ok(buildGhostIdx > reparentAddIdx, 'buildStagingGhostDrift must be called with sisterTown.groundAt after re-parenting');
  assert.ok(pushGhostIdx > buildGhostIdx, 'ghostDrift must be pushed into wanderFigures');
});

test('buildStagingWanderFigures skips stand-ins without a group and accepts a plain-object standIns map', () => {
  const groundAt = (x, z) => +(0.25 + x * 0.01 - z * 0.005).toFixed(4);
  const bandstandGroundY = groundAt(0, 0);
  const bandstandSpots = makeFakeBandstandSpots();
  const newsstandFront = getStagingNewsstandFrontPosition(TOWN_LAYOUT);

  const plainFigures = buildStagingWanderFigures({
    standIns: {
      wick: { group: makeFakeGroup(4.16, 0, 4.99), home: { x: 4.16, z: 4.99 }, anim: null },
    },
    plots: TOWN_LAYOUT.plots,
    bandstandSpots,
    bandstandGroundY,
    newsstandFront,
    groundAt,
    getPlotTargetPosition,
    homePads: SEED_HOME_PADS,
  });
  assert.equal(plainFigures.length, 1);
  assert.equal(plainFigures[0].handle, 'wick');

  const twoFigures = buildStagingWanderFigures({
    standIns: new Map([
      ['wick', { group: makeFakeGroup(4.16, 0, 4.99), home: { x: 4.16, z: 4.99 }, anim: null }],
      ['tomas', { group: makeFakeGroup(0.76, 0, -6.46), home: { x: 0.76, z: -6.46 }, anim: null }],
    ]),
    plots: TOWN_LAYOUT.plots,
    bandstandSpots,
    bandstandGroundY,
    newsstandFront,
    groundAt,
    getPlotTargetPosition,
    homePads: SEED_HOME_PADS,
  });
  assert.equal(twoFigures.length, 2);
  assert.deepEqual(twoFigures.map((f) => f.handle), ['wick', 'tomas']);

  const noGroupFigures = buildStagingWanderFigures({
    standIns: new Map([['wick', { anim: null }]]),
    plots: TOWN_LAYOUT.plots,
    bandstandSpots,
    bandstandGroundY,
    newsstandFront,
    groundAt,
    getPlotTargetPosition,
    homePads: SEED_HOME_PADS,
  });
  assert.equal(noGroupFigures.length, 0);

  const nullFigures = buildStagingWanderFigures({
    standIns: null,
    plots: TOWN_LAYOUT.plots,
    bandstandSpots,
    bandstandGroundY,
    newsstandFront,
    groundAt,
    getPlotTargetPosition,
    homePads: SEED_HOME_PADS,
  });
  assert.equal(nullFigures.length, 0);
});

test('getStagingNewsstandFrontPosition edge cases', () => {
  const coincident = getStagingNewsstandFrontPosition({
    newsstand: { x: 1, z: 2 },
    bandstand: { x: 1, z: 2 },
  });
  assert.deepEqual(coincident, { x: 1, y: 0, z: 2 });

  const odd = getStagingNewsstandFrontPosition({
    newsstand: { x: 0.123456, z: -0.987654 },
    bandstand: { x: 3.333333, z: 4.444444 },
  });
  assert.equal(odd.y, 0);
  assert.equal(odd.x, +odd.x.toFixed(4));
  assert.equal(odd.z, +odd.z.toFixed(4));
  assert.deepEqual(odd, { x: 1.1409, y: 0, z: 0.7342 });
});

test('Turn smoothing: small dt rotates partway, dt = 0.25 snaps fully, no rotation when already above the target in xz', () => {
  const group = makeFakeGroup(0, 0, 0, 0);
  const figure = {
    handle: 'wick',
    standIn: { anim: null },
    group,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 2, y: 0, z: 0, rotY: Math.PI / 2, linger: 14, label: 'bandstand' },
      { x: 2, y: 0, z: 2, linger: 12, label: 'newsstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  updateStagingWander([figure], 0.1, new Map());
  assert.ok(Math.abs(group.rotation.y - (Math.PI / 2) * (1 - Math.exp(-1))) < 1e-9);
  assert.ok(Math.abs(group.position.x - 0.05) < 1e-9);

  updateStagingWander([figure], 0.25, new Map());
  assert.ok(Math.abs(group.rotation.y - Math.PI / 2) < 1e-9);

  const hoverGroup = makeFakeGroup(0, 5, 0, 1.25);
  const hoverFigure = {
    handle: 'wick',
    standIn: { anim: null },
    group: hoverGroup,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 12, label: 'home' },
      { x: 0, y: 0, z: 0, rotY: 0, linger: 16, label: 'bandstand' },
      { x: 3, y: 0, z: 3, linger: 10, label: 'newsstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  updateStagingWander([hoverFigure], 1.0, new Map());
  assert.equal(hoverGroup.rotation.y, 1.25);
  assert.ok(Math.abs(hoverGroup.position.y - 4.5) < 1e-9);
});

test('Full loop wrap-around: newsstand linger expiry -> home -> bandstand', () => {
  const locoCalls = [];
  const group = makeFakeGroup(2, 0, 2, 0);
  const figure = {
    handle: 'wick',
    standIn: { anim: { locomotion: (speed) => locoCalls.push(speed) } },
    group,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: 2, rotY: Math.PI, linger: 14, label: 'bandstand' },
      { x: 2, y: 0, z: 2, linger: 12, label: 'newsstand' },
    ],
    targetIndex: 2,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  updateStagingWander([figure], 0.1, new Map());
  assert.equal(figure.state, 'lingering');
  assert.equal(figure.lingerRemaining, 12);
  assert.deepEqual(locoCalls, [0]);

  updateStagingWander([figure], 12, new Map());
  assert.equal(figure.targetIndex, 0);
  assert.equal(figure.state, 'walking');

  updateStagingWander([figure], Math.hypot(2, 2) / 0.5 + 0.01, new Map());
  assert.equal(figure.state, 'lingering');
  assert.equal(figure.lingerRemaining, 10);
  assert.equal(group.position.x, 0);
  assert.equal(group.position.z, 0);

  updateStagingWander([figure], 10, new Map());
  assert.equal(figure.targetIndex, 1);
  assert.equal(figure.state, 'walking');
  assert.equal(figure.lingerRemaining, 0);
});

test('updateStagingWander guards: non-array figures, missing liveAvatars, .has-less liveAvatars, standIn without anim', () => {
  assert.doesNotThrow(() => updateStagingWander(null, 1.0, new Map()));
  assert.doesNotThrow(() => updateStagingWander(undefined, 1.0, new Map()));
  assert.doesNotThrow(() => updateStagingWander('not-an-array', 1.0, new Map()));

  const group = makeFakeGroup(0, 0, 0, 0);
  const figure = {
    handle: 'tomas',
    standIn: {},
    group,
    speed: 0.6,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 9, label: 'home' },
      { x: 3, y: 0, z: 0, rotY: 0, linger: 12, label: 'bandstand' },
      { x: 3, y: 0, z: 3, linger: 15, label: 'newsstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  updateStagingWander([figure], 1.0, undefined);
  assert.ok(Math.abs(group.position.x - 0.6) < 1e-9);

  updateStagingWander([figure], 1.0, {});
  assert.ok(Math.abs(group.position.x - 1.2) < 1e-9);

  updateStagingWander([figure], Math.hypot(3 - 1.2, 0) / 0.6 + 0.01, new Map());
  assert.equal(figure.state, 'lingering');
  assert.equal(figure.lingerRemaining, 12);
});

test('Ghost yield restore keeps rotation when the home waypoint has no rotY', () => {
  const groundAt = () => 0.6;
  const ghost = makeFakeGroup(136, 0.6, 2.0, 0.5);
  const fig = buildStagingGhostDrift({ ghost, groundAt });
  fig.targetIndex = 2;
  fig.state = 'lingering';
  fig.lingerRemaining = 4;

  const liveAvatars = new Map([['milo', {}]]);
  updateStagingWander([fig], 0.5, liveAvatars);
  assert.equal(ghost.visible, false);
  assert.equal(fig.yielded, true);

  liveAvatars.delete('milo');
  updateStagingWander([fig], 0.5, liveAvatars);
  assert.equal(ghost.visible, true);
  assert.equal(ghost.rotation.y, 0.5);
  assert.equal(ghost.position.x, 141.0);
  assert.equal(ghost.position.y, 0.6);
  assert.equal(ghost.position.z, 0);
  assert.equal(fig.targetIndex, 1);
  assert.equal(fig.state, 'walking');
  assert.equal(fig.lingerRemaining, 0);
});

test('Turn smoothing wraps across the +/-PI seam: small dt rotates the short way, dt = 0.25 snaps to the equivalent heading', () => {
  const group = makeFakeGroup(0, 0, 0, 3.0);
  const fig = {
    handle: 'wick',
    standIn: { anim: null },
    group,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: -0.14112, y: 0, z: -0.98999, rotY: 0, linger: 14, label: 'bandstand' },
      { x: 2, y: 0, z: 2, linger: 12, label: 'newsstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  const heading = Math.atan2(-0.14112, -0.98999);
  const diff = (((heading - 3.0 + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  assert.ok(diff > 0, 'short-way diff across +PI seam must be positive');

  updateStagingWander([fig], 0.1, new Map());
  const expectedStep1 = 3.0 + diff * (1 - Math.exp(-1));
  assert.ok(group.rotation.y > 3.0 && group.rotation.y < 3.0 + diff, 'rotation must move the short way (increasing through PI)');
  assert.ok(Math.abs(group.rotation.y - expectedStep1) < 1e-9);

  updateStagingWander([fig], 0.25, new Map());
  const wrappedDelta = (((group.rotation.y - heading + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  assert.ok(Math.abs(wrappedDelta) < 1e-9);
  assert.ok(Math.abs(group.rotation.y - (3.0 + diff)) < 1e-9);
});

test('Vertical movement: ascent toward a higher waypoint, pure-vertical arrival snaps without rotating', () => {
  const group = makeFakeGroup(0, 0, 0, 1.25);
  const fig = {
    handle: 'wick',
    standIn: { anim: null },
    group,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 2, z: 0, rotY: 0, linger: 14, label: 'bandstand' },
      { x: 2, y: 0, z: 2, linger: 12, label: 'newsstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  updateStagingWander([fig], 1.0, new Map());
  assert.ok(Math.abs(group.position.y - 0.5) < 1e-9);
  assert.equal(group.rotation.y, 1.25);

  updateStagingWander([fig], 3.0, new Map());
  assert.equal(fig.state, 'lingering');
  assert.equal(fig.lingerRemaining, 14);
  assert.equal(group.position.y, 2);
  assert.equal(group.rotation.y, 1.25);
});

test('Mixed yield: one figure yields while another walks in the same call, then they swap', () => {
  const locoCalls = [];
  const wickGroup = makeFakeGroup(0, 0, 0, 0);
  const marenGroup = makeFakeGroup(0, 0, 0, 0);
  const wick = {
    handle: 'wick',
    standIn: { anim: { locomotion: (speed) => locoCalls.push(['wick', speed]) } },
    group: wickGroup,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: 2, rotY: 0, linger: 14, label: 'bandstand' },
      { x: 2, y: 0, z: 2, linger: 12, label: 'newsstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };
  const maren = {
    handle: 'maren',
    standIn: { anim: { locomotion: (speed) => locoCalls.push(['maren', speed]) } },
    group: marenGroup,
    speed: 0.45,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 12, label: 'home' },
      { x: 0, y: 0, z: 2, rotY: 0, linger: 16, label: 'bandstand' },
      { x: 2, y: 0, z: 2, linger: 10, label: 'newsstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  updateStagingWander([wick, maren], 1.0, new Map([['wick', {}]]));
  assert.equal(wickGroup.visible, false);
  assert.equal(wick.yielded, true);
  assert.equal(wickGroup.position.x, 0);
  assert.equal(wickGroup.position.y, 0);
  assert.equal(wickGroup.position.z, 0);
  assert.ok(Math.abs(marenGroup.position.z - 0.45) < 1e-9);
  assert.deepEqual(locoCalls, [['maren', 0.45]]);

  updateStagingWander([wick, maren], 1.0, new Map([['maren', {}]]));
  assert.equal(wickGroup.visible, true);
  assert.equal(wick.yielded, false);
  assert.equal(wickGroup.position.x, 0);
  assert.equal(wickGroup.position.y, 0);
  assert.equal(wickGroup.position.z, 0);
  assert.equal(marenGroup.visible, false);
  assert.equal(maren.yielded, true);
});

test('Linger expiry boundary: exact dt advances, overshoot advances without moving in the same call', () => {
  const locoCalls = [];
  const group = makeFakeGroup(0, 0, 2, 0);
  const fig = {
    handle: 'wick',
    standIn: { anim: { locomotion: (speed) => locoCalls.push(speed) } },
    group,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: 2, rotY: Math.PI, linger: 14, label: 'bandstand' },
      { x: 2, y: 0, z: 2, linger: 12, label: 'newsstand' },
    ],
    targetIndex: 1,
    state: 'lingering',
    lingerRemaining: 2,
    yielded: false,
  };

  updateStagingWander([fig], 2.0, new Map());
  assert.equal(fig.state, 'walking');
  assert.equal(fig.targetIndex, 2);
  assert.equal(group.position.x, 0);
  assert.equal(group.position.y, 0);
  assert.equal(group.position.z, 2);
  assert.equal(locoCalls.length, 0);

  fig.state = 'lingering';
  fig.lingerRemaining = 2;
  fig.targetIndex = 2;
  updateStagingWander([fig], 5.0, new Map());
  assert.equal(fig.state, 'walking');
  assert.equal(fig.targetIndex, 0);
  assert.equal(group.position.x, 0);
  assert.equal(group.position.y, 0);
  assert.equal(group.position.z, 2);
  assert.equal(locoCalls.length, 0);
});

test('buildStagingWanderFigures order follows SEED_WANDER_CONFIG and ignores unknown handles', () => {
  const groundAt = (x, z) => +(0.25 + x * 0.01 - z * 0.005).toFixed(4);
  const bandstandGroundY = groundAt(0, 0);
  const bandstandSpots = makeFakeBandstandSpots();
  const newsstandFront = getStagingNewsstandFrontPosition(TOWN_LAYOUT);
  const lampmothGroup = makeFakeGroup(9, 0, 9);

  const standIns = new Map([
    ['lampmoth', { group: lampmothGroup, home: { x: 9, z: 9 }, anim: null }],
    ['tomas', { group: makeFakeGroup(0.76, 0, -6.46), home: { x: 0.76, z: -6.46 }, anim: null }],
    ['wick', { group: makeFakeGroup(4.16, 0, 4.99), home: { x: 4.16, z: 4.99 }, anim: null }],
    ['maren', { group: makeFakeGroup(-3.53, 0, 5.46), home: { x: -3.53, z: 5.46 }, anim: null }],
  ]);

  const figures = buildStagingWanderFigures({
    standIns,
    plots: TOWN_LAYOUT.plots,
    bandstandSpots,
    bandstandGroundY,
    newsstandFront,
    groundAt,
    getPlotTargetPosition,
    homePads: SEED_HOME_PADS,
  });

  assert.deepEqual(
    figures.map((f) => f.handle),
    ['wick', 'maren', 'tomas']
  );
  assert.equal(lampmothGroup.position.x, 9);
});

test('getStagingNewsstandFrontPosition: bandstand behind newsstand and distance normalization', () => {
  assert.deepEqual(
    getStagingNewsstandFrontPosition({ newsstand: { x: 5, z: 5 }, bandstand: { x: 2, z: 1 } }),
    { x: 3.8, y: 0, z: 3.4 }
  );
  assert.deepEqual(
    getStagingNewsstandFrontPosition({ newsstand: { x: 0, z: 0 }, bandstand: { x: 100, z: 0 } }),
    { x: 2, y: 0, z: 0 }
  );
  assert.deepEqual(
    getStagingNewsstandFrontPosition({ newsstand: { x: 0, z: 0 }, bandstand: { x: 0.001, z: 0 } }),
    { x: 2, y: 0, z: 0 }
  );
});

test('Walk clip identity and timing: name Walk, cc0 true, 41 frames at ~30 fps', () => {
  const clipPath = path.join(__dirname, 'anim', 'anim-walk.json');
  const data = JSON.parse(fs.readFileSync(clipPath, 'utf8'));
  assert.equal(data.name, 'Walk');
  assert.equal(data.cc0, true);
  assert.equal(data.times.length, 41);
  assert.equal(data.times[0], 0);
  assert.equal(data.times[40], 1.3333);
  for (let i = 1; i < data.times.length; i++) {
    const step = data.times[i] - data.times[i - 1];
    assert.ok(step > 0, `time step ${i} must be strictly positive`);
    assert.ok(step >= 0.033 && step <= 0.0335, `time step ${i} (${step}) must be in [0.033, 0.0335]`);
  }
});

test('Walk clip track arrays are per-frame unit quaternions across all 22 Mixamo bones', () => {
  const clipPath = path.join(__dirname, 'anim', 'anim-walk.json');
  const data = JSON.parse(fs.readFileSync(clipPath, 'utf8'));
  const trackKeys = Object.keys(data.tracks);
  assert.equal(trackKeys.length, 22);
  assert.deepEqual(new Set(trackKeys), MIXAMO_HUMANOID_BONES);

  const expectedLen = data.times.length * 4;
  assert.equal(expectedLen, 164);
  for (const bone of trackKeys) {
    const arr = data.tracks[bone];
    assert.equal(arr.length, expectedLen, `${bone} track length must equal 164`);
    for (let i = 0; i < arr.length; i++) {
      assert.ok(Number.isFinite(arr[i]), `${bone}[${i}] must be finite`);
    }
    for (let i = 0; i < arr.length; i += 4) {
      const norm = Math.hypot(arr[i], arr[i + 1], arr[i + 2], arr[i + 3]);
      assert.ok(Math.abs(norm - 1) <= 1e-3, `${bone} frame ${i / 4} norm ${norm} must be within 1e-3 of 1`);
    }
  }
});

test('Walk clip hips is a per-frame vec3 with exact downward bob range', () => {
  const clipPath = path.join(__dirname, 'anim', 'anim-walk.json');
  const data = JSON.parse(fs.readFileSync(clipPath, 'utf8'));
  assert.equal(data.hips.length, 123);
  const xs = [];
  const ys = [];
  const zs = [];
  for (let i = 0; i < data.hips.length; i += 3) {
    const [x, y, z] = [data.hips[i], data.hips[i + 1], data.hips[i + 2]];
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z));
    xs.push(x);
    ys.push(y);
    zs.push(z);
  }
  assert.deepEqual([Math.min(...xs), Math.max(...xs)], [-0.0327, 0.0407]);
  assert.deepEqual([Math.min(...ys), Math.max(...ys)], [-0.0534, 0.0011]);
  assert.deepEqual([Math.min(...zs), Math.max(...zs)], [0, 0.0003]);
});

test('updateStagingWander: dt = Infinity is a no-op', () => {
  const locoCalls = [];
  const group = makeFakeGroup(0, 0, 0, 0);
  const fig = {
    handle: 'wick',
    standIn: { anim: { locomotion: (speed) => locoCalls.push(speed) } },
    group,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: 2, rotY: 0, linger: 14, label: 'bandstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  updateStagingWander([fig], Infinity, new Map());
  assert.equal(group.position.x, 0);
  assert.equal(group.position.y, 0);
  assert.equal(group.position.z, 0);
  assert.equal(fig.state, 'walking');
  assert.equal(locoCalls.length, 0);
});

test('updateStagingWander: yielded figure with live presence still present stays hidden', () => {
  const locoCalls = [];
  const group = makeFakeGroup(5, 0.2, 5, 0);
  group.visible = false;
  const fig = {
    handle: 'wick',
    standIn: { anim: { locomotion: (speed) => locoCalls.push(speed) } },
    group,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: 2, rotY: 0, linger: 14, label: 'bandstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: true,
  };

  updateStagingWander([fig], 0.5, new Map([['wick', {}]]));
  assert.equal(group.visible, false);
  assert.equal(fig.yielded, true);
  assert.equal(group.position.x, 5);
  assert.equal(group.position.y, 0.2);
  assert.equal(group.position.z, 5);
  assert.equal(locoCalls.length, 0);
});

test('updateStagingWander: figure with no standIn key walks and arrives without throwing', () => {
  const group = makeFakeGroup(0, 0, 0, 0);
  const fig = {
    handle: 'milo',
    group,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: 0.5, linger: 14, label: 'bandstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  assert.doesNotThrow(() => updateStagingWander([fig], 1.0, new Map()));
  assert.equal(fig.state, 'lingering');
  assert.equal(fig.lingerRemaining, 14);
  assert.equal(group.position.x, 0);
  assert.equal(group.position.y, 0);
  assert.equal(group.position.z, 0.5);
});

test('updateStagingWander: null-anim arrival never needs locomotion', () => {
  const group = makeFakeGroup(0, 0, 0, 0);
  const fig = {
    handle: 'wick',
    standIn: { anim: null },
    group,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: 0.5, rotY: 0, linger: 14, label: 'bandstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  assert.doesNotThrow(() => updateStagingWander([fig], 1.0, new Map()));
  assert.equal(fig.state, 'lingering');
  assert.equal(fig.lingerRemaining, 14);
  assert.equal(group.position.z, 0.5);
});

test('updateStagingWander: arrival snap epsilon boundary at 1e-6', () => {
  const snapGroup = makeFakeGroup(0, 0, 0, 0);
  const snapTargetZ = 0.5 + 5e-7;
  const snapFig = {
    handle: 'wick',
    standIn: { anim: null },
    group: snapGroup,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: snapTargetZ, rotY: 0, linger: 14, label: 'bandstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };
  updateStagingWander([snapFig], 1.0, new Map());
  assert.equal(snapFig.state, 'lingering');
  assert.equal(snapGroup.position.z, snapTargetZ);

  const walkGroup = makeFakeGroup(0, 0, 0, 0);
  const walkTargetZ = 0.5 + 2e-6;
  const walkFig = {
    handle: 'wick',
    standIn: { anim: null },
    group: walkGroup,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: walkTargetZ, rotY: 0, linger: 14, label: 'bandstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };
  updateStagingWander([walkFig], 1.0, new Map());
  assert.equal(walkFig.state, 'walking');
  assert.ok(Math.abs(walkGroup.position.z - 0.5) < 1e-9);
});

test('Turn smoothing: dt = 0.24 just below 0.25 uses exp formula and advances 0.12 m', () => {
  const group = makeFakeGroup(0, 0, 0, 0);
  const fig = {
    handle: 'wick',
    standIn: { anim: null },
    group,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 2, y: 0, z: 0, rotY: 0, linger: 14, label: 'bandstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  updateStagingWander([fig], 0.24, new Map());
  const expectedRotY = (Math.PI / 2) * (1 - Math.exp(-2.4));
  assert.ok(Math.abs(group.rotation.y - expectedRotY) < 1e-9);
  assert.ok(Math.abs(group.position.x - 0.12) < 1e-9);
});

test('Single call: one figure arrives while another walks, in order', () => {
  const locoCalls = [];
  const wickGroup = makeFakeGroup(0, 0, 2, 0);
  const marenGroup = makeFakeGroup(0, 0, 0, 0);
  const wick = {
    handle: 'wick',
    standIn: { anim: { locomotion: (speed) => locoCalls.push(['wick', speed]) } },
    group: wickGroup,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: 2, rotY: 0, linger: 14, label: 'bandstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };
  const maren = {
    handle: 'maren',
    standIn: { anim: { locomotion: (speed) => locoCalls.push(['maren', speed]) } },
    group: marenGroup,
    speed: 0.45,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 12, label: 'home' },
      { x: 0, y: 0, z: 2, rotY: 0, linger: 16, label: 'bandstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  updateStagingWander([wick, maren], 1.0, new Map());
  assert.deepEqual(locoCalls, [['wick', 0], ['maren', 0.45]]);
  assert.equal(wick.state, 'lingering');
  assert.equal(maren.state, 'walking');
  assert.ok(Math.abs(marenGroup.position.z - 0.45) < 1e-9);
});

test('SEED_HOME_PADS literal and exact home targets for plots 2, 3, 4', () => {
  assert.deepEqual(SEED_HOME_PADS, { wick: 2, maren: 3, tomas: 4 });
  const expected = {
    wick: { x: 14.3627, y: 0, z: -3.9642, rotY: -1.3015 },
    maren: { x: 10.4889, y: 0, z: -10.583, rotY: -0.7809 },
    tomas: { x: 3.8345, y: 0, z: -14.3983, rotY: -0.2603 },
  };
  for (const [handle, plotNum] of [
    ['wick', 2],
    ['maren', 3],
    ['tomas', 4],
  ]) {
    const plot = TOWN_LAYOUT.plots.find((p) => p.plotNumber === plotNum);
    assert.ok(plot, `plot ${plotNum} for ${handle} must exist in TOWN_LAYOUT.plots`);
    assert.deepEqual(getPlotTargetPosition(plot, 0), expected[handle]);
  }
});

test('newsstand front exact literal for TOWN_LAYOUT and 2.0 m offset magnitude', () => {
  const front = getStagingNewsstandFrontPosition(TOWN_LAYOUT);
  assert.deepEqual(front, { x: 5.2122, y: 0, z: 12.1617 });
  const offset = Math.hypot(front.x - 6, front.z - 14);
  assert.ok(Math.abs(offset - 2.0) < 1e-5, `expected offset ~2.0, got ${offset}`);
  assert.ok((front.x - 6) * (0 - 6) + (front.z - 14) * (0 - 14) > 0, 'offset must point toward bandstand');
});

test('linger sums per NPC, longest-linger label, and ghost drift total', () => {
  const lingerSums = Object.fromEntries(
    SEED_WANDER_CONFIG.map((cfg) => [
      cfg.handle,
      cfg.lingers.home + cfg.lingers.bandstand + cfg.lingers.newsstand,
    ])
  );
  assert.deepEqual(lingerSums, { wick: 36, maren: 38, tomas: 36 });

  const longestLabels = Object.fromEntries(
    SEED_WANDER_CONFIG.map((cfg) => [
      cfg.handle,
      Object.entries(cfg.lingers).sort((a, b) => b[1] - a[1])[0][0],
    ])
  );
  assert.deepEqual(longestLabels, { wick: 'bandstand', maren: 'bandstand', tomas: 'newsstand' });

  const ghostTotal = Object.values(GHOST_DRIFT_CONFIG.lingers).reduce((a, b) => a + b, 0);
  assert.equal(ghostTotal, 85);
});

test('lingering seed figure yields to live presence, then restores at home', () => {
  const groundAt = (x, z) => +(0.25 + x * 0.01 - z * 0.005).toFixed(4);
  const bandstandGroundY = groundAt(0, 0);
  const bandstandSpots = makeFakeBandstandSpots();
  const newsstandFront = getStagingNewsstandFrontPosition(TOWN_LAYOUT);
  const standIns = new Map(
    [
      ['wick', 2],
      ['maren', 3],
      ['tomas', 4],
    ].map(([handle, plotNum]) => {
      const plot = TOWN_LAYOUT.plots.find((p) => p.plotNumber === plotNum);
      const pos = getPlotTargetPosition(plot, 0);
      return [handle, { group: makeFakeGroup(pos.x, groundAt(pos.x, pos.z), pos.z, pos.rotY), home: { x: pos.x, z: pos.z }, anim: null }];
    })
  );

  const figures = buildStagingWanderFigures({
    standIns,
    plots: TOWN_LAYOUT.plots,
    bandstandSpots,
    bandstandGroundY,
    newsstandFront,
    groundAt,
    getPlotTargetPosition,
    homePads: SEED_HOME_PADS,
  });

  const wick = figures[0];
  const home = wick.waypoints[0];
  const bandstand = wick.waypoints[1];
  wick.group.position.set(home.x, home.y, home.z);

  const d = Math.hypot(bandstand.x - home.x, bandstand.y - home.y, bandstand.z - home.z);
  updateStagingWander(figures, d / 0.5 + 0.01, new Map());
  assert.equal(wick.state, 'lingering');
  assert.equal(wick.lingerRemaining, 14);
  assert.equal(wick.targetIndex, 1);

  const pos = { x: wick.group.position.x, y: wick.group.position.y, z: wick.group.position.z };
  updateStagingWander(figures, 1.0, new Map([['wick', {}]]));
  assert.equal(wick.group.visible, false);
  assert.equal(wick.yielded, true);
  assert.equal(wick.group.position.x, pos.x);
  assert.equal(wick.group.position.y, pos.y);
  assert.equal(wick.group.position.z, pos.z);
  assert.equal(wick.lingerRemaining, 14);
  assert.equal(wick.state, 'lingering');

  updateStagingWander(figures, 1.0, new Map());
  assert.equal(wick.group.visible, true);
  assert.equal(wick.yielded, false);
  assert.equal(wick.group.position.x, home.x);
  assert.equal(wick.group.position.z, home.z);
  assert.equal(wick.state, 'walking');
  assert.equal(wick.lingerRemaining, 0);
  assert.equal(wick.targetIndex, 1);
});

test('locomotion call accounting across walk, arrive, linger, and advance', () => {
  const locoCalls = [];
  const group = makeFakeGroup(0, 0, 0, 0);
  const fig = {
    handle: 'wick',
    standIn: { anim: { locomotion: (speed) => locoCalls.push(speed) } },
    group,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: 1, rotY: 0, linger: 14, label: 'bandstand' },
      { x: 1, y: 0, z: 1, linger: 12, label: 'newsstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  updateStagingWander([fig], 1.0, new Map());
  updateStagingWander([fig], 1.0, new Map());
  assert.deepEqual(locoCalls, [0.5, 0]);
  assert.equal(fig.state, 'lingering');

  updateStagingWander([fig], 5.0, new Map());
  assert.deepEqual(locoCalls, [0.5, 0]);
  assert.equal(fig.lingerRemaining, 9);

  updateStagingWander([fig], 9.0, new Map());
  assert.equal(fig.state, 'walking');
  assert.equal(fig.targetIndex, 2);
  assert.deepEqual(locoCalls, [0.5, 0]);

  updateStagingWander([fig], 1.0, new Map());
  assert.deepEqual(locoCalls, [0.5, 0, 0.5]);
  assert.ok(Math.abs(group.position.x - 0.5) < 1e-9);
});

test('buildStagingGhostDrift: non-function groundAt returns null; per-waypoint groundAt(x, z) works', () => {
  const ghost = makeFakeGroup(141.0, 0.6, 0);
  assert.equal(buildStagingGhostDrift({ ghost, groundAt: {} }), null);
  assert.equal(buildStagingGhostDrift({ ghost, groundAt: 'groundAt' }), null);
  assert.equal(buildStagingGhostDrift({ ghost, groundAt: 5 }), null);

  const fig = buildStagingGhostDrift({
    ghost,
    groundAt: (x, z) => +(x * 0.01 + z * 0.02).toFixed(4),
  });
  assert.ok(fig);
  assert.equal(fig.waypoints.length, 8);
  assert.deepEqual(fig.waypoints[0], { x: 141.0, y: 1.41, z: 0, linger: 25, label: 'ring0' });
  assert.equal(fig.waypoints[1].y, 1.4662);
  assert.equal(fig.waypoints[2].y, 1.46);
  assert.equal(fig.waypoints[3].y, 1.3954);
  assert.equal(fig.waypoints[4].y, 1.31);
  assert.equal(fig.waypoints[5].y, 1.2538);
  assert.equal(fig.waypoints[6].y, 1.26);
  assert.equal(fig.waypoints[7].y, 1.3246);
});

test('buildStagingWanderFigures throws TypeError on a missing plot or missing bandstand spot', () => {
  const groundAt = () => 0.25;
  const bandstandSpots = makeFakeBandstandSpots();
  const newsstandFront = getStagingNewsstandFrontPosition(TOWN_LAYOUT);
  const standIns = new Map([
    ['wick', { group: makeFakeGroup(0, 0, 0), home: { x: 0, z: 0 }, anim: null }],
  ]);
  const baseArgs = {
    standIns,
    plots: TOWN_LAYOUT.plots,
    bandstandSpots,
    bandstandGroundY: 0.25,
    newsstandFront,
    groundAt,
    getPlotTargetPosition,
    homePads: SEED_HOME_PADS,
  };

  assert.throws(
    () => buildStagingWanderFigures({ ...baseArgs, plots: TOWN_LAYOUT.plots.filter((p) => p.plotNumber !== 2) }),
    TypeError
  );
  assert.throws(
    () => buildStagingWanderFigures({ ...baseArgs, bandstandSpots: bandstandSpots.slice(0, 1) }),
    TypeError
  );
  assert.throws(
    () => buildStagingWanderFigures({ ...baseArgs, plots: [] }),
    TypeError
  );
});

test('npc-wander.mjs export surface and extra source discipline', () => {
  const src = fs.readFileSync(path.join(__dirname, 'npc-wander.mjs'), 'utf8');
  const exportsList = [...src.matchAll(/^export (?:const|function) (\w+)/gm)]
    .map((m) => m[1])
    .sort();
  assert.deepEqual(exportsList, [
    'GHOST_DRIFT_CONFIG',
    'GHOST_SPOTS',
    'SEED_WANDER_CONFIG',
    'buildGhostSpotWaypoints',
    'buildStagingGhostDrift',
    'buildStagingWanderFigures',
    'getStagingNewsstandFrontPosition',
    'retargetGhostDrift',
    'updateStagingWander',
  ]);
  for (const needle of [
    'Date' + '.now',
    'set' + 'Timeout',
    'set' + 'Interval',
    'TO' + 'DO',
    'FIX' + 'ME',
  ]) {
    assert.equal(src.includes(needle), false, `npc-wander.mjs must not contain ${needle}`);
  }
  assert.equal((src.match(/Math\.hypot/g) || []).length, 3);
});

test('exact multi-step walk: straight and diagonal, arrival on the third call', () => {
  const straightGroup = makeFakeGroup(0, 0, 0, 0);
  const straightFig = {
    handle: 'wick',
    standIn: { anim: null },
    group: straightGroup,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: 1.5, rotY: 0, linger: 14, label: 'bandstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  updateStagingWander([straightFig], 1.0, new Map());
  assert.ok(Math.abs(straightGroup.position.z - 0.5) < 1e-9);
  updateStagingWander([straightFig], 1.0, new Map());
  assert.ok(Math.abs(straightGroup.position.z - 1.0) < 1e-9);
  assert.equal(straightFig.state, 'walking');
  updateStagingWander([straightFig], 1.0, new Map());
  assert.ok(Math.abs(straightGroup.position.z - 1.5) < 1e-9);
  assert.equal(straightFig.state, 'lingering');
  assert.equal(straightFig.lingerRemaining, 14);

  const diagGroup = makeFakeGroup(0, 0, 0, 0);
  const diagFig = {
    handle: 'wick',
    standIn: { anim: null },
    group: diagGroup,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0.9, y: 0, z: 1.2, rotY: 0, linger: 14, label: 'bandstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  updateStagingWander([diagFig], 1.0, new Map());
  assert.ok(Math.abs(diagGroup.position.x - 0.3) < 1e-9);
  assert.ok(Math.abs(diagGroup.position.z - 0.4) < 1e-9);
  assert.ok(Math.abs(diagGroup.rotation.y - Math.atan2(0.9, 1.2)) < 1e-9);
  updateStagingWander([diagFig], 1.0, new Map());
  assert.ok(Math.abs(diagGroup.position.x - 0.6) < 1e-9);
  assert.ok(Math.abs(diagGroup.position.z - 0.8) < 1e-9);
  updateStagingWander([diagFig], 1.0, new Map());
  assert.ok(Math.abs(diagGroup.position.x - 0.9) < 1e-9);
  assert.ok(Math.abs(diagGroup.position.z - 1.2) < 1e-9);
  assert.equal(diagFig.state, 'lingering');
});

test('test-file hygiene: unique names, import list, needle counts as-true', () => {
  const src = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8');
  const names = [...src.matchAll(/^test\('([^']+)'/gm)].map((m) => m[1]);
  assert.equal(names.length, 56);
  assert.equal(new Set(names).size, 56);

  const imports = [...src.matchAll(/^import[\s\S]*?from '([^']+)';/gm)].map((m) => m[1]);
  assert.deepEqual(imports, [
    'node:test',
    'node:assert/strict',
    'node:crypto',
    'node:fs',
    'node:path',
    'node:url',
    './avatar.mjs',
    './npc-wander.mjs',
  ]);
  assert.equal((src.match(/^await test\(/gm) || []).length, 0);
  assert.equal((src.match(/fetch\(/g) || []).length, 3);
  assert.equal((src.match(/Math\.random/g) || []).length, 3);
  for (const needle of ['TO' + 'DO', 'FIX' + 'ME', 'Date' + '.now']) {
    assert.equal(src.includes(needle), false, `test-npc-wander.mjs must not contain ${needle}`);
  }
  assert.equal(new RegExp('camp' + 'fire', 'i').test(src), false);
});

test('Turn smoothing: exact-PI heading takes the negative short way, dt = 0.25 snaps to -PI', () => {
  const group = makeFakeGroup(0, 0, 0, 0);
  const fig = {
    handle: 'wick',
    standIn: { anim: null },
    group,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: -2, rotY: 0, linger: 14, label: 'bandstand' },
      { x: 2, y: 0, z: -2, linger: 12, label: 'newsstand' },
    ],
    targetIndex: 1,
    state: 'walking',
    lingerRemaining: 0,
    yielded: false,
  };

  // Heading straight back is exactly PI; the seam branch keeps diff at -PI.
  assert.equal(Math.atan2(0, -2), Math.PI);
  updateStagingWander([fig], 0.1, new Map());
  assert.ok(Math.abs(group.rotation.y - (-Math.PI * (1 - Math.exp(-1)))) < 1e-9);
  assert.ok(Math.abs(group.rotation.y - (-1.9858653037988714)) < 1e-12);
  assert.ok(Math.abs(group.position.z - (-0.05)) < 1e-9);
  assert.equal(fig.state, 'walking');

  updateStagingWander([fig], 0.25, new Map());
  assert.ok(Math.abs(group.rotation.y - (-Math.PI)) < 1e-9);
  assert.ok(Math.abs(group.position.z - (-0.175)) < 1e-9);
  assert.equal(fig.state, 'walking');
});

test('Walk clip hips exact frame values: frame 0, frame 20, frame 40 closes the loop', () => {
  const clipPath = path.join(__dirname, 'anim', 'anim-walk.json');
  const data = JSON.parse(fs.readFileSync(clipPath, 'utf8'));
  assert.deepEqual(data.hips.slice(0, 3), [-0.0193, -0.0477, 0.0003]);
  assert.deepEqual(data.hips.slice(60, 63), [0.0273, -0.0477, 0.0003]);
  assert.deepEqual(data.hips.slice(120, 123), [-0.0193, -0.0477, 0.0003]);
  assert.deepEqual(data.hips.slice(120, 123), data.hips.slice(0, 3));
  assert.equal(data.hips[1], -0.0477);
});

test('Walk clip first-frame quaternions exact for Hips, LeftFoot, RightHand; LeftFoot loops', () => {
  const clipPath = path.join(__dirname, 'anim', 'anim-walk.json');
  const data = JSON.parse(fs.readFileSync(clipPath, 'utf8'));
  assert.deepEqual(data.tracks.Hips.slice(0, 4), [-0.0004, 0.0174, -0.0211, 0.9996]);
  assert.deepEqual(data.tracks.LeftFoot.slice(0, 4), [-0.0805, -0.0183, -0.0107, 0.9965]);
  assert.deepEqual(data.tracks.RightHand.slice(0, 4), [0.013, 0.1607, 0.0103, 0.9869]);
  assert.deepEqual(data.tracks.LeftFoot.slice(160, 164), data.tracks.LeftFoot.slice(0, 4));
  assert.deepEqual(data.tracks.Hips.slice(160, 164), data.tracks.Hips.slice(0, 4));
});

test('getStagingNewsstandFrontPosition: cardinal directions and 3-4-5 triangle', () => {
  assert.deepEqual(
    getStagingNewsstandFrontPosition({ newsstand: { x: 0, z: 0 }, bandstand: { x: 0, z: 5 } }),
    { x: 0, y: 0, z: 2 }
  );
  assert.deepEqual(
    getStagingNewsstandFrontPosition({ newsstand: { x: 0, z: 0 }, bandstand: { x: 0, z: -5 } }),
    { x: 0, y: 0, z: -2 }
  );
  assert.deepEqual(
    getStagingNewsstandFrontPosition({ newsstand: { x: 0, z: 0 }, bandstand: { x: 5, z: 0 } }),
    { x: 2, y: 0, z: 0 }
  );
  assert.deepEqual(
    getStagingNewsstandFrontPosition({ newsstand: { x: 0, z: 0 }, bandstand: { x: -5, z: 0 } }),
    { x: -2, y: 0, z: 0 }
  );
  assert.deepEqual(
    getStagingNewsstandFrontPosition({ newsstand: { x: 0, z: 0 }, bandstand: { x: 3, z: 4 } }),
    { x: 1.2, y: 0, z: 1.6 }
  );
  assert.deepEqual(
    getStagingNewsstandFrontPosition({ newsstand: { x: -4, z: -3 }, bandstand: { x: -1, z: 1 } }),
    { x: -2.8, y: 0, z: -1.4 }
  );
});

test('buildStagingWanderFigures with flat ground: waypoint heights are 0.25 / 0.85 / 0.25', () => {
  const flatAt = () => 0.25;
  const bandstandSpots = makeFakeBandstandSpots();
  const newsstandFront = getStagingNewsstandFrontPosition(TOWN_LAYOUT);
  const standIns = new Map([
    ['wick', { group: makeFakeGroup(4.16, 0, 4.99), home: { x: 4.16, z: 4.99 }, anim: null }],
    ['maren', { group: makeFakeGroup(-3.53, 0, 5.46), home: { x: -3.53, z: 5.46 }, anim: null }],
    ['tomas', { group: makeFakeGroup(0.76, 0, -6.46), home: { x: 0.76, z: -6.46 }, anim: null }],
  ]);
  const figures = buildStagingWanderFigures({
    standIns,
    plots: TOWN_LAYOUT.plots,
    bandstandSpots,
    bandstandGroundY: 0.25,
    newsstandFront,
    groundAt: flatAt,
    getPlotTargetPosition,
    homePads: SEED_HOME_PADS,
  });
  assert.equal(figures.length, 3);
  for (const fig of figures) {
    assert.deepEqual(
      fig.waypoints.map((w) => w.y),
      [0.25, 0.85, 0.25]
    );
    assert.equal(fig.waypoints[1].y, 0.25 + 0.6);
    assert.equal(fig.waypoints[0].y, flatAt());
    assert.equal(fig.waypoints[2].y, flatAt());
  }
});

test('Ghost drift loop: leg distances, travel time, and full cycle with lingers', () => {
  const pts = [
    ...GHOST_DRIFT_CONFIG.ringPoints,
    GHOST_DRIFT_CONFIG.ringPoints[0],
  ];
  const legs = [];
  for (let i = 0; i < pts.length - 1; i += 1) {
    legs.push(Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z));
  }
  const expectedLeg = Math.hypot(1.46, 3.54);
  assert.equal(legs.length, 8);
  for (let i = 0; i < legs.length; i += 1) {
    assert.ok(Math.abs(legs[i] - expectedLeg) < 1e-9, `leg ${i} must match ${expectedLeg}`);
  }
  const totalDist = legs.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(totalDist - expectedLeg * 8) < 1e-9);
  const travelTime = totalDist / GHOST_DRIFT_CONFIG.speed;
  assert.ok(Math.abs(travelTime - (expectedLeg * 8) / 0.35) < 1e-9);
  const lingerTotal = Object.values(GHOST_DRIFT_CONFIG.lingers).reduce((a, b) => a + b, 0);
  assert.equal(lingerTotal, 85);
  assert.ok(Math.abs(travelTime + lingerTotal - ((expectedLeg * 8) / 0.35 + 85)) < 1e-9);
});

test('Linger partial countdown: dt below remaining stays lingering with no movement or call', () => {
  const locoCalls = [];
  const group = makeFakeGroup(0, 0, 2, 0);
  const fig = {
    handle: 'wick',
    standIn: { anim: { locomotion: (speed) => locoCalls.push(speed) } },
    group,
    speed: 0.5,
    waypoints: [
      { x: 0, y: 0, z: 0, rotY: 0, linger: 10, label: 'home' },
      { x: 0, y: 0, z: 2, rotY: Math.PI, linger: 14, label: 'bandstand' },
      { x: 2, y: 0, z: 2, linger: 12, label: 'newsstand' },
    ],
    targetIndex: 1,
    state: 'lingering',
    lingerRemaining: 5,
    yielded: false,
  };

  updateStagingWander([fig], 2.0, new Map());
  assert.equal(fig.state, 'lingering');
  assert.equal(fig.lingerRemaining, 3);
  assert.equal(fig.targetIndex, 1);
  assert.equal(group.position.x, 0);
  assert.equal(group.position.y, 0);
  assert.equal(group.position.z, 2);
  assert.deepEqual(locoCalls, []);
});

test('staging.js npcStandIns pins the three seed stand-ins: kit, look, place, and home', () => {
  const src = fs.readFileSync(path.join(__dirname, 'staging.js'), 'utf8');
  const needles = [
    "['wick', {",
    "figure: 'masculine', age: 'adult', expression: 'alert', build: 0.9,",
    "tunic: '#7a6a55', apron: CEDAR, hair: '#5a4632',",
    '}, 4.16, 4.99),',
    'home: { x: 4.16, z: 4.99 },',
    "['maren', {",
    "figure: 'feminine', age: 'old', expression: 'warm', build: 0.9,",
    "tunic: '#6a7a8a', apron: CREAM, hair: '#e8e8e8',",
    '}, -3.53, 5.46),',
    'home: { x: -3.53, z: 5.46 },',
    "['tomas', {",
    "figure: 'masculine', age: 'old', expression: 'warm', build: 1.0,",
    "tunic: '#8a7a5a', apron: ROOF, hair: '#cfcfcf',",
    '}, 0.76, -6.46),',
    'home: { x: 0.76, z: -6.46 },',
    'attachNpcAnimation(THREE, standIn.group, { animateFn: animate })',
    'counts.npcs = npcStandIns.size;',
  ];
  for (const needle of needles) {
    assert.ok(src.includes(needle), `staging.js must contain ${needle}`);
  }
  assert.equal((src.match(/\['(wick|maren|tomas)', \{/g) || []).length, 3);
  assert.ok(src.indexOf("['wick', {") < src.indexOf("['maren', {"));
  assert.ok(src.indexOf("['maren', {") < src.indexOf("['tomas', {"));
});

test('Per-NPC wander loop leg distances and travel times from real TOWN_LAYOUT waypoints', () => {
  const groundAt = (x, z) => +(0.25 + x * 0.01 - z * 0.005).toFixed(4);
  const bandstandSpots = makeFakeBandstandSpots();
  const newsstandFront = getStagingNewsstandFrontPosition(TOWN_LAYOUT);
  const standIns = new Map(
    [['wick', 2], ['maren', 3], ['tomas', 4]].map(([handle, plotNum]) => {
      const plot = TOWN_LAYOUT.plots.find((p) => p.plotNumber === plotNum);
      const pos = getPlotTargetPosition(plot, 0);
      return [handle, { group: makeFakeGroup(pos.x, groundAt(pos.x, pos.z), pos.z, pos.rotY), home: { x: pos.x, z: pos.z }, anim: null }];
    })
  );
  const figures = buildStagingWanderFigures({
    standIns,
    plots: TOWN_LAYOUT.plots,
    bandstandSpots,
    bandstandGroundY: groundAt(0, 0),
    newsstandFront,
    groundAt,
    getPlotTargetPosition,
    homePads: SEED_HOME_PADS,
  });
  const expected = {
    wick: { legs: [14.030187761395071, 9.582453360700482, 18.542004192373597], total: 42.15464531446915, travel: 84.3092906289383 },
    maren: { legs: [13.62695469061228, 11.119699532361473, 23.34936108826107], total: 48.096015311234822, travel: 106.88003402496626 },
    tomas: { legs: [13.234900919160673, 13.445209367280228, 26.595973723291277], total: 53.276084009732173, travel: 88.793473349553622 },
  };
  assert.equal(figures.length, 3);
  for (const fig of figures) {
    const [home, band, news] = fig.waypoints;
    const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const legs = [dist(home, band), dist(band, news), dist(news, home)];
    const want = expected[fig.handle];
    for (let i = 0; i < legs.length; i += 1) {
      assert.ok(Math.abs(legs[i] - want.legs[i]) < 1e-9, `${fig.handle} leg ${i} must match ${want.legs[i]}`);
    }
    const total = legs.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total - want.total) < 1e-9, `${fig.handle} total loop must match ${want.total}`);
    assert.ok(Math.abs(total / fig.speed - want.travel) < 1e-9, `${fig.handle} travel time must match ${want.travel}`);
    assert.ok(legs[2] > legs[0] && legs[2] > legs[1], `${fig.handle} longest leg must be newsstand -> home`);
  }
});

test('NPC yield restore sets rotation to the home waypoint rotY for all three seeds', () => {
  const groundAt = (x, z) => +(0.25 + x * 0.01 - z * 0.005).toFixed(4);
  const bandstandSpots = makeFakeBandstandSpots();
  const newsstandFront = getStagingNewsstandFrontPosition(TOWN_LAYOUT);
  const standIns = new Map(
    [['wick', 2], ['maren', 3], ['tomas', 4]].map(([handle, plotNum]) => {
      const plot = TOWN_LAYOUT.plots.find((p) => p.plotNumber === plotNum);
      const pos = getPlotTargetPosition(plot, 0);
      return [handle, { group: makeFakeGroup(pos.x, groundAt(pos.x, pos.z), pos.z, pos.rotY), home: { x: pos.x, z: pos.z }, anim: null }];
    })
  );
  const figures = buildStagingWanderFigures({
    standIns,
    plots: TOWN_LAYOUT.plots,
    bandstandSpots,
    bandstandGroundY: groundAt(0, 0),
    newsstandFront,
    groundAt,
    getPlotTargetPosition,
    homePads: SEED_HOME_PADS,
  });
  const expectedRotY = { wick: -1.3015, maren: -0.7809, tomas: -0.2603 };
  for (const fig of figures) {
    const home = fig.waypoints[0];
    fig.group.position.set(1, 1, 1);
    fig.group.rotation.y = 2.5;
    fig.state = 'lingering';
    fig.lingerRemaining = 6;
    fig.targetIndex = 1;
    updateStagingWander([fig], 0.5, new Map([[fig.handle, {}]]));
    assert.equal(fig.group.visible, false);
    assert.equal(fig.yielded, true);
    updateStagingWander([fig], 0.5, new Map());
    assert.equal(fig.group.visible, true);
    assert.equal(fig.yielded, false);
    assert.equal(fig.group.rotation.y, expectedRotY[fig.handle]);
    assert.equal(fig.group.rotation.y, home.rotY);
    assert.equal(fig.group.position.x, home.x);
    assert.equal(fig.group.position.y, home.y);
    assert.equal(fig.group.position.z, home.z);
    assert.equal(fig.state, 'walking');
    assert.equal(fig.targetIndex, 1);
    assert.equal(fig.lingerRemaining, 0);
  }
});

test('GHOST_SPOTS and buildGhostSpotWaypoints produce expected geometry for all named spots', () => {
  assert.deepEqual(GHOST_SPOTS, ['bandstand', 'home', 'starlight', 'lookout']);
  assert.ok(Object.isFrozen(GHOST_SPOTS));

  const westGroundAt = (x, z) => +(1.0 + x * 0.01 - z * 0.02).toFixed(4);
  const eastGroundAt = (x, z) => +(3.0 + (x - 136) * 0.02 + z * 0.01).toFixed(4);
  const grounds = { westGroundAt, eastGroundAt };

  assert.equal(buildGhostSpotWaypoints('unknown', grounds), null);
  assert.equal(buildGhostSpotWaypoints('starlight', {}), null);

  const starlight = buildGhostSpotWaypoints('starlight', grounds);
  assert.equal(starlight.length, 8);
  starlight.forEach((wp, i) => {
    const cfgPt = GHOST_DRIFT_CONFIG.ringPoints[i];
    assert.equal(wp.x, cfgPt.x);
    assert.equal(wp.z, cfgPt.z);
    assert.equal(wp.y, eastGroundAt(cfgPt.x, cfgPt.z));
    assert.equal(wp.label, cfgPt.label);
    assert.equal(wp.linger, GHOST_DRIFT_CONFIG.lingers[cfgPt.label]);
  });

  const lookout = buildGhostSpotWaypoints('lookout', grounds);
  assert.equal(lookout.length, 8);
  const lookoutY = eastGroundAt(152, 10) + 6.0;
  for (const wp of lookout) {
    assert.equal(wp.y, lookoutY);
    const r = Math.hypot(wp.x - 152, wp.z - 10);
    assert.ok(Math.abs(r - 2.6) < 0.02, `lookout radius ${r} should be ~2.6`);
  }

  const bandstand = buildGhostSpotWaypoints('bandstand', grounds);
  assert.equal(bandstand.length, 8);
  const bandstandY = westGroundAt(0, 0) + 0.6;
  for (const wp of bandstand) {
    assert.equal(wp.y, bandstandY);
    const r = Math.hypot(wp.x, wp.z);
    assert.ok(Math.abs(r - 2.6) < 0.02, `bandstand radius ${r} should be ~2.6`);
  }

  const home = buildGhostSpotWaypoints('home', grounds);
  assert.equal(home.length, 8);
  for (const wp of home) {
    assert.equal(wp.y, westGroundAt(wp.x, wp.z));
    const r = Math.hypot(wp.x - 14.72, wp.z - 3.78);
    assert.ok(Math.abs(r - 1.8) < 0.02, `home radius ${r} should be ~1.8`);
  }
});

test('retargetGhostDrift handles walk vs snap and no-ops on same or invalid spot', () => {
  const westGroundAt = (x, z) => 0.5 + x * 0.01 + z * 0.01;
  const eastGroundAt = (x, z) => 2.0 + (x - 136) * 0.01;
  const grounds = { westGroundAt, eastGroundAt };

  const ghost = makeFakeGroup(141.0, eastGroundAt(141.0, 0), 0);
  const drift = buildStagingGhostDrift({ ghost, groundAt: eastGroundAt });
  assert.equal(drift.spot, 'starlight');

  const origWaypoints = drift.waypoints;
  assert.equal(retargetGhostDrift(drift, 'starlight', grounds), false);
  assert.equal(drift.waypoints, origWaypoints);
  assert.equal(retargetGhostDrift(drift, 'invalid', grounds), false);
  assert.equal(drift.waypoints, origWaypoints);

  // Walk (no snap): updates waypoints/spot/state without teleporting group.position
  drift.state = 'lingering';
  drift.lingerRemaining = 12;
  drift.targetIndex = 4;
  assert.equal(retargetGhostDrift(drift, 'lookout', grounds), true);
  assert.equal(drift.spot, 'lookout');
  assert.equal(drift.targetIndex, 1);
  assert.equal(drift.state, 'walking');
  assert.equal(drift.lingerRemaining, 0);
  assert.equal(ghost.position.x, 141.0);
  assert.equal(ghost.position.z, 0);

  // Snap: teleports group.position to waypoint0
  assert.equal(retargetGhostDrift(drift, 'bandstand', grounds, { snap: true }), true);
  assert.equal(drift.spot, 'bandstand');
  assert.equal(ghost.position.x, drift.waypoints[0].x);
  assert.equal(ghost.position.y, drift.waypoints[0].y);
  assert.equal(ghost.position.z, drift.waypoints[0].z);
});
