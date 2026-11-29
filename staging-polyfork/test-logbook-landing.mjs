import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { findFishingSpot } from './fishing.mjs';
import { buildLogbookLanding } from './logbook-landing.mjs';
import { openLogbookOverlay } from './logbook-overlay.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function makeFakeThree() {
  class BoxGeometry {
    constructor(w, h, d) {
      this.type = 'BoxGeometry';
      this.args = [w, h, d];
    }
  }
  class CylinderGeometry {
    constructor(rt, rb, h, seg) {
      this.type = 'CylinderGeometry';
      this.args = [rt, rb, h, seg];
    }
  }
  class MeshStandardMaterial {
    constructor(opts) {
      this.type = 'MeshStandardMaterial';
      this.opts = opts;
      this.color = opts.color;
    }
  }
  class Mesh {
    constructor(geometry, material) {
      this.geometry = geometry;
      this.material = material;
      this.name = '';
      this.userData = {};
      this.position = {
        x: 0, y: 0, z: 0,
        set(x, y, z) { this.x = x; this.y = y; this.z = z; },
      };
      this.rotation = { x: 0, y: 0, z: 0 };
    }
  }
  class Group {
    constructor() {
      this.name = '';
      this.children = [];
      this.position = {
        x: 0, y: 0, z: 0,
        set(x, y, z) { this.x = x; this.y = y; this.z = z; },
      };
      this.rotation = { x: 0, y: 0, z: 0 };
    }
    add(...objs) {
      for (const o of objs) this.children.push(o);
    }
  }
  return { BoxGeometry, CylinderGeometry, MeshStandardMaterial, Mesh, Group };
}

function makeFakeDoc() {
  function makeNode(tagName) {
    return {
      tagName,
      className: '',
      _textContent: '',
      children: [],
      ownerDocument: null,
      get firstChild() { return this.children[0] ?? null; },
      get textContent() {
        if (this.children.length === 0) return this._textContent;
        return this.children.map((c) => c.textContent).join('');
      },
      set textContent(val) { this._textContent = String(val); },
      appendChild(child) { this.children.push(child); return child; },
      removeChild(child) {
        const idx = this.children.indexOf(child);
        if (idx !== -1) this.children.splice(idx, 1);
        return child;
      },
    };
  }
  const doc = {
    createElement(tag) {
      const node = makeNode(tag);
      node.ownerDocument = doc;
      return node;
    },
  };
  return doc;
}

function collectMeshes(node, out = []) {
  if (node.geometry) out.push(node);
  if (Array.isArray(node.children)) {
    for (const c of node.children) collectMeshes(c, out);
  }
  return out;
}

test('buildLogbookLanding places planks from spot toward water, deck top at spot.y, post + open book, palette colors only', async () => {
  const THREE = makeFakeThree();
  const spot = findFishingSpot({
    groundAt: (x, z) => (Math.hypot(x, z) <= 35.75 ? 0.5 : -0.8),
    waterY: 0,
    groundY: 0,
  });
  assert.ok(spot);

  const texCalls = [];
  const makeTextTexture = (threeArg, lines, opts) => {
    texCalls.push({ threeArg, lines, opts });
    return { isFakeTexture: true, lines, opts };
  };
  const landing = buildLogbookLanding(THREE, spot, { waterY: 0, makeTextTexture });
  assert.equal(landing.name, 'logbook-landing');
  assert.equal(landing.position.x, spot.x);
  assert.equal(landing.position.y, spot.y);
  assert.equal(landing.position.z, spot.z);
  assert.equal(landing.rotation.y, spot.bearingRad);

  const planks = landing.children.filter((c) => c.name.startsWith('logbook-plank-'));
  assert.ok(planks.length >= 5 && planks.length <= 7);
  for (let i = 0; i < planks.length; i++) {
    const topY = planks[i].position.y + planks[i].geometry.args[1] / 2;
    assert.ok(Math.abs(topY) < 1e-9, 'deck top should sit at local y=0 (spot.y)');
    if (i > 0) {
      assert.ok(planks[i].position.z > planks[i - 1].position.z, 'plank radius increases toward shoreR');
    }
  }
  assert.ok(planks[0].position.z < 0, 'deck starts landward of spot');
  assert.ok(planks[planks.length - 1].position.z > 0, 'deck reaches toward shoreR');

  const post = landing.children.find((c) => c.name === 'logbook-post');
  assert.ok(post);
  assert.equal(post.userData.kind, 'logbook');
  assert.equal(post.userData.clickable, true, 'post must be clickable or findClickableAncestor never reaches the logbook branch');
  assert.ok(post.position.z < 0, 'post sits at the land end');

  const book = landing.children.find((c) => c.name === 'logbook-book');
  assert.ok(book);
  assert.ok(book.children.some((c) => c.name === 'logbook-page-left'));
  assert.ok(book.children.some((c) => c.name === 'logbook-page-right'));
  for (const part of book.children) {
    assert.equal(part.userData.kind, 'logbook');
    assert.equal(part.userData.clickable, true, `${part.name} must be clickable or findClickableAncestor never reaches the logbook branch`);
  }

  const sign = landing.children.find((c) => c.name === 'logbook-signboard');
  assert.ok(sign, 'logbook-signboard should be added when makeTextTexture is provided');
  assert.equal(sign.userData.kind, 'logbook');
  assert.equal(sign.userData.clickable, true, 'signboard must be clickable or findClickableAncestor never reaches the logbook branch');
  assert.ok(sign.position.y > post.position.y + 0.5, 'signboard floats above post and book');
  assert.ok(Math.abs(sign.rotation.x - 0.35) < 1e-6, 'signboard tilts back to match book slant');
  assert.equal(texCalls.length, 1);
  assert.equal(texCalls[0].lines[0], 'Logbook');
  assert.equal(sign.material.opts.map.lines[0], 'Logbook');

  const allowedColors = new Set(['#6b492b', '#f5efe0']);
  for (const m of collectMeshes(landing)) {
    if (m.name === 'logbook-signboard') {
      assert.ok(m.material.opts.map, 'signboard uses a text texture map');
      continue;
    }
    assert.ok(allowedColors.has(m.material.color), `unexpected color ${m.material.color}`);
  }

  const landingNoTex = buildLogbookLanding(THREE, spot, { waterY: 0 });
  assert.equal(landingNoTex.children.some((c) => c.name === 'logbook-signboard'), false);

  const src = await fs.readFile(path.join(__dirname, 'logbook-landing.mjs'), 'utf8');
  assert.equal(src.includes('Math.random'), false);
});

test('openLogbookOverlay iframe path escapes script bodies in srcdoc (the live staging.js path)', async () => {
  function makeFakeIframe() {
    const attrs = new Map();
    return {
      attrs,
      srcdoc: '',
      setAttribute(name, value) { attrs.set(name, value); },
      removeAttribute(name) { attrs.delete(name); },
      getAttribute(name) { return attrs.get(name); },
    };
  }
  const makeOverlay = () => ({
    overlayEl: { hidden: true },
    titleEl: { textContent: '' },
    iframeEl: makeFakeIframe(),
  });

  // 1. Script body is escaped in srcdoc, sandbox set, LA date shown.
  const els1 = makeOverlay();
  const res1 = await openLogbookOverlay({
    ...els1,
    fetchFn: async () => ({
      status: 200,
      json: async () => ({
        lines: [{ id: 1, handle: 'rivernoir', role: 'muse', body: '<script>alert(1)</script>', created_at: 1732492800 }],
      }),
    }),
  });
  assert.equal(res1.kind, 'api');
  assert.equal(els1.overlayEl.hidden, false);
  assert.equal(els1.titleEl.textContent, "The Logbook — at the water's edge");
  assert.equal(els1.iframeEl.getAttribute('sandbox'), '');
  assert.ok(els1.iframeEl.srcdoc.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!els1.iframeEl.srcdoc.includes('<script>alert(1)</script>'));
  assert.ok(els1.iframeEl.srcdoc.includes('rivernoir — Nov 24, 2024 —'));
  assert.ok(els1.iframeEl.srcdoc.includes('logbook-sign --body'));

  // 2. Empty book via iframe.
  const els2 = makeOverlay();
  await openLogbookOverlay({
    ...els2,
    fetchFn: async () => ({ status: 200, json: async () => ({ lines: [] }) }),
  });
  assert.ok(els2.iframeEl.srcdoc.includes('No one has signed yet — be the first to leave a line.'));

  // 3. Fetch failure via iframe.
  const els3 = makeOverlay();
  const res3 = await openLogbookOverlay({
    ...els3,
    fetchFn: async () => { throw new Error('offline'); },
  });
  assert.equal(res3.kind, 'error');
  assert.ok(els3.iframeEl.srcdoc.includes('The logbook could not be reached — the lines are kept on the town server; try again.'));
});

test('openLogbookOverlay renders lines as textContent, formats LA date, handles empty/error/50 cap', async () => {
  const doc = makeFakeDoc();
  const makeOverlay = () => ({
    overlayEl: { hidden: true },
    titleEl: { textContent: '' },
    listEl: doc.createElement('div'),
  });

  // 1. Script tag renders as plain text + LA date + how-to-sign note
  const els1 = makeOverlay();
  const res1 = await openLogbookOverlay({
    ...els1,
    fetchFn: async () => ({
      status: 200,
      json: async () => ({
        lines: [{ id: 1, handle: 'rivernoir', role: 'muse', body: '<script>alert(1)</script>', created_at: 1732492800 }],
      }),
    }),
  });
  assert.equal(res1.kind, 'api');
  assert.equal(els1.overlayEl.hidden, false);
  assert.equal(els1.titleEl.textContent, "The Logbook — at the water's edge");
  const ul = els1.listEl.children.find((c) => c.tagName === 'ul');
  assert.ok(ul);
  assert.ok(ul.children[0].textContent.includes('rivernoir — Nov 24, 2024 — <script>alert(1)</script>'));
  assert.ok(els1.listEl.textContent.includes('logbook-sign --body'));

  // 2. Empty book
  const els2 = makeOverlay();
  await openLogbookOverlay({
    ...els2,
    fetchFn: async () => ({ status: 200, json: async () => ({ lines: [] }) }),
  });
  assert.ok(els2.listEl.textContent.includes('No one has signed yet — be the first to leave a line.'));

  // 3. Fetch failure
  const els3 = makeOverlay();
  const res3 = await openLogbookOverlay({
    ...els3,
    fetchFn: async () => { throw new Error('offline'); },
  });
  assert.equal(res3.kind, 'error');
  assert.ok(els3.listEl.textContent.includes('The logbook could not be reached — the lines are kept on the town server; try again.'));

  // 4. 50-line cap
  const els4 = makeOverlay();
  const many = Array.from({ length: 60 }, (_, i) => ({
    id: i + 1,
    handle: `u${i}`,
    role: 'muse',
    body: `line ${i}`,
    created_at: 1732492800 + i,
  }));
  const res4 = await openLogbookOverlay({
    ...els4,
    fetchFn: async () => ({ status: 200, json: async () => ({ lines: many }) }),
  });
  assert.equal(res4.count, 50);
  const ul4 = els4.listEl.children.find((c) => c.tagName === 'ul');
  assert.equal(ul4.children.length, 50);
});
