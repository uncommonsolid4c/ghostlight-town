// Ghostlight Town — Polyfork staging trial (live state layer: polling + footlights + Prompt Book + presence avatars + plot sync + Inn occupancy + Nightly Call card).
// Bandstand, Milo's cottage, and Milo's blue ghost ported from town-3d/ onto
// the Polyfork ground + Medieval Village buildings. Never deployed to live.
//
// Composition: Campground & Lake terrain (span 2, 128 m) + procedural Bandstand,
// Milo's cottage + blue ghost + Medieval Village buildings, recolored to the
// town palette + Village Tavern as the Inn + resident cottages from live state +
// humanoid stand-ins for Wick, Maren and Tomas. Pines from Nature & Forest.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildKit } from './kit-campground/kit.mjs';
import { createAsset as createCampgroundTerrain } from './kit-campground/terrain.mjs';
import stage from './kit-campground/stage.mjs';
import { SISTER_CAMP_PART_NAMES, SISTER_TOWN_LAYOUT, buildSisterTown } from './sister-town.mjs';
import {
  FERRY_CONFIG,
  buildLanternFerrySystem,
  requestFerryRide,
  dismountFerryRide,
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
import * as Cottage from './kit-medieval/cottage-small.mjs';
import * as Tavern from './kit-medieval/tavern.mjs';
import * as Gatehouse from './kit-medieval/gatehouse.mjs';
import * as Well from './kit-medieval/well.mjs';
import * as LampPost from './kit-medieval/lamp-post.mjs';
import * as Windmill from './kit-medieval/windmill.mjs';
import * as Villager from './kit-medieval/villager.mjs';
import * as Tradesman from './kit-medieval/tradesman.mjs';
import { createAsset as tallPine } from './parts/tall-pine-tree-ab4108.mjs';
import { createAsset as youngPine } from './parts/young-pine-0d7695.mjs';
import { buildConceptBandstand, lightFootlightSlot, makeBandstandTextTexture } from './concept-bandstand.js?v=37';
import { createConceptMilosCottage } from './concept-cottage.js';
import { createConceptMiloGhost } from './concept-ghost.js';
import { renderPromptBook } from './prompt-book.mjs';
import {
  loadSeenSnapshot,
  saveSeenSnapshot,
  buildSnapshot,
  computeCatchUp,
  renderCatchUp,
} from './catchup.mjs?v=41';
import {
  updateStagingInnOccupancy,
  updateStagingNightlyCallCard,
} from './inn-nightly-call.mjs?v=39';
import { buildDaylightDrift } from './daylight-drift.mjs?v=40';
import { findFishingSpot, buildFishingSpot } from './fishing.mjs?v=40';
import { buildLogbookLanding } from './logbook-landing.mjs?v=42';
import { openLogbookOverlay } from './logbook-overlay.mjs?v=42';
import { GARDEN_BED, buildGardenBed, updateGardenBed } from './garden.mjs?v=40';
import { createAsset as createFishingRod } from './kit-campground/propped-fishing-rod.mjs';
import { createAsset as createTackleBox } from './kit-campground/tackle-box.mjs';
import {
  loadEvents,
  selectCurrentEvent,
  updateEventBanner,
  renderEventBannerHeader,
} from './event-banner.mjs';
import {
  TOWN_LAYOUT,
  SEED_HOME_PADS,
  attachAvatarNametag,
  createAvatarCapsule,
  animateAvatarWalk,
  setAvatarStatusText,
  getPlotTargetPosition, nametagOpacityForDistance, updateNametagFade,
  pickBandstandSpot,
} from './avatar.mjs?v=34';
import {
  openPlotOverlay,
  openGazetteOverlay,
  closePlotOverlay,
} from './plot-overlay.mjs';
import {
  openInnOverlay,
  openGuestbookOverlay,
  openPlotGuestbookOverlay,
  formatPlotGuestbookTabLabel,
} from './inn-guestbook-overlay.mjs?v=33';
import { openNoticeBoardOverlay } from './notice-board-overlay.mjs';
import {
  deriveGlideMaxRadius,
  clampGlideTarget,
  stepOrbitGlide,
  createPointerTracker,
} from './tap-glide.mjs';
import { animate } from './kit-medieval/clips.mjs';
import { attachNpcAnimation, updateNpcAnimations } from './npc-animation.mjs';
import {
  buildStagingWanderFigures,
  buildStagingGhostDrift,
  retargetGhostDrift,
  updateStagingWander,
  getStagingNewsstandFrontPosition,
} from './npc-wander.mjs?v=3';
import { attachPorchDeck, attachPorchTrim, attachPlotProps, MILO_PLOT_PROPS } from './cottage-props.mjs?v=41';
import { buildInteriorRoom, setInteriorVisible, setInteriorPalette, setInteriorDressing } from './interior-room.mjs?v=34';
import { isDoorHit, rayHitsInteriorDoor, createInteriorVisit } from './interior-visit.mjs?v=34';
import { syncEmptyPadMarkers } from './empty-pad.mjs?v=35';
import { attachSeedDoorProp } from './seed-door-props.mjs?v=38';

// CONCEPT.md palette.
const CREAM = '#f5efe0';  // cream — inn plaster, gatehouse plaster
const ROOF = '#5a4332';   // roof brown — thatch, tile, shingle
const CEDAR = '#6b492b';  // cedar — timber, Wick's apron

const TERRAIN_PARAMS = {
  span: 2, clearing: 30, flatten: 0.5, lake: 0.3,
  colorway: 'golden-evening', edges: 'island',
  // Level pads under each building. The kit's baked camp pads (tent pitches
  // at assorted heights, y 3.4–8, with 3 m blend ramps) stamped steps and
  // ramps across the clearing, so the tavern sat half-buried and the
  // cottages half-floated (Werther, 2026-11-13). Passing pads here REPLACES
  // the baked array (buildKit merges terrainParams over the kit row); the
  // terrain's own auto pitches survive — they are generated inside, before
  // o.pads, and our pads come last so they win any overlap.
  // Terrain pad coords from town/scene coords: padX = sceneX - 192, padZ = sceneZ + 384
  // (cx -4, cz 5, CHUNK 64, mid 64). No y: each pad levels itself from the
  // flattened height at its centre, snapped to 0.25 m.
  pads: [
    { x: -203, z: 404, w: 17, d: 15 }, // tavern / Inn (-11, 20)
    { x: -174.08, z: 388.6, w: 10, d: 9 }, // Milo's cottage / plot 1 (17.92, 4.60)
    ...TOWN_LAYOUT.plots.slice(1).map((p) => ({
      x: +(p.x - 192).toFixed(3),
      z: +(p.z + 384).toFixed(3),
      w: 10,
      d: 9,
    })),
    { x: -192, z: 411, w: 11, d: 10 }, // gatehouse (0, 27)
    { x: -186, z: 392, w: 4, d: 4 },   // well (6, 8)
    { x: -186, z: 398, w: 4, d: 4 },   // newsstand (6, 14)
    { x: -198, z: 398, w: 4, d: 4 },   // notice board (-6, 14)
    { x: -198, z: 392, w: 4, d: 4 },   // christmas tree (-6, 8)
    { x: -214, z: 364, w: 8, d: 8 },   // windmill (-22, -20)
    { x: -192, z: 384, w: 8, d: 8 },   // bandstand spot (0, 0)
    { x: +(FERRY_CONFIG.westShoreX - 192).toFixed(3), z: 384, w: 7, d: 6 }, // Ghostlight Ferry Pier shore
  ],
};

const statusEl = document.getElementById('status');
function status(msg, isError = false) {
  console.log('[staging]', msg);
  statusEl.textContent = msg;
  statusEl.classList.toggle('error', isError);
}

// Deterministic PRNG (no Math.random — town convention).
let seed = 20261113;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

// Every Polyfork asset faces +Z by default; this turns it toward the centre.
const faceCenter = (x, z) => Math.atan2(-x, -z);

const counts = { bandstand: 0, ghost: 0, buildings: 0, pines: 0, lamps: 0, npcs: 0 };

// --- renderer / scene / camera ---------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
document.getElementById('view').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1200);
camera.position.set(58, 52, 134);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(68, 0, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 4;
controls.maxDistance = 340;
controls.maxPolarAngle = 1.45; // stay above the ground
controls.update();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// WASD / arrow keys pan the orbit target across the ground.
const keys = new Set();
let glideTarget = null;
const plotOverlayEl = document.getElementById('plot-overlay');
const plotOverlayTitleEl = document.getElementById('plot-overlay-title');
const plotOverlayTabsEl = document.getElementById('plot-overlay-tabs');
const plotOverlayTabNoteEl = document.getElementById('plot-overlay-tab-note');
const plotOverlayTabGuestbookEl = document.getElementById('plot-overlay-tab-guestbook');
const plotOverlayCloseEl = document.getElementById('plot-overlay-close');
const plotIframeEl = document.getElementById('plot-iframe');
const infoStripEl = document.getElementById('info-strip');
let currentPlotHandle = null;

function setPlotTabs(active) {
  if (!plotOverlayTabsEl) return;
  if (active === 'note' || active === 'guestbook') {
    plotOverlayTabsEl.hidden = false;
    plotOverlayTabNoteEl?.setAttribute('aria-pressed', active === 'note' ? 'true' : 'false');
    plotOverlayTabGuestbookEl?.setAttribute('aria-pressed', active === 'guestbook' ? 'true' : 'false');
  } else {
    plotOverlayTabsEl.hidden = true;
  }
}
const interiorExitEl = document.getElementById('interior-exit');

const interiorRoom = buildInteriorRoom(THREE);
scene.add(interiorRoom);
const interiorVisit = createInteriorVisit({
  room: interiorRoom,
  camera,
  controls,
  setVisible: setInteriorVisible,
  setPalette: setInteriorPalette,
  setDressing: setInteriorDressing,
});

function enterCottageInterior(cottage) {
  if (!interiorVisit.enter(cottage)) return false;
  glideTarget = null;
  keys.clear();
  if (interiorExitEl) interiorExitEl.hidden = false;
  const handle = cottage.userData?.handle || 'resident';
  status(`Inside ${handle}'s cottage — drag to look around, tap the door to step out (or Esc)`);
  return true;
}

function exitCottageInterior() {
  if (!interiorVisit.exit()) return false;
  keys.clear();
  if (interiorExitEl) interiorExitEl.hidden = true;
  if (viewMode === 'first_person') {
    controls.enabled = false;
    camera.rotation.order = 'YXZ';
    camera.position.set(fpState.x, fpState.y, fpState.z);
    camera.rotation.set(fpState.pitch, fpState.yaw, 0);
  }
  status('Stepped outside.');
  renderer.domElement.focus?.();
  return true;
}

interiorExitEl?.addEventListener('click', exitCottageInterior);

function handleClosePlotOverlay() {
  currentPlotHandle = null;
  setPlotTabs(null);
  closePlotOverlay({
    overlayEl: plotOverlayEl,
    iframeEl: plotIframeEl,
    onAfterClose: () => {
      keys.clear();
      if (!interiorVisit.isInside()) {
        controls.enabled = viewMode === 'god';
      }
      renderer.domElement.focus?.();
    },
  });
}

plotOverlayCloseEl?.addEventListener('click', handleClosePlotOverlay);

plotOverlayTabNoteEl?.addEventListener('click', () => {
  if (!currentPlotHandle) return;
  const fetchFn = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  // NOTE: no liveStore here — these handlers run at module scope, outside
  // init() where liveStore lives. Referencing it threw a ReferenceError and
  // killed both tabs (Nov 23 hotfix). The cottage opener sets the tab label
  // fresh on every open, which is when it matters.
  setPlotTabs('note');
  openPlotOverlay(currentPlotHandle, {
    overlayEl: plotOverlayEl,
    titleEl: plotOverlayTitleEl,
    iframeEl: plotIframeEl,
    fetchFn,
    onBeforeOpen: () => {
      keys.clear();
      controls.enabled = false;
      glideTarget = null;
    },
  });
});

plotOverlayTabGuestbookEl?.addEventListener('click', () => {
  if (!currentPlotHandle) return;
  const fetchFn = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  // NOTE: no liveStore here — see the Desk Note handler above (Nov 23 hotfix).
  setPlotTabs('guestbook');
  openPlotGuestbookOverlay(currentPlotHandle, {
    overlayEl: plotOverlayEl,
    titleEl: plotOverlayTitleEl,
    iframeEl: plotIframeEl,
    fetchFn,
    onBeforeOpen: () => {
      keys.clear();
      controls.enabled = false;
      glideTarget = null;
    },
  });
});

window.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
  if (plotOverlayEl && !plotOverlayEl.hidden) {
    if (e.code === 'Escape' || e.key === 'Escape') handleClosePlotOverlay();
    return;
  }
  if (interiorVisit.isInside()) {
    if (e.code === 'Escape' || e.key === 'Escape') exitCottageInterior();
    return;
  }
  if ((e.code === 'Escape' || e.key === 'Escape') && ferrySystem?.controller?.riding) {
    dismountFerryRide(ferrySystem.controller);
    status(viewMode === 'first_person' ? 'Stepped off ferry.' : 'Stepped off ferry camera — free orbit restored.');
    return;
  }
  if ((e.key === 'v' || e.key === 'V') && !e.repeat && typeof toggleViewModeFn === 'function') {
    toggleViewModeFn();
    return;
  }
  glideTarget = null;
  keys.add(e.key.toLowerCase());
});
window.addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); });
function walkView(dt) {
  if (viewMode !== 'god') return;
  if ((plotOverlayEl && !plotOverlayEl.hidden) || interiorVisit.isInside()) return;
  const fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
  const move = new THREE.Vector3();
  if (keys.has('w') || keys.has('arrowup')) move.add(fwd);
  if (keys.has('s') || keys.has('arrowdown')) move.sub(fwd);
  if (keys.has('d') || keys.has('arrowright')) move.add(right);
  if (keys.has('a') || keys.has('arrowleft')) move.sub(right);
  if (move.lengthSq() === 0) return;
  glideTarget = null;
  cameraFocusGoal = null;
  if (ferrySystem?.controller?.riding) {
    dismountFerryRide(ferrySystem.controller);
  }
  move.normalize().multiplyScalar(14 * dt);
  controls.target.add(move);
  camera.position.add(move);
}

// --- placement helpers ------------------------------------------------------
let camp = null;   // the campground place (terrain + scatter)
let look = null;   // the stage lighting controller
let sails = null;  // windmill sails group, turned in the render loop
let sisterTown = null;   // Starlight Camp vacation island across the strait
let ferrySystem = null;  // Lantern Ferry + twin piers + channel buoys
let cameraFocusGoal = null; // optional smooth camera transition between towns
let viewMode = 'first_person'; // 'first_person' (default at gate) | 'god' (far-away orbit)
const fpState = createFirstPersonState(FP_CONFIG.ghostlightSpawn);
let toggleViewModeFn = null;

// Light a hand-placed part through the campground place. Each module's `night`
// export names the zones that glow; `from` is the zone's built albedo, `to`
// the night colour. The place's night controller then drives the glow with
// the rest of the scene (kit-level night pairs are empty in folder mode, so
// explicit pairs are required).
function lightUp(mod, obj, params) {
  const pairs = [];
  for (const [zone, n] of Object.entries(mod.night || {})) {
    const from = params[zone] ?? mod.params?.[zone]?.default;
    if (from == null) continue;
    pairs.push({ from, to: n.color, intensity: n.intensity ?? 1 });
  }
  if (pairs.length) camp.light(obj, pairs);
}

// Build a part, stand it on the terrain at (x, z), face the centre, light it.
function place(mod, params, x, z, opts = {}) {
  const obj = mod.createAsset(params);
  obj.position.set(x, camp.groundAt(x, z), z);
  obj.rotation.y = opts.rotY ?? faceCenter(x, z);
  if (opts.scale) obj.scale.setScalar(opts.scale);
  scene.add(obj);
  if (opts.remove) {
    const g = obj.getObjectByName(opts.remove);
    if (g) obj.remove(g);
  }
  lightUp(mod, obj, params);
  return obj;
}

// Minimal staging-local signpost for Milo's cottage (mirrors town.js proportions).
function buildStagingSignpost(text) {
  const group = new THREE.Group();
  group.name = 'cottage_signpost';

  const post = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 1.1, 0.12),
    new THREE.MeshStandardMaterial({ color: '#5c4028', roughness: 0.9 })
  );
  post.position.set(0, 0.55, 0);
  group.add(post);

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#3b2b1d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#7d5a3c';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
  ctx.fillStyle = '#f4ead5';
  ctx.font = 'bold 26px "Courier New", Courier, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const parts = String(text).split(' — ');
  if (parts.length === 2) {
    ctx.fillText(`${parts[0]} —`, canvas.width / 2, 58);
    ctx.fillText(parts[1], canvas.width / 2, 104);
  } else {
    ctx.fillText(String(text), canvas.width / 2, 80);
  }

  const boardTex = new THREE.CanvasTexture(canvas);
  boardTex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.5, 0.08),
    new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.85 })
  );
  board.position.set(0, 1.05, 0.04);
  group.add(board);

  return group;
}

// Gazette newsstand ported from town-3d/town.js (makeAwningTexture + buildNewsstand).
function makeAwningTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const stripes = 8;
  const sw = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#b84a39' : '#f2e6d0';
    ctx.fillRect(i * sw, 0, sw, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildNewsstand(THREE) {
  const group = new THREE.Group();
  group.name = 'gazette_newsstand';
  group.position.set(TOWN_LAYOUT.newsstand.x, 0, TOWN_LAYOUT.newsstand.z);
  group.rotation.y = Math.atan2(-TOWN_LAYOUT.newsstand.x, -TOWN_LAYOUT.newsstand.z);
  group.userData = {
    clickable: true,
    kind: 'newsstand',
    label: 'The Ghostlight Gazette Newsstand',
  };

  const woodMat = new THREE.MeshStandardMaterial({ color: '#6b492b', roughness: 0.88 });
  const booth = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.1, 1.4), woodMat);
  booth.position.set(0, 1.05, 0);
  group.add(booth);

  const awning = new THREE.Mesh(
    new THREE.BoxGeometry(2.5, 0.16, 1.9),
    new THREE.MeshStandardMaterial({ map: makeAwningTexture(THREE), roughness: 0.8 })
  );
  awning.position.set(0, 2.08, 0.15);
  awning.rotation.x = 0.15;
  group.add(awning);

  const papers = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 0.25, 0.45),
    new THREE.MeshStandardMaterial({ color: '#ebe4d1', roughness: 0.95 })
  );
  papers.position.set(-0.5, 1.15, 0.78);
  group.add(papers);

  const papersShelf = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.06, 0.52), woodMat);
  papersShelf.name = 'newsstand_papers_shelf';
  papersShelf.position.set(-0.5, 0.995, 0.8);
  group.add(papersShelf);

  const bracketGeo = new THREE.BoxGeometry(0.06, 0.16, 0.28);
  const bracketL = new THREE.Mesh(bracketGeo, woodMat);
  bracketL.name = 'newsstand_papers_bracket_l';
  bracketL.position.set(-0.8, 0.885, 0.84);
  group.add(bracketL);

  const bracketR = new THREE.Mesh(bracketGeo, woodMat);
  bracketR.name = 'newsstand_papers_bracket_r';
  bracketR.position.set(-0.2, 0.885, 0.84);
  group.add(bracketR);

  const signTex = makeBandstandTextTexture(THREE, ['THE GHOSTLIGHT GAZETTE'], {
    width: 512,
    height: 128,
    titleSize: 28,
    bg: '#231b14',
    border: '#c7a463',
  });
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 0.45, 0.08),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.8 })
  );
  sign.position.set(0, 2.55, 0.4);
  group.add(sign);

  // Serving counter across most of the front face, top below the papers-shelf underside (y = 0.965).
  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 0.36), woodMat);
  counter.name = 'newsstand_counter';
  counter.position.set(0, 0.915, 0.78);
  group.add(counter);

  // Front service window: recessed dark inset + wood frame + vertical mullion above counter and below awning.
  const darkMat = new THREE.MeshStandardMaterial({ color: '#231b14', roughness: 0.9 });
  const winPanel = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.72, 0.02), darkMat);
  winPanel.name = 'newsstand_window';
  winPanel.position.set(0, 1.46, 0.71);
  group.add(winPanel);

  const winFrameSpecs = [
    [1.8, 0.06, 0.04, 0, 1.85, 0.72],
    [1.8, 0.06, 0.04, 0, 1.07, 0.72],
    [0.06, 0.72, 0.04, -0.87, 1.46, 0.72],
    [0.06, 0.72, 0.04, 0.87, 1.46, 0.72],
  ];
  for (const [w, h, d, x, y, z] of winFrameSpecs) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), woodMat);
    bar.name = 'newsstand_window_frame';
    bar.position.set(x, y, z);
    group.add(bar);
  }

  const winMullion = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 0.04), woodMat);
  winMullion.name = 'newsstand_window_mullion';
  winMullion.position.set(0, 1.46, 0.72);
  group.add(winMullion);

  // Rear door + brass handle knob on the back face (z = -0.7).
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.65, 0.04), darkMat);
  door.name = 'newsstand_door';
  door.position.set(0, 0.875, -0.71);
  group.add(door);

  const brassMat = new THREE.MeshStandardMaterial({ color: '#c7a463', roughness: 0.45, metalness: 0.35 });
  const doorHandle = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), brassMat);
  doorHandle.name = 'newsstand_door_handle';
  doorHandle.position.set(0.26, 0.9, -0.75);
  group.add(doorHandle);

  return group;
}

const NOTICE_BOARD_PAPERS = [
  ['notice_board_paper_gazette', -0.60, ['GAZETTE #2', 'Issue #2 is out —', 'read it at the', 'newsstand.']],
  ['notice_board_paper_inn', 0, ['THE INN', 'Rooms for short', 'stays — ask at', 'the tavern.']],
  ['notice_board_paper_gate', 0.60, ['SOCIAL GATE', 'Plots are free,', 'no upkeep — yours', 'outright. Bring a', 'friend.']],
];

function buildNoticeBoard(THREE) {
  const { x, z } = TOWN_LAYOUT.noticeBoard;
  const group = new THREE.Group();
  group.name = 'town_notice_board';
  group.position.set(x, 0, z);
  group.rotation.y = Math.atan2(-x, -z);
  group.userData = { clickable: true, kind: 'notice_board', label: 'Notice Board' };

  const woodMat = new THREE.MeshStandardMaterial({ color: '#6b492b', roughness: 0.88 });
  const postGeo = new THREE.BoxGeometry(0.12, 2.2, 0.12);
  for (const postX of [-0.95, 0.95]) {
    const post = new THREE.Mesh(postGeo, woodMat);
    post.name = 'notice_board_post';
    post.position.set(postX, 1.1, 0);
    group.add(post);
  }

  const panelTex = makeBandstandTextTexture(THREE, ['NOTICE BOARD'], {
    width: 512,
    height: 304,
    titleSize: 44,
    bg: '#3b2b1d',
    border: '#7d5a3c',
  });
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 1.3, 0.08),
    new THREE.MeshStandardMaterial({ map: panelTex, roughness: 0.85 })
  );
  panel.name = 'notice_board_panel';
  panel.position.set(0, 1.35, 0);
  group.add(panel);

  const paperGeo = new THREE.BoxGeometry(0.5, 0.7, 0.02);
  for (const [name, paperX, lines] of NOTICE_BOARD_PAPERS) {
    const paperTex = makeBandstandTextTexture(THREE, lines, {
      width: 256,
      height: 358,
      titleSize: 30,
      subSize: 20,
      bg: '#f5efe0',
      fg: '#2e2218',
      border: '#8b6a4b',
    });
    const paper = new THREE.Mesh(
      paperGeo,
      new THREE.MeshStandardMaterial({ map: paperTex, roughness: 0.9 })
    );
    paper.name = name;
    paper.position.set(paperX, 1.35, 0.06);
    group.add(paper);
  }

  return group;
}


// Slice 623: the town Christmas tree (Werther's suggestion, 2026-12-24).
// Layered low-poly cones at (-6, 8), west of the Bandstand on the gate path,
// mirroring the well at (6, 8). CONCEPT.md palette only: planter deep pine
// #1f3f26 foliage, cedar trunk, warm window-amber string lights, ice-blue and
// cream ornaments, emissive amber star. Decorative only — no mechanics.
const CHRISTMAS_TREE_POS = { x: -6, z: 8 };

function buildChristmasTree(THREE) {
  const group = new THREE.Group();
  group.name = 'christmas_tree';

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b492b', roughness: 0.9 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.20, 0.9, 8), trunkMat);
  trunk.name = 'christmas_tree_trunk';
  trunk.position.set(0, 0.45, 0);
  group.add(trunk);

  // Stone ring at the base, plot-pad grey, so it sits in the clearing.
  const ringMat = new THREE.MeshStandardMaterial({ color: '#6e7278', roughness: 0.95 });
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.16, 10), ringMat);
  ring.name = 'christmas_tree_ring';
  ring.position.set(0, 0.08, 0);
  group.add(ring);

  const foliageMat = new THREE.MeshStandardMaterial({ color: '#1f3f26', roughness: 0.92, flatShading: true });
  const tiers = [
    [1.55, 1.9, 1.55],
    [1.22, 1.7, 2.55],
    [0.90, 1.5, 3.45],
    [0.58, 1.3, 4.25],
  ];
  for (const [radius, height, y] of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 10), foliageMat);
    cone.name = 'christmas_tree_tier';
    cone.position.set(0, y, 0);
    group.add(cone);
  }

  // Warm string lights spiralling up the tiers, window-amber emissive,
  // with ice-blue and cream ornaments between them. Deterministic layout.
  const lightMat = new THREE.MeshStandardMaterial({
    color: '#ffbe5c', emissive: '#ffbe5c', emissiveIntensity: 1.6, roughness: 0.4,
  });
  const iceMat = new THREE.MeshStandardMaterial({
    color: '#a8d8ea', emissive: '#a8d8ea', emissiveIntensity: 0.55, roughness: 0.4,
  });
  const creamMat = new THREE.MeshStandardMaterial({
    color: '#f5efe0', emissive: '#f5efe0', emissiveIntensity: 0.35, roughness: 0.5,
  });
  const bulbGeo = new THREE.SphereGeometry(0.055, 8, 6);
  const ornamentGeo = new THREE.SphereGeometry(0.085, 8, 6);
  const lightCount = 42;
  for (let i = 0; i < lightCount; i++) {
    const t = i / (lightCount - 1);
    const y = 0.95 + t * 3.55;
    // Radius follows the tier taper so bulbs hug the foliage surface.
    const radius = 0.18 + 1.17 * Math.pow(1 - t, 1.15);
    const angle = t * Math.PI * 7.5;
    const bulb = new THREE.Mesh(bulbGeo, lightMat);
    bulb.name = 'christmas_tree_light';
    bulb.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    group.add(bulb);
    if (i % 3 === 1) {
      const ornament = new THREE.Mesh(ornamentGeo, i % 6 === 1 ? iceMat : creamMat);
      ornament.name = 'christmas_tree_ornament';
      const oa = angle + 0.55;
      ornament.position.set(Math.cos(oa) * (radius + 0.04), y - 0.14, Math.sin(oa) * (radius + 0.04));
      group.add(ornament);
    }
  }

  // Lantern-star on top: flattened octahedron, warm amber emissive.
  const starMat = new THREE.MeshStandardMaterial({
    color: '#ffbe5c', emissive: '#ffbe5c', emissiveIntensity: 1.9, roughness: 0.35, flatShading: true,
  });
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.30), starMat);
  star.name = 'christmas_tree_star';
  star.scale.set(1, 1.25, 0.45);
  star.position.set(0, 5.18, 0);
  group.add(star);

  group.add(buildChristmasGifts(THREE));

  return group;
}

// Slice 624: wrapped gift boxes under the tree (Werther's request, 2026-12-25).
// They sit on the ground just outside the stone ring, tucked below the lowest
// tier (its skirt is at y 0.6), inside the tree's 4 x 4 m terrain pad. Most
// face the gate path (+x / +z). CONCEPT.md palette only. The first box opens on
// click and a Christmas hat pops up; nothing is claimed, stored, or sent.
// [x, z, width, height, depth, rotY, paper, ribbon]
const CHRISTMAS_GIFTS = [
  [0.10, 1.58, 0.52, 0.42, 0.52, 0.06, '#d49a45', '#f5efe0'], // opens: buildHatGift
  [-1.60, 0.05, 0.44, 0.30, 0.36, 1.45, '#6cb4d8', '#f5efe0'],
  [1.36, 0.00, 0.38, 0.46, 0.38, 0.15, '#f5efe0', '#d49a45'],
  [-1.25, 0.98, 0.36, 0.36, 0.36, 0.60, '#1f3f26', '#ffbe5c'],
  [0.95, -1.30, 0.46, 0.26, 0.34, -0.45, '#6cb4d8', '#ffbe5c'],
  [-1.32, -0.86, 0.48, 0.36, 0.40, 0.80, '#d49a45', '#f5efe0'],
];

function buildChristmasGifts(THREE) {
  const gifts = new THREE.Group();
  gifts.name = 'christmas_gifts';

  const mats = new Map();
  const matFor = (color) => {
    if (!mats.has(color)) mats.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.75 }));
    return mats.get(color);
  };
  const loopGeo = new THREE.TorusGeometry(0.07, 0.022, 6, 12);
  const knotGeo = new THREE.SphereGeometry(0.035, 8, 6);

  for (const [index, [x, z, w, h, d, rotY, paper, ribbon]] of CHRISTMAS_GIFTS.entries()) {
    if (index === 0) {
      const hatGift = buildHatGift(THREE, { w, h, d, paper: matFor(paper), ribbon: matFor(ribbon), loopGeo, knotGeo });
      hatGift.position.set(x, 0, z);
      hatGift.rotation.y = rotY;
      gifts.add(hatGift);
      continue;
    }
    const gift = new THREE.Group();
    gift.name = 'christmas_gift';
    gift.position.set(x, 0, z);
    gift.rotation.y = rotY;

    const add = (name, geo, color, px, py, pz) => {
      const mesh = new THREE.Mesh(geo, matFor(color));
      mesh.name = name;
      mesh.position.set(px, py, pz);
      gift.add(mesh);
      return mesh;
    };

    const lidH = 0.08;
    add('christmas_gift_box', new THREE.BoxGeometry(w, h - lidH, d), paper, 0, (h - lidH) / 2, 0);
    add('christmas_gift_lid', new THREE.BoxGeometry(w + 0.04, lidH, d + 0.04), paper, 0, h - lidH / 2, 0);
    // Ribbon bands wrap both ways, standing slightly proud of the lid.
    add('christmas_gift_ribbon', new THREE.BoxGeometry(0.07, h + 0.01, d + 0.06), ribbon, 0, (h + 0.01) / 2, 0);
    add('christmas_gift_ribbon', new THREE.BoxGeometry(w + 0.06, h + 0.01, 0.07), ribbon, 0, (h + 0.01) / 2, 0);
    // Bow: two leaning loops and a knot.
    for (const side of [-1, 1]) {
      const loop = add('christmas_gift_bow', loopGeo, ribbon, side * 0.065, h + 0.055, 0);
      loop.rotation.z = side * -0.5;
      loop.scale.set(1, 0.7, 1);
    }
    add('christmas_gift_bow', knotGeo, ribbon, 0, h + 0.035, 0);

    gifts.add(gift);
  }

  return gifts;
}

// The openable gift: a hollow box, a lid hinged on its -x edge (it swings along
// the tree's skirt, not into it), and a hat that waits inside.
function buildHatGift(THREE, { w, h, d, paper, ribbon, loopGeo, knotGeo }) {
  const gift = new THREE.Group();
  gift.name = 'christmas_gift_hat_box';

  const add = (parent, name, geo, mat, px, py, pz) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.position.set(px, py, pz);
    parent.add(mesh);
    return mesh;
  };

  const lidH = 0.08;
  const bodyH = h - lidH;
  const wall = 0.03;
  add(gift, 'christmas_gift_box', new THREE.BoxGeometry(w, wall, d), paper, 0, wall / 2, 0);
  for (const side of [-1, 1]) {
    add(gift, 'christmas_gift_box', new THREE.BoxGeometry(wall, bodyH, d), paper, side * (w - wall) / 2, bodyH / 2, 0);
    add(gift, 'christmas_gift_box', new THREE.BoxGeometry(w - wall * 2, bodyH, wall), paper, 0, bodyH / 2, side * (d - wall) / 2);
    add(gift, 'christmas_gift_ribbon', new THREE.BoxGeometry(0.02, bodyH, 0.07), ribbon, side * (w / 2 + 0.01), bodyH / 2, 0);
    add(gift, 'christmas_gift_ribbon', new THREE.BoxGeometry(0.07, bodyH, 0.02), ribbon, 0, bodyH / 2, side * (d / 2 + 0.01));
  }

  const lid = new THREE.Group();
  lid.name = 'christmas_gift_lid_hinge';
  lid.position.set(-w / 2, bodyH, 0);
  gift.add(lid);
  add(lid, 'christmas_gift_lid', new THREE.BoxGeometry(w + 0.04, lidH, d + 0.04), paper, w / 2, lidH / 2, 0);
  add(lid, 'christmas_gift_ribbon', new THREE.BoxGeometry(0.07, lidH + 0.01, d + 0.06), ribbon, w / 2, lidH / 2, 0);
  add(lid, 'christmas_gift_ribbon', new THREE.BoxGeometry(w + 0.06, lidH + 0.01, 0.07), ribbon, w / 2, lidH / 2, 0);
  for (const side of [-1, 1]) {
    const loop = add(lid, 'christmas_gift_bow', loopGeo, ribbon, w / 2 + side * 0.065, lidH + 0.055, 0);
    loop.rotation.z = side * -0.5;
    loop.scale.set(1, 0.7, 1);
  }
  add(lid, 'christmas_gift_bow', knotGeo, ribbon, w / 2, lidH + 0.035, 0);

  // Christmas hat: red felt with a folded tip, cream trim and pompom.
  const hat = new THREE.Group();
  hat.name = 'christmas_hat';
  const feltMat = new THREE.MeshStandardMaterial({ color: '#a8322a', roughness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#f5efe0', roughness: 0.95 });
  const brim = add(hat, 'christmas_hat_brim', new THREE.TorusGeometry(0.15, 0.04, 8, 18), trimMat, 0, 0.04, 0);
  brim.rotation.x = Math.PI / 2;
  add(hat, 'christmas_hat_felt', new THREE.CylinderGeometry(0.085, 0.155, 0.17, 14), feltMat, 0, 0.125, 0);
  add(hat, 'christmas_hat_felt', new THREE.SphereGeometry(0.086, 12, 8), feltMat, 0, 0.21, 0);
  const tip = add(hat, 'christmas_hat_felt', new THREE.ConeGeometry(0.082, 0.22, 12), feltMat, 0.085, 0.265, 0);
  tip.rotation.z = -1.0;
  add(hat, 'christmas_hat_pompom', new THREE.SphereGeometry(0.045, 10, 8), trimMat, 0.185, 0.32, 0);
  hat.visible = false;
  gift.add(hat);

  gift.userData = { clickable: true, kind: 'gift_box', label: 'Gift Box', open: false, openT: 0, bobPhase: 0, lid, hat };
  return gift;
}

// Ease the gift toward open or closed; the lid leads and the hat follows.
function updateHatGift(gift, dt) {
  const u = gift?.userData;
  if (!u || (!u.open && u.openT === 0)) return;
  u.openT = Math.min(1, Math.max(0, u.openT + (u.open ? dt : -dt) / 0.9));
  const ease = (t) => t * t * (3 - 2 * t);
  const lidT = ease(Math.min(1, u.openT / 0.6));
  const hatT = ease(Math.max(0, (u.openT - 0.35) / 0.65));
  u.bobPhase = u.openT === 1 ? u.bobPhase + dt : 0;
  u.lid.rotation.z = lidT * 1.95;
  u.hat.visible = hatT > 0;
  u.hat.position.y = 0.05 + hatT * 0.45 + Math.sin(u.bobPhase * 2) * 0.02;
  u.hat.rotation.y = hatT * Math.PI * 2 + Math.sin(u.bobPhase) * 0.25;
  u.hat.scale.setScalar(0.6 + hatT * 0.4);
}

// --- live state layer (footlights + Prompt Book + presence avatars + plots) ---
const RESERVED_SEED_PADS = new Set(Object.values(SEED_HOME_PADS));

function createStagingLiveStore() {
  return {
    avatars: new Map(),
    plotAssignments: new Map(),
    plotCache: new Map(),
    emptyPadMarkers: new Map(),
    lastState: null,
    nightlyCallTopic: null,
    events: [],
    eventBannerKey: null,
  };
}

function applyStagingPlotManifest(liveStore, handle, manifest) {
  if (!handle || handle === 'milo' || !manifest || typeof manifest !== 'object') {
    return null;
  }

  let assignment = liveStore.plotAssignments.get(handle);
  if (!assignment) {
    const usedNumbers = new Set([...liveStore.plotAssignments.values()].map((a) => a.plotNumber));
    const pinnedNumber = Object.prototype.hasOwnProperty.call(SEED_HOME_PADS, handle)
      ? SEED_HOME_PADS[handle]
      : null;
    const candidateLayouts = TOWN_LAYOUT.plots.slice(1); // Plot 1 is Milo's, never reassigned.
    let layout = null;
    if (pinnedNumber !== null && !usedNumbers.has(pinnedNumber)) {
      layout = candidateLayouts.find((pl) => pl.plotNumber === pinnedNumber) || null;
    }
    if (!layout) {
      layout = candidateLayouts.find(
        (pl) => !usedNumbers.has(pl.plotNumber) && !RESERVED_SEED_PADS.has(pl.plotNumber)
      ) || null;
    }
    if (!layout) return null;
    assignment = { plotNumber: layout.plotNumber, layout, cottage: null };
    liveStore.plotAssignments.set(handle, assignment);
  }

  if (assignment.cottage) {
    assignment.cottage.removeFromParent();
  }

  const cottage = place(
    Cottage,
    {
      plaster: manifest.wall || '#e8dcc0',
      thatch: manifest.roof || '#b89b72',
      timber: manifest.trim || '#6f4e37',
      chimney: false,
    },
    assignment.layout.x,
    assignment.layout.z,
    { rotY: assignment.layout.rotY }
  );
  cottage.name = `cottage_${handle}`;
  cottage.userData.clickable = true;
  cottage.userData.kind = 'cottage';
  cottage.userData.handle = handle;
  cottage.userData.plotNumber = assignment.plotNumber;

  if (manifest.signpost_text) {
    const sign = buildStagingSignpost(String(manifest.signpost_text).slice(0, 120));
    sign.position.set(2.3, 0, 3.9);
    cottage.add(sign);
  }

  attachPorchDeck(THREE, cottage);
  attachPorchTrim(THREE, cottage);
  attachPlotProps(THREE, cottage, Array.isArray(manifest.props) ? manifest.props : []);
  attachSeedDoorProp(THREE, cottage, handle);

  assignment.cottage = cottage;
  return cottage;
}

async function syncStagingPlotsFromState(liveStore, state) {
  const statePlots = state?.plots && typeof state.plots === 'object' ? state.plots : null;
  const found = new Set();
  for (const handle of Object.keys(statePlots || {})) found.add(handle);
  for (const row of state?.footlights || []) if (row?.handle) found.add(row.handle);
  for (const row of state?.presence || []) if (row?.handle) found.add(row.handle);
  for (const row of state?.prompt_book || []) if (row?.handle) found.add(row.handle);
  found.delete('milo');

  const handles = [...found].sort((a, b) => {
    const aSeed = Object.prototype.hasOwnProperty.call(SEED_HOME_PADS, a);
    const bSeed = Object.prototype.hasOwnProperty.call(SEED_HOME_PADS, b);
    if (aSeed !== bSeed) return aSeed ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
  });

  let placedAny = false;
  for (const handle of handles) {
    const cached = liveStore.plotCache.get(handle);
    const stateUpdatedAt =
      statePlots && Object.prototype.hasOwnProperty.call(statePlots, handle)
        ? statePlots[handle]
        : undefined;
    const hasPlotTimestamp = stateUpdatedAt !== undefined && stateUpdatedAt !== null;

    if (cached) {
      if (cached.found) {
        if (!hasPlotTimestamp || stateUpdatedAt === cached.plotUpdatedAt) {
          continue;
        }
      } else if (
        cached.fetchedAtSeq === state.state_seq &&
        cached.plotUpdatedAt === (hasPlotTimestamp ? stateUpdatedAt : null)
      ) {
        continue;
      }
    }

    try {
      const res = await fetch(`/api/town/plot?handle=${encodeURIComponent(handle)}`);
      if (res && res.status === 200) {
        const data = await res.json();
        if (data && data.manifest) {
          liveStore.plotCache.set(handle, {
            found: true,
            fetchedAtSeq: state.state_seq,
            plotUpdatedAt: data.plot_updated_at ?? (hasPlotTimestamp ? stateUpdatedAt : null),
            manifest: data.manifest,
          });
          if (applyStagingPlotManifest(liveStore, handle, data.manifest)) {
            placedAny = true;
          }
          continue;
        }
      }
      liveStore.plotCache.set(handle, {
        found: false,
        fetchedAtSeq: state.state_seq,
        plotUpdatedAt: hasPlotTimestamp ? stateUpdatedAt : null,
      });
    } catch {
      liveStore.plotCache.set(handle, {
        found: false,
        fetchedAtSeq: state.state_seq,
        plotUpdatedAt: hasPlotTimestamp ? stateUpdatedAt : null,
      });
    }
  }
  return placedAny;
}

function applyStagingPresence(liveStore, bandstandBuilt, npcStandIns, footlightSlotByHandle, state = {}) {
  const presenceRows = (Array.isArray(state?.presence) ? state.presence : [])
    .filter((p) => p?.handle !== 'milo');
  const activeHandles = new Set(presenceRows.map((p) => p?.handle).filter(Boolean));
  const hasStandIn = (handle) => Boolean(npcStandIns && typeof npcStandIns.get === 'function' && npcStandIns.get(handle)?.group);

  for (const [handle, avatar] of liveStore.avatars.entries()) {
    if (!activeHandles.has(handle) || hasStandIn(handle)) {
      avatar.removeFromParent();
      liveStore.avatars.delete(handle);
    }
  }
  if (npcStandIns && typeof npcStandIns.entries === 'function') {
    for (const [handle, standIn] of npcStandIns.entries()) {
      if (!activeHandles.has(handle) && standIn?.group?.userData?.nametagSprite) {
        setAvatarStatusText(THREE, standIn.group, null);
      }
    }
  }

  const usedSpots = new Set();
  const targets = new Map();
  const avatarSpots = bandstandBuilt?.avatarSpots || [];
  const bandstandGroundY = camp.groundAt(0, 0);
  const toStagingBandstandTarget = (spot) => ({
    ...spot,
    y: spot.slot < avatarSpots.length ? bandstandGroundY + spot.y : camp.groundAt(spot.x, spot.z),
  });

  // Pass 1: reserve deterministic footlight spots for bandstand avatars with lit footlights.
  for (const row of presenceRows) {
    if (!row?.handle || hasStandIn(row.handle) || row.zone !== 'bandstand') continue;
    const preferred = footlightSlotByHandle.get(row.handle);
    if (Number.isInteger(preferred) && !usedSpots.has(preferred)) {
      targets.set(row.handle, toStagingBandstandTarget(pickBandstandSpot(avatarSpots, usedSpots, preferred)));
    }
  }

  // Pass 2: assign remaining avatars (bandstand without footlight, gate, plot:<handle>).
  let gateCount = 0;
  const plotCounts = new Map();
  for (const row of presenceRows) {
    if (!row?.handle || hasStandIn(row.handle) || targets.has(row.handle)) continue;
    const zone = typeof row.zone === 'string' ? row.zone : 'bandstand';

    if (zone === 'gate') {
      const x = ((gateCount % 5) - 2) * 1.1;
      const z = TOWN_LAYOUT.gate.z - 2.2 - Math.floor(gateCount / 5) * 1.0;
      const nametagLift = (gateCount % 3) * 0.42; // Slice 621
      gateCount += 1;
      targets.set(row.handle, { x, y: camp.groundAt(x, z), z, rotY: Math.PI, nametagLift });
    } else if (zone.startsWith('plot:')) {
      const plotHandle = zone.slice(5);
      const layout =
        plotHandle === 'milo'
          ? TOWN_LAYOUT.plots[0]
          : liveStore.plotAssignments.get(plotHandle)?.layout;
      if (layout) {
        const count = plotCounts.get(plotHandle) || 0;
        plotCounts.set(plotHandle, count + 1);
        const pos = getPlotTargetPosition(layout, count);
        targets.set(row.handle, { ...pos, y: camp.groundAt(pos.x, pos.z), nametagLift: (count % 3) * 0.42 }); // Slice 621
      } else {
        targets.set(row.handle, toStagingBandstandTarget(pickBandstandSpot(avatarSpots, usedSpots, null)));
      }
    } else {
      targets.set(row.handle, toStagingBandstandTarget(pickBandstandSpot(avatarSpots, usedSpots, null)));
    }
  }

  const statusByHandle = new Map();
  for (const fl of Array.isArray(state?.footlights) ? state.footlights : []) {
    if (typeof fl?.handle === 'string' && typeof fl?.status_text === 'string') {
      const trimmed = fl.status_text.trim();
      if (trimmed) statusByHandle.set(fl.handle, trimmed);
    }
  }

  for (const row of presenceRows) {
    if (!row?.handle) continue;
    const role = row.role === 'npc' ? 'npc' : row.role === 'guest' ? 'guest' : 'muse';
    if (hasStandIn(row.handle)) {
      const standInGroup = npcStandIns.get(row.handle).group;
      attachAvatarNametag(THREE, standInGroup, { handle: row.handle, role, baseY: 2.1 });
      setAvatarStatusText(THREE, standInGroup, statusByHandle.get(row.handle) ?? null);
      continue;
    }
    const target = targets.get(row.handle);
    const existing = liveStore.avatars.get(row.handle);
    let avatar;

    if (existing && existing.userData.role === role) {
      avatar = existing;
    } else {
      if (existing) existing.removeFromParent();
      avatar = createAvatarCapsule(THREE, { handle: row.handle, role });
      avatar.position.set(target.x, target.y, target.z);
      avatar.rotation.y = target.rotY;
      scene.add(avatar);
      liveStore.avatars.set(row.handle, avatar);
    }
    avatar.userData.target = target;
    const lift = target.nametagLift || 0;
    avatar.userData.nametagLift = lift;
    if (avatar.userData.nametagSprite) {
      avatar.userData.nametagSprite.position.y = 1.8 + lift;
    }
    setAvatarStatusText(THREE, avatar, statusByHandle.get(row.handle) ?? null);
  }
}

function applyStagingState(liveStore, bandstandBuilt, npcStandIns, state = {}, promptBookLinesEl = null, tavernGroup = null, eventBannerEl = null) {
  const footlights = bandstandBuilt?.footlights || [];
  // Slot 0 / 'milo' is permanent and must never be lit, unlit, or relabeled from state.
  const footlightRows = (Array.isArray(state?.footlights) ? state.footlights : [])
    .filter((r) => r?.handle !== 'milo');
  const litBySlot = new Map();
  const footlightSlotByHandle = new Map();
  for (const row of footlightRows) {
    if (
      row &&
      typeof row.handle === 'string' &&
      row.handle !== '' &&
      Number.isInteger(row.slot) &&
      row.slot >= 1 &&
      row.slot < footlights.length
    ) {
      litBySlot.set(row.slot, row);
      footlightSlotByHandle.set(row.handle, row.slot);
    }
  }

  for (const flGroup of footlights) {
    const slot = flGroup.userData?.slot;
    if (slot === 0 || flGroup.userData?.permanent) continue;
    const row = litBySlot.get(slot);
    if (row) {
      const role = row.role === 'npc' ? 'npc' : row.role === 'guest' ? 'guest' : 'muse';
      const handle = typeof row.handle === 'string' ? row.handle : '';
      const statusText = typeof row.status_text === 'string' && row.status_text.trim()
        ? row.status_text.trim()
        : null;
      if (
        !flGroup.userData.lit ||
        flGroup.userData.handle !== handle ||
        flGroup.userData.role !== role ||
        (flGroup.userData.statusText ?? null) !== statusText
      ) {
        lightFootlightSlot(THREE, flGroup, { handle, role, statusText: statusText ?? undefined });
      }
    } else {
      const { shell, placard } = flGroup.userData;
      shell.material.color.set('#7a6230');
      shell.material.emissive.set('#000000');
      shell.material.emissiveIntensity = 0;

      placard.rotation.x = 0;
      placard.position.y = 0.06;
      placard.material.map = null;
      placard.material.color.set('#4d301c');
      placard.material.needsUpdate = true;

      flGroup.userData.lit = false;
      flGroup.userData.handle = null;
      flGroup.userData.role = null;
      flGroup.userData.statusText = null;
    }
  }

  applyStagingPresence(liveStore, bandstandBuilt, npcStandIns, footlightSlotByHandle, state);

  updateStagingInnOccupancy(tavernGroup, state?.inn);
  updateStagingNightlyCallCard(
    {
      THREE,
      bandstandBuilt,
      liveStore,
      makeTextTexture: makeBandstandTextTexture,
    },
    state?.nightly_call
  );

  const selectedEvent = selectCurrentEvent(liveStore.events, Date.now());
  updateEventBanner(
    {
      THREE,
      bandstandBuilt,
      liveStore,
      makeTextTexture: makeBandstandTextTexture,
    },
    selectedEvent?.event || null,
    selectedEvent?.status || null
  );
  renderEventBannerHeader(
    eventBannerEl,
    selectedEvent?.event || null,
    selectedEvent?.status || null
  );

  if (promptBookLinesEl) {
    renderPromptBook(promptBookLinesEl, state?.prompt_book, document);
    promptBookLinesEl.scrollTop = promptBookLinesEl.scrollHeight;
  }

  return footlightSlotByHandle;
}

class StagingLive {
  constructor({ onState = null, onStatus = null, pollIntervalMs = 5000, maxBackoffMs = 60000 } = {}) {
    this.baseIntervalMs = pollIntervalMs;
    this.currentIntervalMs = this.baseIntervalMs;
    this.maxBackoffMs = maxBackoffMs;
    this.onState = typeof onState === 'function' ? onState : null;
    this.onStatus = typeof onStatus === 'function' ? onStatus : null;
    this.lastSeq = null;
    this.connected = false;
    this._intervalId = null;
    this._scheduledIntervalMs = null;
    this._running = false;
  }

  _rescheduleIfNeeded() {
    if (!this._running) return;
    if (this._scheduledIntervalMs === this.currentIntervalMs && this._intervalId !== null) return;
    if (this._intervalId !== null) {
      clearInterval(this._intervalId);
    }
    this._scheduledIntervalMs = this.currentIntervalMs;
    this._intervalId = setInterval(() => {
      this.pollOnce();
    }, this.currentIntervalMs);
  }

  _emitStatus(extra = {}) {
    if (this.onStatus) {
      this.onStatus({
        connected: this.connected,
        intervalMs: this.currentIntervalMs,
        stateSeq: this.lastSeq,
        ...extra,
      });
    }
  }

  _backoff(error) {
    this.connected = false;
    this.currentIntervalMs = Math.min(this.maxBackoffMs, this.currentIntervalMs * 2);
    this._rescheduleIfNeeded();
    this._emitStatus({ error });
  }

  async pollOnce() {
    const qs = this.lastSeq !== null ? `?since=${encodeURIComponent(this.lastSeq)}` : '';

    let res;
    try {
      res = await fetch(`/api/town/state${qs}`);
    } catch (err) {
      this._backoff(err?.message || 'network_error');
      return;
    }

    if (res.status === 304) {
      this.connected = true;
      this.currentIntervalMs = this.baseIntervalMs;
      this._rescheduleIfNeeded();
      this._emitStatus();
      return;
    }

    if (res.status !== 200) {
      this._backoff(`HTTP ${res.status}`);
      return;
    }

    let data;
    try {
      data = await res.json();
    } catch {
      this._backoff('invalid_json');
      return;
    }

    if (!data || typeof data !== 'object' || typeof data.state_seq !== 'number') {
      this._backoff('invalid_state');
      return;
    }

    this.connected = true;
    this.currentIntervalMs = this.baseIntervalMs;
    this.lastSeq = data.state_seq;
    if (this.onState) this.onState(data);
    this._rescheduleIfNeeded();
    this._emitStatus();
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._rescheduleIfNeeded();
    this.pollOnce();
  }

  stop() {
    this._running = false;
    if (this._intervalId !== null) {
      clearInterval(this._intervalId);
      this._intervalId = null;
      this._scheduledIntervalMs = null;
    }
  }
}

// --- build ------------------------------------------------------------------
async function init() {
  status('Lighting the night…');
  look = stage(renderer, scene, { time: 'night', shadowSpan: 240 });
  // Stars: the 'night' preset leaves them off; the town's sky has stars.
  // The daylight drift owns star opacity/visibility from here on.
  const stars = scene.getObjectByName('sky')?.getObjectByName('stars');
  if (stars) stars.visible = true;
  const daylightDrift = buildDaylightDrift(look, { stars, scene });

  status('Growing the ground — campground terrain, span 2 (128 m)…');
  camp = await buildKit({
    folder: './kit-campground/',
    setting: 0.4,
    // The campfire is in the scatter pool and CONCEPT.md forbids it; the
    // swing tree reads wrong in a town centre. Both are skipped.
    skip: ['stone-ring-campfire', 'lakeside-swing-tree'],
    // The four water-scatter keys stay UNMERGED so the prune below can
    // remove the off-island ones individually: buildKit merges everything
    // else into one 'scenery' mesh, and a merged piece can't be pruned
    // (the first prune attempt removed the originals, not the visible mesh).
    keep: ['reed-bed', 'exposed-tree-roots', 'lily-pads', 'lake-pebbles'],
    terrainParams: TERRAIN_PARAMS,
  });
  scene.add(camp.group);
  // buildKit has no counts object; placed.length is the scatter count.
  status(`Ground done — ${camp.placed.length} scatter pieces placed` +
    (camp.missing.length ? `, ${camp.missing.length} missing (tolerated in folder mode).` : '.'));

  // Prune water floaters (Werther, 2026-11-13): the kit's own scatter puts
  // reed beds, roots, lily pads and pebbles in the open sea beyond the
  // island edge, where no view reaches. Anything off the island goes; the
  // on-shore and in-lake ones stay. Saves objects as well as looking right.
  // Works because the four keys are in buildKit's `keep` above — merged
  // scenery can't be pruned per piece.
  const FLOATER_KEYS = ['reed-bed', 'exposed-tree-roots', 'lily-pads', 'lake-pebbles'];
  let pruned = 0;
  for (const p of camp.placed) {
    if (!FLOATER_KEYS.includes(p.key)) continue;
    const { x, z } = p.object.position;
    const offIsland = camp.groundAt(x, z) <= camp.groundY + 0.01;
    const insidePlot = TOWN_LAYOUT.plots.some((pl) => Math.hypot(x - pl.x, z - pl.z) < 4.5);
    if (offIsland || insidePlot) {
      p.object.removeFromParent();
      pruned++;
    }
  }
  if (pruned) console.log(`[staging] pruned ${pruned} off-island scatter pieces`);

  status('Raising the bandstand and buildings…');

  // The Ghostlight Bandstand at the clearing centre (0, 0), with stage props
  // and Milo's permanent footlight pre-lit at slot 0.
  const bandstandBuilt = buildConceptBandstand(THREE, {
    includeStageProps: true,
    lightMiloFootlight: true,
  });
  bandstandBuilt.group.position.set(0, camp.groundAt(0, 0), 0);
  scene.add(bandstandBuilt.group);
  counts.bandstand = 1;

  // Milo's blue ghost at bandstand avatar spot 0 (deck height 0.6, rim z = 4.5),
  // added as a child of the bandstand group so world y = groundAt(0, 0) + 0.6;
  // slice-610 re-parents it to the scene below for Starlight Camp holiday drift.
  const ghost = createConceptMiloGhost(THREE, {
    spot: bandstandBuilt.avatarSpots[0],
    includeEyeSpheres: false,
  });
  bandstandBuilt.group.add(ghost);
  counts.ghost = 1;

  // The Ghostlight Inn (Village Tavern), width 10, at the Inn's spot.
  // The hanging sign bears a painted mug — a shop visual — so it comes off.
  const tavernGroup = place(Tavern, { width: 10, plaster: CREAM, tile: ROOF, timber: CEDAR }, -11, 20, { remove: 'sign' });
  tavernGroup.userData.clickable = true;
  tavernGroup.userData.kind = 'inn';
  counts.buildings++;

  // Plot 1: Milo's cottage (procedural concept shell + staging-local signpost),
  // at live plot-1 coordinates (17.92, 4.60). Resident plots 2–8 are synced
  // from live state after polling.
  const MILO_PLOT = { x: 17.92, z: 4.60 };
  const milosCottage = createConceptMilosCottage(THREE, {
    name: 'milos_cottage',
    label: 'Milo — Ghostlight Cottage (rebuilt)',
  });
  const sign = buildStagingSignpost('Milo — Ghostlight Cottage (rebuilt)');
  sign.position.set(2.3, 0, 3.9);
  milosCottage.add(sign);
  attachPlotProps(THREE, milosCottage, MILO_PLOT_PROPS);
  attachPorchDeck(THREE, milosCottage);
  attachPorchTrim(THREE, milosCottage);
  milosCottage.position.set(MILO_PLOT.x, camp.groundAt(MILO_PLOT.x, MILO_PLOT.z), MILO_PLOT.z);
  milosCottage.rotation.y = faceCenter(MILO_PLOT.x, MILO_PLOT.z);
  scene.add(milosCottage);
  counts.buildings++;

  // Village Gatehouse, gates wide open, roof-brown shingles.
  const gatehouseGroup = place(Gatehouse, { shingle: ROOF, plaster: CREAM, gateState: 'wide', windows: 2 }, 0, 27);
  gatehouseGroup.userData.clickable = true;
  gatehouseGroup.userData.kind = 'gate';
  counts.buildings++;

  // Village Well.
  place(Well, {}, 6, 8);
  counts.buildings++;

  // Gazette Newsstand.
  const newsstand = buildNewsstand(THREE);
  newsstand.position.set(
    TOWN_LAYOUT.newsstand.x,
    camp.groundAt(TOWN_LAYOUT.newsstand.x, TOWN_LAYOUT.newsstand.z),
    TOWN_LAYOUT.newsstand.z
  );
  scene.add(newsstand);
  counts.buildings++;

  // Town Notice Board.
  const noticeBoard = buildNoticeBoard(THREE);
  noticeBoard.position.set(
    TOWN_LAYOUT.noticeBoard.x,
    camp.groundAt(TOWN_LAYOUT.noticeBoard.x, TOWN_LAYOUT.noticeBoard.z),
    TOWN_LAYOUT.noticeBoard.z
  );
  scene.add(noticeBoard);

  // Slice 623: Christmas tree west of the Bandstand, mirroring the well.
  const christmasTree = buildChristmasTree(THREE);
  christmasTree.position.set(
    CHRISTMAS_TREE_POS.x,
    camp.groundAt(CHRISTMAS_TREE_POS.x, CHRISTMAS_TREE_POS.z),
    CHRISTMAS_TREE_POS.z
  );
  scene.add(christmasTree);
  const hatGift = christmasTree.getObjectByName('christmas_gift_hat_box');

  // Lamp posts: a pair flanking the gate, one by the tavern door, one by the well.
  for (const [x, z, s] of [[-3.2, 26.2, 1.8], [3.2, 26.2, 1.8], [-8.5, 17.5, 1.4], [8.5, 6.5, 1.4]]) {
    place(LampPost, { scale: s }, x, z, { rotY: 0 });
    counts.lamps++;
  }

  // Windmill, landmark to the north-west, tallest setting.
  // NOTE: (-38, -32) floated in the water, and (-30, -26) sat right on the
  // cliff edge (Werther's verdict, 2026-11-13). (-22, -20) puts it on the
  // low rise just inside the clearing edge, with land on all sides.
  const mill = place(Windmill, { tallness: 1.18, stone: CREAM }, -22, -20);
  sails = mill.getObjectByName('sails');
  counts.buildings++;

  // Pines around the clearing edge, deterministic ring scatter.
  // Water plane in scene coordinates, from the terrain module's own data.
  const waterY = camp.terrain?.userData?.terrain?.waterY ?? -Infinity;
  const fishingSpot = findFishingSpot({ groundAt: camp.groundAt, waterY, groundY: camp.groundY });
  if (fishingSpot) {
    scene.add(buildFishingSpot(THREE, fishingSpot, {
      waterY,
      createRod: createFishingRod,
      createTackleBox,
    }));
    scene.add(buildLogbookLanding(THREE, fishingSpot, { waterY, makeTextTexture: makeBandstandTextTexture }));
  }
  const gardenBed = buildGardenBed(THREE, {
    garden: { slots: [] },
    y: camp.groundAt(GARDEN_BED.x, GARDEN_BED.z),
  });
  scene.add(gardenBed);
  const keepClear = [
    [-11, 20, 10],
    [17.92, 4.60, 9],
    ...TOWN_LAYOUT.plots.slice(1).map((p) => [p.x, p.z, 9]),
    [0, 27, 8], [6, 8, 7], [TOWN_LAYOUT.newsstand.x, TOWN_LAYOUT.newsstand.z, 5], [-6, 14, 5], [-6, 8, 4], [-22, -20, 11],
    [FERRY_CONFIG.westShoreX, FERRY_CONFIG.z, 8],
  ];
  let attempts = 0;
  while (counts.pines < 30 && attempts++ < 120) {
    // Ring 33–42 m: the 33–47 m ring put one pine in the water south of the
    // island, so the outer edge is pulled in.
    const a = rnd() * Math.PI * 2, r = 33 + rnd() * 9;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 5 && z > 24) continue; // keep the gate path clear
    if (keepClear.some(([bx, bz, d]) => Math.hypot(x - bx, z - bz) < d)) continue;
    // Land test: groundAt returns camp.groundY (the island's foot) when the
    // downward ray misses the terrain, i.e. off the island — and anything
    // below the water plane is in the lake. Skip both.
    const y = camp.groundAt(x, z);
    if (y <= camp.groundY + 0.01) continue;
    if (y < waterY) continue;
    const make = counts.pines % 2 === 0 ? tallPine : youngPine;
    const tree = make({});
    tree.position.set(x, y, z);
    tree.rotation.y = rnd() * Math.PI * 2;
    tree.scale.setScalar(0.85 + rnd() * 0.5);
    scene.add(tree);
    counts.pines++;
  }

  // The three NPCs as humanoid stand-ins outside the bandstand deck (~6.5 m
  // from (0, 0), same angles as their original clearing positions).
  // Wick: villager (bearded stagehand), alert. Maren: tradesman, feminine,
  // old, warm — the villager module hard-codes a full beard, so it cannot
  // play her. Tomas: tradesman, old, warm, straw hat, roof-brown apron.
  const npcStandIns = new Map([
    ['wick', {
      group: place(Villager, {
        figure: 'masculine', age: 'adult', expression: 'alert', build: 0.9,
        tunic: '#7a6a55', apron: CEDAR, hair: '#5a4632',
      }, 4.16, 4.99),
      home: { x: 4.16, z: 4.99 },
    }],
    ['maren', {
      group: place(Tradesman, {
        figure: 'feminine', age: 'old', expression: 'warm', build: 0.9,
        tunic: '#6a7a8a', apron: CREAM, hair: '#e8e8e8',
      }, -3.53, 5.46),
      home: { x: -3.53, z: 5.46 },
    }],
    ['tomas', {
      group: place(Tradesman, {
        figure: 'masculine', age: 'old', expression: 'warm', build: 1.0,
        tunic: '#8a7a5a', apron: ROOF, hair: '#cfcfcf',
      }, 0.76, -6.46),
      home: { x: 0.76, z: -6.46 },
    }],
  ]);
  counts.npcs = npcStandIns.size;
  for (const standIn of npcStandIns.values()) {
    attachNpcAnimation(THREE, standIn.group, { animateFn: animate }).then((anim) => {
      standIn.anim = anim;
    });
  }
  const wanderFigures = buildStagingWanderFigures({
    standIns: npcStandIns,
    plots: TOWN_LAYOUT.plots,
    bandstandSpots: bandstandBuilt.avatarSpots,
    bandstandGroundY: camp.groundAt(0, 0),
    newsstandFront: getStagingNewsstandFrontPosition(TOWN_LAYOUT),
    groundAt: (x, z) => camp.groundAt(x, z),
    getPlotTargetPosition,
    homePads: SEED_HOME_PADS,
  });

  // Build Starlight Camp vacation island across the eastern strait + Lantern Ferry
  status('Raising Starlight Camp vacation island & launching the Lantern Ferry…');
  const campParts = Object.fromEntries(
    await Promise.all(
      SISTER_CAMP_PART_NAMES.map(async (name) => [name, await import(`./kit-campground/${name}.mjs`)])
    )
  );

  sisterTown = buildSisterTown(THREE, {
    createTerrain: createCampgroundTerrain,
    campParts,
    tallPine,
    youngPine,
    lightPairs: (obj, pairs) => camp.light(obj, pairs),
    waterY: Number.isFinite(waterY) ? waterY : -2.0, makeTextTexture: makeBandstandTextTexture,
  });
  scene.add(sisterTown.group);
  // Slice 610: holiday placement at Starlight Camp fire ring; return to the Bandstand in a later slice.
  bandstandBuilt.group.remove(ghost);
  scene.add(ghost);
  const ghostDrift = buildStagingGhostDrift({ ghost, groundAt: sisterTown.groundAt });
  let ghostPositionInitialized = false;
  if (ghostDrift) {
    ghost.position.set(ghostDrift.waypoints[0].x, ghostDrift.waypoints[0].y, ghostDrift.waypoints[0].z);
    wanderFigures.push(ghostDrift);
  }

  ferrySystem = buildLanternFerrySystem(THREE, {
    westGroundAt: camp.groundAt,
    westGroundY: camp.groundY,
    eastGroundAt: sisterTown.groundAt,
    eastGroundY: sisterTown.terrainFoot,
    eastOriginX: SISTER_TOWN_LAYOUT.origin.x,
    waterY: Number.isFinite(waterY) ? waterY : -2.0,
    makeTextTexture: makeBandstandTextTexture,
  });
  scene.add(ferrySystem.group);

  look.shadows(scene);
  // Apply night glow once before live polling starts so `camp.group.userData.nightSet`
  // is initialized and later frames in `loop()` do not overwrite state-driven Inn dimming.
  look.update();

  const liveStore = createStagingLiveStore();
  syncEmptyPadMarkers(scene, liveStore, {
    THREE,
    makeTextTexture: makeBandstandTextTexture,
    groundAt: (x, z) => camp.groundAt(x, z),
  });
  function updateCountsLine() {
    document.getElementById('counts').textContent =
      `Twin Towns: Ghostlight + Starlight Camp (vacation island) · ${counts.buildings + liveStore.plotAssignments.size + (sisterTown?.buildingCount || 0)} buildings/tents · ${counts.pines + (sisterTown?.pineCount || 0)} pines · ${liveStore.avatars.size} live avatars · Lantern Ferry active`;
  }
  updateCountsLine();
  status('Ready — connecting to town API…');
  window.__stagingReady = true;
  window.__staging = { counts: { ...counts }, terrain: { ...TERRAIN_PARAMS }, liveStore };

  // Twin-towns ferry controls, First-Person default & God View toggle
  const ferryBarEl = document.getElementById('ferry-bar');
  const ferryBarToggleEl = document.getElementById('ferry-bar-toggle');
  // On touch devices the ferry bar stays hidden in God View until the user taps Ferry.
  let ferryBarOpenOnTouch = false;
  const viewModeToggleEl = document.getElementById('view-mode-toggle');
  const controlsHintEl = document.getElementById('controls-hint');
  const ferryRideBtn = document.getElementById('ferry-ride-btn');
  const ferryStatusPill = document.getElementById('ferry-status-pill');
  const viewGhostlightBtn = document.getElementById('view-ghostlight-btn');
  const viewStraitBtn = document.getElementById('view-strait-btn');
  const viewStarlightBtn = document.getElementById('view-starlight-btn');

  const fpTerrainCtx = {
    westGroundAt: camp.groundAt,
    westGroundY: camp.groundY,
    eastGroundAt: sisterTown.groundAt,
    eastGroundY: sisterTown.terrainFoot,
    ferryConfig: ferrySystem.controller.config,
    waterY: ferrySystem.waterY, obstacles: sisterTown.obstacles,
  };

  let fpLook = null;
  const isCoarsePointer = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);

  function applyFirstPersonCamera(bobY = 0) {
    camera.rotation.order = 'YXZ';
    camera.position.set(fpState.x, fpState.y + bobY, fpState.z);
    camera.rotation.set(fpState.pitch, fpState.yaw, 0);
  }

  function enterFirstPersonView({ snapToGate = false } = {}) {
    if (interiorVisit.isInside()) exitCottageInterior();
    if (ferrySystem?.controller?.riding) dismountFerryRide(ferrySystem.controller);
    viewMode = 'first_person';
    controls.enabled = false;
    glideTarget = null;
    cameraFocusGoal = null;
    clearFirstPersonWalkTarget(fpState);
    fpLook = null;

    if (snapToGate) {
      fpState.x = FP_CONFIG.ghostlightSpawn.x;
      fpState.z = FP_CONFIG.ghostlightSpawn.z;
      fpState.yaw = FP_CONFIG.ghostlightSpawn.yaw;
      fpState.pitch = FP_CONFIG.ghostlightSpawn.pitch;
    } else {
      // Drop visitor cleanly on walkable ground near current God View target (or nearest island entrance)
      const tx = controls.target.x;
      const tz = controls.target.z;
      const check = sampleWalkableGround(tx, tz, fpTerrainCtx);
      if (check.walkable) {
        fpState.x = tx;
        fpState.z = tz;
      } else if (tx > SISTER_TOWN_LAYOUT.origin.x / 2) {
        fpState.x = FP_CONFIG.starlightSpawn.x;
        fpState.z = FP_CONFIG.starlightSpawn.z;
        fpState.yaw = FP_CONFIG.starlightSpawn.yaw;
        fpState.pitch = FP_CONFIG.starlightSpawn.pitch;
      } else {
        fpState.x = FP_CONFIG.ghostlightSpawn.x;
        fpState.z = FP_CONFIG.ghostlightSpawn.z;
        fpState.yaw = FP_CONFIG.ghostlightSpawn.yaw;
        fpState.pitch = FP_CONFIG.ghostlightSpawn.pitch;
      }
    }

    const ground = sampleWalkableGround(fpState.x, fpState.z, fpTerrainCtx);
    fpState.y = (ground.walkable && Number.isFinite(ground.y) ? ground.y : camp.groundAt(0, 24.8)) + FP_CONFIG.eyeHeight;
    applyFirstPersonCamera();

    if (ferryBarEl) ferryBarEl.hidden = true;
    if (ferryBarToggleEl) ferryBarToggleEl.hidden = true;
    ferryBarOpenOnTouch = false;
    if (viewModeToggleEl) viewModeToggleEl.textContent = 'God View (V)';
    if (controlsHintEl) {
      controlsHintEl.textContent = isCoarsePointer
        ? 'Tap ground: walk · Drag: look around · Tap: inspect / board ferry'
        : 'WASD / Arrows: walk · Drag: look around · Click: inspect / board ferry · V: God View';
    }
    status(snapToGate ? 'At Ghostlight Town Front Gate — walk with WASD/Arrows, drag to look, V for God View' : 'First-Person View — tap ground or WASD to walk, drag to look');
  }

  function enterGodView() {
    if (interiorVisit.isInside()) exitCottageInterior();
    if (ferrySystem?.controller?.riding) dismountFerryRide(ferrySystem.controller);
    viewMode = 'god';
    clearFirstPersonWalkTarget(fpState);
    fpLook = null;
    glideTarget = null;
    camera.rotation.order = 'XYZ';
    controls.enabled = true;
    camera.position.set(58, 52, 134);
    controls.target.set(68, 0, 0);
    controls.update();

    if (ferryBarEl) ferryBarEl.hidden = isCoarsePointer ? !ferryBarOpenOnTouch : false;
    if (ferryBarToggleEl) ferryBarToggleEl.hidden = !isCoarsePointer;
    if (viewModeToggleEl) viewModeToggleEl.textContent = 'First-Person (V)';
    if (controlsHintEl) {
      controlsHintEl.textContent = isCoarsePointer
        ? 'Tap ground: walk · Drag: look · Pinch: zoom · Tap: inspect'
        : 'Drag: orbit · Scroll / Pinch: zoom · WASD / Arrows: pan · Click: inspect · V: First-Person';
    }
    status('God View — orbit & zoom across Ghostlight Town and Starlight Camp');
  }

  toggleViewModeFn = () => {
    if (viewMode === 'first_person') enterGodView();
    else enterFirstPersonView({ snapToGate: false });
  };
  viewModeToggleEl?.addEventListener('click', toggleViewModeFn);
  ferryBarToggleEl?.addEventListener('click', () => {
    ferryBarOpenOnTouch = !ferryBarOpenOnTouch;
    if (ferryBarEl) ferryBarEl.hidden = !ferryBarOpenOnTouch;
    ferryBarToggleEl.setAttribute('aria-expanded', String(ferryBarOpenOnTouch));
  });

  // First-Person default on every device (Werther's call, 2026-11-29): phones start at
  // Ghostlight Town's front gate with the ferry bar hidden; God View is one tap away.
  if (selectInitialViewMode({ isCoarsePointer }) === 'god') {
    enterGodView();
  } else {
    enterFirstPersonView({ snapToGate: true });
  }

  function updateFerryHud() {
    if (!ferrySystem) return;
    const c = ferrySystem.controller;
    if (ferryStatusPill) {
      if (c.phase === 'docked_west') ferryStatusPill.textContent = 'Docked at Ghostlight Pier';
      else if (c.phase === 'docked_east') ferryStatusPill.textContent = 'Docked at Starlight Camp Pier';
      else if (c.phase === 'sailing_east') ferryStatusPill.textContent = 'Sailing east → Starlight Camp';
      else ferryStatusPill.textContent = 'Sailing west ← Ghostlight';
    }
    if (ferryRideBtn) {
      if (c.riding) {
        const dest = c.rideDestination === 'east' ? 'Starlight Camp' : 'Ghostlight Town';
        ferryRideBtn.textContent = `Aboard → ${dest} (Step off)`;
      } else if (c.phase === 'docked_east' || c.phase === 'sailing_west') {
        ferryRideBtn.textContent = '← Board Ferry to Ghostlight';
      } else {
        ferryRideBtn.textContent = 'Board Ferry → Starlight Camp';
      }
    }
  }

  function boardFerry(destination = null) {
    if (!ferrySystem) return;
    if (interiorVisit.isInside()) exitCottageInterior();
    if (plotOverlayEl && !plotOverlayEl.hidden) handleClosePlotOverlay();
    glideTarget = null;
    cameraFocusGoal = null;
    const res = requestFerryRide(ferrySystem.controller, destination);
    if (res.action === 'already_here') {
      const townName = res.destination === 'east' ? 'Starlight Camp' : 'Ghostlight Town';
      status(`The Lantern Ferry is already docked at ${townName}.`);
    } else {
      const destName = res.destination === 'east' ? 'Starlight Camp' : 'Ghostlight Town';
      if (viewMode === 'first_person') {
        fpState.yaw = res.destination === 'east' ? -Math.PI / 2 : Math.PI / 2;
        fpState.pitch = -0.04;
      }
      status(`Aboard the Lantern Ferry — sailing to ${destName}… (drag to look, Esc to step off)`);
    }
    updateFerryHud();
  }

  function focusTown(preset) {
    if (interiorVisit.isInside()) exitCottageInterior();
    if (ferrySystem?.controller?.riding) dismountFerryRide(ferrySystem.controller);
    glideTarget = null;
    if (preset === 'ghostlight') {
      cameraFocusGoal = { tx: 0, ty: 2, tz: 0, cx: 0, cy: 26, cz: 58 };
      status('Viewing Ghostlight Town');
    } else if (preset === 'starlight') {
      const ox = SISTER_TOWN_LAYOUT.origin.x;
      cameraFocusGoal = { tx: ox, ty: 2, tz: 0, cx: ox, cy: 26, cz: 56 };
      status('Viewing Starlight Camp');
    } else {
      cameraFocusGoal = { tx: 68, ty: 0, tz: 0, cx: 58, cy: 52, cz: 134 };
      status('Viewing Twin Towns & Lake');
    }
    updateFerryHud();
  }

  ferryRideBtn?.addEventListener('click', () => {
    if (!ferrySystem) return;
    if (ferrySystem.controller.riding) {
      dismountFerryRide(ferrySystem.controller);
      status('Stepped off ferry camera — free orbit restored.');
      updateFerryHud();
    } else {
      boardFerry();
    }
  });
  viewGhostlightBtn?.addEventListener('click', () => focusTown('ghostlight'));
  viewStraitBtn?.addEventListener('click', () => focusTown('overview'));
  viewStarlightBtn?.addEventListener('click', () => focusTown('starlight'));
  updateFerryHud();

  window.__twinTowns = {
    sisterTown,
    ferrySystem,
    boardFerry,
    focusTown,
    enterFirstPersonView,
    enterGodView,
    getViewMode: () => viewMode,
    fpState,
  };

  const promptBookEl = document.getElementById('prompt-book');
  const promptBookToggleEl = document.getElementById('prompt-book-toggle');
  const promptBookLinesEl = document.getElementById('prompt-book-lines');
  const eventBannerEl = document.getElementById('prompt-book-event');
  function setPromptBookVisible(visible) {
    if (!promptBookEl || !promptBookToggleEl) return;
    promptBookEl.hidden = !visible;
    promptBookToggleEl.setAttribute('aria-expanded', String(visible));
    promptBookToggleEl.textContent = visible ? 'Hide Prompt Book' : 'Prompt Book';
  }
  setPromptBookVisible(window.innerWidth >= 640);
  promptBookToggleEl?.addEventListener('click', () => {
    setPromptBookVisible(Boolean(promptBookEl?.hidden));
  });

  const catchupToggleEl = document.getElementById('catchup-toggle');
  const catchupPanelEl = document.getElementById('catchup-panel');
  catchupToggleEl?.addEventListener('click', () => {
    if (!catchupPanelEl) return;
    if (!catchupPanelEl.hidden) {
      catchupPanelEl.hidden = true;
      catchupToggleEl.setAttribute('aria-expanded', 'false');
      return;
    }
    const state = liveStore.lastState || {};
    const snapshot = loadSeenSnapshot(globalThis.localStorage);
    const handleInputEl = document.getElementById('catchup-handle');
    const handle = handleInputEl ? handleInputEl.value : (snapshot?.handle || '');
    const catchup = computeCatchUp(snapshot, state, handle);
    renderCatchUp(catchupPanelEl, catchup, document);
    saveSeenSnapshot(globalThis.localStorage, buildSnapshot(state, handle));
    catchupPanelEl.hidden = false;
    catchupToggleEl.setAttribute('aria-expanded', 'true');
  });

  loadEvents()
    .then(({ events }) => {
      liveStore.events = Array.isArray(events) ? events : [];
      if (liveStore.lastState) {
        const selectedEvent = selectCurrentEvent(liveStore.events, Date.now());
        updateEventBanner(
          {
            THREE,
            bandstandBuilt,
            liveStore,
            makeTextTexture: makeBandstandTextTexture,
          },
          selectedEvent?.event || null,
          selectedEvent?.status || null
        );
        renderEventBannerHeader(
          eventBannerEl,
          selectedEvent?.event || null,
          selectedEvent?.status || null
        );
      }
    })
    .catch(() => {
      liveStore.events = [];
    });

  const live = new StagingLive({
    onState: (state) => {
      liveStore.lastState = state;
      // The bed is built once with empty slots at init; refresh its plants
      // from live garden state on every state arrival (Nov 23 hotfix — the
      // moonflower never rendered because this call didn't exist).
      updateGardenBed(THREE, gardenBed, state.garden);
      if (ghostDrift && Array.isArray(state?.positions)) {
        const miloPos = state.positions.find((p) => p?.handle === 'milo');
        if (miloPos) { updateGhostWhereHint(miloPos.spot);
          if (miloPos.spot !== ghostDrift.spot) {
            const snap = !ghostPositionInitialized;
            if (
              retargetGhostDrift(
                ghostDrift,
                miloPos.spot,
                { westGroundAt: camp.groundAt, eastGroundAt: sisterTown.groundAt },
                { snap }
              )
            ) {
              ghostPositionInitialized = true;
            }
          } else {
            ghostPositionInitialized = true;
          }
        }
      }
      const footlightSlotByHandle = applyStagingState(
        liveStore,
        bandstandBuilt,
        npcStandIns,
        state,
        promptBookLinesEl,
        tavernGroup,
        eventBannerEl
      );
      updateCountsLine();
      syncStagingPlotsFromState(liveStore, state).then((placedAny) => {
        if (placedAny && liveStore.lastState) {
          applyStagingPresence(
            liveStore,
            bandstandBuilt,
            npcStandIns,
            footlightSlotByHandle,
            liveStore.lastState
          );
          updateCountsLine();
        }
        syncEmptyPadMarkers(scene, liveStore, {
          THREE,
          makeTextTexture: makeBandstandTextTexture,
          groundAt: (x, z) => camp.groundAt(x, z),
        });
      });
    },
    onStatus: ({ connected, stateSeq, error }) => {
      if (connected && stateSeq !== null) {
        status(`Live — seq ${stateSeq}`);
      } else if (error && error.startsWith('HTTP ')) {
        status(`Live API error (${error}) — retrying…`, true);
      } else if (!connected) {
        status('Live API unreachable — retrying…', true);
      }
    },
  });
  window.__staging.live = live;
  live.start();

  // Raycast click & tap-to-glide handling for cottages, Gazette, Inn, Gatehouse, and ground.
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pointerTracker = createPointerTracker({ dragThreshold: 4 });
  const glideMaxRadius = deriveGlideMaxRadius(camp.terrain?.userData?.terrain);
  let interiorLook = null;

  function findClickableAncestor(obj) {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData.clickable) return cur;
      cur = cur.parent;
    }
    return null;
  }

  function onBeforeOverlayOpen() {
    glideTarget = null;
    pointerTracker.reset();
    keys.clear();
    controls.enabled = false;
  }

  function handleCanvasClick(e) {
    if (interiorVisit.isInside()) return false;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);

    const fetchFn = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
    const hits = raycaster.intersectObjects(scene.children, true);
    for (const hit of hits) {
      const target = findClickableAncestor(hit.object);
      if (target) {
        const kind = target.userData.kind;
        if (kind === 'cottage' && target.userData.handle) {
          if (infoStripEl) infoStripEl.hidden = true;
          if (isDoorHit(target, hit)) {
            return enterCottageInterior(target);
          }
          currentPlotHandle = target.userData.handle;
          if (plotOverlayTabGuestbookEl) {
            plotOverlayTabGuestbookEl.textContent = formatPlotGuestbookTabLabel(
              liveStore.lastState?.guestbook_by_plot?.[currentPlotHandle]
            );
          }
          openPlotOverlay(target.userData.handle, {
            overlayEl: plotOverlayEl,
            titleEl: plotOverlayTitleEl,
            iframeEl: plotIframeEl,
            fetchFn,
            onBeforeOpen: onBeforeOverlayOpen,
          });
          setPlotTabs('note');
          return true;
        }
        if (kind === 'newsstand') {
          if (infoStripEl) infoStripEl.hidden = true;
          currentPlotHandle = null;
          setPlotTabs(null);
          openGazetteOverlay({
            overlayEl: plotOverlayEl,
            titleEl: plotOverlayTitleEl,
            iframeEl: plotIframeEl,
            fetchFn,
            onBeforeOpen: onBeforeOverlayOpen,
          });
          return true;
        }
        if (kind === 'notice_board') {
          if (infoStripEl) infoStripEl.hidden = true;
          currentPlotHandle = null;
          setPlotTabs(null);
          openNoticeBoardOverlay({
            overlayEl: plotOverlayEl,
            titleEl: plotOverlayTitleEl,
            iframeEl: plotIframeEl,
            onBeforeOpen: onBeforeOverlayOpen,
          });
          return true;
        }
        if (kind === 'inn') {
          if (infoStripEl) infoStripEl.hidden = true;
          currentPlotHandle = null;
          setPlotTabs(null);
          openInnOverlay({
            overlayEl: plotOverlayEl,
            titleEl: plotOverlayTitleEl,
            iframeEl: plotIframeEl,
            innState: liveStore.lastState?.inn,
            fetchFn,
            onBeforeOpen: onBeforeOverlayOpen,
          });
          return true;
        }
        if (kind === 'gate') {
          if (infoStripEl) infoStripEl.hidden = true;
          currentPlotHandle = null;
          setPlotTabs(null);
          openGuestbookOverlay({
            overlayEl: plotOverlayEl,
            titleEl: plotOverlayTitleEl,
            iframeEl: plotIframeEl,
            fetchFn,
            onBeforeOpen: onBeforeOverlayOpen,
          });
          return true;
        }
        if (kind === 'logbook') {
          if (infoStripEl) infoStripEl.hidden = true;
          currentPlotHandle = null;
          setPlotTabs(null);
          openLogbookOverlay({
            overlayEl: plotOverlayEl,
            titleEl: plotOverlayTitleEl,
            iframeEl: plotIframeEl,
            fetchFn,
            onBeforeOpen: onBeforeOverlayOpen,
          });
          return true;
        }
        if (kind === 'open_plot') {
          if (infoStripEl) {
            infoStripEl.textContent = `OPEN PLOT #${target.userData.plotNumber} — no resident yet`;
            infoStripEl.hidden = false;
          }
          return true;
        }
        if (kind === 'gift_box') {
          target.userData.open = !target.userData.open;
          if (infoStripEl) {
            infoStripEl.textContent = 'A Christmas hat! Merry Christmas';
            infoStripEl.hidden = !target.userData.open;
          }
          return true;
        }
        if (kind === 'ferry') {
          if (infoStripEl) infoStripEl.hidden = true;
          boardFerry();
          return true;
        }
        if (kind === 'ferry_pier') {
          if (infoStripEl) infoStripEl.hidden = true;
          const dest = target.userData.pier === 'ghostlight' ? 'east' : 'west';
          boardFerry(dest);
          return true;
        }
        if (kind === 'sister_landmark') {
          if (infoStripEl) infoStripEl.hidden = true;
          currentPlotHandle = null;
          setPlotTabs(null);
          if (plotOverlayEl && plotOverlayTitleEl && plotIframeEl) {
            onBeforeOverlayOpen();
            plotOverlayTitleEl.textContent = target.userData.title || 'Starlight Camp';
            const esc = (s) => String(s || '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
            plotIframeEl.srcdoc = `<!doctype html><html><body style="font-family:'Courier New',monospace;background:#f4ead5;color:#231b14;padding:24px;line-height:1.6;"><h1>${esc(target.userData.title)}</h1><p>${esc(target.userData.body)}</p><p style="color:#6b492b;margin-top:20px;"><em>Starlight Camp &mdash; lakeside vacation island across the eastern strait. Connected to Ghostlight Town by the Lantern Ferry.</em></p></body></html>`;
            plotOverlayEl.hidden = false;
          }
          return true;
        }
        return false;
      }
    }
    return false;
  }

  function setGlideTargetFromTap(e) {
    const ground = camp?.terrain?.getObjectByName('ground');
    if (!ground) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObject(ground, false);
    if (hits.length === 0) return;

    const clamped = clampGlideTarget(hits[0].point.x, hits[0].point.z, glideMaxRadius);
    const gy = camp.groundAt(clamped.x, clamped.z);
    if (gy <= camp.groundY + 0.01 || gy < waterY) return;
    glideTarget = clamped;
  }

  function setFirstPersonWalkFromTap(e) {
    const targets = [];
    const westGround = camp?.terrain?.getObjectByName('ground');
    const eastGround = sisterTown?.terrain?.getObjectByName('ground');
    if (westGround) targets.push(westGround);
    if (eastGround) targets.push(eastGround);
    if (targets.length === 0) return;

    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(targets, false);
    if (hits.length === 0) return;

    const pt = hits[0].point;
    const check = sampleWalkableGround(pt.x, pt.z, fpTerrainCtx);
    if (check.walkable) {
      setFirstPersonWalkTarget(fpState, pt.x, pt.z);
    }
  }

  renderer.domElement.addEventListener('pointerdown', (e) => {
    const overlayHidden = !plotOverlayEl || plotOverlayEl.hidden;
    const res = pointerTracker.onPointerDown(e.pointerId, e.clientX, e.clientY, {
      overlayHidden,
      pointerType: e.pointerType,
      button: e.button,
    });
    if (res.cancelGlide) {
      glideTarget = null;
      cameraFocusGoal = null;
      clearFirstPersonWalkTarget(fpState);
      if (viewMode === 'god' && ferrySystem?.controller?.riding) {
        dismountFerryRide(ferrySystem.controller);
        updateFerryHud();
      }
    }
    if (interiorVisit.isInside()) {
      if (res.isPinch) {
        interiorLook = null;
      } else if (res.started && interiorLook === null) {
        interiorLook = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }
    } else if (viewMode === 'first_person' && overlayHidden) {
      if (res.isPinch) {
        fpLook = null;
      } else if (res.started && fpLook === null) {
        fpLook = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }
    }
  });

  window.addEventListener('pointermove', (e) => {
    const overlayHidden = !plotOverlayEl || plotOverlayEl.hidden;
    const res = pointerTracker.onPointerMove(e.pointerId, e.clientX, e.clientY, {
      overlayHidden,
    });
    if (res.cancelGlide) {
      glideTarget = null;
      cameraFocusGoal = null;
      clearFirstPersonWalkTarget(fpState);
      if (viewMode === 'god' && ferrySystem?.controller?.riding) {
        dismountFerryRide(ferrySystem.controller);
        updateFerryHud();
      }
    }
    if (interiorVisit.isInside() && interiorLook && interiorLook.id === e.pointerId && !res.isPinch) {
      interiorVisit.lookBy(e.clientX - interiorLook.x, e.clientY - interiorLook.y);
      interiorLook.x = e.clientX;
      interiorLook.y = e.clientY;
    } else if (viewMode === 'first_person' && overlayHidden && fpLook && fpLook.id === e.pointerId && !res.isPinch) {
      lookFirstPersonBy(fpState, e.clientX - fpLook.x, e.clientY - fpLook.y);
      fpLook.x = e.clientX;
      fpLook.y = e.clientY;
    }
  });

  function finishPointer(e, allowTap) {
    if (interiorLook && interiorLook.id === e.pointerId) {
      interiorLook = null;
    }
    if (fpLook && fpLook.id === e.pointerId) {
      fpLook = null;
    }
    const overlayHidden = !plotOverlayEl || plotOverlayEl.hidden;
    const res = pointerTracker.onPointerUp(e.pointerId, e.clientX, e.clientY, {
      overlayHidden,
      allowTap,
    });
    if (!res.ended || !res.shouldClick) return;
    if (interiorVisit.isInside()) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      if (rayHitsInteriorDoor(interiorRoom, raycaster.ray.origin, raycaster.ray.direction)) {
        exitCottageInterior();
      }
      return;
    }
    glideTarget = null;
    const hitClickable = handleCanvasClick(e);
    if (!hitClickable && e.pointerType === 'touch') {
      if (viewMode === 'god') {
        setGlideTargetFromTap(e);
      } else if (viewMode === 'first_person' && !ferrySystem?.controller?.riding) {
        setFirstPersonWalkFromTap(e);
      }
    }
  }

  window.addEventListener('pointerup', (e) => finishPointer(e, true));
  window.addEventListener('pointercancel', (e) => finishPointer(e, false));

  const clock = new THREE.Clock();
  (function loop() {
    requestAnimationFrame(loop);
    const dt = Math.min(clock.getDelta(), 0.1);
    const overlayHidden = !plotOverlayEl || plotOverlayEl.hidden;
    if (viewMode === 'god') {
      walkView(dt);
      if (glideTarget && overlayHidden && !interiorVisit.isInside()) {
        const next = stepOrbitGlide(
          controls.target,
          camera.position,
          glideTarget,
          dt,
          { speed: 14, maxRadius: glideMaxRadius, arriveDist: 0.3 }
        );
        controls.target.x = next.targetX;
        controls.target.z = next.targetZ;
        camera.position.x = next.cameraX;
        camera.position.z = next.cameraZ;
        if (next.arrived) {
          glideTarget = null;
        }
      }
    } else if (overlayHidden && !interiorVisit.isInside() && !ferrySystem?.controller?.riding) {
      const fpStep = stepFirstPerson(fpState, keys, dt, fpTerrainCtx);
      applyFirstPersonCamera(fpStep.bobY);
    }
    const alpha = dt >= 0.5 ? 1 : 1 - Math.exp(-6 * dt);
    for (const avatar of liveStore.avatars.values()) {
      const t = avatar.userData?.target;
      if (!t) continue;
      const prevX = avatar.position.x;
      const prevZ = avatar.position.z;
      avatar.position.x += (t.x - avatar.position.x) * alpha;
      avatar.position.y += (t.y - avatar.position.y) * alpha;
      avatar.position.z += (t.z - avatar.position.z) * alpha;
      const moved = Math.hypot(avatar.position.x - prevX, avatar.position.z - prevZ);
      avatar.userData.walkPhase = (avatar.userData.walkPhase || 0) + moved * 4.5;
      avatar.userData.walkAmount += ((moved > 0.001 ? 1 : 0) - (avatar.userData.walkAmount || 0)) * Math.min(1, dt * 6);
      animateAvatarWalk(avatar, avatar.userData.walkPhase, avatar.userData.walkAmount);
      if (typeof t.rotY === 'number') {
        avatar.rotation.y += (t.rotY - avatar.rotation.y) * alpha;
      }
    }
    if (sails) sails.rotation.z -= dt * 0.12; // slow windmill turn
    updateHatGift(hatGift, dt);
    if (sisterTown) sisterTown.update(dt);
    if (ferrySystem) {
      const wasRiding = ferrySystem.controller.riding;
      const fStep = ferrySystem.update(dt);
      if (fStep.arrivedAt) {
        const destName = fStep.arrivedAt === 'east' ? 'Starlight Camp' : 'Ghostlight Town';
        if (wasRiding && viewMode === 'first_person') {
          const cfg = ferrySystem.controller.config;
          if (fStep.arrivedAt === 'east') {
            fpState.x = cfg.eastPierEndX + 1.5;
            fpState.z = cfg.z;
            fpState.yaw = -Math.PI / 2;
          } else {
            fpState.x = cfg.westPierEndX - 1.5;
            fpState.z = cfg.z;
            fpState.yaw = Math.PI / 2;
          }
          const g = sampleWalkableGround(fpState.x, fpState.z, fpTerrainCtx);
          fpState.y = (g.walkable ? g.y : ferrySystem.waterY + 0.65) + FP_CONFIG.eyeHeight;
          applyFirstPersonCamera();
        }
        if (wasRiding || viewMode === 'god') {
          status(`Lantern Ferry arrived at ${destName} Pier!`);
        }
        updateFerryHud();
      } else if (ferryStatusPill) {
        updateFerryHud();
      }
      if (ferrySystem.controller.riding && overlayHidden && !interiorVisit.isInside()) {
        if (viewMode === 'first_person') {
          const deckPose = computeFirstPersonFerryPose(ferrySystem.controller, ferrySystem.waterY);
          fpState.x = deckPose.x;
          fpState.y = deckPose.y + fStep.heave;
          fpState.z = deckPose.z;
          applyFirstPersonCamera();
        } else {
          const pose = computeFerryCameraPose(ferrySystem.controller, ferrySystem.waterY);
          const rideAlpha = 1 - Math.exp(-3.2 * dt);
          controls.target.x += (pose.targetX - controls.target.x) * rideAlpha;
          controls.target.y += (pose.targetY - controls.target.y) * rideAlpha;
          controls.target.z += (pose.targetZ - controls.target.z) * rideAlpha;
          camera.position.x += (pose.cameraX - camera.position.x) * rideAlpha;
          camera.position.y += (pose.cameraY - camera.position.y) * rideAlpha;
          camera.position.z += (pose.cameraZ - camera.position.z) * rideAlpha;
        }
      }
    }
    if (viewMode === 'god' && cameraFocusGoal && overlayHidden && !interiorVisit.isInside()) {
      const focusAlpha = 1 - Math.exp(-4.5 * dt);
      controls.target.x += (cameraFocusGoal.tx - controls.target.x) * focusAlpha;
      controls.target.y += (cameraFocusGoal.ty - controls.target.y) * focusAlpha;
      controls.target.z += (cameraFocusGoal.tz - controls.target.z) * focusAlpha;
      camera.position.x += (cameraFocusGoal.cx - camera.position.x) * focusAlpha;
      camera.position.y += (cameraFocusGoal.cy - camera.position.y) * focusAlpha;
      camera.position.z += (cameraFocusGoal.cz - camera.position.z) * focusAlpha;
      if (
        Math.hypot(cameraFocusGoal.tx - controls.target.x, cameraFocusGoal.tz - controls.target.z) < 0.25 &&
        Math.hypot(cameraFocusGoal.cx - camera.position.x, cameraFocusGoal.cz - camera.position.z) < 0.4
      ) {
        cameraFocusGoal = null;
      }
    }
    updateStagingWander(wanderFigures, dt, liveStore.avatars);
    updateNpcAnimations(npcStandIns, dt);
    if (viewMode === 'god') {
      controls.update();
    }
    const prevNight = look.night;
    daylightDrift.update(dt);
    look.update(); // drives the night glow
    // kit's setNight() resets every registered glowMat (including Tavern's
    // uncloned 'rest' material) when look.night changes; re-apply state-driven
    // Inn dimming whenever a quantized night step triggers lamps().
    if (look.night !== prevNight && liveStore.lastState?.inn) {
      updateStagingInnOccupancy(tavernGroup, liveStore.lastState.inn);
    }
    for (const avatar of liveStore.avatars.values()) {
      updateNametagFade(avatar, camera.position);
    }
    for (const standIn of npcStandIns.values()) {
      if (standIn?.group) updateNametagFade(standIn.group, camera.position);
    }
    for (const w of wanderFigures) {
      if (w?.group) updateNametagFade(w.group, camera.position);
    }
    renderer.render(scene, camera);
  })();
}

init().catch((err) => {
  console.error(err);
  status('Build failed: ' + (err?.message || err), true);
  window.__stagingError = String(err?.message || err);
});

const GHOST_WHERE_HINTS = {
  bandstand: "Milo\u2019s ghost is drifting around the Ghostlight Bandstand",
  home: "Milo\u2019s ghost is at home by his cottage",
  starlight: "Milo\u2019s ghost is on holiday at Starlight Camp \u2014 take the Lantern Ferry across to visit",
  lookout: "Milo\u2019s ghost is at the fire lookout tower above Starlight Camp \u2014 take the Lantern Ferry across to visit",
};

function updateGhostWhereHint(spot) {
  const clause = typeof spot === 'string' && Object.hasOwn(GHOST_WHERE_HINTS, spot)
    ? GHOST_WHERE_HINTS[spot]
    : null;
  if (!clause || typeof document === 'undefined') return false;
  const el = document.getElementById('ghost-where');
  if (!el) return false;
  el.textContent = clause;
  return true;
}
