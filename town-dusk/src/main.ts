import * as THREE from 'three';
import { N8AOPostPass } from 'n8ao';
import { BloomEffect, EffectComposer, EffectPass, NoiseEffect, BlendFunction, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { buildSky, installFog } from './atmosphere';
import { buildBandstand } from './bandstand';
import { Walker } from './controls';
import { buildCottage, buildGateAndFences } from './cottage';
import { buildBulb, buildParticles } from './effects';
import { buildGhost } from './ghost';
import { Kit, loadMaterials } from './kit';
import { buildHomeliness } from './homely';
import { BOARD, BULB, CAMP, COTTAGE, GARDEN, INN, LANDING, LANTERN_FLAME, LEDGER, LOGBOOK, NEIGHBOURS, NEWSSTAND, PROMPT, STRAIT, WELCOME, floorHeight, fromSite, groundHeight } from './layout';
import { LampPool } from './lights';
import { buildCamp, buildFire } from './camp';
import { buildFerry } from './ferry';
import { buildVillage } from './village';
import { buildWater } from './water';
import { buildGrass, buildGround, buildPines, scatterRocks } from './nature';

import { setupScreen, showTown } from './panel';
import { buildResidents, buildSigns } from './residents';
import { MILO, buildRoom, lookOf, type Look, type Room } from './room';
import { Spots, type Spot } from './spots';
import { buildFishing, buildLanding } from './fishing';
import { buildBed, buildPlants } from './garden';
import { BANNER, buildBanner } from './banner';
import { gardenBed, gateBook, gazette, innBook, logbook, noticeBoard, promptBook, residentNote, setupPaper, welcome, whatsOn, type Block } from './reading';
import { follow, loadTown, onNow } from './town';

const params = new URLSearchParams(location.search);
const phone = matchMedia('(pointer: coarse)').matches;
const quality = (params.get('quality') ?? (phone ? 'low' : 'high')) === 'low' ? 'low' : 'high';
const HIGH = quality === 'high';
const status = document.getElementById('status')!;

async function start() {
  installFog();
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, HIGH ? 1.5 : 1));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  document.getElementById('view')!.append(renderer.domElement);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 4000), time = { value: 0 };
  const [mats, town] = await Promise.all([loadMaterials(renderer), loadTown(NEIGHBOURS.length)]);
  buildSky(scene, renderer, time);
  scene.environmentIntensity = 0.85;

  const lamps = new LampPool(scene, HIGH ? 11 : 5), homes = town?.homes ?? [];
  const kit = new Kit(1999), woods = new Kit(2024);
  for (const p of buildBandstand(kit)) lamps.add(new THREE.Vector3(p.x, p.y, p.z), 2.4, 5, undefined, 0.07);
  const house = buildCottage(kit, scene); for (const p of buildGateAndFences(kit)) lamps.add(new THREE.Vector3(p.x, p.y, p.z), 4.5, 7.5, undefined, 0.07);
  const signs = buildHomeliness(kit, lamps, homes), village = buildVillage(kit, mats, lamps, town?.state.topic ?? ''); scene.add(village.mill.sails);
  buildSigns(scene, [...signs, ...village.signs, ...buildCamp(woods, lamps)]);
  scatterRocks(kit); buildBed(kit, lamps); buildLanding(kit, lamps);
  const pines = buildPines(mats, time, HIGH ? 235 : 130), grass = buildGrass(HIGH ? 78000 : 20000, time);
  scene.add(kit.build(mats), woods.build(mats), buildGround(mats, 'town'), buildGround(mats, 'camp'), buildWater(time), grass.group, buildBulb(), pines);
  const ferry = buildFerry(mats, lamps); scene.add(ferry.group);
  const fire = buildFire(scene, time, renderer.getPixelRatio());
  const ghost = buildGhost(time); scene.add(ghost.group); if (town) ghost.goTo(town.state.milo);
  const residents = buildResidents(scene, mats, town?.homes ?? [], (x, z) => walker.solid(x, z)); if (town) residents.apply(town.state);
  showTown(town?.state ?? null, !!town);
  let latest = town?.state ?? null, island = -1; // island: whose shadows are drawn; -1 draws them afresh
  follow(latest?.seq ?? null, (s) => { latest = s; if (plants.plant(s.garden)) island = -1; residents.apply(s); ghost.goTo(s.milo); showTown(s, true, !!town); }, (up) => showTown(latest, up, !!town));
  const banner = buildBanner(), hang = () => { const h = onNow(latest); banner.show(h?.e ?? null, !!h?.on); }; scene.add(banner.group); hang(); setInterval(hang, 2000); // events start and end by the clock
  const plants = buildPlants(mats); scene.add(plants.group); plants.plant(latest?.garden ?? []);
  const particles = buildParticles(scene, time, [house.smoke, village.smoke], renderer.getPixelRatio());

  // The last of the evening sky, from over the visitor's shoulder, so faces and walls stay open and readable.
  const dusk = new THREE.DirectionalLight(0xffc3a0, 1.35); dusk.castShadow = true;
  dusk.shadow.mapSize.setScalar(HIGH ? 4096 : 2048); dusk.shadow.bias = -0.0005; dusk.shadow.normalBias = 0.05; dusk.shadow.radius = 1.6;
  Object.assign(dusk.shadow.camera, { left: -58, right: 58, top: 52, bottom: -52, near: 1, far: 200 });
  scene.add(dusk, dusk.target);
  const bulb = new THREE.PointLight(0xffb45a, 46, 26, 2); bulb.position.set(...BULB); bulb.castShadow = true; scene.add(bulb);
  bulb.shadow.mapSize.setScalar(HIGH ? 1024 : 512); bulb.shadow.bias = -0.002; bulb.shadow.normalBias = 0.03; bulb.shadow.radius = 3; bulb.shadow.camera.near = 0.24;
  lamps.add(LANTERN_FLAME, 9, 11, undefined, 0.05);
  for (const p of house.windowLights) lamps.add(p, 2, 5);

  // Nothing that casts a shadow moves, so shadows are drawn once for whichever island you are on.
  renderer.shadowMap.autoUpdate = false;
  const shadeIsland = () => { const now = camera.position.x > STRAIT ? 1 : 0; if (now === island) return; island = now; const x = now ? CAMP.x : 0; dusk.position.set(x - 48, 60, 60); dusk.target.position.set(x, 0, 0); renderer.shadowMap.needsUpdate = true; };

  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: HIGH ? 4 : 0 });
  const view = new RenderPass(scene, camera); let ao: N8AOPostPass | null = null; composer.addPass(view);
  if (HIGH) {
    ao = new N8AOPostPass(scene, camera, innerWidth, innerHeight);
    Object.assign(ao.configuration, { aoRadius: 0.9, distanceFalloff: 0.6, intensity: 2.6, halfRes: true, gammaCorrection: false });
    ao.setQualityMode('Medium');
    composer.addPass(ao);
  }
  const grain = new NoiseEffect({ blendFunction: BlendFunction.SOFT_LIGHT, premultiply: false }); grain.blendMode.opacity.value = 0.035;
  renderer.toneMappingExposure = 1.3;
  composer.addPass(new EffectPass(camera,
    new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.9, luminanceSmoothing: 0.35, intensity: 0.85, radius: 0.72 }),
    new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }), new VignetteEffect({ offset: 0.28, darkness: 0.3 }), grain));
  composer.addPass(new EffectPass(camera, new SMAAEffect()));

  // Going through a door swaps one place for the other behind a short fade.
  const open = (look: Look) => buildRoom(mats, time, scene.environment, HIGH, look), cottage = open(MILO), fade = document.getElementById('fade')!;
  let room: Room | null = null, busy = false, doorstep = new THREE.Vector3(), out = 0, indoors: Spot[] = [];
  const setRoom = (next: Room | null) => {
    if (room && room !== cottage && room !== next) room.dispose(); // Milo's is kept ready; the others are built as you step in
    room = next; walker.inside = next; const now = next?.scene ?? scene; view.mainScene = now; if (ao) { (ao as unknown as { scene: THREE.Scene }).scene = now; ao.configuration.aoRadius = next ? 0.45 : 0.9; }
    if (next && !next.shaded) { next.shaded = true; renderer.shadowMap.needsUpdate = true; } lens();
  };
  const cross = async (then: () => void) => {
    if (busy) return; busy = true; paper.close(); fade.classList.add('on');
    try { await new Promise((r) => setTimeout(r, 240)); then(); await new Promise((r) => setTimeout(r, 80)); } finally { fade.classList.remove('on'); busy = false; }
  };
  const leave = () => cross(() => { setRoom(null); walker.place(doorstep.toArray(), out); });
  const enter = (look: Look, step: [number, number], rot: number) => cross(() => {
    const next = look.milo ? cottage : open(look); setRoom(next); doorstep = new THREE.Vector3(step[0], floorHeight(...step) + 1.65, step[1]); out = rot + Math.PI;
    indoors = [{ at: next.door, label: 'Go out', reach: 3.4, size: 0.95, act: leave, facing: Math.PI }];
    if (!look.milo) indoors.push(readable(next.note, `Read ${look.handle}’s note`, `${look.handle}’s desk note`, () => residentNote(look.handle), 3.6, 0.4));
    walker.place(next.enter, 0, -0.12);
  });
  const go = (id: string) => { if (room) cross(() => { setRoom(null); walker.view(id); }); else if (!busy) walker.view(id); };
  const outdoors: Spot[] = [], door = (site: { x: number; z: number; rot: number }, x: number, z: number, step: number, label: string, look: Look) => {
    const [a, b] = fromSite(site, x, z), act = () => enter(look, fromSite(site, x, step), site.rot); outdoors.push({ at: new THREE.Vector3(a, groundHeight(site.x, site.z) + 1.15, b), label, reach: 8, size: 1.05, act, facing: site.rot }); return act;
  };
  const visitMilo = door(COTTAGE, -0.35, 2.35, 3.55, 'Go in', MILO), visits = homes.map((h, i) => { const [x, z, rot] = NEIGHBOURS[i]; return h && door({ x, z, rot }, 0, 2.1, 3.6, `Visit ${h.handle}`, lookOf(h, i)); });
  // Things to read. The paper folds itself away when you wander off.
  const paper = setupPaper(); let reading: { at: THREE.Vector3; from: number } | null = null;
  const readable = (at: THREE.Vector3, label: string, title: string, load: () => Promise<Block[]>, reach: number, size: number, facing?: number): Spot => ({ drop: size < 0.7 ? 0.24 : 0, at, label, reach, size, facing, act: () => { screen.close(); reading = { at, from: Spots.away(at, camera) }; void paper.read(title, load); } });
  const on = (o: { x: number; z: number; rot: number }, z: number, h: number) => { const [a, b] = fromSite(o, 0, z); return new THREE.Vector3(a, groundHeight(o.x, o.z) + h, b); };
  outdoors.push(readable(on(LEDGER, 0, 1.05), 'Read or sign the guestbook', 'Town Gate Guestbook', gateBook, 7, 0.6));
  outdoors.push({ ...readable(on(WELCOME, 0, 1.4), 'Send your agent', 'Visitors welcome', welcome, 9, 1.0, WELCOME.rot), drop: 0.62 });
  outdoors.push({ ...readable(BANNER, 'See what’s on', 'What’s on in town', () => whatsOn(latest), 9, 1.5, 0), drop: 0.62, there: () => banner.group.visible });
  outdoors.push(readable(on(PROMPT, 0, 1.05), 'Read the Prompt Book', 'The Prompt Book: last 24 hours', () => promptBook(latest), 7, 0.6));
  outdoors.push(readable(on(BOARD, 0.1, 1.45), 'Read the notices', 'Notice Board', () => noticeBoard(latest), 9, 1.25, BOARD.rot));
  outdoors.push(readable(on(NEWSSTAND, 1.1, 1.3), 'Read the Gazette', 'The Ghostlight Gazette', gazette, 9, 1.2, NEWSSTAND.rot));
  outdoors.push(readable(on(INN, INN.d / 2 + 0.1, 1.25), 'Read the inn’s guest book', 'Ghostlight Inn: the guest book', () => innBook(latest), 10, 1.1, INN.rot));

  outdoors.push(readable(on(GARDEN, 0, 0.55), 'Look at the garden', 'The Garden by the Bandstand', () => gardenBed(latest), 6, 1.1));
  outdoors.push(readable(on(LOGBOOK, 0, 1.05), 'Read the logbook', 'The Logbook, at the water’s edge', () => logbook(latest), 7, 0.6));
  const shore = new THREE.Vector3(LANDING.x, LANDING.y, LANDING.z), rod = buildFishing(mats, (c) => { if (!room && Spots.away(shore, camera) < 7) showCatch(c.label, c.words); }); scene.add(rod.group);
  const showCatch = (label: string, words: string) => { screen.close(); reading = { at: rod.at, from: Spots.away(rod.at, camera) }; void paper.read(label, async () => [{ kind: 'text', text: words }, { kind: 'small', text: 'Back into the lake it goes. This one was just for fun, so it isn’t in the town’s catch log.' }]); };
  outdoors.push({ at: rod.at, get label() { return rod.label; }, reach: 5.5, size: 0.9, drop: 0.3, act: () => rod.use() });

  const hud = document.getElementById('hud')!, screen = setupScreen(go), spots = new Spots(document.getElementById('spot') as HTMLButtonElement);
  const walker = new Walker(camera, renderer.domElement, ghost.group, residents.near, ferry, (k) => {
    if (k === 'h') hud.hidden = !hud.hidden; else if (k === 'e') { if (paper.open) paper.close(); else if (!busy) spots.use(); } else if (k === 'escape') { screen.close(); paper.close(); } else if (/^[1-9]$/.test(k)) go(k);
  }, (x, y) => { if (paper.open) paper.close(); else if (!busy) spots.tap(x, y, camera); });
  renderer.domElement.addEventListener('pointerdown', screen.close);
  walker.view(params.get('cam') ?? '1');
  if (params.has('clean')) hud.hidden = true;

  const lens = () => { camera.fov = room ? (camera.aspect < 1 ? 82 : 66) : camera.aspect < 1 ? 72 : 55; camera.updateProjectionMatrix(); };
  const resize = () => {
    camera.aspect = innerWidth / innerHeight; lens();
    renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  };
  addEventListener('resize', resize); resize();

  const clock = new THREE.Timer(), stats = { frames: 0, calls: 0, triangles: 0, quality };
  const frame = (now?: number) => {
    clock.update(now);
    const dt = THREE.MathUtils.clamp(clock.getDelta(), 0, 0.05), t = (time.value += dt);
    // The town carries on while you are indoors; it just thinks you are standing on the doorstep.
    const eye = room ? doorstep : camera.position;
    walker.ride(ferry.update(t, dt)); walker.update(dt); if (walker.walking) screen.hideHint();
    ghost.update(t, dt, eye); residents.update(t, dt, eye, ghost.group.position); if (paper.open && reading && Spots.away(reading.at, camera) > reading.from + 1.3) paper.close();
    spots.update(paper.open ? [] : room ? indoors : outdoors, camera);
    if (rod.state !== 'idle' && (room || Spots.away(shore, camera) > 8)) rod.stop();
    if (room) room.update(t); else { rod.update(t, dt); banner.update(t); shadeIsland(); lamps.update(t, dt, camera.position); fire(camera.position); grass.update(camera.position, HIGH ? 48 : 30); village.mill.spin.rotation.z = -t * 0.22; particles(t); }
    renderer.info.reset(); composer.render(dt);
    stats.frames++; stats.calls = renderer.info.render.calls; stats.triangles = renderer.info.render.triangles;
  };
  shadeIsland(); lamps.update(0, 0, camera.position);
  await renderer.compileAsync(scene, camera);
  renderer.setAnimationLoop(frame);
  Object.assign(window, { __town: { enter: visitMilo, visit: (i: number) => visits[i]?.(), leave, go, get inside() { return !!room; }, ghost, residents, ferry, rod, plants, banner, stats, walker, camera, renderer, frame } });
  status.remove();
  renderer.compileAsync(cottage.scene, camera).catch(() => {}); // so the first time through the door is quick
}
start().catch((e) => { console.error(e); status.textContent = `Could not start: ${e.message ?? e}`; });
