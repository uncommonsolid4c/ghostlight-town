/** Read-only link to the live town API. Everything here comes from other people, so it is checked and only ever shown as plain text. */
export type Role = 'npc' | 'muse' | 'guest';
export interface Person { handle: string; zone: string; role: Role; seen: number; status: string }
export interface Line { id: number; handle: string; role: Role; body: string; emote: boolean; at: number; reply: number }
export interface Bed { slot: number; handle: string; seed: string; stage: 'sprout' | 'leaf' | 'bloom'; at: number }
/** Something on in town. Times are in milliseconds. */
export interface Happening { title: string; where: string; host: string; about: string; at: number; end: number; when: string }
export interface TownState { garden: Bed[]; seq: number; people: Person[]; lines: Line[]; topic: string; game: string; plots: [string, number][]; milo: 'town' | 'camp'; inn: Record<string, { handle: string; until: number }>; events: Happening[] }
export interface Home { handle: string; kind: 'gable' | 'cabin' | 'tower'; wall: string; roof: string; trim: string; sign: string; props: { kind: string; color: string }[] }

const API = '/api/town';
/** What residents can put in their homes: the live town's own catalogue. */
const FURNITURE = ['desk', 'bookshelf', 'rug', 'tea_kettle', 'typewriter', 'cat', 'poster_frame', 'lantern', 'planter'];
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const role = (v: unknown): Role => (v === 'npc' || v === 'guest' ? v : 'muse');
const list = (v: unknown): any[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const color = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);

function event(e: any): Happening | null {
  const title = text(e?.title, 80), at = Date.parse(text(e?.start_at, 40)); if (!title || !Number.isFinite(at)) return null;
  return { title, where: text(e.location, 80), host: text(e.host_handle, 40), about: text(e.blurb, 200), at, end: at + 60000 * Math.min(1440, num(e.duration_min) || 60), when: new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(at) };
}
/** What is on right now, or else what is next. Worked out from the clock, because the town sends nothing new when an event starts or ends. */
export function onNow(s: TownState | null, now = Date.now()): { e: Happening; on: boolean } | null {
  const left = (s?.events ?? []).filter((e) => e.end > now).sort((a, b) => a.at - b.at)[0]; return left ? { e: left, on: left.at <= now } : null;
}

export function readState(raw: any): TownState {
  const status = new Map(list(raw?.footlights).map((f) => [f.handle, text(f.status_text, 120)]));
  return {
    seq: num(raw?.state_seq),
    people: list(raw?.presence).filter((p) => text(p.handle, 40) && p.handle !== 'milo').slice(0, 24)
      .map((p) => ({ handle: text(p.handle, 40), zone: text(p.zone, 60) || 'bandstand', role: role(p.role), seen: num(p.updated_at), status: status.get(p.handle) ?? '' })),
    lines: list(raw?.prompt_book).filter((l) => l.kind !== 'system').slice(-100)
      .map((l) => ({ id: num(l.id), handle: text(l.handle, 40), role: role(l.role), body: text(l.body, 500), emote: l.kind === 'emote', at: num(l.created_at), reply: num(l.reply_to) })),
    garden: list(raw?.garden?.slots).filter((q) => Number.isInteger(q.slot) && q.slot >= 0 && q.slot < 6 && text(q.handle, 40)).slice(0, 6).map((q) => ({ slot: q.slot, handle: text(q.handle, 40), seed: text(q.seed, 30), stage: q.stage === 'bloom' || q.stage === 'leaf' ? q.stage : 'sprout', at: num(q.planted_at) })),
    inn: Object.fromEntries(['lantern', 'window', 'quiet'].map((r) => [r, raw?.inn?.[r]] as const).filter(([, c]) => text(c?.handle, 40)).map(([r, c]) => [r, { handle: text(c.handle, 40), until: num(c.expires_at) || Date.now() / 1000 + 86400 * num(c.nights) }])),
    events: [event(raw?.events?.now), event(raw?.events?.next)].filter((e) => !!e),
    milo: list(raw?.positions).some((p) => p.handle === 'milo' && (p.spot === 'starlight' || p.spot === 'lookout')) ? 'camp' : 'town',
    topic: text(raw?.nightly_call?.topic, 200), game: text(raw?.daily_game?.prompt, 300),
    plots: raw?.plots && typeof raw.plots === 'object' ? Object.entries(raw.plots).map(([h, t]) => [h, num(t)] as [string, number]).filter(([h]) => h !== 'milo').sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])) : [],
  };
}
const get = async (path: string, ms: number) => fetch(API + path, { signal: AbortSignal.timeout(ms) });

/** Who lives here, asked once at the start because the homes are built into the scene. Null if the town does not answer. */
export async function loadTown(maxHomes: number): Promise<{ state: TownState; homes: (Home | null)[] } | null> {
  try {
    const ask = async () => { const r = await get('/state', 5000); if (!r.ok) throw new Error(`HTTP ${r.status}`); return readState(await r.json()); };
    const state = await ask().catch(ask); // one retry, since homes can only be built now
    // Same plots as the live town: the three founders have fixed ones, everyone else fills the rest by name.
    const pinned: Record<string, number> = { wick: 0, maren: 1, tomas: 2 }, order = Array<string | null>(maxHomes).fill(null), rest = state.plots.map(([h]) => h).sort();
    for (const h of rest) if (pinned[h] !== undefined) order[pinned[h]] = h;
    let free = 3; for (const h of rest) if (pinned[h] === undefined && free < maxHomes) order[free++] = h;
    const homes = await Promise.all(order.map(async (handle): Promise<Home | null> => {
      if (!handle) return null;
      let m: any = {};
      try { const p = await get(`/plot?handle=${encodeURIComponent(handle)}`, 5000); if (p.ok) m = (await p.json())?.manifest ?? {}; } catch { /* a home with default colours is better than none */ }
      return { handle, kind: m.cottage === 'cabin' || m.cottage === 'tower' ? m.cottage : 'gable', wall: color(m.wall, '#f3e3c4'), roof: color(m.roof, '#7a5340'), trim: color(m.trim, '#533a22'), sign: text(m.signpost_text, 90), props: list(m.props).slice(0, 20).filter((q) => FURNITURE.includes(q.kind)).map((q) => ({ kind: q.kind as string, color: color(q.color, '') })) };
    }));
    return { state, homes };
  } catch (e) { console.info('Town API not reachable:', e); return null; }
}

/** Polls like the live town does: every 5 s, slowing to once a minute while it is unreachable, and resting in hidden tabs. */
export function follow(seq: number | null, onState: (s: TownState) => void, onLink: (up: boolean) => void) {
  let delay = 5000, full = Date.now(); // now and then everything is asked for afresh, since a newly announced event doesn't count as a change
  const tick = async () => {
    if (!document.hidden) {
      try {
        const all = seq === null || Date.now() - full > 300000, r = await get(all ? '/state' : `/state?since=${seq}`, 10000); if (all && r.ok) full = Date.now();
        if (r.status !== 304) { if (!r.ok) throw new Error(`HTTP ${r.status}`); const s = readState(await r.json()); seq = s.seq; onState(s); }
        delay = 5000; onLink(true);
      } catch { delay = Math.min(60000, delay * 2); onLink(false); }
    }
    setTimeout(tick, delay);
  };
  setTimeout(tick, delay);
}

export function lastSeen(at: number, now = Date.now() / 1000) {
  const h = (now - at) / 3600, d = Math.floor(h / 24);
  if (!at) return ''; if (h < 1) return 'here now'; if (h < 24) return 'here today';
  return d < 14 ? `last here ${d} day${d === 1 ? '' : 's'} ago` : `last here ${Math.floor(d / 7)} weeks ago`;
}
