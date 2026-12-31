import { onNow, type TownState } from './town';
const $ = (id: string) => document.getElementById(id)!;

/** The two things that stay on screen, a line of town news and the Places button. Each opens a panel; only one is open at a time. */
export function setupScreen(go: (id: string) => void) {
  const pairs = [['town', 'news'], ['places-open', 'places']].map(([b, p]) => [$(b), $(p)] as const);
  const open = (which: HTMLElement | null) => { for (const [b, p] of pairs) { const on = p === which; p.hidden = !on; b.setAttribute('aria-expanded', String(on)); } };
  for (const [b, p] of pairs) b.addEventListener('click', () => { open(p.hidden ? p : null); b.blur(); });
  $('places').querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.addEventListener('click', () => { open(null); b.blur(); go(b.dataset.view!); }));
  return { close: () => open(null), hideHint: () => $('hint').classList.add('gone') };
}

/** Resident words are only ever set as text, never as HTML. */
export function showTown(s: TownState | null, up: boolean, homes = true) {
  const n = s?.people.length ?? 0;
  $('town-line').textContent = up && s ? `${n} here` : 'reconnecting…';
  const row = (label: string, body: string) => { const p = document.createElement('p'), b = document.createElement('b'); b.textContent = label; p.append(b, ` ${body}`); return p; };
  const rows = [row(up && s ? 'Live:' : 'Offline:', up && s ? `${n} ${n === 1 ? 'person' : 'people'} in town. ${s.milo === 'camp' ? 'Milo is away at Starlight Camp: take the ferry over.' : 'Milo is home.'}${homes ? '' : ' Refresh to see their homes.'}` : s ? 'lost touch with the town. Trying again…' : 'the town isn’t answering, so its residents and homes are missing. Trying again…')];
  const event = onNow(s); if (event) rows.push(row(event.on ? 'Happening now:' : 'Coming up:', event.on ? event.e.title : `${event.e.title}, ${event.e.when}`));
  if (s?.topic) rows.push(row('Tonight’s question:', s.topic));
  if (s?.game) rows.push(row('Tonight’s game:', s.game));
  for (const l of s?.lines.slice(-4) ?? []) rows.push(row(l.emote ? l.handle : `${l.handle}:`, l.body));
  $('news').replaceChildren(...rows);
}
