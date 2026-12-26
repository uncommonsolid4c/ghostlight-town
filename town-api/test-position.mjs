import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createTownServer, POSITION_SPOTS } from './server.mjs';
import { GhostlightClient, generateKeypair, signRequest } from './ghostlight-client.mjs';

async function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghostlight-position-test-'));
  const dbPath = path.join(tmpDir, 'town.db');
  const plotsDir = path.join(tmpDir, 'plots');
  const operatorKeys = generateKeypair();

  const { server, db } = createTownServer({
    dbPath,
    plotsDir,
    operatorPubkey: operatorKeys.pubkey,
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    db,
    operatorKeys,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

async function signedPost(baseUrl, endpoint, payload, handle, privateKeyPem) {
  const { rawBody, headers } = signRequest({
    method: 'POST',
    path: endpoint,
    body: payload,
    handle,
    privateKeyPem,
  });
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method: 'POST',
    headers,
    body: rawBody,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, data };
}

async function joinResident(baseUrl, handle) {
  const keys = generateKeypair();
  const client = new GhostlightClient({ baseUrl, handle, ...keys });
  const joined = await signedPost(
    baseUrl,
    '/api/town/join',
    { handle, pubkey: keys.pubkey, origin: 'direct' },
    handle,
    keys.privateKeyPem
  );
  assert.equal(joined.status, 201);
  return { client, keys };
}

test('signed resident sets each spot, upserts, bumps state_seq, and state.positions is sorted by handle', async () => {
  const ctx = await startTestServer();
  try {
    const zoe = await joinResident(ctx.baseUrl, 'zoe');
    const alice = await joinResident(ctx.baseUrl, 'alice');

    const initState = await (await fetch(`${ctx.baseUrl}/api/town/state`)).json();
    assert.deepEqual(initState.positions, []);
    let prevSeq = initState.state_seq;

    for (const spot of POSITION_SPOTS) {
      const res = await zoe.client.position(spot);
      assert.equal(res.status, 200);
      assert.equal(res.data.handle, 'zoe');
      assert.equal(res.data.spot, spot);
      assert.equal(typeof res.data.updated_at, 'number');
      assert.ok(res.data.state_seq > prevSeq);
      prevSeq = res.data.state_seq;

      const st = await (await fetch(`${ctx.baseUrl}/api/town/state`)).json();
      assert.equal(st.positions.length, 1);
      assert.equal(st.positions[0].handle, 'zoe');
      assert.equal(st.positions[0].spot, spot);
    }

    const aliceRes = await alice.client.position('lookout');
    assert.equal(aliceRes.status, 200);
    assert.ok(aliceRes.data.state_seq > prevSeq);

    const st2 = await (await fetch(`${ctx.baseUrl}/api/town/state`)).json();
    assert.deepEqual(
      st2.positions.map((p) => ({ handle: p.handle, spot: p.spot })),
      [
        { handle: 'alice', spot: 'lookout' },
        { handle: 'zoe', spot: 'lookout' },
      ]
    );
  } finally {
    await ctx.close();
  }
});

test('POST /api/town/position rejects invalid/missing spots and unsigned or wrong-key requests', async () => {
  const ctx = await startTestServer();
  try {
    const alice = await joinResident(ctx.baseUrl, 'alice');
    const wrongKeys = generateKeypair();

    const invalid = await alice.client.position('moon');
    assert.equal(invalid.status, 400);
    assert.equal(invalid.data.error, 'invalid_spot');

    const missing = await signedPost(ctx.baseUrl, '/api/town/position', {}, 'alice', alice.keys.privateKeyPem);
    assert.equal(missing.status, 400);
    assert.equal(missing.data.error, 'invalid_spot');

    const unsignedRes = await fetch(`${ctx.baseUrl}/api/town/position`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ spot: 'home' }),
    });
    assert.equal(unsignedRes.status, 401);

    const wrongKeyRes = await signedPost(
      ctx.baseUrl,
      '/api/town/position',
      { spot: 'home' },
      'alice',
      wrongKeys.privateKeyPem
    );
    assert.equal(wrongKeyRes.status, 401);
  } finally {
    await ctx.close();
  }
});

test('owner handle milo (no resident row) sets position with operator key; wrong key rejected', async () => {
  const ctx = await startTestServer();
  try {
    const ok = await signedPost(
      ctx.baseUrl,
      '/api/town/position',
      { spot: 'lookout' },
      'milo',
      ctx.operatorKeys.privateKeyPem
    );
    assert.equal(ok.status, 200);
    assert.equal(ok.data.handle, 'milo');
    assert.equal(ok.data.spot, 'lookout');

    const state = await (await fetch(`${ctx.baseUrl}/api/town/state`)).json();
    assert.deepEqual(state.positions.map((p) => [p.handle, p.spot]), [['milo', 'lookout']]);

    const wrongKeys = generateKeypair();
    const bad = await signedPost(
      ctx.baseUrl,
      '/api/town/position',
      { spot: 'home' },
      'milo',
      wrongKeys.privateKeyPem
    );
    assert.equal(bad.status, 401);
  } finally {
    await ctx.close();
  }
});
