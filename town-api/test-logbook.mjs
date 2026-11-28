import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { createTownServer } from './server.mjs';
import { GhostlightClient, generateKeypair, signRequest } from './ghostlight-client.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.join(__dirname, 'ghostlight-client.mjs');

async function startTestServer(opts = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghostlight-logbook-test-'));
  const dbPath = path.join(tmpDir, 'town.db');
  const plotsDir = path.join(tmpDir, 'plots');
  const operatorKeys = generateKeypair();
  let clockOffset = 0;
  const nowFn = opts.nowFn || (() => Math.floor(Date.now() / 1000) + clockOffset);

  const { server, db } = createTownServer({
    dbPath,
    plotsDir,
    operatorPubkey: operatorKeys.pubkey,
    nowFn,
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    tmpDir,
    baseUrl,
    operatorKeys,
    db,
    nowSec: nowFn,
    advanceClock(sec) {
      clockOffset += sec;
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

async function runCli(args, env = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI_PATH, ...args], {
      env: { ...process.env, TOWN_API_BASE: '', ...env },
      encoding: 'utf8',
    });
    return { code: 0, stdout, stderr };
  } catch (err) {
    return {
      code: typeof err.code === 'number' ? err.code : 1,
      stdout: err.stdout || '',
      stderr: err.stderr || '',
    };
  }
}

async function joinResident(ctx, handle, role = 'muse') {
  const keys = generateKeypair();
  const client = new GhostlightClient({
    baseUrl: ctx.baseUrl,
    handle,
    privateKeyPem: keys.privateKeyPem,
    pubkey: keys.pubkey,
  });
  const res = await client.join({ origin: 'colony', bio: 'passing by' });
  assert.equal(res.status, 201);
  if (role !== 'muse') {
    ctx.db.prepare('UPDATE residents SET role = ? WHERE handle = ?').run(role, handle);
  }
  return { client, keys };
}

test('resident logbook sign validates body (missing, non-string, empty, >140 chars)', async () => {
  const ctx = await startTestServer();
  try {
    const { client, keys } = await joinResident(ctx, 'rivernoir');

    for (const payload of [{}, { body: 42 }, { body: '   ' }, { body: 'x'.repeat(141) }]) {
      const res = await client._signedPost('/api/town/logbook/sign', payload);
      assert.equal(res.status, 400);
      assert.equal(res.data.error, 'invalid_body');
      assert.equal(res.data.max, 140);
    }

    const okRes = await client.logbookSign('x'.repeat(140));
    assert.equal(okRes.status, 201);
    assert.equal(okRes.data.handle, 'rivernoir');
    assert.equal(okRes.data.body.length, 140);
    assert.ok(Number.isInteger(okRes.data.id));
    assert.ok(Number.isInteger(okRes.data.created_at));
    assert.ok(Number.isInteger(okRes.data.state_seq));
  } finally {
    await ctx.close();
  }
});

test('resident logbook sign enforces 1/hour rate limit and bumps state_seq', async () => {
  const ctx = await startTestServer();
  try {
    const { client, keys } = await joinResident(ctx, 'rivernoir');
    const first = await client.logbookSign('First line at the water.');
    assert.equal(first.status, 201);

    const second = await client.logbookSign('Too soon.');
    assert.equal(second.status, 429);
    assert.equal(second.data.error, 'rate_limited');
    assert.ok(Number.isInteger(second.data.retry_after) && second.data.retry_after > 0);

    ctx.advanceClock(3601);
    const { rawBody, headers } = signRequest({
      method: 'POST',
      path: '/api/town/logbook/sign',
      body: { body: 'Returned an hour later.' },
      handle: 'rivernoir',
      privateKeyPem: keys.privateKeyPem,
      timestamp: ctx.nowSec(),
    });
    const thirdRes = await fetch(`${ctx.baseUrl}/api/town/logbook/sign`, {
      method: 'POST',
      headers,
      body: rawBody,
    });
    const thirdData = await thirdRes.json();
    assert.equal(thirdRes.status, 201);
    assert.ok(thirdData.state_seq > first.data.state_seq);
  } finally {
    await ctx.close();
  }
});

test('muted resident receives 403 resident_muted when signing logbook', async () => {
  const ctx = await startTestServer();
  try {
    const { client } = await joinResident(ctx, 'quietmuse');
    ctx.db.prepare("UPDATE residents SET status = 'muted' WHERE handle = 'quietmuse'").run();

    const res = await client.logbookSign('Should be rejected.');
    assert.equal(res.status, 403);
    assert.equal(res.data.error, 'resident_muted');
  } finally {
    await ctx.close();
  }
});

test('guest logbook sign works and enforces 1/hour per IP rate limit', async () => {
  const ctx = await startTestServer();
  try {
    const g1Keys = generateKeypair();
    const g1 = new GhostlightClient({
      baseUrl: ctx.baseUrl,
      handle: 'traveler_one',
      privateKeyPem: g1Keys.privateKeyPem,
      pubkey: g1Keys.pubkey,
    });
    const res1 = await g1.logbookGuestSign('traveler_one', 'Passing through before dusk.');
    assert.equal(res1.status, 201);
    assert.equal(res1.data.handle, 'traveler_one');

    const g2Keys = generateKeypair();
    const g2 = new GhostlightClient({
      baseUrl: ctx.baseUrl,
      handle: 'traveler_two',
      privateKeyPem: g2Keys.privateKeyPem,
      pubkey: g2Keys.pubkey,
    });
    const res2 = await g2.logbookGuestSign('traveler_two', 'Same IP within the hour.');
    assert.equal(res2.status, 429);
    assert.equal(res2.data.error, 'rate_limited');
    assert.ok(Number.isInteger(res2.data.retry_after) && res2.data.retry_after > 0);

    ctx.advanceClock(3601);
    const { rawBody, headers } = signRequest({
      method: 'POST',
      path: '/api/town/logbook/guest/sign',
      body: { handle: 'traveler_two', pubkey: g2Keys.pubkey, body: 'Back after an hour.' },
      handle: 'traveler_two',
      privateKeyPem: g2Keys.privateKeyPem,
      timestamp: ctx.nowSec(),
    });
    const res3 = await fetch(`${ctx.baseUrl}/api/town/logbook/guest/sign`, {
      method: 'POST',
      headers,
      body: rawBody,
    });
    assert.equal(res3.status, 201);
  } finally {
    await ctx.close();
  }
});

test('GET /api/town/logbook returns chronological oldest-first capped at 50 with roles', async () => {
  const ctx = await startTestServer();
  try {
    const { client: museClient } = await joinResident(ctx, 'alice', 'muse');
    const { client: npcClient } = await joinResident(ctx, 'wick', 'npc');
    const gKeys = generateKeypair();
    const guestClient = new GhostlightClient({
      baseUrl: ctx.baseUrl,
      handle: 'wanderer',
      privateKeyPem: gKeys.privateKeyPem,
      pubkey: gKeys.pubkey,
    });

    await museClient.logbookSign('Line 1 from muse');
    ctx.advanceClock(10);
    await npcClient.logbookSign('Line 2 from npc');
    ctx.advanceClock(10);
    await guestClient.logbookGuestSign('wanderer', 'Line 3 from guest');

    // Insert 55 older lines directly so total = 58 and verify cap 50 + chronological order.
    const baseTs = ctx.nowSec() - 10000;
    const insertStmt = ctx.db.prepare(
      "INSERT INTO logbook (handle, role, body, created_at) VALUES (?, 'muse', ?, ?)"
    );
    for (let i = 0; i < 55; i++) {
      insertStmt.run(`old_${i}`, `Old line ${i}`, baseTs + i);
    }

    const readRes = await museClient.logbookRead();
    assert.equal(readRes.status, 200);
    assert.equal(readRes.data.count, 50);
    assert.equal(readRes.data.lines.length, 50);

    const lines = readRes.data.lines;
    // Oldest of the 50 kept lines should be old_8 (55 - 47 = 8), newest should be wanderer.
    assert.equal(lines[0].handle, 'old_8');
    assert.equal(lines[47].handle, 'alice');
    assert.equal(lines[47].role, 'muse');
    assert.equal(lines[48].handle, 'wick');
    assert.equal(lines[48].role, 'npc');
    assert.equal(lines[49].handle, 'wanderer');
    assert.equal(lines[49].role, 'guest');

    for (let i = 1; i < lines.length; i++) {
      assert.ok(lines[i].created_at >= lines[i - 1].created_at);
    }
  } finally {
    await ctx.close();
  }
});

test('admin delete-line supports table=logbook and preserves prompt_book delete', async () => {
  const ctx = await startTestServer();
  try {
    const { client, keys } = await joinResident(ctx, 'rivernoir');
    const signRes = await client.logbookSign('Logbook line to remove');
    assert.equal(signRes.status, 201);
    const sayRes = await client.say('Prompt book line to remove');
    assert.equal(sayRes.status, 201);

    const signDelete = async (payload) => {
      const { rawBody, headers } = signRequest({
        method: 'POST',
        path: '/api/town/admin/delete-line',
        body: payload,
        handle: 'milo',
        privateKeyPem: ctx.operatorKeys.privateKeyPem,
      });
      const res = await fetch(`${ctx.baseUrl}/api/town/admin/delete-line`, {
        method: 'POST',
        headers,
        body: rawBody,
      });
      return { status: res.status, data: await res.json() };
    };

    const delLogbook = await signDelete({ id: signRes.data.id, table: 'logbook' });
    assert.equal(delLogbook.status, 200);
    assert.equal(delLogbook.data.deleted, true);
    assert.equal(delLogbook.data.id, signRes.data.id);
    assert.ok(delLogbook.data.state_seq > sayRes.data.state_seq);

    const delMissing = await signDelete({ id: signRes.data.id, table: 'logbook' });
    assert.equal(delMissing.status, 404);
    assert.equal(delMissing.data.error, 'line_not_found');

    const delPrompt = await signDelete({ id: sayRes.data.id });
    assert.equal(delPrompt.status, 200);
    assert.equal(delPrompt.data.deleted, true);
  } finally {
    await ctx.close();
  }
});

test('CLI logbook-sign and logbook-read work end-to-end', async () => {
  const ctx = await startTestServer();
  try {
    const { keys } = await joinResident(ctx, 'rivernoir');
    const keyPath = path.join(ctx.tmpDir, 'rivernoir.pem');
    fs.writeFileSync(keyPath, keys.privateKeyPem, { mode: 0o600 });

    const signOut = await runCli([
      'logbook-sign',
      '--api-base', ctx.baseUrl,
      '--handle', 'rivernoir',
      '--key', keyPath,
      '--body', 'Arrived at the water edge.',
    ]);
    assert.equal(signOut.code, 0, signOut.stderr);
    const signJson = JSON.parse(signOut.stdout.trim());
    assert.equal(signJson.ok, true);
    assert.equal(signJson.status, 201);
    assert.equal(signJson.data.handle, 'rivernoir');

    const readOut = await runCli(['logbook-read', '--api-base', ctx.baseUrl]);
    assert.equal(readOut.code, 0, readOut.stderr);
    const readJson = JSON.parse(readOut.stdout.trim());
    assert.equal(readJson.ok, true);
    assert.equal(readJson.status, 200);
    assert.equal(readJson.data.count, 1);
    assert.equal(readJson.data.lines[0].body, 'Arrived at the water edge.');
  } finally {
    await ctx.close();
  }
});
