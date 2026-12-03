# Ghostlight Town — the live town (Polyfork composition)

The live town since the 2026-11-14 adoption (slice 77), now at `staging.js?v=51`:
Campground & Lake terrain + Medieval Village buildings + Village Tavern as
the Inn + humanoid bodies for the three NPCs + the procedural Bandstand,
Milo's cottage, and Milo's blue ghost ported from `town-3d/`. The old
procedural `town-3d/` build is the fallback, not the live page.
Live state layer (slices 62–64) is IN: polls `GET /api/town/state` (5 s base, ×2
backoff to 60 s, `?since=`, 304 no-op), lights/unlights bandstand footlights
slots 1–9 by role (`muse` / `npc`, leaving slot 0 / Milo permanent), renders
the Prompt Book panel, places/lerps presence avatars (`avatar.mjs`), syncs
resident cottages from `state.plots` via `GET /api/town/plot?handle=`, drives
the Inn's per-room window glow from `state.inn` (front-upper windows per
room, `X(+3.60)` stair window dark; ground/back/side panes any-occupancy),
and redraws the
Bandstand's Nightly Call card from `state.nightly_call`. Judged against
`../CONCEPT.md` after deploy, by a browser task with human eyes.

**Deployed to the live root.** This bundle IS the live town at
`~/milo-site/ghostlight-town/` on the homelab (adopted 2026-11-14); the
`staging-polyfork/` subpath inside it is kept as a mirror copy. The
`staging-` names are historical — the bundle, not a trial.

## Contents

- `index.html` — page shell, import map (three@0.160.0, same as the live town),
  HUD, and a load-error trap that reports failures in the status box.
- `staging.js` — the composition (terrain, bandstand, ghost, buildings, pines,
  NPCs, controls) plus the staging-local `StagingLive` poller, footlight/avatar
  state applier (`applyStagingState` / `applyStagingPresence`), plot sync
  (`syncStagingPlotsFromState`), and Inn / Nightly Call card wiring.
- `inn-nightly-call.mjs` — staging-local Inn per-room occupancy glow
  (`isInnOccupied`, `collectTavernGlowMaterials`, `updateStagingInnOccupancy`)
  and Bandstand Nightly Call card updater (`splitNightlyCallLines`,
  `updateStagingNightlyCallCard`), mirroring `town-3d/town.js` except the
  wrap: `updateStagingNightlyCallCard` draws onto a 1024×512 card texture
  with greedy word-wrap at 22 chars (`splitNightlyCallLines(topic, 22)`,
  wrapping the longest curated 53-char topic to at most 3 lines; `30` is
  the event banner's 768px default; historically the town.js 60-char split
  clipped 51-char topics on the 512px card — found by the 2026-11-14
  go-live check). No THREE import; no top-level document access.
- `event-banner.mjs` — Bandstand event banner and Prompt Book event header
  (`loadEvents` fail-open fetch of `events.json` returning `{ events: [] }` on
  failure, `selectCurrentEvent` picking active `'now'` or earliest upcoming
  `'next'` by wall clock, `eventBannerLines` calling
  `splitNightlyCallLines(title)` at its 30-char default for the 768×256
  `event_banner` 3D card via `updateEventBanner`, and
  `renderEventBannerHeader` updating `#prompt-book-event` via `textContent`),
  wired in `staging.js` (`loadEvents()` and
  `applyStagingState(..., eventBannerEl)`). No THREE import; no top-level
  document access.
- `events.json` — single source of truth for scheduled town events; currently
  holds one scheduled one-off reading (`"Gazette #3 — read aloud at the
  Bandstand"`, host `milo`, `2026-11-18T15:30:00Z` / Wed 2026-11-18
  07:30–08:30 PST, 60 min, at `the Bandstand`). Ships in the
  `staging-polyfork` bundle (201 files, verified by
  `scripts/stage-deploy.mjs --bundle staging-polyfork`).
- `daylight-drift.mjs` — dynamic minimal daylight controller (`DAYLIGHT_DRIFT_CONFIG`,
  `daylightAt`, `buildDaylightDrift`): 30-minute town-clock cycle
  (night → dawn → overcast → dawn → night), capped below noon so windows and
  ghostlight always win, with quantized `look.night` updates and star fade.
- `fishing.mjs` — minimal lakeside fishing spot (`findFishingSpot`,
  `buildFishingSpot`): deterministic 45° shore-crossing finder plus propped
  rod, tackle box, cedar line, cream bobber, and three ripple rings.
- `logbook-landing.mjs` — water's-edge cedar landing + post + open logbook
  (`buildLogbookLanding`) anchored at `findFishingSpot`.
- `logbook-overlay.mjs` — read-only water's-edge logbook overlay
  (`openLogbookOverlay`) fetching `/api/town/logbook` on open.
- `garden.mjs` — communal 6-slot garden bed east of the Bandstand (`GARDEN_BED`,
  `SEED_COLORS`, `gardenStageForAgeDays`, `buildGardenPlant`, `buildGardenBed`,
  `updateGardenBed`): deterministic `sprout` → `leaf` → `bloom` stages.
- `avatar.mjs` — verbatim copy of `TOWN_LAYOUT`, `SEED_HOME_PADS`, `makeCanvas`,
  `makeTextTexture`, `createAvatarCapsule`, `getPlotTargetPosition`, and
  `pickBandstandSpot` from `town-3d/town.js` (no THREE import; no top-level
  document access).
- `cottage-props.mjs` — staging-local porch deck, porch trim, and starter plot
  prop builders (`attachPorchDeck`, `attachPorchTrim`, `attachPlotProps`,
  `MILO_PLOT_PROPS`, 10 valid prop kinds matching `town-3d/town.js`).
- `empty-pad.mjs` — stone slab + `OPEN PLOT #N` signpost markers
  (`buildEmptyPadMarker`, `syncEmptyPadMarkers`) for unclaimed pads in plots 2–8.
- `interior-room.mjs` — standalone procedural cottage interior room
  (`buildInteriorRoom`, `setInteriorVisible`, `setInteriorPalette`,
  `setInteriorDressing`, 4.0×3.4 m envelope) plus procedural oil lamp,
  typewriter, and teapot builders.
- `interior-visit.mjs` — walk-in cottage interior state machine, door hit-test
  (`isDoorHit`), look-around, and interior doorway exit ray-test
  (`rayHitsInteriorDoor`, `createInteriorVisit`).
- `notice-board-overlay.mjs` — vendored `NOTICE_BOARD_PAPERS`, `escapeHtml`,
  and `buildNoticeBoardOverlayHtml` from `town-3d/town.js` for the
  `#plot-overlay` Town Notice Board view.
- `npc-animation.mjs` — Mixamo Idle/Walk clip attachment wrapper
  (`attachNpcAnimation`) calling `./kit-medieval/clips.mjs` with `base: './anim/'`.
- `npc-wander.mjs` — NPC stand-in home → bandstand → newsstand wander loop
  (`SEED_WANDER_CONFIG`, `buildStagingWanderFigures`) and Milo ghost
  Starlight Camp fire-ring holiday drift (`GHOST_DRIFT_CONFIG`,
  `buildStagingGhostDrift`).
- `prompt-book.mjs` — verbatim copy of `formatPromptBookEntries` and
  `renderPromptBook` from `town-3d/town.js` (renders `[NPC]` `.pb-npc-pill`
  and `[guest]` `.pb-guest-pill` badges; no THREE dependency).
- `catchup.mjs` — client-side "What you missed" catch-up diff and DOM
  renderer (`loadSeenSnapshot`, `saveSeenSnapshot`, `buildSnapshot`,
  `computeCatchUp`, `renderCatchUp`) backed by `localStorage`
  (`ghostlight.catchup.seen.v1`); no THREE dependency, no top-level
  document access.
- `plot-overlay.mjs` — verbatim copy of `resolvePlotOverlayContent` from
  `town-3d/town.js` plus the Gazette `gazette/latest.json` resolver and
  sandboxed `#plot-overlay` open/close helpers from `town-3d/index.html` (no
  THREE dependency, no top-level document access).
- `inn-guestbook-overlay.mjs` — verbatim copy of `INN_ROOM_DETAILS`,
  `escapeHtml`, `hasUsableInnState`, `formatInnOccupancyLine`,
  `buildInnOverlayHtml`, `resolveInnOverlayContent`, `GUESTBOOK_DATE_FMT`,
  `formatGuestbookDate`, `renderGuestbookEntryLi`, `buildGuestbookOverlayHtml`,
  and `resolveGuestbookOverlayContent` from `town-3d/town.js` plus sandboxed
  `openInnOverlay` and `openGuestbookOverlay` helpers from `town-3d/index.html`
  (no THREE dependency, no top-level document access).
- `seed-door-props.mjs` — procedural door-side props beside Wick's, Maren's,
  and Tomas's cottages (`attachSeedDoorProp`) reusing builders from
  `interior-room.mjs`.
- `tap-glide.mjs` — vendored `stepGlide` from `town-3d/town.js`,
  `deriveGlideMaxRadius`, `stepOrbitGlide`, `clampGlideTarget`, and
  `createPointerTracker`.
- `sister-town.mjs` — Starlight Camp vacation island (`SISTER_TOWN_LAYOUT`,
  `CAMPGROUND_NIGHT_PAIRS`, `buildSisterTerrainPads`, `buildStraitWater`,
  `buildSisterTown`) across the eastern twilight lake using Campground & Lake
  kit modules.
- `lantern-ferry.mjs` — Lantern Ferry shuttle, twin timber piers, and channel
  buoys (`FERRY_CONFIG`, `resolveFerryLane`, `createFerryController`,
  `requestFerryRide`, `dismountFerryRide`, `stepFerryController`,
  `computeFerryCameraPose`, `buildLanternFerrySystem`).
- `first-person.mjs` — phone-first view selector and first-person visitor
  walk/look controller (`FP_CONFIG`, `selectInitialViewMode`,
  `createFirstPersonState`, `setFirstPersonWalkTarget`,
  `clearFirstPersonWalkTarget`, `sampleWalkableGround`, `lookFirstPersonBy`,
  `stepFirstPerson`, `computeFirstPersonFerryPose`): every device starts in
  First-Person View at Ghostlight Town's front gate (`#ferry-bar` hidden;
  touch devices get a `Ferry` toggle in God View instead),
  and `God View (V)` toggles for everyone (with tap-ground-to-walk in FPV too).
- `concept-bandstand.js`, `concept-cottage.js`, `concept-ghost.js` — vendored
  byte-identical copies of `town-3d/concept-*.js` (with a 1-line vendored-source
  header) so the self-contained staging bundle does not 404 on relative
  `../town-3d/` imports under the live server's flattened root layout. Guarded
  against drift by `test-staging.mjs`.
- `test-staging.mjs` — static assertions (vendored drift guard, relative
  imports, no `Math.random`, scoped `/api/town/state` + `/api/town/plot?handle=`
  fetches only, no `TownLive`, bandstand & ghost options, plot-1 coordinates,
  decorative cottages removed, plot 2–8 terrain pads, NPC stand-in yield,
  Prompt Book UI elements, `?v=51` cache bust, `#plot-overlay` markup + click
  wiring for cottages/newsstand/Inn/gatehouse) plus unit tests for `inn-nightly-call.mjs` (occupancy decision,
  per-room glow toggle, Nightly Call card redraw/cache/split).
- `test-daylight-drift.mjs` — unit tests for `daylight-drift.mjs` (keyframe
  exactness, below-noon caps, wrap continuity, monotonic easing, star fade,
  stub `look` applier without calling `setTime`, static hygiene).
- `test-fishing.mjs` — unit tests for `fishing.mjs` (stub cone-island shore
  crossing, dry-feet + bobber-over-water checks, all-land/all-water null,
  group/ripples structure, static hygiene).
- `test-garden.mjs` — unit tests for `garden.mjs` (UTC-day stage derivation,
  flat-ground placement clear of newsstand/fishing shore, slot layout, stage
  meshes, seed-color drift guard against `town-api/server.mjs`).
- `test-inn-guestbook-overlay.mjs` — unit tests for `inn-guestbook-overlay.mjs`
  (`resolveInnOverlayContent` API/static fallback, `resolveGuestbookOverlayContent`
  Signatures-before-Letters/escaping/town-time/50-cap/fallback, sandboxed
  `openInnOverlay`/`openGuestbookOverlay`, and verbatim drift guard against
  `town-3d/town.js`).
- `test-plot-overlay.mjs` — unit tests for `plot-overlay.mjs`
  (`resolvePlotOverlayContent` API/static fallback + drift guard,
  `resolveGazetteOverlayContent`, and sandboxed open/close DOM wiring).
- `test-avatar.mjs` — unit tests for `avatar.mjs` (role colors, nametag text,
  nametag lift, spot-picking + overflow, plot-target math, plot-ring coords).
- `test-cottage-props.mjs` — unit tests for `cottage-props.mjs`.
- `test-empty-pad.mjs` — unit tests for `empty-pad.mjs`.
- `test-event-banner.mjs` — unit tests for `event-banner.mjs` and `events.json`.
- `test-interior-room.mjs` — unit tests for `interior-room.mjs`.
- `test-interior-visit.mjs` — unit tests for `interior-visit.mjs`.
- `test-kit-docs.mjs` — static checks on vendored Polyfork kit docs/APIs
  (`kit-campground/`, `kit-medieval/`).
- `test-notice-board-overlay.mjs` — unit tests + `town-3d/town.js` drift guard
  for `notice-board-overlay.mjs`.
- `test-npc-animation.mjs` — unit tests for `npc-animation.mjs`.
- `test-npc-wander.mjs` — unit tests for `npc-wander.mjs`.
- `test-prompt-book.mjs` — unit tests for `prompt-book.mjs` (100-entry cap,
  chronological order, `[NPC]` pill, `reply_to` threading, say vs emote, empty
  state, `textContent`-only XSS safety).
- `test-catchup.mjs` — unit tests for `catchup.mjs` (snapshot round-trip,
  corrupt/throwing storage, first-visit welcome, reply/neighbor/garden/line
  diffs, handle input, `textContent`-only safety).
- `test-logbook-landing.mjs` — unit tests for `logbook-landing.mjs` and
  `logbook-overlay.mjs` (landing geometry, palette colors, read-only overlay).
- `test-seed-door-props.mjs` — unit tests for `seed-door-props.mjs`.
- `test-staging-readme.mjs` — drift-guard tests for this `README.md` against
  `PLAN.md`, `staging-polyfork/index.html`, `staging.js`, `events.json`,
  `scripts/stage-deploy.mjs`, and the bundle file list.
- `test-tap-glide.mjs` — unit tests for `tap-glide.mjs`.
- `test-twin-towns.mjs` — unit tests for `sister-town.mjs`, `lantern-ferry.mjs`,
  and `first-person.mjs`.
- `anim/` — vendored Mixamo `anim-idle.json` and `anim-walk.json` clips for
  local NPC animation without CDN fetches.
- `kit-campground/` — Campground & Lake kit zip, extracted (`.glb` files
  stripped — no code references them; originals in `/tmp/kit-camp.zip`).
- `kit-medieval/` — Medieval Village kit zip, extracted (`.glb` stripped;
  originals in `/tmp/kit-med.zip`).
- `parts/` — Nature & Forest pine modules fetched directly:
  `tall-pine-tree-ab4108.mjs` (350 tris), `young-pine-0d7695.mjs` (270 tris).

Self-contained: every Polyfork import is relative to the bundle. The only
network dependency is three.js from jsdelivr, same as the live town.
`clips.mjs` (animation) is imported by `staging.js` and loaded via
`npc-animation.mjs` with `base: './anim/'` against the vendored
`anim/anim-idle.json` and `anim/anim-walk.json` clips so the three NPC
stand-ins play Idle and Walk without any external CDN fetch.

## Terrain (as built — no fallbacks needed)

`buildKit({ folder: './kit-campground/', setting: 0.4, skip: [...],
terrainParams })` with:

| param | value | note |
|---|---|---|
| span | 2 | 128 × 128 m (the live clearing is a 60 m disc) |
| clearing | 30 | matches the town's clearing radius |
| flatten | 0.5 | a level circle ~1/3 of the block across, in the middle |
| lake | 0.3 | a small lake, not a shoreline takeover |
| colorway | golden-evening | warm ground, darker water |
| edges | island | |

`setting: 0.4` thins the terrain scatter to ~360 pieces. `skip` removes the
two scatter parts that don't belong: `stone-ring-campfire` (CONCEPT.md
don't #1 — the campfire IS in the scatter pool) and `lakeside-swing-tree`
(a swing reads wrong in a town centre). Remaining scatter is exposed tree
roots and reed beds only.

Night: `stage(renderer, scene, { time: 'night', shadowSpan: 240 })` plus
`daylight-drift.mjs`: the town keeps its own slow 30-minute clock (starting at
night on every load) and drifts night → dawn → overcast → dawn → night, capped
below noon so lit windows, lanterns, and the ghostlight always win.
Shadow span raised from the default 70 so the whole clearing + windmill
sit inside the shadow frustum. Stars start visible (`night` preset leaves them
off) and fade with the drift's night factor.

## Buildings (place coordinates, metres; bandstand spot at 0,0)

| building | position | recolor / params | night |
|---|---|---|---|
| Ghostlight Bandstand | (0, 0) | `includeStageProps: true`, `lightMiloFootlight: true`; Milo's blue ghost (`includeEyeSpheres: false`) created at `avatarSpots[0]`, then re-parented to the scene for slice-610 Starlight Camp fire-ring holiday placement (8-point ring, 0.35 m/s, returns to `ring0`); footlight 0 stays lit | `ghostlight_point_light` (#ffaa44) + footlight slot 0 |
| Village Tavern = the Inn | (−11, 20) | width 10, plaster #f5efe0, tile #5a4332, timber #6b492b; hanging sign REMOVED (painted mug = shop visual) | interior #ffb45c |
| Resident Cottages (plots 2–8) | plot ring (r = 18.5 m, 0.42π→1.58π) | synced from `state.plots` via `/api/town/plot?handle=`; kit Cottage with manifest `wall`/`roof`/`trim` + `buildStagingSignpost` (`wick`→2, `maren`→3, `tomas`→4, others first free unreserved pad); decorative cottages at (15, −8) and (−16, −9) removed | glass #ffb15a |
| Milo's Cottage (plot 1) | (17.92, 4.60) | procedural concept shell (`createConceptMilosCottage`) + staging-local signpost (`Milo — Ghostlight Cottage (rebuilt)`), replacing the (17, 12) thatched cottage | 8 lit windows |
| Village Gatehouse | (0, 27) | shingle #5a4332, plaster #f5efe0, gateState `wide`, windows 2 | glass #ffc27a |
| Village Well | (6, 8) | no knobs | — |
| Lamp post × 4 | (±3.2, 26.2) scale 1.8; (−8.5, 17.5), (8.5, 6.5) scale 1.4 | glow default #ffbe57 — already the town's window colour | flame #ffd98a, glass #ffb04a |
| Windmill | (−22, −20) | tallness 1.18, stone #f5efe0; sails turn slowly | interior #ffb14a |

Every Polyfork building is stood on the terrain at runtime via `camp.groundAt(x, z)`
and faced toward the centre (as are the bandstand and Milo's cottage). Night glow
for Polyfork modules is wired by hand through `camp.light(obj, pairs)` built from
each module's `night` export — `kit-campground/kit.json` has no night pairs for the
`kit-medieval/` building modules imported directly, so explicit pairs are required. No building's
lit zone was recolored, so every `from` colour is the module default.

Pines: 30 trees, deterministic ring scatter (seeded LCG, no Math.random),
radius 33–42 m, alternating tall/young, scale 0.85–1.35, gate path and
building footprints kept clear (including Milo's cottage at `[17.92, 4.60, 9]`).

## NPC stand-ins

All three are the medieval kit's own parametric characters (already in the
zip — no extra downloads). Catalogue-wide searches for lamplighter,
innkeeper, grandmother and old woman found no better fit (wrong roles or
culturally specific); the kit's guard is a soldier (helmet/plate/sword).
Originally placed at (2.5, 3), (−2.2, 3.4), (0.4, −3.4), they were moved
outward along the same angles to ~6.5 m — Wick at (4.16, 4.99), Maren at
(−3.53, 5.46), Tomas at (0.76, −6.46) — so they stand cleanly outside the
bandstand deck (radius 4.5 m).

| NPC | model | params | why |
|---|---|---|---|
| Wick (stagehand / lamp-trimmer) | villager | masculine, adult, `alert`, build 0.9, tunic #7a6a55, apron #6b492b | bearded working man in a butcher apron |
| Maren (retired typesetter) | tradesman | feminine, old, `warm`, build 0.9, tunic #6a7a8a, apron #f5efe0, hair #e8e8e8 | **the villager module hard-codes a full beard**, so it cannot play her; the tradesman has no face wear — straw hat, apron, old age stoop |
| Tomas (props-master / tea-urn keeper) | tradesman | masculine, old, `warm`, build 1.0, tunic #8a7a5a, apron #5a4332, hair #cfcfcf | straw hat, utility belt, work boots; roof-brown apron |

Resident muses keep their own look — humanoids are ONLY for these three
NPCs, never for muses. **Yield rule (slice 63):** when a live presence avatar
exists for `wick`, `maren`, or `tomas`, their humanoid stand-in hides
(`visible = false`) and the live capsule represents them; when presence clears,
the humanoid reappears at its home spot.

## Controls

Drag to orbit, scroll/pinch to zoom, WASD or arrow keys to pan the orbit
target across the ground, touch-tap empty ground to glide the orbit target
(clamped to the island), and tap/click a cottage, newsstand, Inn, or gatehouse
to inspect. Multi-pointer pinches cancel any in-flight glide and suppress
click/glide on `pointerup`. Coarse-pointer devices swap the footer
`#controls-hint` to touch-first copy.

## UI parity (slices 65a–65c)

- `plot-overlay.mjs` (65a): sandboxed `#plot-overlay` for resident desk notes
  and Gazette issues.
- `inn-guestbook-overlay.mjs` (65b): Inn occupancy/guestbook and Town Gate
  guestbook overlays reusing `#plot-overlay`.
- `tap-glide.mjs` (65c): vendored `stepGlide` verbatim from `town-3d/town.js`,
  `deriveGlideMaxRadius` (38 m on the span-2 128 m island), `stepOrbitGlide`,
  and `createPointerTracker` (4 px drag threshold + multi-pointer pinch
  suppression). `index.html` (`?v=51`) adds `#move-in-cta` (`href="move-in.html"`),
  `#footer-bar` (`Move in →` + `← back to Milo's corner`), coarse-pointer hint
  swap, and the `@media (max-width: 640px)` mobile pass (44 px tap targets,
  HUD title ellipsis, Prompt Book repositioned below HUD, wrapped footer).
  `move-in.html` lives in `town-3d/move-in.html` (not in `staging-polyfork/`)
  and is copied into the staged `staging-polyfork` deploy bundle via
  `STAGING_SHARED_TOWN3D_FILES` in `scripts/stage-deploy.mjs`. `pinchFov` is
  deliberately not ported because OrbitControls handles pinch as dolly.

## Verification done locally (no browser here — no visual check claimed)

- `node --check` on staging.js (as `.mjs`).
- Every relative import in staging.js resolves to a file in the bundle;
  every relative import inside the kit modules resolves too.
- No polyfork.dev import anywhere in the page chain (`clips.mjs` is used via `staging.js` / `npc-animation.mjs` with `base: './anim/'` against local `anim/` JSONs, no CDN fetch).
- `window.__stagingReady` is set true on success; `window.__stagingError`
  carries the failure message; the status box shows build progress and
  errors — the deploy-time browser check should read these first.

## Known limits / follow-ups

- **Per-room Inn glow (front upper windows)**: `updateStagingInnOccupancy`
  splits the tavern's `:lit` night mesh once and maps the front upper windows
  (`cy` 4.25, `z` ~`+2.94`) per-room (`lantern` → `X(-3.60)`, `window` →
  `X(-1.90)`, `quiet` → `X(+1.90)`); the fourth front upper window at
  `X(+3.60)` is the stair window and stays dark always. Every other pane
  (ground-floor front, back, and side windows) keeps the any-occupancy rule
  (lit when any room is claimed, dark when all three are vacant; no-op when
  `state.inn` is absent/malformed).
- **Nightly Call card is live from state**: `updateStagingNightlyCallCard`
  redraws `nightly_call_card` from `state.nightly_call`, which the live
  server ships (`GET /api/town/state`).
- **Event banner reads `events.json` directly (`state.events` is live)**:
  the staging event banner (`event-banner.mjs`) still reads `events.json`
  directly (fail-open) and does not depend on `state.events`, so it works
  regardless of API state. The API's `state.events` mirror
  (`events: { now, next }` in `town-api/server.mjs` and
  `town-api/events.mjs`) is live in `GET /api/town/state` (currently
  `null`/`null` — no event scheduled), where `TOWN_EVENTS_PATH` points at
  the staged copy (`/home/milo/milo-site/ghostlight-town/events.json`).
- **Inn gable watch carries over**: the procedural Inn's roof-brown prism
  triangles are gone with the tavern, but the tavern's own silhouette
  (balcony, chimney, tile roof) needs human eyes at the render.
- **Tavern scale**: ~3× the procedural Inn's footprint even at width 10 —
  it becomes the town's biggest building. Deliberate (an inn should read),
  but judge it at the render.
- **NPC stand-ins wander with vendored Idle + Walk**: `npc-animation.mjs` attaches `anim/anim-idle.json` + `anim/anim-walk.json` via `clips.mjs` (`base: './anim/'`), and `npc-wander.mjs` drives the home → bandstand → newsstand wander loop (and yield to live presence).
- **Lamp posts have emissive glow only**, no real point lights (the live
  town's lanterns are the same).
- The two-story house from the kit was NOT placed (brief said 2–3
  cottages); it is available in the zip if the ring wants a fourth building.
- **Seed door-side character props are procedural-only in staging**: Milo's
  three procedural props (desk, tea kettle, cat) and Wick/Maren/Tomas manifest
  props are attached via `attachPlotProps` (`cottage-props.mjs`), and the
  three seed door-side props (Wick's oil lamp, Maren's typewriter, Tomas's
  teapot) are attached via `attachSeedDoorProp` (`seed-door-props.mjs`),
  reusing the procedural builders from `interior-room.mjs`. The GLB models
  (`models/oil-lamp.glb`, `models/teapot.glb`) stay live-town-only, with no
  `staging-polyfork/models/` directory.
- **One kit cottage shape for all resident styles**: `kit-medieval/cottage-small.mjs`
  has one cottage silhouette (so Tomas's `tower` style reads as a cottage;
  his signpost + manifest colors carry the identity).
- **Empty-pad markers**: unclaimed pads in plots 2–8 show a stone slab and
  `OPEN PLOT #N` signpost (`empty-pad.mjs`), reconciled idempotently against
  `liveStore.plotAssignments` on startup and after every plot sync. Clicking an
  empty pad displays `OPEN PLOT #<N> — no resident yet` in `#info-strip` (all
  other click/overlay branches hide `#info-strip`).
- Terrain `pitches` left at the kit default (4 level packed-earth camp
  pitches on the shelf behind the shore) — they read as clearings, away
  from the town middle.
