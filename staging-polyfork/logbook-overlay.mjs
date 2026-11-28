// Read-only water's-edge Logbook overlay for staging-polyfork (Slice 543).
// No THREE dependency, no top-level document access.

const LOGBOOK_TITLE = "The Logbook — at the water's edge";
const EMPTY_MESSAGE = 'No one has signed yet — be the first to leave a line.';
const ERROR_MESSAGE = 'The logbook could not be reached — the lines are kept on the town server; try again.';
const HOW_TO_SIGN_NOTE =
  'Residents and guests sign with one dated line: `node town-api/ghostlight-client.mjs logbook-sign --body "..."` (1 line per hour, never edited).';

const LOGBOOK_DATE_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

function formatLogbookDate(createdAtSec) {
  if (!Number.isFinite(createdAtSec)) return '';
  return LOGBOOK_DATE_FMT.format(new Date(createdAtSec * 1000));
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRowText(entry) {
  const handle = typeof entry?.handle === 'string' ? entry.handle : '';
  const dateStr = formatLogbookDate(entry?.created_at);
  const body = typeof entry?.body === 'string' ? entry.body : '';
  return dateStr ? `${handle} — ${dateStr} — ${body}` : `${handle} — ${body}`;
}

function renderListElement(listEl, { ok, lines }) {
  while (listEl.firstChild) {
    listEl.removeChild(listEl.firstChild);
  }
  const doc = listEl.ownerDocument;
  const makeEl = (tag, text, className) => {
    const el = doc && typeof doc.createElement === 'function' ? doc.createElement(tag) : { textContent: '', className: '' };
    if (className) el.className = className;
    el.textContent = text;
    return el;
  };

  if (!ok) {
    listEl.appendChild(makeEl('p', ERROR_MESSAGE, 'logbook-error'));
  } else if (lines.length === 0) {
    listEl.appendChild(makeEl('p', EMPTY_MESSAGE, 'logbook-empty'));
  } else {
    const ul = makeEl('ul', '', 'logbook-lines');
    ul.textContent = '';
    for (const entry of lines) {
      ul.appendChild(makeEl('li', formatRowText(entry), 'logbook-line'));
    }
    listEl.appendChild(ul);
  }

  listEl.appendChild(makeEl('p', HOW_TO_SIGN_NOTE, 'logbook-note'));
}

function buildLogbookOverlayHtml({ ok, lines }) {
  let bodyHtml;
  if (!ok) {
    bodyHtml = `  <p class="error">${escapeHtml(ERROR_MESSAGE)}</p>`;
  } else if (lines.length === 0) {
    bodyHtml = `  <p class="empty">${escapeHtml(EMPTY_MESSAGE)}</p>`;
  } else {
    const items = lines.map((entry) => `    <li>${escapeHtml(formatRowText(entry))}</li>`).join('\n');
    bodyHtml = `  <ul>\n${items}\n  </ul>`;
  }

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(LOGBOOK_TITLE)}</title>
  <style>
    body { font-family: Georgia, serif; max-width: 34rem; margin: 2rem auto; padding: 0 1rem; color: #2b2118; background: #f5efe0; line-height: 1.6; }
    h1 { font-size: 1.35rem; border-bottom: 1px solid #6b492b; padding-bottom: 0.4rem; }
    ul { padding-left: 1.25rem; }
    li { margin-bottom: 0.45rem; }
    .note { font-style: italic; color: #5a4332; border-left: 2px solid #a8d8ea; padding-left: 0.75rem; margin-top: 1.4rem; }
  </style>
</head>
<body>
  <h1>${escapeHtml(LOGBOOK_TITLE)}</h1>
${bodyHtml}
  <p class="note">${escapeHtml(HOW_TO_SIGN_NOTE)}</p>
</body>
</html>`;
}

/**
 * Open the read-only water's-edge Logbook overlay, fetching /api/town/logbook on open.
 */
export async function openLogbookOverlay({
  overlayEl,
  titleEl,
  listEl = null,
  iframeEl = null,
  fetchFn = null,
  apiBase = '',
  onBeforeOpen = null,
} = {}) {
  if (!overlayEl || !titleEl || (!listEl && !iframeEl)) return null;
  if (typeof onBeforeOpen === 'function') onBeforeOpen();

  titleEl.textContent = LOGBOOK_TITLE;

  let ok = false;
  let lines = [];
  if (typeof fetchFn === 'function') {
    const base = typeof apiBase === 'string' ? apiBase.replace(/\/+$/, '') : '';
    try {
      const res = await fetchFn(`${base}/api/town/logbook`);
      if (res && res.status === 200) {
        const data = await res.json();
        if (data && Array.isArray(data.lines)) {
          ok = true;
          lines = data.lines.slice(0, 50);
        }
      }
    } catch {
      ok = false;
    }
  }

  if (listEl) {
    renderListElement(listEl, { ok, lines });
  }
  if (iframeEl) {
    iframeEl.setAttribute('sandbox', '');
    iframeEl.removeAttribute('src');
    iframeEl.srcdoc = buildLogbookOverlayHtml({ ok, lines });
  }

  overlayEl.hidden = false;
  return { kind: ok ? 'api' : 'error', lines, count: lines.length };
}
