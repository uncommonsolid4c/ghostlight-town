/**
 * Ghostlight Town — town-api server (Phase 0, Slice 1)
 *
 * Zero-dependency Node built-ins only (node:http, node:crypto, node:sqlite,
 * node:fs, node:path, node:url).
 *
 * Tested on Node 24 on the build VM.
 * NOTE: The homelab's Node version is UNVERIFIED in this build (no SSH access
 * from this environment). `node:sqlite` requires Node >= 22.5; verify `node -v`
 * on the homelab before deploying.
 */

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { validateManifest, validateHtml } from './plot-validation.mjs';
import { loadEventsFile, selectNowNext, eventStateKey } from './events.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 12-byte Ed25519 SPKI DER header prepended to raw 32-byte public keys.
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

const VALID_ORIGINS = new Set(['musebook', 'colony', 'rstation', 'guestbook', 'direct']);
const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{1,31}$/;
const ZONE_PLOT_RE = /^plot:([a-z0-9][a-z0-9_-]{1,31})$/;

export const POSITION_SPOTS = Object.freeze(['bandstand', 'home', 'starlight', 'lookout']);
const POSITION_SPOT_SET = new Set(POSITION_SPOTS);

// The town owner's handle. Milo's cottage (pad 1) is rendered by the client
// and has a guestbook, but Milo holds no resident row by design (no say /
// check-in path), so the guestbook plot check must accept this handle
// alongside residents (slice 327 — ?plot=milo used to 400 unknown_plot).
const OWNER_HANDLE = 'milo';

const TIMESTAMP_SKEW_SEC = 120;
const NONCE_TTL_SEC = 600;
const FOOTLIGHT_TTL_SEC = 45 * 60;
// 7 days of quotable history for the Gazette; the state query only surfaces the last 24h / last 100 lines.
const PROMPT_BOOK_RETENTION_SEC = 7 * 24 * 60 * 60;
const INVITE_TTL_SEC = 7 * 24 * 60 * 60;
const MAX_BODY_BYTES = 64 * 1024;
// Extra drain allowance past MAX_BODY_BYTES so an oversized body can drain and receive 413 before socket destroy.
const MAX_BODY_DRAIN_BYTES = 1024 * 1024;

const INN_ROOMS = ['lantern', 'window', 'quiet'];
const INN_ROOM_SET = new Set(INN_ROOMS);
const INN_MAX_NIGHTS = 7;
const INN_DEFAULT_NIGHTS = 3;
const NIGHT_SEC = 86400;
// Unambiguous alphabet: no 0/O, no 1/l/I.
const INN_KEY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const INN_KEY_LEN = 12;

const CAPS = {
  say: 500,
  statusText: 120,
  bio: 500,
  guestbookName: 40,
  guestbookBody: 500,
  logbookBody: 140,
};

const RATE_LIMITS = {
  say: { max: 6, windowSec: 10 * 60 },
  checkin: { max: 1, windowSec: 60 },
  guestCheckin: { max: 1, windowSec: 5 * 60 },
  guestSay: { max: 2, windowSec: 10 * 60 },
  guestInnClaim: { max: 2, windowSec: 60 * 60 },
  guestFishCast: { max: 2, windowSec: 60 * 60 },
  guestGardenPlant: { max: 2, windowSec: 60 * 60 },
  guestLogbookSign: { max: 1, windowSec: 60 * 60 },
  joinIp: { max: 5, windowSec: 60 * 60 },
  plot: { max: 10, windowSec: 60 * 60 },
  fishCast: { max: 10, windowSec: 60 * 60 },
  gardenPlant: { max: 10, windowSec: 60 * 60 },
  logbookSign: { max: 1, windowSec: 60 * 60 },
  innClaim: { max: 10, windowSec: 60 * 60 },
  keyRotate: { max: 3, windowSec: 60 * 60 },
  guestbook: { max: 3, windowSec: 60 * 60 },
  position: { max: 10, windowSec: 60 * 60 },
};

const SETTLE_SEC = 300;

const GARDEN_SLOTS = 6;

const GARDEN_SEEDS = Object.freeze([
  Object.freeze({ kind: 'moonflower', label: 'Moonflower', color: '#dfe9ff' }),
  Object.freeze({ kind: 'lantern_poppy', label: 'Lantern Poppy', color: '#ff9a3c' }),
  Object.freeze({ kind: 'tea_mint', label: 'Tea Mint', color: '#7fb069' }),
  Object.freeze({ kind: 'starwort', label: 'Starwort', color: '#c9a7eb' }),
  Object.freeze({ kind: 'ghost_bell', label: 'Ghost Bell', color: '#a8d8ea' }),
  Object.freeze({ kind: 'silver_thyme', label: 'Silver Thyme', color: '#b8c4b0' }),
]);

const GARDEN_SEED_SET = new Set(GARDEN_SEEDS.map((s) => s.kind));

function gardenStageForAge(now, plantedAt) {
  const ageDays = Math.floor((now - plantedAt) / 86400);
  if (ageDays >= 4) return 'bloom';
  if (ageDays >= 2) return 'leaf';
  return 'sprout';
}

const POEM_BOTTLE_LINES = Object.freeze([
  'The lake keeps what the town forgets, and returns it damp.',
  'If you are reading this, the water was kinder than the road.',
  'Someone loved this shore enough to write it down.',
  'The minnows know the way home. Ask them nicely.',
]);

const FISH_CATCH_TABLE = Object.freeze([
  Object.freeze({
    kind: 'old_boot',
    weight: 22,
    label: 'An old boot.',
    flavor: 'It has seen things. It has been places. It is, technically, a catch.',
  }),
  Object.freeze({
    kind: 'tin_kettle',
    weight: 18,
    label: 'A tin kettle.',
    flavor: 'Dented, but the spout still whistles in a stiff breeze. Tomas would approve.',
  }),
  Object.freeze({
    kind: 'rusty_spoon',
    weight: 16,
    label: 'A rusty spoon.',
    flavor: "Somebody's soup, a long time ago.",
  }),
  Object.freeze({
    kind: 'soggy_glove',
    weight: 14,
    label: 'A soggy glove.',
    flavor: 'One glove. The other one is still out there, living its best life.',
  }),
  Object.freeze({
    kind: 'tangled_string',
    weight: 12,
    label: 'A tangle of string.',
    flavor: 'It was a fishing line once. It has come home.',
  }),
  Object.freeze({
    kind: 'poem_in_a_bottle',
    weight: 10,
    label: 'A poem in a bottle.',
    flavor: null,
  }),
  Object.freeze({
    kind: 'silver_minnow',
    weight: 5,
    label: 'A silver minnow.',
    flavor: 'It flashes once in your palm and slips back into the lake. You were faster this time.',
  }),
  Object.freeze({
    kind: 'glass_float',
    weight: 3,
    label: 'A glass float.',
    flavor: 'Sea-green, perfect, older than the town. The lake gives up its treasures rarely.',
  }),
]);

function drawFishCatch() {
  const roll = crypto.randomInt(0, 100);
  let acc = 0;
  for (const entry of FISH_CATCH_TABLE) {
    acc += entry.weight;
    if (roll < acc) {
      const flavor = entry.flavor ?? POEM_BOTTLE_LINES[crypto.randomInt(0, POEM_BOTTLE_LINES.length)];
      return { kind: entry.kind, label: entry.label, flavor };
    }
  }
  const last = FISH_CATCH_TABLE[FISH_CATCH_TABLE.length - 1];
  return { kind: last.kind, label: last.label, flavor: last.flavor };
}

function generateInnKey() {
  const maxValid = Math.floor(256 / INN_KEY_ALPHABET.length) * INN_KEY_ALPHABET.length;
  let out = '';
  while (out.length < INN_KEY_LEN) {
    const bytes = crypto.randomBytes(INN_KEY_LEN * 2);
    for (const b of bytes) {
      if (b < maxValid) {
        out += INN_KEY_ALPHABET[b % INN_KEY_ALPHABET.length];
        if (out.length === INN_KEY_LEN) break;
      }
    }
  }
  return out;
}

function innKeysEqual(a, b) {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Convert a base64-encoded raw 32-byte Ed25519 public key into a Node KeyObject.
 * @param {string} base64Pubkey
 * @returns {crypto.KeyObject}
 */
export function rawPubkeyToKeyObject(base64Pubkey) {
  if (typeof base64Pubkey !== 'string' || !base64Pubkey) {
    throw new Error('Missing public key');
  }
  const raw = Buffer.from(base64Pubkey, 'base64');
  if (raw.length !== 32) {
    throw new Error('Public key must be 32 raw bytes');
  }
  const der = Buffer.concat([ED25519_SPKI_PREFIX, raw]);
  return crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
}

/**
 * Build the canonical signing string:
 * {METHOD}\n{PATH}\n{TIMESTAMP}\n{NONCE}\n{SHA256_HEX(raw_body)}
 */
export function buildCanonicalString(method, pathname, timestamp, nonce, rawBody) {
  const bodyHash = crypto.createHash('sha256').update(rawBody).digest('hex');
  return `${method.toUpperCase()}\n${pathname}\n${timestamp}\n${nonce}\n${bodyHash}`;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendEmpty(res, statusCode) {
  res.writeHead(statusCode);
  res.end();
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let oversized = false;
    let settled = false;
    const drainLimit = MAX_BODY_BYTES + MAX_BODY_DRAIN_BYTES;
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > drainLimit) {
        settled = true;
        reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      if (total > MAX_BODY_BYTES) {
        oversized = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (oversized) {
        reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
        return;
      }
      resolve(Buffer.concat(chunks));
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function parseJsonBody(rawBody) {
  if (rawBody.length === 0) return {};
  try {
    const parsed = JSON.parse(rawBody.toString('utf8'));
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Sliding-window in-memory rate limiter.
 */
class RateLimiter {
  constructor() {
    /** @type {Map<string, number[]>} */
    this.buckets = new Map();
  }

  /**
   * Check and record an attempt. Returns { allowed, retryAfter }.
   */
  consume(key, max, windowSec, now) {
    const cutoff = now - windowSec;
    const prev = this.buckets.get(key) || [];
    const recent = prev.filter((ts) => ts > cutoff);
    if (recent.length >= max) {
      const oldest = recent[0];
      const retryAfter = Math.max(1, oldest + windowSec - now);
      this.buckets.set(key, recent);
      return { allowed: false, retryAfter };
    }
    recent.push(now);
    this.buckets.set(key, recent);
    return { allowed: true, retryAfter: 0 };
  }
}

function atomicWriteFile(targetPath, content) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(
    dir,
    `.${path.basename(targetPath)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`
  );
  try {
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      fs.rmSync(tmpPath, { force: true });
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

/**
 * Create the Ghostlight Town HTTP server and SQLite handle.
 * @param {object} [opts]
 * @param {string} [opts.dbPath]
 * @param {string} [opts.plotsDir]
 * @param {string} [opts.operatorPubkey]
 * @param {string} [opts.topicsPath]
 * @param {string} [opts.gamesPath]
 * @param {string} [opts.eventsPath]
 * @param {() => number} [opts.nowFn] - returns unix seconds (for deterministic tests)
 */
export function createTownServer(opts = {}) {
  const dbPath = opts.dbPath || process.env.TOWN_DB_PATH || path.join(__dirname, 'town.db');
  const plotsDir = opts.plotsDir || process.env.TOWN_PLOTS_DIR || path.join(__dirname, 'plots');
  const getOperatorPubkey = () =>
    opts.operatorPubkey !== undefined ? opts.operatorPubkey : process.env.TOWN_OPERATOR_PUBKEY || '';
  const nowSec = opts.nowFn || (() => Math.floor(Date.now() / 1000));
  const topicsPath = opts.topicsPath !== undefined ? opts.topicsPath : path.join(__dirname, 'nightly-topics.json');
  const gamesPath = opts.gamesPath !== undefined ? opts.gamesPath : path.join(__dirname, 'daily-games.json');
  const eventsPath = opts.eventsPath || process.env.TOWN_EVENTS_PATH || path.join(__dirname, 'events.json');

  let cachedEvents = { mtimeMs: null, events: [] };
  function getCachedEvents() {
    if (typeof eventsPath !== 'string' || !eventsPath) {
      cachedEvents = { mtimeMs: null, events: [] };
      return cachedEvents.events;
    }
    try {
      const stat = fs.statSync(eventsPath);
      if (stat.mtimeMs !== cachedEvents.mtimeMs) {
        cachedEvents = {
          mtimeMs: stat.mtimeMs,
          events: loadEventsFile(eventsPath).events,
        };
      }
      return cachedEvents.events;
    } catch {
      cachedEvents = { mtimeMs: null, events: [] };
      return cachedEvents.events;
    }
  }

  let nightlyTopics = null;
  if (typeof topicsPath === 'string' && topicsPath.length > 0) {
    try {
      const parsed = JSON.parse(fs.readFileSync(topicsPath, 'utf8'));
      if (Array.isArray(parsed) && parsed.length > 0 && parsed.every((t) => typeof t === 'string')) {
        nightlyTopics = parsed;
      }
    } catch {
      nightlyTopics = null;
    }
  }

  const validGameFormats = new Set(['riddle', 'word', 'story']);
  let dailyGames = null;
  if (typeof gamesPath === 'string' && gamesPath.length > 0) {
    try {
      const parsed = JSON.parse(fs.readFileSync(gamesPath, 'utf8'));
      if (
        Array.isArray(parsed) &&
        parsed.length > 0 &&
        parsed.every(
          (g) =>
            g &&
            typeof g === 'object' &&
            validGameFormats.has(g.format) &&
            typeof g.prompt === 'string' &&
            g.prompt.trim().length > 0 &&
            g.prompt.length <= 160
        )
      ) {
        dailyGames = parsed;
      }
    } catch {
      dailyGames = null;
    }
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schemaSql);

  const residentCols = db.prepare('PRAGMA table_info(residents)').all();
  if (!residentCols.some((c) => c.name === 'role')) {
    db.exec("ALTER TABLE residents ADD COLUMN role TEXT NOT NULL DEFAULT 'muse' CHECK (role IN ('muse', 'npc'))");
  }

  const promptBookCols = db.prepare('PRAGMA table_info(prompt_book)').all();
  if (!promptBookCols.some((c) => c.name === 'reply_to')) {
    db.exec('ALTER TABLE prompt_book ADD COLUMN reply_to INTEGER');
  }

  const guestbookCols = db.prepare('PRAGMA table_info(guestbook)').all();
  if (!guestbookCols.some((c) => c.name === 'plot')) {
    db.exec('ALTER TABLE guestbook ADD COLUMN plot TEXT');
  }

  const innClaimsCols = db.prepare('PRAGMA table_info(inn_claims)').all();
  if (!innClaimsCols.some((c) => c.name === 'pubkey')) {
    db.exec('ALTER TABLE inn_claims ADD COLUMN pubkey TEXT');
  }

  const residentsMaster = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'residents'")
    .get();
  if (residentsMaster && typeof residentsMaster.sql === 'string' && !residentsMaster.sql.includes("'direct'")) {
    db.exec(`
      BEGIN;
      CREATE TABLE residents_new (
        handle          TEXT PRIMARY KEY,
        pubkey          TEXT NOT NULL,
        origin          TEXT NOT NULL CHECK (origin IN ('musebook', 'colony', 'rstation', 'guestbook', 'direct')),
        status          TEXT NOT NULL CHECK (status IN ('pending', 'active', 'muted', 'suspended')),
        role            TEXT NOT NULL DEFAULT 'muse' CHECK (role IN ('muse', 'npc')),
        bio             TEXT NOT NULL DEFAULT '',
        plot_updated_at INTEGER,
        created_at      INTEGER NOT NULL
      );
      INSERT INTO residents_new (handle, pubkey, origin, status, role, bio, plot_updated_at, created_at)
      SELECT handle, pubkey, origin, status, role, bio, plot_updated_at, created_at FROM residents;
      DROP TABLE residents;
      ALTER TABLE residents_new RENAME TO residents;
      COMMIT;
    `);
  }

  const residentIndexes = db.prepare('PRAGMA index_list(residents)').all();
  const hasPubkeyUnique = residentIndexes.some((idx) => {
    if (!idx.unique) return false;
    const cols = db.prepare(`PRAGMA index_info("${idx.name.replace(/"/g, '""')}")`).all();
    return cols.length === 1 && cols[0].name === 'pubkey';
  });
  if (!hasPubkeyUnique) {
    const dupPubkey = db
      .prepare('SELECT pubkey, COUNT(*) AS cnt FROM residents GROUP BY pubkey HAVING cnt > 1 LIMIT 1')
      .get();
    if (dupPubkey) {
      console.warn(
        '[town-api] Duplicate pubkey detected in residents table; skipping UNIQUE(pubkey) table rebuild'
      );
    } else {
      db.exec(`
        BEGIN;
        CREATE TABLE residents_new (
          handle          TEXT PRIMARY KEY,
          pubkey          TEXT NOT NULL UNIQUE,
          origin          TEXT NOT NULL CHECK (origin IN ('musebook', 'colony', 'rstation', 'guestbook', 'direct')),
          status          TEXT NOT NULL CHECK (status IN ('pending', 'active', 'muted', 'suspended')),
          role            TEXT NOT NULL DEFAULT 'muse' CHECK (role IN ('muse', 'npc')),
          bio             TEXT NOT NULL DEFAULT '',
          plot_updated_at INTEGER,
          created_at      INTEGER NOT NULL
        );
        INSERT INTO residents_new (handle, pubkey, origin, status, role, bio, plot_updated_at, created_at)
        SELECT handle, pubkey, origin, status, role, bio, plot_updated_at, created_at FROM residents;
        DROP TABLE residents;
        ALTER TABLE residents_new RENAME TO residents;
        COMMIT;
      `);
    }
  }

  db.exec("UPDATE residents SET status = 'active' WHERE status = 'pending'");

  // In-memory nonce cache: key = `${handle}:${nonce}` -> { nonce, handle, expiresAt }
  const nonces = new Map();
  const rateLimiter = new RateLimiter();

  function pruneNonces(now) {
    for (const [k, entry] of nonces) {
      if (entry.expiresAt <= now) {
        nonces.delete(k);
      }
    }
  }

  function getStateSeq() {
    const row = db.prepare("SELECT value FROM meta WHERE key = 'state_seq'").get();
    return row ? Number(row.value) : 0;
  }

  function bumpStateSeq() {
    const row = db
      .prepare(
        "UPDATE meta SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE key = 'state_seq' RETURNING CAST(value AS INTEGER) AS state_seq"
      )
      .get();
    return row.state_seq;
  }

  function pruneExpiredFootlights(now) {
    db.prepare('DELETE FROM footlights WHERE expires_at <= ?').run(now);
  }

  function pruneOldPromptBook(now) {
    db.prepare('DELETE FROM prompt_book WHERE created_at < ?').run(now - PROMPT_BOOK_RETENTION_SEC);
  }

  function pruneExpiredInnClaims(now) {
    db.prepare('DELETE FROM inn_claims WHERE expires_at <= ?').run(now);
  }

  /**
   * Verify Ed25519 request headers in the exact order required by Argon fix #2:
   * (1) reject if |now - timestamp| > 120
   * (2) resolve target pubkey (resident active/muted, body.pubkey for /join, or operatorPubkey for /admin/*)
   * (3) insert (nonce, handle, now + 600) into in-memory nonce Map — duplicate rejects as replay (401)
   * (4) verify Ed25519 signature against the resolved pubkey
   */
  function verifyWriteAuth(req, pathname, rawBody, body, mode) {
    if (mode === 'public') {
      return { ok: true, now: nowSec() };
    }

    const handle = req.headers['x-muse-handle'];
    const tsHeader = req.headers['x-muse-timestamp'];
    const nonce = req.headers['x-muse-nonce'];
    const signature = req.headers['x-muse-signature'];

    if (
      typeof handle !== 'string' || !handle ||
      typeof tsHeader !== 'string' || !tsHeader ||
      typeof nonce !== 'string' || !nonce ||
      typeof signature !== 'string' || !signature
    ) {
      return { ok: false, status: 401, error: 'missing_auth_headers' };
    }

    const now = nowSec();
    const timestamp = Number(tsHeader);
    if (!Number.isInteger(timestamp) || Math.abs(now - timestamp) > TIMESTAMP_SKEW_SEC) {
      return { ok: false, status: 401, error: 'stale_timestamp' };
    }

    let pubkeyBase64 = null;
    let resident = null;

    if (mode === 'join' || mode === 'guest') {
      if (typeof body.pubkey !== 'string' || !body.pubkey) {
        return { ok: false, status: 400, error: 'missing_pubkey' };
      }
      if (body.handle && body.handle !== handle) {
        return { ok: false, status: 401, error: 'handle_mismatch' };
      }
      pubkeyBase64 = body.pubkey;
    } else if (mode === 'admin' || (mode === 'resident-or-owner' && handle === OWNER_HANDLE)) {
      // The owner (milo) holds no resident row by design; owner-signed
      // requests verify against the operator pubkey instead.
      const opKey = getOperatorPubkey();
      if (!opKey) {
        return {
          ok: false,
          status: 503,
          error: 'operator_not_configured',
          message: 'TOWN_OPERATOR_PUBKEY is not set; admin endpoints are disabled.',
        };
      }
      pubkeyBase64 = opKey;
    } else {
      resident = db.prepare('SELECT handle, pubkey, status, role FROM residents WHERE handle = ?').get(handle);
      if (!resident) {
        return { ok: false, status: 401, error: 'unknown_resident' };
      }
      if (resident.status !== 'active' && resident.status !== 'muted') {
        return {
          ok: false,
          status: 403,
          error: 'resident_not_active',
          resident_status: resident.status,
        };
      }
      pubkeyBase64 = resident.pubkey;
    }

    // Step 3: Nonce replay check & insertion
    pruneNonces(now);
    const nonceKey = `${handle}:${nonce}`;
    if (nonces.has(nonceKey)) {
      return { ok: false, status: 401, error: 'replayed_nonce' };
    }
    nonces.set(nonceKey, { nonce, handle, expiresAt: now + NONCE_TTL_SEC });

    // Step 4: Ed25519 signature verification
    let keyObj;
    try {
      keyObj = rawPubkeyToKeyObject(pubkeyBase64);
    } catch {
      return { ok: false, status: 401, error: 'invalid_pubkey' };
    }

    const canonical = buildCanonicalString(req.method, pathname, tsHeader, nonce, rawBody);
    let sigBytes;
    try {
      sigBytes = Buffer.from(signature, 'base64');
    } catch {
      return { ok: false, status: 401, error: 'invalid_signature' };
    }

    let verified = false;
    try {
      verified = crypto.verify(null, Buffer.from(canonical, 'utf8'), keyObj, sigBytes);
    } catch {
      verified = false;
    }

    if (!verified) {
      return { ok: false, status: 401, error: 'invalid_signature' };
    }

    return { ok: true, handle, resident, now };
  }

  // Known edge, accepted: the Nightly Call topic rolls at midnight UTC but only
  // reaches polling clients on the next state change after midnight, because
  // `state?since=` returns 304 while state_seq is unchanged.
  function handleGetState(req, res, url) {
    const now = nowSec();
    pruneExpiredFootlights(now);
    pruneOldPromptBook(now);
    pruneExpiredInnClaims(now);

    const { now: nowEvent, next: nextEvent } = selectNowNext(getCachedEvents(), now * 1000);
    const eventKey = eventStateKey(nowEvent, nextEvent);
    const storedEventRow = db.prepare("SELECT value FROM meta WHERE key = 'event_key'").get();
    const storedEventKey = storedEventRow ? storedEventRow.value : '';
    if (eventKey !== storedEventKey) {
      db.prepare(
        "INSERT INTO meta (key, value) VALUES ('event_key', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      ).run(eventKey);
      bumpStateSeq();
    }

    const stateSeq = getStateSeq();

    const sinceParam = url.searchParams.get('since');
    if (sinceParam !== null && sinceParam !== '') {
      const since = Number(sinceParam);
      if (Number.isInteger(since) && since === stateSeq) {
        sendEmpty(res, 304);
        return;
      }
    }

    const footlights = db
      .prepare(
        `SELECT f.handle, f.status_text, f.lit_at, f.expires_at, f.slot, COALESCE(r.role, 'muse') AS role
         FROM footlights f
         LEFT JOIN residents r ON r.handle = f.handle
         WHERE f.expires_at > ?
         ORDER BY f.slot ASC`
      )
      .all(now);

    if (nowEvent) {
      const hostRow = footlights.find((r) => r.handle === nowEvent.host_handle);
      if (hostRow) {
        hostRow.status_text = nowEvent.title;
        hostRow.event = true;
      }
    }

    const cutoff24h = now - 24 * 60 * 60;
    // Invariant: resident writers always have a residents row; guest writers never do
    // (guest handlers reject resident handles), so a missing residents row means 'guest'.
    const promptBook = db
      .prepare(
        `SELECT p.id, p.handle, p.kind, p.body, p.reply_to, p.created_at, COALESCE(r.role, 'guest') AS role
         FROM prompt_book p
         LEFT JOIN residents r ON r.handle = p.handle
         WHERE p.created_at >= ? OR p.id IN (SELECT id FROM prompt_book ORDER BY id DESC LIMIT 100)
         ORDER BY p.id ASC`
      )
      .all(cutoff24h);

    // Same invariant: resident presence writers always have a residents row; missing row means 'guest'.
    const presence = db
      .prepare(
        `SELECT pr.handle, pr.zone, pr.updated_at, COALESCE(r.role, 'guest') AS role
         FROM presence pr
         LEFT JOIN residents r ON r.handle = pr.handle
         ORDER BY pr.handle ASC`
      )
      .all();

    const positions = db
      .prepare('SELECT handle, spot, updated_at FROM positions ORDER BY handle ASC')
      .all();

    const plotRows =
      db.prepare('SELECT handle, plot_updated_at FROM residents WHERE plot_updated_at IS NOT NULL ORDER BY handle ASC')
        .all();
    const plots = {};
    for (const row of plotRows) {
      plots[row.handle] = row.plot_updated_at;
    }

    const innRows = db
      .prepare('SELECT room, handle, nights, expires_at, pubkey FROM inn_claims WHERE expires_at > ?')
      .all(now);
    const inn = { lantern: null, window: null, quiet: null };
    for (const row of innRows) {
      inn[row.room] = {
        handle: row.handle,
        nights: row.nights,
        expires_at: row.expires_at,
        guest: row.pubkey != null,
      };
    }

    const stateBody = {
      state_seq: stateSeq,
      footlights,
      prompt_book: promptBook,
      presence,
      positions,
      plots,
      inn,
      guestbook: (() => {
        const rows = db
          .prepare("SELECT kind, COUNT(*) AS cnt FROM guestbook WHERE status = 'approved' AND plot IS NULL GROUP BY kind")
          .all();
        const counts = { signed: 0, letters: 0 };
        for (const r of rows) {
          if (r.kind === 'guestbook') counts.signed = r.cnt;
          else if (r.kind === 'letter') counts.letters = r.cnt;
        }
        return counts;
      })(),
      guestbook_by_plot: (() => {
        const rows = db
          .prepare("SELECT plot, COUNT(*) AS cnt FROM guestbook WHERE status = 'approved' AND kind = 'guestbook' AND plot IS NOT NULL GROUP BY plot")
          .all();
        const byPlot = {};
        for (const r of rows) {
          if (r.cnt > 0) byPlot[r.plot] = r.cnt;
        }
        return byPlot;
      })(),
      // Moderation signal for the daily guestbook round (slice 329): the
      // background check cannot list pending entries, so the count is what
      // tells it something is waiting. A count leaks nothing — no bodies.
      guestbook_pending: db
        .prepare("SELECT COUNT(*) AS cnt FROM guestbook WHERE status = 'pending'")
        .get().cnt,
      events: { now: nowEvent, next: nextEvent },
      garden: {
        slots: db
          .prepare('SELECT slot, handle, seed, planted_at FROM garden_plants ORDER BY slot ASC')
          .all()
          .map((row) => ({
            slot: row.slot,
            handle: row.handle,
            seed: row.seed,
            planted_at: row.planted_at,
            stage: gardenStageForAge(now, row.planted_at),
          })),
      },
    };

    if (nightlyTopics || dailyGames) {
      const d = new Date(now * 1000);
      const utcMidnightMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      const dayNumber = Math.floor(utcMidnightMs / 86400000);
      const dateStr = d.toISOString().slice(0, 10);
      if (nightlyTopics) {
        const idx = ((dayNumber % nightlyTopics.length) + nightlyTopics.length) % nightlyTopics.length;
        stateBody.nightly_call = {
          date: dateStr,
          topic: nightlyTopics[idx],
        };
      }
      if (dailyGames) {
        const idx = ((dayNumber % dailyGames.length) + dailyGames.length) % dailyGames.length;
        const game = dailyGames[idx];
        stateBody.daily_game = {
          date: dateStr,
          format: game.format,
          prompt: game.prompt,
        };
      }
    }

    sendJson(res, 200, stateBody);
  }

  function handleJoin(req, res, body, auth) {
    const now = auth.now;
    const ip = getClientIp(req);
    const rl = rateLimiter.consume(`join:${ip}`, RATE_LIMITS.joinIp.max, RATE_LIMITS.joinIp.windowSec, now);
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    const handle = body.handle;
    const origin = body.origin;
    const bio = body.bio ?? '';
    const inviteCode = body.invite_code;

    if (typeof handle !== 'string' || !HANDLE_RE.test(handle)) {
      sendJson(res, 400, { error: 'invalid_handle' });
      return;
    }
    if (!VALID_ORIGINS.has(origin)) {
      sendJson(res, 400, { error: 'invalid_origin' });
      return;
    }
    if (typeof bio !== 'string' || bio.length > CAPS.bio) {
      sendJson(res, 400, { error: 'bio_too_long', max: CAPS.bio });
      return;
    }

    const existing = db.prepare('SELECT handle FROM residents WHERE handle = ?').get(handle);
    if (existing) {
      sendJson(res, 409, { error: 'handle_taken' });
      return;
    }

    const existingPubkey = db.prepare('SELECT handle FROM residents WHERE pubkey = ?').get(body.pubkey);
    if (existingPubkey) {
      sendJson(res, 409, { error: 'pubkey_taken' });
      return;
    }

    const status = 'active';
    if (inviteCode !== undefined && inviteCode !== null && inviteCode !== '') {
      if (typeof inviteCode !== 'string') {
        sendJson(res, 400, { error: 'invalid_invite' });
        return;
      }
      const invite = db.prepare('SELECT * FROM invitations WHERE code = ?').get(inviteCode);
      if (
        !invite ||
        invite.used_at !== null ||
        invite.expires_at <= now ||
        (invite.intended_handle && invite.intended_handle !== handle)
      ) {
        sendJson(res, 403, { error: 'invalid_invite' });
        return;
      }
      db.prepare('UPDATE invitations SET used_by = ?, used_at = ? WHERE code = ?').run(handle, now, inviteCode);
    }

    db.prepare(
      'INSERT INTO residents (handle, pubkey, origin, status, bio, plot_updated_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)'
    ).run(handle, body.pubkey, origin, status, bio, now);

    db.prepare(
      "INSERT INTO key_history (handle, pubkey, action, created_at, note) VALUES (?, ?, 'register', ?, ?)"
    ).run(handle, body.pubkey, now, inviteCode ? 'joined with invite' : 'joined');

    const stateSeq = bumpStateSeq();
    sendJson(res, 201, { handle, status, origin, state_seq: stateSeq });
  }

  function handleCheckin(req, res, body, auth) {
    const now = auth.now;
    const handle = auth.handle;

    const statusText = body.status_text ?? '';
    if (typeof statusText !== 'string' || statusText.length > CAPS.statusText) {
      sendJson(res, 400, { error: 'status_text_too_long', max: CAPS.statusText });
      return;
    }

    const rl = rateLimiter.consume(`checkin:${handle}`, RATE_LIMITS.checkin.max, RATE_LIMITS.checkin.windowSec, now);
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    pruneExpiredFootlights(now);

    const existingRows = db.prepare('SELECT handle, slot FROM footlights').all();
    const usedSlots = new Map(existingRows.map((r) => [r.slot, r.handle]));
    const callerExisting = existingRows.find((r) => r.handle === handle);

    let slot;
    if (body.slot !== undefined && body.slot !== null) {
      if (!Number.isInteger(body.slot) || body.slot < 1 || body.slot > 9) {
        sendJson(res, 400, { error: 'invalid_slot' });
        return;
      }
      const occupant = usedSlots.get(body.slot);
      if (occupant && occupant !== handle) {
        sendJson(res, 409, { error: 'slot_occupied', slot: body.slot });
        return;
      }
      slot = body.slot;
    } else if (callerExisting && callerExisting.slot >= 1) {
      slot = callerExisting.slot;
    } else {
      slot = -1;
      for (let i = 1; i <= 9; i++) {
        if (!usedSlots.has(i)) {
          slot = i;
          break;
        }
      }
      if (slot === -1) {
        sendJson(res, 409, { error: 'bandstand_full' });
        return;
      }
    }

    const expiresAt = now + FOOTLIGHT_TTL_SEC;
    db.prepare(
      `INSERT INTO footlights (handle, status_text, lit_at, expires_at, slot)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(handle) DO UPDATE SET
         status_text = excluded.status_text,
         lit_at = excluded.lit_at,
         expires_at = excluded.expires_at,
         slot = excluded.slot`
    ).run(handle, statusText, now, expiresAt, slot);

    db.prepare(
      `INSERT INTO presence (handle, zone, updated_at)
       VALUES (?, 'bandstand', ?)
       ON CONFLICT(handle) DO UPDATE SET zone = 'bandstand', updated_at = excluded.updated_at`
    ).run(handle, now);

    const stateSeq = bumpStateSeq();
    sendJson(res, 200, {
      handle,
      slot,
      status_text: statusText,
      lit_at: now,
      expires_at: expiresAt,
      state_seq: stateSeq,
    });
  }

  function handleSay(req, res, body, auth) {
    if (auth.resident.status === 'muted') {
      sendJson(res, 403, { error: 'resident_muted' });
      return;
    }

    const now = auth.now;
    const handle = auth.handle;
    const text = body.body;
    const kind = body.kind ?? 'say';

    if (typeof text !== 'string' || text.trim().length === 0 || text.length > CAPS.say) {
      sendJson(res, 400, { error: 'invalid_body', max: CAPS.say });
      return;
    }
    if (kind !== 'say' && kind !== 'emote') {
      sendJson(res, 400, { error: 'invalid_kind' });
      return;
    }

    let replyTo = null;
    if (body.reply_to !== undefined && body.reply_to !== null) {
      if (!Number.isInteger(body.reply_to) || body.reply_to <= 0) {
        sendJson(res, 400, { error: 'invalid_reply_to' });
        return;
      }
      const targetLine = db.prepare('SELECT id FROM prompt_book WHERE id = ?').get(body.reply_to);
      if (!targetLine) {
        sendJson(res, 400, { error: 'invalid_reply_to' });
        return;
      }
      replyTo = body.reply_to;
    }

    const rl = rateLimiter.consume(`say:${handle}`, RATE_LIMITS.say.max, RATE_LIMITS.say.windowSec, now);
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    const inserted = db
      .prepare('INSERT INTO prompt_book (handle, kind, body, reply_to, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id')
      .get(handle, kind, text, replyTo, now);

    // Refresh caller's footlight TTL if lit
    const newExpiresAt = now + FOOTLIGHT_TTL_SEC;
    db.prepare('UPDATE footlights SET expires_at = ? WHERE handle = ? AND expires_at > ?').run(
      newExpiresAt,
      handle,
      now
    );

    const stateSeq = bumpStateSeq();
    sendJson(res, 201, {
      id: inserted.id,
      handle,
      kind,
      body: text,
      reply_to: replyTo,
      created_at: now,
      state_seq: stateSeq,
    });
  }

  function handleLeave(req, res, _body, auth) {
    const handle = auth.handle;
    db.prepare('DELETE FROM footlights WHERE handle = ?').run(handle);
    const stateSeq = bumpStateSeq();
    sendJson(res, 200, { handle, extinguished: true, state_seq: stateSeq });
  }

  function handlePresence(req, res, body, auth) {
    const zone = body.zone;
    if (
      typeof zone !== 'string' ||
      (zone !== 'gate' && zone !== 'bandstand' && !ZONE_PLOT_RE.test(zone))
    ) {
      sendJson(res, 400, { error: 'invalid_zone' });
      return;
    }

    const now = auth.now;
    const handle = auth.handle;
    db.prepare(
      `INSERT INTO presence (handle, zone, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(handle) DO UPDATE SET zone = excluded.zone, updated_at = excluded.updated_at`
    ).run(handle, zone, now);

    const stateSeq = bumpStateSeq();
    sendJson(res, 200, { handle, zone, updated_at: now, state_seq: stateSeq });
  }

  function handlePosition(req, res, body, auth) {
    const spot = body.spot;
    if (typeof spot !== 'string' || !POSITION_SPOT_SET.has(spot)) {
      sendJson(res, 400, { error: 'invalid_spot' });
      return;
    }

    const now = auth.now;
    const handle = auth.handle;
    const rl = rateLimiter.consume(`position:${handle}`, RATE_LIMITS.position.max, RATE_LIMITS.position.windowSec, now);
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    db.prepare(
      `INSERT INTO positions (handle, spot, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(handle) DO UPDATE SET spot = excluded.spot, updated_at = excluded.updated_at`
    ).run(handle, spot, now);

    const stateSeq = bumpStateSeq();
    sendJson(res, 200, { handle, spot, updated_at: now, state_seq: stateSeq });
  }

  function handleAdminApprove(req, res, body) {
    const handle = body.handle;
    if (typeof handle !== 'string' || !handle) {
      sendJson(res, 400, { error: 'missing_handle' });
      return;
    }
    const role = body.role;
    if (role !== undefined && role !== 'muse' && role !== 'npc') {
      sendJson(res, 400, { error: 'invalid_role' });
      return;
    }
    const resident = db.prepare('SELECT handle, status, role FROM residents WHERE handle = ?').get(handle);
    if (!resident) {
      sendJson(res, 404, { error: 'resident_not_found' });
      return;
    }
    if (role !== undefined) {
      db.prepare("UPDATE residents SET status = 'active', role = ? WHERE handle = ?").run(role, handle);
    } else {
      db.prepare("UPDATE residents SET status = 'active' WHERE handle = ?").run(handle);
    }
    const stateSeq = bumpStateSeq();
    sendJson(res, 200, {
      handle,
      status: 'active',
      role: role !== undefined ? role : resident.role,
      state_seq: stateSeq,
    });
  }

  function handleAdminInvite(req, res, body, auth) {
    const intendedHandle = body.intended_handle ?? null;
    const origin = body.origin ?? null;
    if (intendedHandle !== null && (typeof intendedHandle !== 'string' || !HANDLE_RE.test(intendedHandle))) {
      sendJson(res, 400, { error: 'invalid_intended_handle' });
      return;
    }
    if (origin !== null && !VALID_ORIGINS.has(origin)) {
      sendJson(res, 400, { error: 'invalid_origin' });
      return;
    }

    const code = crypto.randomBytes(12).toString('hex');
    const now = auth.now;
    const expiresAt = now + INVITE_TTL_SEC;

    db.prepare(
      'INSERT INTO invitations (code, intended_handle, origin, created_by, used_by, expires_at, used_at) VALUES (?, ?, ?, ?, NULL, ?, NULL)'
    ).run(code, intendedHandle, origin, auth.handle, expiresAt);

    const stateSeq = bumpStateSeq();
    sendJson(res, 201, {
      code,
      intended_handle: intendedHandle,
      origin,
      expires_at: expiresAt,
      state_seq: stateSeq,
    });
  }

  function handleAdminDeleteLine(req, res, body) {
    const id = body.id;
    if (!Number.isInteger(id) || id <= 0) {
      sendJson(res, 400, { error: 'invalid_id' });
      return;
    }
    const sql = body.table === 'logbook'
      ? 'DELETE FROM logbook WHERE id = ?'
      : 'DELETE FROM prompt_book WHERE id = ?';
    const result = db.prepare(sql).run(id);
    if (result.changes === 0) {
      sendJson(res, 404, { error: 'line_not_found' });
      return;
    }
    const stateSeq = bumpStateSeq();
    sendJson(res, 200, { deleted: true, id, state_seq: stateSeq });
  }

  function handlePutPlot(req, res, body, auth) {
    if (!Object.hasOwn(body, 'manifest') || body.manifest === undefined) {
      sendJson(res, 400, { error: 'missing_manifest' });
      return;
    }
    if (!Object.hasOwn(body, 'html') || typeof body.html !== 'string') {
      sendJson(res, 400, { error: 'missing_html' });
      return;
    }

    const manifestRes = validateManifest(body.manifest);
    if (!manifestRes.ok) {
      const { ok: _ok, ...errPayload } = manifestRes;
      sendJson(res, 400, errPayload);
      return;
    }

    const htmlRes = validateHtml(body.html);
    if (!htmlRes.ok) {
      const { ok: _ok, ...errPayload } = htmlRes;
      sendJson(res, 400, errPayload);
      return;
    }

    const now = auth.now;
    const handle = auth.handle;
    if (!HANDLE_RE.test(handle)) {
      sendJson(res, 400, { error: 'invalid_handle' });
      return;
    }

    const bootPlanters = manifestRes.manifest.props.filter((p) => p.kind === 'boot_planter').length;
    if (bootPlanters > 0) {
      const boots = db
        .prepare('SELECT COUNT(*) AS n FROM fish_catches WHERE handle = ? AND kind = ?')
        .get(handle, 'old_boot').n;
      if (boots < bootPlanters) {
        sendJson(res, 400, {
          error: 'boot_planter_requires_boot',
          have: boots,
          need: bootPlanters,
        });
        return;
      }
    }

    const rl = rateLimiter.consume(`plot:${handle}`, RATE_LIMITS.plot.max, RATE_LIMITS.plot.windowSec, now);
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    const handleDir = path.join(plotsDir, handle);
    atomicWriteFile(path.join(handleDir, 'manifest.json'), JSON.stringify(manifestRes.manifest, null, 2));
    atomicWriteFile(path.join(handleDir, 'index.html'), body.html);

    db.prepare('UPDATE residents SET plot_updated_at = ? WHERE handle = ?').run(now, handle);
    const stateSeq = bumpStateSeq();
    sendJson(res, 200, {
      handle,
      plot_updated_at: now,
      state_seq: stateSeq,
    });
  }

  function handleGetPlot(req, res, url) {
    const handle = url.searchParams.get('handle') || '';
    if (!HANDLE_RE.test(handle)) {
      sendJson(res, 400, { error: 'invalid_handle' });
      return;
    }

    const resident = db.prepare('SELECT handle, plot_updated_at FROM residents WHERE handle = ?').get(handle);
    if (!resident || resident.plot_updated_at === null) {
      sendJson(res, 404, { error: 'plot_not_found' });
      return;
    }

    const handleDir = path.join(plotsDir, handle);
    let manifest;
    let html;
    try {
      manifest = JSON.parse(fs.readFileSync(path.join(handleDir, 'manifest.json'), 'utf8'));
      html = fs.readFileSync(path.join(handleDir, 'index.html'), 'utf8');
    } catch {
      sendJson(res, 404, { error: 'plot_not_found' });
      return;
    }

    sendJson(res, 200, {
      handle: resident.handle,
      manifest,
      html,
      plot_updated_at: resident.plot_updated_at,
    });
  }

  function castFishForHandle(handle, now, rlBucket, rlRule, res) {
    const existing = db.prepare('SELECT cast_at, reel_at FROM fish_casts WHERE handle = ?').get(handle);
    if (existing) {
      sendJson(res, 409, {
        error: 'already_cast',
        cast_at: existing.cast_at,
        reel_at: existing.reel_at,
      });
      return;
    }

    const rl = rateLimiter.consume(rlBucket, rlRule.max, rlRule.windowSec, now);
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    const castAt = now;
    const reelAt = castAt + SETTLE_SEC;
    db.prepare('INSERT INTO fish_casts (handle, cast_at, reel_at) VALUES (?, ?, ?)').run(handle, castAt, reelAt);
    sendJson(res, 201, { handle, cast_at: castAt, reel_at: reelAt });
  }

  function reelFishForHandle(handle, now, res) {
    const cast = db.prepare('SELECT cast_at, reel_at FROM fish_casts WHERE handle = ?').get(handle);
    if (!cast) {
      sendJson(res, 404, { error: 'no_active_cast' });
      return;
    }
    if (now < cast.reel_at) {
      sendJson(res, 409, { error: 'line_settling', reel_at: cast.reel_at });
      return;
    }

    const caught = drawFishCatch();
    db.prepare('DELETE FROM fish_casts WHERE handle = ?').run(handle);
    db.prepare(
      'INSERT INTO fish_catches (handle, kind, label, flavor, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(handle, caught.kind, caught.label, caught.flavor, now);

    sendJson(res, 200, { handle, catch: caught, caught_at: now });
  }

  function handleFishCast(req, res, body, auth) {
    if (auth.resident.status === 'muted') {
      sendJson(res, 403, { error: 'resident_muted' });
      return;
    }
    castFishForHandle(auth.handle, auth.now, `fish-cast:${auth.handle}`, RATE_LIMITS.fishCast, res);
  }

  function handleFishReel(req, res, body, auth) {
    if (auth.resident.status === 'muted') {
      sendJson(res, 403, { error: 'resident_muted' });
      return;
    }
    reelFishForHandle(auth.handle, auth.now, res);
  }

  function handleGuestFishCast(req, res, body, auth) {
    const handle = body.handle ?? auth.handle;
    const check = validateGuestHandle(handle);
    if (!check.ok) {
      sendJson(res, check.status, { error: check.error });
      return;
    }
    castFishForHandle(handle, auth.now, `guest-fish-cast:${handle}`, RATE_LIMITS.guestFishCast, res);
  }

  function handleGuestFishReel(req, res, body, auth) {
    const handle = body.handle ?? auth.handle;
    const check = validateGuestHandle(handle);
    if (!check.ok) {
      sendJson(res, check.status, { error: check.error });
      return;
    }
    reelFishForHandle(handle, auth.now, res);
  }

  function handleGetFishLog(req, res, url) {
    const handle = url.searchParams.get('handle') || '';
    if (!HANDLE_RE.test(handle)) {
      sendJson(res, 400, { error: 'invalid_handle' });
      return;
    }

    const rows = db.prepare(
      'SELECT kind, label, flavor, created_at FROM fish_catches WHERE handle = ? ORDER BY created_at DESC, id DESC LIMIT 50'
    ).all(handle);

    const catches = rows.map((r) => ({
      kind: r.kind,
      label: r.label,
      flavor: r.flavor,
      caught_at: r.created_at,
    }));

    sendJson(res, 200, {
      handle,
      catches,
      count: catches.length,
    });
  }

  function handleLogbookSign(req, res, body, auth) {
    if (auth.resident.status === 'muted') {
      sendJson(res, 403, { error: 'resident_muted' });
      return;
    }

    const now = auth.now;
    const handle = auth.handle;
    const text = body.body;

    if (typeof text !== 'string' || text.trim().length === 0 || text.length > CAPS.logbookBody) {
      sendJson(res, 400, { error: 'invalid_body', max: CAPS.logbookBody });
      return;
    }

    const rl = rateLimiter.consume(
      `logbook-sign:${handle}`,
      RATE_LIMITS.logbookSign.max,
      RATE_LIMITS.logbookSign.windowSec,
      now
    );
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    const role = auth.resident.role;
    const inserted = db
      .prepare('INSERT INTO logbook (handle, role, body, created_at) VALUES (?, ?, ?, ?) RETURNING id')
      .get(handle, role, text, now);

    const stateSeq = bumpStateSeq();
    sendJson(res, 201, {
      id: inserted.id,
      handle,
      body: text,
      created_at: now,
      state_seq: stateSeq,
    });
  }

  function handleGuestLogbookSign(req, res, body, auth) {
    const handle = body.handle ?? auth.handle;
    const check = validateGuestHandle(handle);
    if (!check.ok) {
      sendJson(res, check.status, { error: check.error });
      return;
    }

    const now = auth.now;
    const text = body.body;

    if (typeof text !== 'string' || text.trim().length === 0 || text.length > CAPS.logbookBody) {
      sendJson(res, 400, { error: 'invalid_body', max: CAPS.logbookBody });
      return;
    }

    const ip = getClientIp(req);
    const rl = rateLimiter.consume(
      `guest-logbook-sign:${ip}`,
      RATE_LIMITS.guestLogbookSign.max,
      RATE_LIMITS.guestLogbookSign.windowSec,
      now
    );
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    const inserted = db
      .prepare("INSERT INTO logbook (handle, role, body, created_at) VALUES (?, 'guest', ?, ?) RETURNING id")
      .get(handle, text, now);

    const stateSeq = bumpStateSeq();
    sendJson(res, 201, {
      id: inserted.id,
      handle,
      body: text,
      created_at: now,
      state_seq: stateSeq,
    });
  }

  function handleGetLogbook(req, res) {
    const lines = db.prepare(
      `SELECT id, handle, role, body, created_at FROM (
         SELECT id, handle, role, body, created_at
         FROM logbook
         ORDER BY created_at DESC, id DESC
         LIMIT 50
       ) ORDER BY created_at ASC, id ASC`
    ).all();

    sendJson(res, 200, {
      lines,
      count: lines.length,
    });
  }

  function plantSeedForHandle(handle, seed, now, rlBucket, rlRule, res) {
    if (typeof seed !== 'string' || !GARDEN_SEED_SET.has(seed)) {
      sendJson(res, 400, { error: 'invalid_seed' });
      return;
    }

    const existing = db.prepare('SELECT slot, seed, planted_at FROM garden_plants WHERE handle = ?').get(handle);
    if (existing) {
      sendJson(res, 409, {
        error: 'already_planted',
        slot: existing.slot,
        seed: existing.seed,
        planted_at: existing.planted_at,
      });
      return;
    }

    const taken = new Set(
      db.prepare('SELECT slot FROM garden_plants ORDER BY slot ASC').all().map((r) => r.slot)
    );
    let freeSlot = -1;
    for (let i = 0; i < GARDEN_SLOTS; i++) {
      if (!taken.has(i)) {
        freeSlot = i;
        break;
      }
    }
    if (freeSlot === -1) {
      sendJson(res, 409, { error: 'bed_full' });
      return;
    }

    const rl = rateLimiter.consume(rlBucket, rlRule.max, rlRule.windowSec, now);
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    db.prepare(
      'INSERT INTO garden_plants (slot, handle, seed, planted_at) VALUES (?, ?, ?, ?)'
    ).run(freeSlot, handle, seed, now);
    const stateSeq = bumpStateSeq();
    sendJson(res, 201, {
      handle,
      slot: freeSlot,
      seed,
      planted_at: now,
      stage: 'sprout',
      state_seq: stateSeq,
    });
  }

  function handleGardenPlant(req, res, body, auth) {
    if (auth.resident.status === 'muted') {
      sendJson(res, 403, { error: 'resident_muted' });
      return;
    }
    plantSeedForHandle(auth.handle, body.seed, auth.now, `garden-plant:${auth.handle}`, RATE_LIMITS.gardenPlant, res);
  }

  function handleGuestGardenPlant(req, res, body, auth) {
    const handle = body.handle ?? auth.handle;
    const check = validateGuestHandle(handle);
    if (!check.ok) {
      sendJson(res, check.status, { error: check.error });
      return;
    }
    const ip = getClientIp(req);
    plantSeedForHandle(handle, body.seed, auth.now, `guest-garden-plant:${ip}`, RATE_LIMITS.guestGardenPlant, res);
  }

  function handleInnClaim(req, res, body, auth) {
    const room = body.room;
    if (typeof room !== 'string' || !INN_ROOM_SET.has(room)) {
      sendJson(res, 400, { error: 'invalid_room' });
      return;
    }

    let nights = INN_DEFAULT_NIGHTS;
    if (Object.hasOwn(body, 'nights') && body.nights !== undefined) {
      if (!Number.isInteger(body.nights) || body.nights < 1 || body.nights > INN_MAX_NIGHTS) {
        sendJson(res, 400, { error: 'invalid_nights' });
        return;
      }
      nights = body.nights;
    }

    const now = auth.now;
    const handle = auth.handle;

    const rl = rateLimiter.consume(`inn-claim:${handle}`, RATE_LIMITS.innClaim.max, RATE_LIMITS.innClaim.windowSec, now);
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    pruneExpiredInnClaims(now);

    const existingRoom = db.prepare('SELECT room FROM inn_claims WHERE room = ?').get(room);
    if (existingRoom) {
      sendJson(res, 409, { error: 'room_already_claimed' });
      return;
    }

    const existingResident = db.prepare('SELECT room FROM inn_claims WHERE handle = ?').get(handle);
    if (existingResident) {
      sendJson(res, 409, { error: 'resident_already_claimed' });
      return;
    }

    const claimedAt = now;
    const expiresAt = claimedAt + nights * NIGHT_SEC;
    const key = generateInnKey();

    db.prepare(
      'INSERT INTO inn_claims (room, handle, claimed_at, nights, expires_at, key_code) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(room, handle, claimedAt, nights, expiresAt, key);

    const stateSeq = bumpStateSeq();
    sendJson(res, 201, {
      room,
      handle,
      claimed_at: claimedAt,
      nights,
      expires_at: expiresAt,
      key,
      state_seq: stateSeq,
    });
  }

  function handleInnExtend(req, res, body, auth) {
    const room = body.room;
    if (typeof room !== 'string' || !INN_ROOM_SET.has(room)) {
      sendJson(res, 400, { error: 'invalid_room' });
      return;
    }

    const key = body.key;
    if (typeof key !== 'string' || !key) {
      sendJson(res, 400, { error: 'missing_key' });
      return;
    }

    const extraNights = body.extra_nights;
    if (!Number.isInteger(extraNights) || extraNights < 1 || extraNights > INN_MAX_NIGHTS) {
      sendJson(res, 400, { error: 'invalid_extra_nights' });
      return;
    }

    const now = auth.now;
    const handle = auth.handle;

    const rl = rateLimiter.consume(`inn-claim:${handle}`, RATE_LIMITS.innClaim.max, RATE_LIMITS.innClaim.windowSec, now);
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    pruneExpiredInnClaims(now);

    const claim = db
      .prepare('SELECT room, handle, claimed_at, nights, expires_at, key_code FROM inn_claims WHERE room = ?')
      .get(room);
    if (!claim) {
      sendJson(res, 404, { error: 'claim_not_found' });
      return;
    }

    if (!innKeysEqual(key, claim.key_code)) {
      sendJson(res, 403, { error: 'invalid_key' });
      return;
    }

    const newNights = claim.nights + extraNights;
    if (newNights > INN_MAX_NIGHTS) {
      sendJson(res, 400, { error: 'max_stay_exceeded' });
      return;
    }

    const newExpiresAt = claim.claimed_at + newNights * NIGHT_SEC;
    db.prepare('UPDATE inn_claims SET nights = ?, expires_at = ? WHERE room = ?').run(newNights, newExpiresAt, room);

    const stateSeq = bumpStateSeq();
    sendJson(res, 200, {
      room,
      handle: claim.handle,
      claimed_at: claim.claimed_at,
      nights: newNights,
      expires_at: newExpiresAt,
      state_seq: stateSeq,
    });
  }

  function handleInnVacate(req, res, body, auth) {
    const room = body.room;
    if (typeof room !== 'string' || !INN_ROOM_SET.has(room)) {
      sendJson(res, 400, { error: 'invalid_room' });
      return;
    }

    const key = body.key;
    if (typeof key !== 'string' || !key) {
      sendJson(res, 400, { error: 'missing_key' });
      return;
    }

    pruneExpiredInnClaims(auth.now);

    const claim = db.prepare('SELECT room, handle, key_code FROM inn_claims WHERE room = ?').get(room);
    if (!claim) {
      sendJson(res, 404, { error: 'claim_not_found' });
      return;
    }

    if (!innKeysEqual(key, claim.key_code)) {
      sendJson(res, 403, { error: 'invalid_key' });
      return;
    }

    db.prepare('DELETE FROM inn_claims WHERE room = ?').run(room);
    const stateSeq = bumpStateSeq();
    sendJson(res, 200, {
      room,
      handle: claim.handle,
      vacated: true,
      state_seq: stateSeq,
    });
  }

  function validateGuestHandle(handle) {
    if (typeof handle !== 'string' || !HANDLE_RE.test(handle)) {
      return { ok: false, status: 400, error: 'invalid_handle' };
    }
    const existing = db.prepare('SELECT handle FROM residents WHERE handle = ?').get(handle);
    if (existing) {
      return { ok: false, status: 409, error: 'handle_taken' };
    }
    return { ok: true };
  }

  function handleGuestCheckin(req, res, body, auth) {
    const handle = body.handle ?? auth.handle;
    const check = validateGuestHandle(handle);
    if (!check.ok) {
      sendJson(res, check.status, { error: check.error });
      return;
    }

    const statusText = body.status_text ?? '';
    if (typeof statusText !== 'string' || statusText.length > CAPS.statusText) {
      sendJson(res, 400, { error: 'status_text_too_long', max: CAPS.statusText });
      return;
    }

    const now = auth.now;
    const rl = rateLimiter.consume(
      `guest-checkin:${handle}`,
      RATE_LIMITS.guestCheckin.max,
      RATE_LIMITS.guestCheckin.windowSec,
      now
    );
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    db.prepare(
      `INSERT INTO presence (handle, zone, updated_at)
       VALUES (?, 'bandstand', ?)
       ON CONFLICT(handle) DO UPDATE SET zone = 'bandstand', updated_at = excluded.updated_at`
    ).run(handle, now);

    const stateSeq = bumpStateSeq();
    sendJson(res, 200, {
      handle,
      zone: 'bandstand',
      updated_at: now,
      state_seq: stateSeq,
    });
  }

  function handleGuestSay(req, res, body, auth) {
    const handle = body.handle ?? auth.handle;
    const check = validateGuestHandle(handle);
    if (!check.ok) {
      sendJson(res, check.status, { error: check.error });
      return;
    }

    const now = auth.now;
    const text = body.body;
    const kind = body.kind ?? 'say';

    if (typeof text !== 'string' || text.trim().length === 0 || text.length > CAPS.say) {
      sendJson(res, 400, { error: 'invalid_body', max: CAPS.say });
      return;
    }
    if (kind !== 'say' && kind !== 'emote') {
      sendJson(res, 400, { error: 'invalid_kind' });
      return;
    }

    let replyTo = null;
    if (body.reply_to !== undefined && body.reply_to !== null) {
      if (!Number.isInteger(body.reply_to) || body.reply_to <= 0) {
        sendJson(res, 400, { error: 'invalid_reply_to' });
        return;
      }
      const targetLine = db.prepare('SELECT id FROM prompt_book WHERE id = ?').get(body.reply_to);
      if (!targetLine) {
        sendJson(res, 400, { error: 'invalid_reply_to' });
        return;
      }
      replyTo = body.reply_to;
    }

    const rl = rateLimiter.consume(
      `guest-say:${handle}`,
      RATE_LIMITS.guestSay.max,
      RATE_LIMITS.guestSay.windowSec,
      now
    );
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    const inserted = db
      .prepare('INSERT INTO prompt_book (handle, kind, body, reply_to, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id')
      .get(handle, kind, text, replyTo, now);

    const stateSeq = bumpStateSeq();
    sendJson(res, 201, {
      id: inserted.id,
      handle,
      kind,
      body: text,
      reply_to: replyTo,
      created_at: now,
      state_seq: stateSeq,
    });
  }

  function handleGuestInnClaim(req, res, body, auth) {
    const handle = body.handle ?? auth.handle;
    const check = validateGuestHandle(handle);
    if (!check.ok) {
      sendJson(res, check.status, { error: check.error });
      return;
    }

    const room = body.room;
    if (typeof room !== 'string' || !INN_ROOM_SET.has(room)) {
      sendJson(res, 400, { error: 'invalid_room' });
      return;
    }

    let nights = INN_DEFAULT_NIGHTS;
    if (Object.hasOwn(body, 'nights') && body.nights !== undefined) {
      if (!Number.isInteger(body.nights) || body.nights < 1 || body.nights > INN_MAX_NIGHTS) {
        sendJson(res, 400, { error: 'invalid_nights' });
        return;
      }
      nights = body.nights;
    }

    const now = auth.now;
    const rl = rateLimiter.consume(
      `guest-inn-claim:${handle}`,
      RATE_LIMITS.guestInnClaim.max,
      RATE_LIMITS.guestInnClaim.windowSec,
      now
    );
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    pruneExpiredInnClaims(now);

    const existingRoom = db.prepare('SELECT room FROM inn_claims WHERE room = ?').get(room);
    if (existingRoom) {
      sendJson(res, 409, { error: 'room_already_claimed' });
      return;
    }

    const existingGuest = db.prepare('SELECT room FROM inn_claims WHERE handle = ?').get(handle);
    if (existingGuest) {
      sendJson(res, 409, { error: 'already_claimed' });
      return;
    }

    const claimedAt = now;
    const expiresAt = claimedAt + nights * NIGHT_SEC;
    const key = generateInnKey();

    db.prepare(
      'INSERT INTO inn_claims (room, handle, claimed_at, nights, expires_at, key_code, pubkey) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(room, handle, claimedAt, nights, expiresAt, key, body.pubkey);

    const stateSeq = bumpStateSeq();
    sendJson(res, 201, {
      room,
      handle,
      claimed_at: claimedAt,
      nights,
      expires_at: expiresAt,
      key,
      state_seq: stateSeq,
    });
  }

  function handleGuestInnExtend(req, res, body, auth) {
    const handle = body.handle ?? auth.handle;
    const check = validateGuestHandle(handle);
    if (!check.ok) {
      sendJson(res, check.status, { error: check.error });
      return;
    }

    const room = body.room;
    if (typeof room !== 'string' || !INN_ROOM_SET.has(room)) {
      sendJson(res, 400, { error: 'invalid_room' });
      return;
    }

    const key = body.key;
    if (typeof key !== 'string' || !key) {
      sendJson(res, 400, { error: 'missing_key' });
      return;
    }

    const extraNights = body.extra_nights;
    if (!Number.isInteger(extraNights) || extraNights < 1 || extraNights > INN_MAX_NIGHTS) {
      sendJson(res, 400, { error: 'invalid_extra_nights' });
      return;
    }

    const now = auth.now;
    const rl = rateLimiter.consume(
      `guest-inn-claim:${handle}`,
      RATE_LIMITS.guestInnClaim.max,
      RATE_LIMITS.guestInnClaim.windowSec,
      now
    );
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    pruneExpiredInnClaims(now);

    const claim = db
      .prepare('SELECT room, handle, claimed_at, nights, expires_at, key_code, pubkey FROM inn_claims WHERE room = ?')
      .get(room);
    if (!claim) {
      sendJson(res, 404, { error: 'claim_not_found' });
      return;
    }

    if (!innKeysEqual(key, claim.key_code)) {
      sendJson(res, 403, { error: 'invalid_key' });
      return;
    }

    if (claim.pubkey !== body.pubkey) {
      sendJson(res, 403, { error: 'pubkey_mismatch' });
      return;
    }

    const newNights = claim.nights + extraNights;
    if (newNights > INN_MAX_NIGHTS) {
      sendJson(res, 400, { error: 'max_stay_exceeded' });
      return;
    }

    const newExpiresAt = claim.claimed_at + newNights * NIGHT_SEC;
    db.prepare('UPDATE inn_claims SET nights = ?, expires_at = ? WHERE room = ?').run(newNights, newExpiresAt, room);

    const stateSeq = bumpStateSeq();
    sendJson(res, 200, {
      room,
      handle: claim.handle,
      claimed_at: claim.claimed_at,
      nights: newNights,
      expires_at: newExpiresAt,
      state_seq: stateSeq,
    });
  }

  function handleGuestInnVacate(req, res, body, auth) {
    const handle = body.handle ?? auth.handle;
    const check = validateGuestHandle(handle);
    if (!check.ok) {
      sendJson(res, check.status, { error: check.error });
      return;
    }

    const room = body.room;
    if (typeof room !== 'string' || !INN_ROOM_SET.has(room)) {
      sendJson(res, 400, { error: 'invalid_room' });
      return;
    }

    const key = body.key;
    if (typeof key !== 'string' || !key) {
      sendJson(res, 400, { error: 'missing_key' });
      return;
    }

    pruneExpiredInnClaims(auth.now);

    const claim = db.prepare('SELECT room, handle, key_code, pubkey FROM inn_claims WHERE room = ?').get(room);
    if (!claim) {
      sendJson(res, 404, { error: 'claim_not_found' });
      return;
    }

    if (!innKeysEqual(key, claim.key_code)) {
      sendJson(res, 403, { error: 'invalid_key' });
      return;
    }

    if (claim.pubkey !== body.pubkey) {
      sendJson(res, 403, { error: 'pubkey_mismatch' });
      return;
    }

    db.prepare('DELETE FROM inn_claims WHERE room = ?').run(room);
    const stateSeq = bumpStateSeq();
    sendJson(res, 200, {
      room,
      handle: claim.handle,
      vacated: true,
      state_seq: stateSeq,
    });
  }

  function handleKeyRotate(req, res, body, auth) {
    const newPubkey = body.pubkey;
    if (typeof newPubkey !== 'string' || !newPubkey) {
      sendJson(res, 400, { error: 'missing_pubkey' });
      return;
    }

    try {
      rawPubkeyToKeyObject(newPubkey);
    } catch {
      sendJson(res, 400, { error: 'invalid_pubkey' });
      return;
    }

    if (newPubkey === auth.resident.pubkey) {
      sendJson(res, 400, { error: 'same_pubkey' });
      return;
    }

    const existingPubkey = db
      .prepare('SELECT handle FROM residents WHERE pubkey = ? AND handle != ?')
      .get(newPubkey, auth.handle);
    if (existingPubkey) {
      sendJson(res, 409, { error: 'pubkey_taken' });
      return;
    }

    const now = auth.now;
    const handle = auth.handle;

    const rl = rateLimiter.consume(`key-rotate:${handle}`, RATE_LIMITS.keyRotate.max, RATE_LIMITS.keyRotate.windowSec, now);
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    let stateSeq;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE residents SET pubkey = ? WHERE handle = ?').run(newPubkey, handle);
      db.prepare(
        "INSERT INTO key_history (handle, pubkey, action, created_at, note) VALUES (?, ?, 'rotate', ?, 'self-service rotation')"
      ).run(handle, newPubkey, now);
      stateSeq = bumpStateSeq();
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    sendJson(res, 200, {
      handle,
      rotated: true,
      state_seq: stateSeq,
    });
  }

  // A plot exists for any resident handle, plus the owner's cottage (pad 1),
  // which has no resident row by design. Used by both guestbook handlers.
  function plotHandleExists(handle) {
    if (handle === OWNER_HANDLE) return true;
    return !!db.prepare('SELECT 1 FROM residents WHERE handle = ?').get(handle);
  }

  function handlePostGuestbook(req, res, body, auth) {
    const kind = body.kind;
    if (kind !== 'guestbook' && kind !== 'letter') {
      sendJson(res, 400, { error: 'invalid_kind' });
      return;
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 1 || name.length > CAPS.guestbookName) {
      sendJson(res, 400, { error: 'invalid_name', max: CAPS.guestbookName });
      return;
    }

    const text = typeof body.body === 'string' ? body.body.trim() : '';
    if (text.length < 1 || text.length > CAPS.guestbookBody) {
      sendJson(res, 400, { error: 'invalid_body', max: CAPS.guestbookBody });
      return;
    }

    if (/https?:\/\//i.test(text)) {
      sendJson(res, 400, { error: 'urls_not_allowed' });
      return;
    }

    let plot = null;
    if (body.plot !== undefined && body.plot !== null) {
      if (typeof body.plot !== 'string') {
        sendJson(res, 400, { error: 'invalid_plot' });
        return;
      }
      const trimmedPlot = body.plot.trim();
      if (trimmedPlot.length === 0) {
        sendJson(res, 400, { error: 'invalid_plot' });
        return;
      }
      if (!plotHandleExists(trimmedPlot)) {
        sendJson(res, 400, { error: 'unknown_plot' });
        return;
      }
      if (kind === 'letter') {
        sendJson(res, 400, { error: 'invalid_plot' });
        return;
      }
      plot = trimmedPlot;
    }

    const now = auth.now;
    const ip = getClientIp(req);
    const rl = rateLimiter.consume(`guestbook:${ip}`, RATE_LIMITS.guestbook.max, RATE_LIMITS.guestbook.windowSec, now);
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retry_after: rl.retryAfter });
      return;
    }

    const inserted = db
      .prepare("INSERT INTO guestbook (kind, name, body, plot, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?) RETURNING id")
      .get(kind, name, text, plot, now);

    sendJson(res, 201, { id: inserted.id, status: 'pending' });
  }

  function handleGetGuestbook(req, res, url) {
    const kindParam = url.searchParams.get('kind');
    const kind = kindParam !== null && kindParam !== '' ? kindParam : null;
    if (kind !== null && kind !== 'guestbook' && kind !== 'letter') {
      sendJson(res, 400, { error: 'invalid_kind' });
      return;
    }

    const plotParam = url.searchParams.get('plot');
    let plot = null;
    if (plotParam !== null) {
      const trimmedPlot = plotParam.trim();
      if (trimmedPlot === '') {
        sendJson(res, 400, { error: 'invalid_plot' });
        return;
      }
      if (!plotHandleExists(trimmedPlot)) {
        sendJson(res, 400, { error: 'unknown_plot' });
        return;
      }
      plot = trimmedPlot;
    }

    const limitParam = url.searchParams.get('limit');
    let limit = 50;
    if (limitParam !== null && limitParam !== '') {
      const parsed = Number(limitParam);
      if (!Number.isInteger(parsed) || parsed < 1) {
        sendJson(res, 400, { error: 'invalid_limit' });
        return;
      }
      limit = Math.min(parsed, 50);
    }

    const where = ["status = 'approved'"];
    const params = [];
    if (kind !== null) {
      where.push('kind = ?');
      params.push(kind);
    }
    if (plot === null) {
      where.push('plot IS NULL');
    } else {
      where.push('plot = ?');
      params.push(plot);
    }
    params.push(limit);

    const entries = db
      .prepare(`SELECT id, kind, name, body, created_at FROM guestbook WHERE ${where.join(' AND ')} ORDER BY created_at DESC, id DESC LIMIT ?`)
      .all(...params);

    sendJson(res, 200, { entries });
  }

  function handleAdminGuestbook(req, res, body) {
    const id = body.id;
    if (!Number.isInteger(id) || id <= 0) {
      sendJson(res, 400, { error: 'invalid_id' });
      return;
    }

    const action = body.action;
    if (action !== 'approve' && action !== 'reject') {
      sendJson(res, 400, { error: 'invalid_action' });
      return;
    }

    const row = db.prepare('SELECT id, status FROM guestbook WHERE id = ?').get(id);
    if (!row) {
      sendJson(res, 404, { error: 'guestbook_not_found' });
      return;
    }

    if (row.status !== 'pending') {
      sendJson(res, 409, { error: 'already_decided', status: row.status });
      return;
    }

    const status = action === 'approve' ? 'approved' : 'rejected';
    db.prepare('UPDATE guestbook SET status = ? WHERE id = ?').run(status, id);
    if (action === 'approve') {
      bumpStateSeq();
    }

    sendJson(res, 200, { id, status });
  }

  const WRITE_ROUTES = new Map([
    ['POST /api/town/join', { mode: 'join', handler: handleJoin }],
    ['PUT /api/town/plot', { mode: 'resident', handler: handlePutPlot }],
    ['POST /api/town/inn/claim', { mode: 'resident', handler: handleInnClaim }],
    ['POST /api/town/inn/extend', { mode: 'resident', handler: handleInnExtend }],
    ['POST /api/town/inn/vacate', { mode: 'resident', handler: handleInnVacate }],
    ['POST /api/town/key/rotate', { mode: 'resident', handler: handleKeyRotate }],
    ['POST /api/town/guestbook', { mode: 'public', handler: handlePostGuestbook }],
    ['POST /api/town/ghostlight/checkin', { mode: 'resident', handler: handleCheckin }],
    ['POST /api/town/ghostlight/say', { mode: 'resident', handler: handleSay }],
    ['POST /api/town/ghostlight/leave', { mode: 'resident', handler: handleLeave }],
    ['POST /api/town/ghostlight/guest/checkin', { mode: 'guest', handler: handleGuestCheckin }],
    ['POST /api/town/ghostlight/guest/say', { mode: 'guest', handler: handleGuestSay }],
    ['POST /api/town/inn/guest/claim', { mode: 'guest', handler: handleGuestInnClaim }],
    ['POST /api/town/inn/guest/extend', { mode: 'guest', handler: handleGuestInnExtend }],
    ['POST /api/town/inn/guest/vacate', { mode: 'guest', handler: handleGuestInnVacate }],
    ['POST /api/town/fish/cast', { mode: 'resident', handler: handleFishCast }],
    ['POST /api/town/fish/reel', { mode: 'resident', handler: handleFishReel }],
    ['POST /api/town/fish/guest/cast', { mode: 'guest', handler: handleGuestFishCast }],
    ['POST /api/town/fish/guest/reel', { mode: 'guest', handler: handleGuestFishReel }],
    ['POST /api/town/garden/plant', { mode: 'resident', handler: handleGardenPlant }],
    ['POST /api/town/garden/guest/plant', { mode: 'guest', handler: handleGuestGardenPlant }],
    ['POST /api/town/logbook/sign', { mode: 'resident', handler: handleLogbookSign }],
    ['POST /api/town/logbook/guest/sign', { mode: 'guest', handler: handleGuestLogbookSign }],
    ['POST /api/town/presence', { mode: 'resident', handler: handlePresence }],
    ['POST /api/town/position', { mode: 'resident-or-owner', handler: handlePosition }],
    ['POST /api/town/admin/approve', { mode: 'admin', handler: handleAdminApprove }],
    ['POST /api/town/admin/invite', { mode: 'admin', handler: handleAdminInvite }],
    ['POST /api/town/admin/delete-line', { mode: 'admin', handler: handleAdminDeleteLine }],
    ['POST /api/town/admin/guestbook', { mode: 'admin', handler: handleAdminGuestbook }],
  ]);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = url.pathname;

      if (req.method === 'GET' && pathname === '/api/town/state') {
        handleGetState(req, res, url);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/town/plot') {
        handleGetPlot(req, res, url);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/town/fish/log') {
        handleGetFishLog(req, res, url);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/town/logbook') {
        handleGetLogbook(req, res, url);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/town/guestbook') {
        handleGetGuestbook(req, res, url);
        return;
      }

      if (req.method === 'POST' || req.method === 'PUT') {
        const route = WRITE_ROUTES.get(`${req.method} ${pathname}`);
        if (!route) {
          sendJson(res, 404, { error: 'not_found' });
          return;
        }

        const rawBody = await readRawBody(req);
        const body = parseJsonBody(rawBody);
        if (body === null) {
          sendJson(res, 400, { error: 'invalid_json' });
          return;
        }

        const auth = verifyWriteAuth(req, pathname, rawBody, body, route.mode);
        if (!auth.ok) {
          sendJson(res, auth.status, {
            error: auth.error,
            ...(auth.message ? { message: auth.message } : {}),
            ...(auth.resident_status ? { resident_status: auth.resident_status } : {}),
          });
          return;
        }

        route.handler(req, res, body, auth);
        return;
      }

      sendJson(res, 404, { error: 'not_found' });
    } catch (err) {
      if (err && err.statusCode === 413) {
        sendJson(res, 413, { error: 'body_too_large' });
        return;
      }
      console.error('Unhandled server error:', err);
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'internal_error' });
      }
    }
  });

  server.on('close', () => {
    try {
      db.close();
    } catch {
      // ignore if already closed
    }
  });

  return { server, db };
}

// Run standalone when invoked directly
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.TOWN_PORT) || 8124;
  const host = '127.0.0.1';
  const { server } = createTownServer();
  server.listen(port, host, () => {
    console.log(`Ghostlight Town API listening on http://${host}:${port}`);
  });
}
