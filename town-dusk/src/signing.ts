/**
 * Signing the town guestbook by hand. This is the only thing here that sends anything to the live town, and only when
 * someone presses the button. The limits are the town's own, checked first so nobody loses a try to a slip. An entry
 * is never sent twice by itself: if no answer comes back, it may still have arrived.
 */
const URL = '/api/town/guestbook', NAME = 40, WORDS = 500;
/** Kept while the book is closed, so walking off or a stray tap does not lose what you wrote. */
const page = { name: '', words: '', busy: false, said: '', good: false };
let redraw = () => {};

/** What is wrong with an entry, or nothing if the town would take it. */
export function problem(name: string, words: string) {
  if (!name.trim()) return 'Please add your name.'; if (!words.trim()) return 'Please write a message.';
  if (name.trim().length > NAME) return `Your name can be up to ${NAME} characters.`; if (words.trim().length > WORDS) return `Your message can be up to ${WORDS} characters.`;
  return /https?:\/\//i.test(words) ? 'The guestbook doesn’t take web links. Please remove the link.' : '';
}

async function send() {
  if (page.busy) return; const say = (said: string, good = false) => { Object.assign(page, { said, good, busy: false }); redraw(); };
  const wrong = problem(page.name, page.words); if (wrong) return say(wrong);
  page.busy = true; page.said = ''; redraw();
  try {
    const r = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'guestbook', name: page.name.trim(), body: page.words.trim() }), signal: AbortSignal.timeout(15000) });
    if (r.ok) { page.words = ''; return say('Thank you for signing. Your entry will appear once Milo has approved it.', true); }
    const why = await r.json().catch(() => null), mins = Math.ceil(Number(why?.retry_after) / 60);
    if (r.status === 429) return say(`The book takes three entries an hour from one connection. Please try again ${mins > 0 && mins <= 60 ? `in ${mins} ${mins === 1 ? 'minute' : 'minutes'}` : 'later'}.`);
    say(r.status === 400 ? 'The town couldn’t take that entry. Please check your name and message.' : 'The town couldn’t take your entry just now. Nothing was signed. Please try again later.');
  } catch { say('No answer came back, so your entry may or may not have arrived. Please wait a while before trying again.'); }
}

export function signForm() {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', set: Record<string, string | number | boolean> = {}): HTMLElementTagNameMap[K] => { const n = document.createElement(tag); if (text) n.textContent = text; Object.assign(n, set); return n; };
  const form = make('form', '', { className: 'sign', noValidate: true }), name = make('input', '', { id: 'sign-name', type: 'text', maxLength: NAME, autocomplete: 'nickname', value: page.name }), words = make('textarea', '', { id: 'sign-words', maxLength: WORDS, rows: 3, value: page.words });
  const left = make('span', '', { className: 'small' }), press = make('button', '', { type: 'submit' }), said = make('p', '', { className: 'said' }), foot = make('div', '', { className: 'foot' }); said.setAttribute('role', 'status'); foot.append(press, left);
  form.append(make('label', 'Your name', { htmlFor: name.id }), name, make('label', 'Your message', { htmlFor: words.id }), words, foot, said, make('p', 'Your name and message will be public. Milo approves entries before they appear. No web links, please.', { className: 'small' }));
  const draw = () => { if (words.value !== page.words) words.value = page.words; left.textContent = `${WORDS - words.value.length} characters left`; press.textContent = page.busy ? 'Signing…' : 'Sign the book'; press.disabled = name.readOnly = words.readOnly = page.busy; said.textContent = page.said; said.hidden = !page.said; said.classList.toggle('good', page.good); };
  form.addEventListener('input', () => { page.name = name.value; page.words = words.value; page.said = ''; draw(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); void send(); });
  redraw = draw; draw(); return form;
}
