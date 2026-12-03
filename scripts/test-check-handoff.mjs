#!/usr/bin/env node
/**
 * Tests for scripts/check-handoff.mjs (Slice 611)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHECK_SCRIPT = path.join(__dirname, 'check-handoff.mjs');

function runCheck(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CHECK_SCRIPT, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (status) => {
      const lines = stdout
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line));
      const summary = lines.at(-1) ?? null;
      const violations = lines.slice(0, -1);
      resolve({ status, stdout, stderr, lines, violations, summary });
    });
  });
}

function makeValidOpenItem(overrides = {}) {
  return {
    id: 'open-item-1',
    kind: 'browser_check',
    summary: 'Verify staging bundle ?v=52 in browser',
    status: 'open',
    owner: 'foreground',
    created_at: '2026-12-03T10:00:00-08:00',
    expires_at: '2026-12-03T14:00:00-08:00',
    last_checked_at: '2026-12-03T11:30:00-08:00',
    verify_hint: 'Check GOAL.md and live index.html for ?v=52',
    evidence_refs: ['GOAL.md'],
    closed_at: null,
    closed_evidence: null,
    ...overrides,
  };
}

function makeValidClosedItem(overrides = {}) {
  return {
    id: 'closed-item-1',
    kind: 'slice',
    summary: 'Completed slice 610',
    status: 'closed',
    closed_at: '2026-12-03T10:36:00-08:00',
    closed_evidence: 'Verified live staging.js?v=52 and GOAL.md entry',
    ...overrides,
  };
}

function makeValidState(overrides = {}) {
  return {
    schema_version: 1,
    last_slice: 610,
    live_version: 52,
    staged_version: 52,
    last_social_check_at: '2026-12-03T09:23:00-08:00',
    open_items: [makeValidOpenItem()],
    recently_closed: [makeValidClosedItem()],
    updated_at: '2026-12-03T11:30:00-08:00',
    updated_by: 'build-session-627',
    ...overrides,
  };
}

async function withTempFixture(content, fn) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ghostlight-check-handoff-'));
  const filePath = path.join(tmpDir, 'handoff-state.json');
  try {
    if (content !== null) {
      const text = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
      await fs.writeFile(filePath, text, 'utf8');
    }
    return await fn(filePath, tmpDir);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

const PINNED_NOW = '2026-12-03T12:00:00-08:00';

test('valid handoff state passes with exit 0 and ok:true', async () => {
  await withTempFixture(makeValidState(), async (filePath) => {
    const res = await runCheck([
      '--file',
      filePath,
      '--now',
      PINNED_NOW,
      '--session-start',
      '2026-12-03T11:00:00-08:00',
    ]);
    assert.equal(res.status, 0, `Expected exit 0, got ${res.status}: ${res.stdout}`);
    assert.equal(res.violations.length, 0);
    assert.equal(res.summary.ok, true);
    assert.equal(res.summary.violations, 0);
    assert.equal(res.summary.checked, 2);
  });
});

test('expired open item fails with code expired', async () => {
  const state = makeValidState({
    open_items: [makeValidOpenItem({ expires_at: '2026-12-03T11:55:00-08:00' })],
  });
  await withTempFixture(state, async (filePath) => {
    const res = await runCheck(['--file', filePath, '--now', PINNED_NOW]);
    assert.equal(res.status, 1);
    assert.equal(res.summary.ok, false);
    assert.ok(res.violations.some((v) => v.code === 'expired' && v.id === 'open-item-1'));
  });
});

test('stale_unverified open item fails when --session-start is given', async () => {
  const state = makeValidState({
    open_items: [makeValidOpenItem({ last_checked_at: '2026-12-03T10:30:00-08:00' })],
  });
  await withTempFixture(state, async (filePath) => {
    const res = await runCheck([
      '--file',
      filePath,
      '--now',
      PINNED_NOW,
      '--session-start',
      '2026-12-03T11:00:00-08:00',
    ]);
    assert.equal(res.status, 1);
    assert.equal(res.summary.ok, false);
    assert.ok(res.violations.some((v) => v.code === 'stale_unverified' && v.id === 'open-item-1'));
  });
});

test('open item missing verify_hint fails with code open_item_schema', async () => {
  const item = makeValidOpenItem();
  delete item.verify_hint;
  const state = makeValidState({ open_items: [item] });
  await withTempFixture(state, async (filePath) => {
    const res = await runCheck(['--file', filePath, '--now', PINNED_NOW]);
    assert.equal(res.status, 1);
    assert.equal(res.summary.ok, false);
    assert.ok(res.violations.some((v) => v.code === 'open_item_schema' && v.id === 'open-item-1'));
  });
});

test('closed entry missing closed_evidence fails with code closed_missing_evidence', async () => {
  const closed = makeValidClosedItem({ closed_evidence: '' });
  const state = makeValidState({ recently_closed: [closed] });
  await withTempFixture(state, async (filePath) => {
    const res = await runCheck(['--file', filePath, '--now', PINNED_NOW]);
    assert.equal(res.status, 1);
    assert.equal(res.summary.ok, false);
    assert.ok(
      res.violations.some((v) => v.code === 'closed_missing_evidence' && v.id === 'closed-item-1'),
    );
  });
});

test('duplicate id across open_items and recently_closed fails with code duplicate_id', async () => {
  const state = makeValidState({
    open_items: [makeValidOpenItem({ id: 'shared-id' })],
    recently_closed: [makeValidClosedItem({ id: 'shared-id' })],
  });
  await withTempFixture(state, async (filePath) => {
    const res = await runCheck(['--file', filePath, '--now', PINNED_NOW]);
    assert.equal(res.status, 1);
    assert.equal(res.summary.ok, false);
    assert.ok(res.violations.some((v) => v.code === 'duplicate_id' && v.id === 'shared-id'));
  });
});

test('recently_closed with 11 entries fails with code recently_closed_overflow', async () => {
  const entries = Array.from({ length: 11 }, (_, idx) =>
    makeValidClosedItem({ id: `closed-${idx + 1}` }),
  );
  const state = makeValidState({ recently_closed: entries });
  await withTempFixture(state, async (filePath) => {
    const res = await runCheck(['--file', filePath, '--now', PINNED_NOW]);
    assert.equal(res.status, 1);
    assert.equal(res.summary.ok, false);
    assert.ok(res.violations.some((v) => v.code === 'recently_closed_overflow'));
  });
});

test('malformed JSON fails with code invalid_json', async () => {
  await withTempFixture('{not valid json', async (filePath) => {
    const res = await runCheck(['--file', filePath, '--now', PINNED_NOW]);
    assert.equal(res.status, 1);
    assert.equal(res.summary.ok, false);
    assert.ok(res.violations.some((v) => v.code === 'invalid_json'));
  });
});

test('missing file fails with code unreadable', async () => {
  await withTempFixture(null, async (filePath) => {
    const res = await runCheck(['--file', filePath, '--now', PINNED_NOW]);
    assert.equal(res.status, 1);
    assert.equal(res.summary.ok, false);
    assert.ok(res.violations.some((v) => v.code === 'unreadable'));
  });
});

test('--now pinning: expires 1 minute after --now passes; 1 minute before fails', async () => {
  const afterState = makeValidState({
    open_items: [makeValidOpenItem({ expires_at: '2026-12-03T12:01:00-08:00' })],
  });
  await withTempFixture(afterState, async (filePath) => {
    const res = await runCheck(['--file', filePath, '--now', PINNED_NOW]);
    assert.equal(res.status, 0);
    assert.equal(res.summary.ok, true);
  });

  const beforeState = makeValidState({
    open_items: [makeValidOpenItem({ expires_at: '2026-12-03T11:59:00-08:00' })],
  });
  await withTempFixture(beforeState, async (filePath) => {
    const res = await runCheck(['--file', filePath, '--now', PINNED_NOW]);
    assert.equal(res.status, 1);
    assert.equal(res.summary.ok, false);
    assert.ok(res.violations.some((v) => v.code === 'expired' && v.id === 'open-item-1'));
  });
});

test('bad_timestamps and schema violations are reported', async () => {
  const badTsState = makeValidState({
    schema_version: 2,
    open_items: [
      makeValidOpenItem({
        created_at: '2026-12-03T11:45:00-08:00',
        last_checked_at: '2026-12-03T11:30:00-08:00',
      }),
    ],
  });
  await withTempFixture(badTsState, async (filePath) => {
    const res = await runCheck(['--file', filePath, '--now', PINNED_NOW]);
    assert.equal(res.status, 1);
    assert.ok(res.violations.some((v) => v.code === 'schema'));
    assert.ok(res.violations.some((v) => v.code === 'bad_timestamps' && v.id === 'open-item-1'));
  });
});
