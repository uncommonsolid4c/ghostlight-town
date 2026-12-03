#!/usr/bin/env node
/**
 * Ghostlight Town — handoff-state.json guardrail script (Slice 611)
 *
 * Read-only check that enforces the schema, expiration, timestamp sanity,
 * deduplication, and session re-verification rules for handoff-state.json.
 *
 * Usage:
 *   node scripts/check-handoff.mjs [--file <path>] [--session-start <ISO-8601>] [--now <ISO-8601>]
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
export const DEFAULT_HANDOFF_FILE = path.resolve(
  REPO_ROOT,
  '..',
  'goals',
  'build-ghostlight-town',
  'handoff-state.json',
);

const ISO_TIMESTAMP_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidIsoTimestamp(value) {
  if (typeof value !== 'string' || !ISO_TIMESTAMP_RE.test(value)) {
    return false;
  }
  return Number.isFinite(Date.parse(value));
}

function parseArgs(argv) {
  let file = DEFAULT_HANDOFF_FILE;
  let sessionStart = null;
  let now = new Date().toISOString();

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--file') {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) {
        throw new Error('--file requires a path argument');
      }
      file = argv[++i];
    } else if (arg === '--session-start') {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) {
        throw new Error('--session-start requires an ISO-8601 timestamp argument');
      }
      sessionStart = argv[++i];
    } else if (arg === '--now') {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) {
        throw new Error('--now requires an ISO-8601 timestamp argument');
      }
      now = argv[++i];
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!isValidIsoTimestamp(now)) {
    throw new Error(`Invalid --now ISO-8601 timestamp: ${now}`);
  }
  if (sessionStart !== null && !isValidIsoTimestamp(sessionStart)) {
    throw new Error(`Invalid --session-start ISO-8601 timestamp: ${sessionStart}`);
  }

  return {
    file: path.resolve(file),
    nowMs: Date.parse(now),
    sessionStartMs: sessionStart !== null ? Date.parse(sessionStart) : null,
  };
}

function emitViolation(violations, code, id, message) {
  const entry = { level: 'error', code, id, message };
  violations.push(entry);
  process.stdout.write(`${JSON.stringify(entry)}\n`);
}

function emitSummary(filePath, violations, checked) {
  const summary = {
    ok: violations.length === 0,
    violations: violations.length,
    checked,
    file: filePath,
  };
  process.stdout.write(`${JSON.stringify(summary)}\n`);
}

async function main(argv) {
  const opts = parseArgs(argv);
  const violations = [];

  let raw;
  try {
    raw = await fs.readFile(opts.file, 'utf8');
  } catch (err) {
    emitViolation(violations, 'unreadable', null, `Cannot read handoff state file: ${err.message}`);
    emitSummary(opts.file, violations, 0);
    process.exit(1);
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    emitViolation(violations, 'invalid_json', null, `Invalid JSON in handoff state file: ${err.message}`);
    emitSummary(opts.file, violations, 0);
    process.exit(1);
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    emitViolation(violations, 'schema', null, 'Top-level JSON value must be an object');
    emitSummary(opts.file, violations, 0);
    process.exit(1);
  }

  // 2. Top-level schema checks
  if (data.schema_version !== 1) {
    emitViolation(
      violations,
      'schema',
      null,
      `Expected schema_version === 1, got ${JSON.stringify(data.schema_version)}`,
    );
  }
  for (const field of ['last_slice', 'live_version', 'staged_version']) {
    if (typeof data[field] !== 'number' || !Number.isFinite(data[field])) {
      emitViolation(
        violations,
        'schema',
        null,
        `Field "${field}" must be a finite number`,
      );
    }
  }
  if (!isValidIsoTimestamp(data.last_social_check_at)) {
    emitViolation(
      violations,
      'schema',
      null,
      'Field "last_social_check_at" must be a valid ISO-8601 timestamp',
    );
  }
  if (!Array.isArray(data.open_items)) {
    emitViolation(violations, 'schema', null, 'Field "open_items" must be an array');
  }
  if (!Array.isArray(data.recently_closed)) {
    emitViolation(violations, 'schema', null, 'Field "recently_closed" must be an array');
  }

  const openItems = Array.isArray(data.open_items) ? data.open_items : [];
  const recentlyClosed = Array.isArray(data.recently_closed) ? data.recently_closed : [];
  const checked = openItems.length + recentlyClosed.length;

  // 3. recently_closed length and evidence checks
  if (recentlyClosed.length > 10) {
    emitViolation(
      violations,
      'recently_closed_overflow',
      null,
      `recently_closed has ${recentlyClosed.length} entries (max 10)`,
    );
  }
  for (const entry of recentlyClosed) {
    const entryId = entry && typeof entry === 'object' && isNonEmptyString(entry.id) ? entry.id : null;
    if (
      !entry ||
      typeof entry !== 'object' ||
      Array.isArray(entry) ||
      !isNonEmptyString(entry.closed_at) ||
      !isNonEmptyString(entry.closed_evidence)
    ) {
      emitViolation(
        violations,
        'closed_missing_evidence',
        entryId,
        'Closed entry must have non-empty string closed_at and closed_evidence',
      );
    }
  }

  // 4, 6, 7, 8. open_items checks
  for (const item of openItems) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      emitViolation(violations, 'open_item_schema', null, 'Open item must be an object');
      continue;
    }

    const itemId = isNonEmptyString(item.id) ? item.id : null;
    const badFields = [];
    if (item.status !== 'open') badFields.push('status');
    for (const field of ['id', 'kind', 'summary', 'verify_hint']) {
      if (!isNonEmptyString(item[field])) badFields.push(field);
    }
    for (const field of ['created_at', 'expires_at', 'last_checked_at']) {
      if (!isValidIsoTimestamp(item[field])) badFields.push(field);
    }
    if (item.closed_at !== null) badFields.push('closed_at');
    if (item.closed_evidence !== null) badFields.push('closed_evidence');

    if (badFields.length > 0) {
      emitViolation(
        violations,
        'open_item_schema',
        itemId,
        `Open item invalid/missing fields: ${badFields.join(', ')}`,
      );
    }

    // 6. Expiration check
    if (isValidIsoTimestamp(item.expires_at)) {
      const expiresMs = Date.parse(item.expires_at);
      if (expiresMs < opts.nowMs) {
        emitViolation(
          violations,
          'expired',
          itemId,
          `Open item expired at ${item.expires_at}`,
        );
      }
    }

    // 7. Timestamp sanity check
    if (isValidIsoTimestamp(item.created_at) && isValidIsoTimestamp(item.last_checked_at)) {
      const createdMs = Date.parse(item.created_at);
      const checkedMs = Date.parse(item.last_checked_at);
      if (createdMs > checkedMs || checkedMs > opts.nowMs) {
        emitViolation(
          violations,
          'bad_timestamps',
          itemId,
          `Invalid timestamps: created_at=${item.created_at}, last_checked_at=${item.last_checked_at}`,
        );
      }
    }

    // 8. Blind copy-forward check (when --session-start is given)
    if (opts.sessionStartMs !== null && isValidIsoTimestamp(item.last_checked_at)) {
      const checkedMs = Date.parse(item.last_checked_at);
      if (checkedMs < opts.sessionStartMs) {
        emitViolation(
          violations,
          'stale_unverified',
          itemId,
          `Open item last_checked_at (${item.last_checked_at}) is earlier than session start`,
        );
      }
    }
  }

  // 5. Duplicate id check across open_items + recently_closed
  const seenIds = new Set();
  for (const entry of [...openItems, ...recentlyClosed]) {
    if (!entry || typeof entry !== 'object' || !isNonEmptyString(entry.id)) {
      continue;
    }
    if (seenIds.has(entry.id)) {
      emitViolation(
        violations,
        'duplicate_id',
        entry.id,
        `Duplicate id "${entry.id}" across open_items and recently_closed`,
      );
    } else {
      seenIds.add(entry.id);
    }
  }

  emitSummary(opts.file, violations, checked);
  process.exit(violations.length === 0 ? 0 : 1);
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main(process.argv.slice(2)).catch((err) => {
    process.stderr.write(`${JSON.stringify({ error: err.message })}\n`);
    process.exit(1);
  });
}
