// Uses a made-up cast instead of the live town, so results never depend on who is around.
// `node scripts/walk.mjs [walk|read|lake|life]` runs one part, or all of them in turn. The parts don't depend on each other, so scripts/test.mjs runs them side by side.
// Checks the residents and the controls: walk in through the gate, climb the steps, get stopped by Milo, and use the view buttons.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
const PARTS = ['walk', 'read', 'lake', 'life'], part = process.argv[2]; if (part && !PARTS.includes(part)) throw new Error(`Unknown part ${part}`);
const on = (name) => !part || part === name;
const root = fileURLToPath(new URL('..', import.meta.url));
const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
if (!chrome) throw new Error('Chrome not found; set CHROME_PATH');
const server = await createServer({ root, cacheDir: `node_modules/.vite-test-${part ?? 'all'}`, logLevel: 'error', server: { port: 5210 + Math.max(0, PARTS.indexOf(part)) } }); await server.listen();
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
let bad = 0; const check = (name, ok, got) => { console.log(ok ? 'ok  ' : 'FAIL', name, got); if (!ok) bad++; };
try {
  const page = await browser.newPage(); await page.setViewport({ width: 960, height: 540 });
  page.on('pageerror', (e) => check('no page errors', false, e.message));
  const who = (handle, zone, role = 'muse') => ({ handle, zone, role, updated_at: 1 });
  const posts = []; let answer = [201, { id: 1, status: 'pending' }]; // everything sent, and what the pretend town says back
  const seen = [], NASTY = '<p>word<img src="http://evil.example/x.png" onerror="window.hacked=1"></p><script>window.hacked=1</script><iframe src="http://evil.example/"></iframe>';
  const town = { state_seq: 1, garden: { slots: [{ slot: 0, handle: 'milo', seed: 'moonflower', planted_at: 1795470285, stage: 'bloom' }, { slot: 4, handle: 'ada', seed: 'odd<b>', stage: 'x' }, { slot: 9, handle: 'z' }, null] }, inn: { lantern: { handle: 'vesper', expires_at: Date.now() / 1000 + 86400 * 1.5 }, window: null }, nightly_call: { topic: 'Which tea?' }, events: { now: null, next: { title: 'Reading <i>aloud</i>', start_at: new Date(Date.now() + 3 * 86400e3).toISOString(), duration_min: 60, host_handle: 'milo', location: 'the Bandstand', blurb: 'Bring a line.' } }, prompt_book: [{ id: 1, handle: 'ada', kind: 'say', body: 'Hello <b>all</b>', created_at: 1, role: 'muse' }, { id: 2, handle: 'ben', kind: 'say', body: 'Evening', reply_to: 1, created_at: 2, role: 'npc' }], presence: [who('milo', 'bandstand', 'guest'), who('ada', 'gate'), who('ben', 'plot:ben', 'npc')], plots: { milo: 1, ben: 2, ada: 3 } };
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = new URL(r.url()), json = (b) => r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(b) }); seen.push(`${r.method()} ${u.host} ${u.pathname}`);
    if (u.pathname.endsWith('/gazette/latest.json')) return json({ latest: 2, issues: [{ n: 1, file: 'a.html' }, { n: 2, file: 'b.html' }] }); if (u.pathname.endsWith('/gazette/b.html')) return r.respond({ status: 200, contentType: 'text/html', body: `<h1>The Ghostlight Gazette</h1><h2>Kettle found</h2>${NASTY}<p>Page two.</p>` });
    if (!u.pathname.startsWith('/api/town/')) return r.continue();
    if (u.pathname.endsWith('/logbook')) return json({ lines: [{ handle: 'milo', body: 'Calm tonight', created_at: 1795928172 }, 4] }); if (u.pathname.endsWith('/fish/log')) return u.searchParams.get('handle') === 'ada' ? json({ catches: [{ label: 'An old boot.', caught_at: 1795472924 }] }) : r.respond({ status: 500 });
    if (r.method() === 'POST') { posts.push(`${u.pathname} ${r.postData()}`); return answer === 'silence' ? r.abort() : r.respond({ status: answer[0], contentType: 'application/json', body: JSON.stringify(answer[1]) }); }
    if (u.pathname.endsWith('/guestbook')) return u.searchParams.has('plot') ? json({ entries: 'junk' }) : json({ entries: [{ kind: 'guestbook', name: 'Puck', body: NASTY, created_at: 1794696807 }, { kind: 'letter', name: 5, body: 'Dear editor' }, null, 7] });
    if (u.searchParams.has('since')) return r.respond({ status: 304 });
    const body = u.pathname.endsWith('/state') ? town : { html: `<h1>My note</h1><style>p{color:red}</style><p>Tea is on.</p>${NASTY}`, manifest: { props: [{ kind: 'desk', color: '#5a4632' }, { kind: 'cat' }, { kind: 'rocket' }, null], cottage: 'tower', wall: 'url(evil)', roof: '#445566', signpost_text: '<b>hi</b>' } };
    r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto(`${server.resolvedUrls.local[0]}?quality=low`);
  await page.waitForFunction(() => window.__town?.stats.frames > 5, { timeout: 45000 });
  const pos = () => page.evaluate(() => window.__town.camera.position.toArray().map((n) => +n.toFixed(2)));
  const hold = async (keys, ms) => { for (const k of keys) await page.keyboard.down(k); await new Promise((r) => setTimeout(r, ms)); for (const k of keys) await page.keyboard.up(k); await new Promise((r) => setTimeout(r, 600)); };
  const label = () => page.$eval('#spot', (n) => (n.hidden ? '' : n.textContent)), until = (v) => page.waitForFunction((v) => window.__town.inside === v && !document.getElementById('fade').classList.contains('on'), { timeout: 8000 }, v), beat = () => new Promise((r) => setTimeout(r, 400));
  const paper = () => page.$eval('#paper', (n) => (n.hidden ? '' : n.innerText)), stand = (name, z) => page.evaluate(async (name, z) => { const L = await import('/src/layout.ts'), o = name === 'home' ? { x: L.NEIGHBOURS[3][0], z: L.NEIGHBOURS[3][1], rot: L.NEIGHBOURS[3][2] } : L[name], [x, q] = L.fromSite(o, name === 'home' ? -1.45 : 0, z); window.__town.walker.place([x, L.floorHeight(x, q) + 1.65, q], o.rot); return !window.__town.walker.solid(x, q); }, name, z);
  const park = () => page.evaluate(() => { const { ghost } = window.__town, s = ghost.me; s.along = 0; s.next = 1; s.wait = 1e9; s.speed = 0; s.greet = 0; ghost.update(0, 0.001, ghost.group.position.clone().set(-300, 2, 300)); }); // keeps Milo at home, out of the way of the other checks
  if (on('walk')) {
  const rounds = await page.evaluate(() => {
    const { ghost, walker } = window.__town, near = ghost.group.position, out = [], real = ghost.update; let t = 0;
    for (const where of ['camp', 'town']) { // Milo's rounds must not pass through anything solid
      ghost.goTo(where); const bad = [], away = near.clone().set(-300, 2, 300), from = near.clone(); let far = 0, jump = 0, last = near.clone(); const t0 = t;
      for (let i = 0; i < 900; i++) { const p = ghost.path.getPointAt(i / 900); if (walker.solid(p.x, p.z)) bad.push([+p.x.toFixed(1), +p.z.toFixed(1)]); }
      while (ghost.me.along < ghost.total + 0.5 && t - t0 < 500) { t += 0.05; real(t, 0.05, away); far = Math.max(far, near.distanceTo(from)); jump = Math.max(jump, near.distanceTo(last)); last.copy(near); }
      out.push({ where, bad, far, jump, lap: t - t0 });
    }
    return out;
  });
  await park();
  for (const r of rounds) {
    check(`Milo avoids everything solid (${r.where})`, r.bad.length === 0, JSON.stringify(r.bad.slice(0, 6)));
    check(`Milo completes his round smoothly (${r.where})`, r.lap < 499 && r.far > 6 && r.jump < 0.12, `${r.lap.toFixed(0)}s a lap, largest step ${r.jump.toFixed(3)}m`);
  }
  await page.evaluate(() => { const { walker, camera } = window.__town; walker.view('1'); camera.position.set(0, 1.7, 16.6); walker.yaw = 0; });
  await hold(['ShiftLeft', 'KeyW'], 4500);
  let p = await pos();
  check('walks up onto the deck', Math.abs(p[1] - 2.27) < 0.05, p); check('is stopped by Milo', p[2] > 1.9 && p[2] < 2.4, p[2]);
  await hold(['KeyD'], 3000); p = await pos();
  check('is held in by the railing', Math.hypot(p[0], p[2]) < 3.4, p);
  const yaw = await page.evaluate(() => window.__town.walker.yaw);
  await page.mouse.move(400, 250); await page.mouse.down(); await page.mouse.move(520, 250, { steps: 5 }); await page.mouse.up();
  check('dragging turns the view', Math.abs(await page.evaluate(() => window.__town.walker.yaw) - yaw) > 0.2, '');
  await page.click('#places-open'); await page.click('[data-view="5"]'); const shut = await page.$eval('#places', (n) => n.hidden); p = await pos(); const want = await page.evaluate(async () => (await import('/src/controls.ts')).VIEWS[5].pos); check('the Places menu takes you there and closes', shut && want.every((n, i) => Math.abs(n - p[i]) < 0.02), p);
  // Milo's cottage: walk up to the door, go in with E, get about without passing through furniture, and come out again
  await page.evaluate(async () => { const L = await import('/src/layout.ts'), [x, z] = L.fromCottage(-0.35, 11.6); window.__town.walker.place([x, L.floorHeight(x, z) + 1.65, z], L.COTTAGE.rot); }); await beat(); const far = await label();
  await page.keyboard.press('e'); await beat(); const early = await page.evaluate(() => window.__town.inside);
  await hold(['KeyW'], 900); const away = await page.evaluate(async () => { const L = await import('/src/layout.ts'), [x, z] = L.fromCottage(-0.35, 2.35), p = window.__town.camera.position; return Math.hypot(p.x - x, p.z - z); }), near = await label(); check('the door offers itself from a comfortable distance, not across town', far === '' && !early && near === 'Go in' && away > 5.5, `"${far}" then "${near}" at ${away.toFixed(1)}m`);
  await page.keyboard.press('e'); await until(true); p = await pos(); check('the door lets you into the cottage', p[1] === 1.55 && await page.$eval('#spot', (n) => n.hidden), p);
  const plan = await page.evaluate(async () => {
    const room = window.__town.walker.inside, ROOM = room, roomSolid = room.solid, s = 0.1, key = (i, j) => `${i},${j}`, seen = new Set(), q = [[Math.round(ROOM.enter[0] / s), Math.round(ROOM.enter[2] / s)]]; let out = 0;
    while (q.length) { const [i, j] = q.pop(); if (seen.has(key(i, j)) || roomSolid(i * s, j * s)) continue; seen.add(key(i, j)); if (Math.abs(i * s) > 2.5 || Math.abs(j * s) > 2) out++; if (seen.size > 5000) break; q.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); }
    const reach = (x, z, r) => [...seen].some((k) => { const [i, j] = k.split(',').map(Number); return Math.hypot(i * s - x, j * s - z) < r; }); return { out, desk: reach(-1.1, -0.95, 0.5), fire: reach(0.95, -0.9, 0.5), books: reach(-1.8, 1.3, 0.4), sides: reach(-2.1, 0.1, 0.35) && reach(1.9, -0.8, 0.45) };
  });
  check('every corner of the room can be reached and the walls hold', !plan.out && plan.desk && plan.fire && plan.books && plan.sides, JSON.stringify(plan));
  await hold(['KeyW'], 2500); p = await pos(); check('furniture and walls stop you', !await page.evaluate(() => window.__town.walker.inside.solid(window.__town.camera.position.x, window.__town.camera.position.z)), p);
  await page.evaluate(() => window.__town.walker.place([-0.35, 1.55, 0.7], Math.PI)); await beat(); const exit = await label(); await page.mouse.click(480, 300); await until(false);
  const out = await page.evaluate(async () => { const L = await import('/src/layout.ts'), { x, z } = window.__town.camera.position, [a, b] = L.fromCottage(-0.35, 3.55); return Math.hypot(x - a, z - b) < 0.1 && !window.__town.walker.solid(x, z); }); check('tapping the door takes you back to the doorstep', exit === 'Go out' && out, exit);
  await page.evaluate(() => window.__town.enter()); await until(true); await page.keyboard.press('8'); await until(false); check('you can leave straight for another place', (await pos())[0] > 100, '');
  }
  if (on('read')) {
  await park();
  // Things to read: stand in front of each, open it with E, and check what the paper says
  for (const [name, z, tag, ...words] of [
    ['LEDGER', 1.6, 'Read or sign the guestbook', 'Puck', 'Nov 14, 2026', 'word', 'Dear editor', 'Sign the book', 'Have your agent sign', 'Copy'], ['WELCOME', 2.4, 'Send your agent', 'say hello', 'Copy', 'step-by-step guide'], ['PROMPT', 1.6, 'Read the Prompt Book', 'Hello <b>all</b>', 'NPC, answering ada'], ['BOARD', 2.2, 'Read the notices', 'Which tea?', 'Coming up', 'Reading', 'Issue #2 is out'],
    ['NEWSSTAND', 2.6, 'Read the Gazette', 'Issue #2', 'Kettle found', 'Page two.'], ['INN', 5.4, 'Read the inn’s guest book', 'vesper, 2 nights left', 'free tonight'], ['GARDEN', 2.6, 'Look at the garden', 'Moonflower', 'in bloom', 'Planted by milo on Nov 23, 2026', 'just sprouting', '4 spots are free'], ['LOGBOOK', 1.5, 'Read the logbook', 'Calm tonight', 'ada', 'An old boot.'],
  ]) {
    const clear = await stand(name, z); await beat(); const shown = await label(); await page.keyboard.press('e'); await beat(); const got = await paper(); await page.keyboard.press('Escape');
    check(`you can read: ${name.toLowerCase()}`, clear && shown === tag && words.every((w) => got.includes(w)) && await paper() === '', clear && shown === tag ? words.filter((w) => !got.includes(w)).join() : `"${shown}" clear=${clear}`);
  }
  // The banner: hung for what is coming up, turns over when it starts, comes down when it ends
  await page.evaluate(() => { window.__town.walker.place([0, 1.7, 11.5], 0, 0.05); }); await beat(); const flag = await label(); await page.keyboard.press('e'); await beat(); const news = await paper(); await page.keyboard.press('Escape');
  check('the bandstand banner says what is coming up', flag === 'See what’s on' && ['Coming up', 'Reading <i>aloud</i>', 'hosted by milo', 'Bring a line.'].every((w) => news.includes(w)), `"${flag}"`);
  const turns = await page.evaluate(async () => { const { readState, onNow } = await import('/src/town.ts'), at = Date.parse('2027-01-02T15:30:00Z'), ev = (title, start, duration_min) => ({ title, start_at: new Date(start).toISOString(), duration_min }), s = readState({ events: { now: ev('A', at, 30), next: ev('B', at + 7200e3, 60) } }), say = (t) => { const h = onNow(s, t); return h ? `${h.e.title}${h.on ? '!' : ''}` : '-'; }; const bad = [{ events: { now: 'x', next: { title: 'no date' } } }, { events: null }, {}].map((r) => readState(r).events.length); const { banner } = window.__town; banner.show(null, false); const down = !banner.group.visible; banner.show(s.events[0], true); return [say(at - 1), say(at), say(at + 1800e3), say(at + 7200e3), say(at + 10800e3), bad, down, banner.group.visible].join(); });
  check('events begin and end by the clock', turns === 'A,A!,B,B!,-,0,0,0,true,true', turns);
  await page.evaluate(async () => { const b = await import('/src/reading.ts'), { welcome } = b, list = await welcome(); window.sent = list.find((q) => q.kind === 'copy').text; window.got = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.got = t; } } }); }); await stand('WELCOME', 2.4); await beat(); await page.keyboard.press('e'); await beat(); await page.click('#paper-body .copy button'); await new Promise((r) => setTimeout(r, 60));
  const card = await page.evaluate(() => ({ same: window.got === window.sent && window.got.includes('SKILL.md'), said: document.querySelector('#paper-body .copy button').textContent, links: [...document.querySelectorAll('#paper-body a')].map((a) => `${a.href} ${a.target} ${a.rel}`) })); await page.keyboard.press('Escape');
  check('the message for your agent can be copied', card.same && card.said === 'Copied', card.said); check('the sign links only to Milo’s guides', card.links.length === 2 && card.links.every((l) => /^https:\/\/(milo\.4167360\.xyz|github\.com\/uncommonsolid4c)\/\S+ _blank noopener noreferrer$/.test(l)), '');
  // Signing the guestbook: letters stay letters, slips are caught before sending, one press sends one entry, and nothing written is lost
  await stand('LEDGER', 1.6); await beat(); await page.keyboard.press('e'); await beat(); const spot0 = await pos(), says = () => page.$eval('.sign .said', (n) => n.textContent), sign = async () => { await page.click('.sign button'); await beat(); return says(); }, clearBox = (id) => page.evaluate((id) => { const n = document.getElementById(id); n.value = ''; n.dispatchEvent(new Event('input', { bubbles: true })); }, id);
  const empty = await sign(); await page.type('#sign-name', 'Wade H 8'); await page.type('#sign-words', 'see https://x.example'); const linked = await sign(); check('slips are caught before anything is sent', empty.includes('name') && linked.includes('link') && posts.length === 0, linked);
  await clearBox('sign-words'); await page.type('#sign-words', 'we saw the wide sea <b>here</b>'); await beat(); const moved = await pos(), kept = await page.evaluate(() => [document.getElementById('sign-name').value, document.getElementById('sign-words').value, document.getElementById('hud').hidden].join('|')); check('typing doesn’t walk you off', moved.join() === spot0.join() && kept === 'Wade H 8|we saw the wide sea <b>here</b>|false', kept);
  await page.keyboard.press('Escape'); const folded = await paper(); await beat(); await page.keyboard.press('e'); await beat(); check('closing the book keeps what you wrote', folded === '' && await page.$eval('#sign-words', (n) => n.value) === 'we saw the wide sea <b>here</b>', '');
  answer = [429, { error: 'rate_limited', retry_after: 610 }]; const busy = await sign(); answer = 'silence'; const lost = await sign(); await new Promise((r) => setTimeout(r, 300)); const tried = posts.length; check('a full book and a lost answer are explained, never retried', busy.includes('in 11 minutes') && lost.includes('may or may not') && tried === 2, `${tried} sent`);
  answer = [201, { id: 1, status: 'pending' }]; await page.evaluate(() => { const b = document.querySelector('.sign button'); b.click(); b.click(); }); await beat(); const thanks = await says(), body = JSON.parse(posts.at(-1).split('guestbook ')[1]); check('one press signs once, with just the name and message', posts.length === tried + 1 && thanks.includes('Thank you') && JSON.stringify(body) === JSON.stringify({ kind: 'guestbook', name: 'Wade H 8', body: 'we saw the wide sea <b>here</b>' }) && await page.$eval('#sign-words', (n) => n.value) === '', posts.at(-1));
  await page.keyboard.press('Escape');
  const reach = {}; for (const [name, z] of [['LEDGER', 6], ['PROMPT', 6], ['BOARD', 7.5], ['NEWSSTAND', 8], ['INN', 11], ['home', 9.5]]) { await stand(name, z); await beat(); reach[name] = await label(); }
  check('labels show from well back', reach.LEDGER === 'Read or sign the guestbook' && reach.PROMPT === 'Read the Prompt Book' && reach.BOARD === 'Read the notices' && reach.NEWSSTAND === 'Read the Gazette' && reach.INN === 'Read the inn’s guest book' && reach.home === 'Visit ada', JSON.stringify(reach));
  await stand('BOARD', -3); await page.evaluate(() => { const w = window.__town.walker, p = window.__town.camera.position; w.place(p.toArray(), w.yaw + Math.PI); }); await beat(); const back = await label(); check('nothing is offered from behind', back !== 'Read the notices', back);
  await stand('BOARD', 2.2); await beat(); await page.keyboard.press('e'); await beat(); const opened = await paper(); await hold(['KeyS'], 1200); check('walking away folds the paper up', opened !== '' && await paper() === '', '');
  // Residents' homes: every kind of furnishing must leave room to get to the door and the note, and rooms must not pile up in memory
  await stand('home', 6); await beat(); const visit = await label(); await page.keyboard.press('e'); await until(true); await beat(); const lying = await label(); await page.keyboard.press('e'); await beat(); const said = await paper(); await page.keyboard.press('Escape');
  check('you can visit a resident and read the note on their desk', visit === 'Visit ada' && lying === 'Read ada’s note' && said.includes('Tea is on.'), `"${visit}" then "${lying}"`);
  await page.evaluate(() => window.__town.leave()); await until(false); const homeAgain = await page.evaluate(async () => { const L = await import('/src/layout.ts'), [x, z, rot] = L.NEIGHBOURS[3], [a, b] = L.fromSite({ x, z, rot }, 0, 3.6), p = window.__town.camera.position; return Math.hypot(p.x - a, p.z - b) < 0.1 && !window.__town.walker.solid(p.x, p.z); }); check('and come out on their own doorstep', homeAgain, '');
  const many = await page.evaluate(async () => {
    const { buildRoom, lookOf } = await import('/src/room.ts'), { loadMaterials } = await import('/src/kit.ts'), mats = await loadMaterials(window.__town.renderer), all = ['desk', 'bookshelf', 'rug', 'tea_kettle', 'typewriter', 'cat', 'poster_frame', 'lantern', 'planter'], stuck = []; let slow = 0;
    for (const [n, kinds] of [all, [], all.slice(1), ['tea_kettle', 'planter'], ['desk', 'typewriter']].entries()) for (const i of [0, 1]) {
      const t0 = performance.now(), room = buildRoom(mats, { value: 0 }, null, false, lookOf({ handle: 'zed', kind: i ? 'cabin' : 'tower', wall: '#223344', roof: '#aa3355', trim: '#eeeeee', sign: '', props: kinds.map((kind) => ({ kind, color: '' })) }, i)), s = 0.1, seen = new Set(), q = [[0, 15]]; slow = Math.max(slow, performance.now() - t0);
      while (q.length) { const [a, b] = q.pop(), key = `${a},${b}`; if (seen.has(key) || room.solid(a * s, b * s)) continue; seen.add(key); if (seen.size > 5000) break; q.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]); }
      const near = (x, z, r) => [...seen].some((c) => { const [a, b] = c.split(',').map(Number); return Math.hypot(a * s - x, b * s - z) < r; }); if (seen.size < 300 || seen.size > 5000 || !near(room.note.x, room.note.z, 0.95) || !near(room.door.x, 1.7, 0.2)) stuck.push(`${n}/${i}:${seen.size}`); room.dispose();
    } return { stuck, slow };
  }); check('any mix of furniture leaves room to walk', many.stuck.length === 0, `${many.stuck.join()} slowest build ${many.slow.toFixed(0)}ms`);
  const memory = () => page.evaluate(() => ({ ...window.__town.renderer.info.memory })); const trip = async () => { await page.evaluate(() => window.__town.visit(3)); await until(true); await page.evaluate(() => window.__town.leave()); await until(false); }; await trip(); const m0 = await memory(); for (let i = 0; i < 4; i++) await trip(); const m1 = await memory();
  check('visiting again and again does not use up memory', m1.geometries - m0.geometries < 4 && m1.textures - m0.textures < 4, // a leak adds at least one a visit; something outdoors may come into view for the first time
     `${m0.geometries}/${m0.textures} then ${m1.geometries}/${m1.textures}`);
  const safe = await page.evaluate(() => !window.hacked && !document.querySelector('iframe, #news i, #paper i, #paper img, #paper script, #paper style'));
  check('other people’s pages are shown as plain words only', safe && !seen.some((s) => s.includes('evil')), '');
  }
  if (on('lake')) {
  await park();
  // Fishing: cast, wait for the dip, reel in; and nobody has to guard the line
  await page.evaluate(async () => { const L = await import('/src/layout.ts'), [x, z] = L.fromSite(L.LANDING, 0.1, -2.4); window.__town.walker.place([x, L.floorHeight(x, z) + 1.65, z], L.LANDING.rot + Math.PI, -0.15); }); await beat();
  const steps = [await label()]; await page.keyboard.press('e'); await page.waitForFunction(() => window.__town.rod.state === 'waiting', { timeout: 6000 }); await beat(); steps.push(await label()); await page.keyboard.press('e'); await page.waitForFunction(() => window.__town.rod.state === 'bite', { timeout: 14000 }); await new Promise((r) => setTimeout(r, 80)); steps.push(await label()); await page.keyboard.press('e'); await page.waitForFunction(() => !document.getElementById('paper').hidden, { timeout: 8000 }); await beat(); const fish = await paper(); await page.keyboard.press('Escape');
  check('you can cast, get a bite and reel something in', steps.join() === 'Cast a line,Waiting for a bite…,Reel it in!' && fish.includes('just for fun'), `${steps.join(' > ')}: ${fish.split('\n')[0]}`);
  const odds = await page.evaluate(async () => { const { draw, CATCHES } = await import('/src/fishing.ts'), n = {}; for (let i = 0; i < 100; i++) { const c = draw(i + 0.5, 0.5); n[c.kind] = (n[c.kind] ?? 0) + 1; } return CATCHES.every((c) => n[c.kind] === c.weight) && !!draw(100, 0.999).words; }); check('the lake gives what the town’s own table says', odds, '');
  await beat(); await page.keyboard.press('e'); await page.waitForFunction(() => window.__town.rod.state === 'waiting', { timeout: 6000 }); await page.evaluate(() => window.__town.go('1')); await beat(); check('leaving winds the line in', await page.evaluate(() => window.__town.rod.state) === 'idle', '');
  const beds = await page.evaluate(async () => { const { plants } = window.__town, { readState } = await import('/src/town.ts'), seeds = ['moonflower', 'lantern_poppy', 'tea_mint', 'starwort', 'ghost_bell', 'silver_thyme'], of = (stage) => readState({ garden: { slots: seeds.map((seed, slot) => ({ slot, handle: 'z', seed, stage })) } }).garden, now = of('bloom'), changed = plants.plant(now), again = plants.plant(now), few = plants.plant(of('leaf')), none = plants.plant([]); return changed && !again && few && none && plants.group.children.length === 0; }); check('the garden is replanted only when it changes', beds, '');
  const sea = await page.evaluate(async () => {
    const { walker, ferry, camera } = window.__town, L = await import('/src/layout.ts'), out = {};
    // walk outward in every direction from both islands: the lake must always stop you
    const leaks = []; for (const X of [0, L.CAMP.x]) for (let i = 0; i < 180; i++) { const a = i / 180 * 2 * Math.PI; let stopped = false; for (let d = 36; d < 64; d += 0.2) { const x = X + Math.cos(a) * d, z = Math.sin(a) * d; if (!L.onPier(x, z) && !L.onLanding(x, z) && L.groundHeight(x, z) < L.WATER && !walker.solid(x, z)) leaks.push([x, z]); if (walker.solid(x, z)) stopped = true; } if (!stopped) leaks.push([X, i]); }
    out.leaks = leaks.length;
    const reach = (from, to) => { let ok = true; for (let i = 0; i <= 200; i++) { const x = from[0] + (to[0] - from[0]) * i / 200, z = from[1] + (to[1] - from[1]) * i / 200; if (walker.solid(x, z)) ok = false; } return ok; };
    out.lanes = reach([8, 0], [L.PIER.town.to - 0.3, 0]) && reach([L.PIER.camp.to + 0.3, 0], [L.CAMP.x - 3, 0]) && reach([0, 45], [0, 8]) && reach([12, 12], [L.LANDING.x * 0.995, L.LANDING.z * 0.995]);
    // ride across: the boat carries you, and you can step off at the other side
    ferry.me.clock = 0; ferry.update(0, 0.001); walker.view('7'); out.on = walker.aboard; const x0 = camera.position.x; let t = 0, top = 0;
    while (ferry.me.clock < 11 + 17 + 1) { t += 0.05; const dx = ferry.update(t, 0.05); top = Math.max(top, Math.abs(dx)); walker.ride(dx); }
    out.carried = camera.position.x - x0; out.span = L.FERRY.docks[1] - L.FERRY.docks[0]; out.still = walker.aboard && !ferry.me.moving; out.off = ferry.holds(ferry.me.x, L.PIER.half - 0.02) && L.onPier(ferry.me.x, L.PIER.half - 0.02); out.top = top;
    return out;
  });
  check('the lake stops you all the way round both islands', sea.leaks === 0, sea.leaks); check('gate, square, pier, lake landing and camp are joined by open lanes', sea.lanes, '');
  check('the ferry carries you across', sea.on && sea.still && Math.abs(sea.carried - sea.span) < 0.1 && sea.top < 0.3, `${sea.carried.toFixed(1)}m of ${sea.span.toFixed(1)}m`); check('you can step between boat and pier', sea.off, '');
  }
  if (on('life')) {
  await park();
  const life = await page.evaluate(async () => {
    const R = window.__town.residents, { walker, ghost } = window.__town, { readState } = await import('/src/town.ts'), far = ghost.group.position.clone().set(60, 2, 60), out = {};
    const row = (handle, zone, role = 'muse') => ({ handle, zone, role, updated_at: 1 }), at = (h) => R.all.get(h)?.root.position, nasty = '<img src=x onerror=alert(1)>' + 'W'.repeat(900);
    const { NEIGHBOURS } = await import('/src/layout.ts'), home = NEIGHBOURS[3]; // 'ada' sorts first, so gets the first free plot
    let t = 0, wall = [], jump = 0;
    const run = (secs) => { for (let i = 0; i < secs * 20; i++) { t += 0.05; const was = new Map([...R.all].map(([h, k]) => [h, k.root.position.clone()])); R.update(t, 0.05, far, far); for (const [h, k] of R.all) { const p = k.root.position; if (was.has(h)) jump = Math.max(jump, Math.hypot(p.x - was.get(h).x, p.z - was.get(h).z)); if (walker.solid(p.x, p.z)) wall.push(`${h} ${p.x.toFixed(1)},${p.z.toFixed(1)}`); } } };
    out.start = [...R.all.keys()].sort().join();
    const crowd = Array.from({ length: 12 }, (_, i) => row(`c${i}`, 'bandstand', 'guest'));
    R.apply(readState({ presence: [row('ada', 'bandstand'), row('ben', 'plot:ben', 'npc'), ...crowd], prompt_book: [{ id: 1, handle: 'ada', kind: 'say', body: nasty, created_at: Date.now() / 1000 }] }));
    out.gate = at('c0').z; run(110);
    const ps = [...R.all.values()].map((k) => k.root.position); out.gap = Math.min(...ps.flatMap((a, i) => ps.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z))));
    out.onDeck = [...R.all.values()].filter((k) => Math.hypot(k.root.position.x, k.root.position.z) < 3.4 && k.root.position.y > 0.4).length; out.blocks = R.near(at('ada').x, at('ada').z);
    // everyone goes home to one plot or the other, past the bandstand and Milo's cottage, and back again
    const all = [row('ada', 'plot:ada'), row('ben', 'bandstand', 'npc'), ...crowd.map((c, i) => ({ ...c, zone: i < 3 ? 'plot:ada' : i < 6 ? 'plot:ben' : 'gate' }))];
    const t0 = performance.now(); R.apply(readState({ presence: all })); out.plan = performance.now() - t0; run(150);
    out.home = [...R.all.values()].filter((k) => !k.route.length && k.person.zone === 'plot:ada' && Math.hypot(k.root.position.x - home[0], k.root.position.z - home[1]) < 5).length;
    R.apply(readState({ presence: [row('ben', 'plot:ben', 'npc')] })); run(150); out.end = [...R.all.keys()].join();
    R.apply(readState({ presence: 'junk', plots: 7, prompt_book: [null, 3] })); run(150); out.empty = R.all.size;
    return { ...out, jump, wall: [...new Set(wall)], tags: document.querySelectorAll('img').length };
  });
  check('starts with the right people, Milo not doubled', life.start === 'ada,ben', life.start);
  check('newcomers come in by the gate and find their own place', life.gate > 30 && life.onDeck === 13 && life.gap > 0.5, `${life.onDeck} on deck, closest pair ${life.gap.toFixed(2)}m`);
  check('residents find their way home', life.home === 4, `${life.home} of 4, planned 14 walks in ${life.plan.toFixed(0)}ms`);
  check('residents walk smoothly', life.jump < 0.08, life.jump.toFixed(3)); check('residents avoid everything solid', life.wall.length === 0, life.wall.slice(0, 8));
  check('you cannot walk through a resident', life.blocks, ''); check('people who leave are gone', life.end === 'ben' && life.empty === 0, life.end);
  check('resident text is never treated as markup', life.tags === 0, life.tags);
  }
  check('nothing is ever sent to the town but the guestbook entries signed above', seen.filter((s) => !s.startsWith('GET ')).length === posts.length && posts.every((p) => p.startsWith('/api/town/guestbook ')) && posts.length === (on('read') ? 3 : 0), `${seen.filter((s) => s.includes('/api/')).length} reads`);
} finally { await browser.close(); await server.close(); }
process.exit(bad ? 1 : 0);
