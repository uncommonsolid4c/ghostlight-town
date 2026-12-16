// Copied verbatim from town-3d/town.js:
//   - TOWN_LAYOUT (lines 10-54)
//   - makeCanvas (lines 200-233)
//   - makeTextTexture (lines 235-265)
//   - createAvatarCapsule + animateAvatarWalk (slice 617 Muse pear avatar)
//   - SEED_HOME_PADS (line 1806)
//   - getPlotTargetPosition (lines 2140-2152)
//   - pickBandstandSpot (lines 2154-2180)
// Keep in step with town-3d/town.js; no THREE import (passed in), no top-level document access.

export const TOWN_LAYOUT = {
  clearingRadius: 30,
  bandstand: {
    x: 0,
    y: 0,
    z: 0,
    radius: 4.5,
    height: 0.6,
  },
  gate: {
    x: 0,
    y: 0,
    z: 27,
  },
  newsstand: {
    x: 6,
    y: 0,
    z: 14,
  },
  noticeBoard: {
    x: -6,
    y: 0,
    z: 14,
  },
  inn: {
    x: -11,
    y: 0,
    z: 20,
  },
  plotRadius: 18.5,
  plots: Array.from({ length: 8 }, (_, i) => {
    const startAngle = 0.42 * Math.PI;
    const endAngle = 1.58 * Math.PI;
    const angle = startAngle + (i / 7) * (endAngle - startAngle);
    const x = +(Math.sin(angle) * 18.5).toFixed(3);
    const z = +(Math.cos(angle) * 18.5).toFixed(3);
    return {
      plotNumber: i + 1,
      x,
      y: 0,
      z,
      rotY: +Math.atan2(-x, -z).toFixed(4),
    };
  }),
};

export const SEED_HOME_PADS = { wick: 2, maren: 3, tomas: 4 };

/**
 * Create a 2D canvas (browser DOM or minimal headless Node mock).
 */
function makeCanvas(width, height) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  const noop = () => {};
  const ctx = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    font: '16px monospace',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    fillText: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    save: noop,
    restore: noop,
  };
  return {
    width,
    height,
    getContext: () => ctx,
  };
}

function makeTextTexture(THREE, lines, opts = {}) {
  const width = opts.width || 512;
  const height = opts.height || 256;
  const bg = opts.bg || '#2e2218';
  const border = opts.border || '#8b6a4b';
  const fg = opts.fg || '#f6ecd9';
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = border;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, width - 16, height - 16);

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lineList = Array.isArray(lines) ? lines : [String(lines || '')];
  const step = height / (lineList.length + 1);
  lineList.forEach((line, idx) => {
    const fontSize = idx === 0 ? (opts.titleSize || 34) : (opts.subSize || 22);
    ctx.font = `bold ${fontSize}px monospace`;
    ctx.fillText(String(line), width / 2, step * (idx + 1));
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Attach a floating [MUSE] or [NPC] nametag sprite to a group if not already present.
 */
export function attachAvatarNametag(THREE, group, { handle = 'muse', role = 'muse', nametagLift = 0, baseY = 1.8 } = {}) {
  if (!group) return null;
  if (!group.userData) group.userData = {};
  const isNpc = role === 'npc';
  const normalizedRole = isNpc ? 'npc' : role === 'guest' ? 'guest' : 'muse';
  group.userData.handle = handle;
  group.userData.role = normalizedRole;
  group.userData.nametagLift = nametagLift;
  if (group.userData.nametagSprite) return group.userData.nametagSprite;

  const badge = isNpc ? `[NPC] ${handle}` : normalizedRole === 'guest' ? `[guest] ${handle}` : `[MUSE] ${handle}`;
  const fg = isNpc ? '#ffbe55' : normalizedRole === 'guest' ? '#f2e8d5' : '#9be0ff';
  const tex = makeTextTexture(THREE, [badge], {
    width: 384,
    height: 96,
    titleSize: 30,
    bg: '#161b28',
    border: fg,
    fg,
  });
  const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.name = 'nametag_sprite';
  sprite.position.set(0, baseY + nametagLift, 0);
  sprite.scale.set(1.5, 0.375, 1);
  group.add(sprite);
  group.userData.nametagSprite = sprite;
  return sprite;
}

/**
 * Create a simple capsule avatar with a floating [MUSE] or [NPC] nametag sprite.
 */
export function createAvatarCapsule(THREE, { handle = 'muse', role = 'muse', nametagLift = 0 } = {}) {
  const normalizedRole = role === 'npc' ? 'npc' : role === 'guest' ? 'guest' : 'muse';
  const isNpc = normalizedRole === 'npc';
  const group = new THREE.Group();
  group.name = `avatar_${handle}`;
  group.userData = { handle, role: normalizedRole, nametagLift };
  const setScale = (o, x, y, z) => { if (o.scale && o.scale.set) o.scale.set(x, y, z); else o.scale = { x, y, z }; };
  const bodyColor = isNpc ? '#d49a45' : normalizedRole === 'guest' ? '#f2e8d5' : '#6cb4d8';
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.9 });
  const profileMm = [[0, 12], [16, 12.2], [25, 15], [30, 22], [31.5, 34], [30.8, 48], [29.2, 62], [27.8, 76], [27.2, 87], [25.2, 96], [19.5, 103.5], [10, 107.3], [0, 108]];
  let bodyGeo;
  const isLathe = typeof THREE.LatheGeometry === 'function' && typeof THREE.Vector2 === 'function';
  if (isLathe) {
    bodyGeo = new THREE.LatheGeometry(profileMm.map((p) => new THREE.Vector2(p[0] * 0.0125, p[1] * 0.0125)), 16);
  } else {
    bodyGeo = new THREE.SphereGeometry(0.394, 16, 12);
  }
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.name = 'avatar_body';
  setScale(body, 1, 1, 0.87);
  if (!isLathe) body.position.set(0, 0.72, 0);
  group.add(body);
  const faceMat = new THREE.MeshStandardMaterial({ color: '#fbf3df', roughness: 0.75 });
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), faceMat);
  face.name = 'avatar_face_panel';
  // Slice 618: panel front must sit proud of the body front (z 0.345 vs
  // body 0.300 at face height); slice 617 seated it flush (0.300), so the
  // body buried the panel center and only two side lobes showed (split face).
  setScale(face, 0.46, 0.38, 0.2);
  face.position.set(0, 0.99, 0.245);
  group.add(face);
  const faceCanvas = makeCanvas(512, 512);
  const fctx = faceCanvas.getContext('2d');
  fctx.fillStyle = '#fbf3df';
  fctx.fillRect(0, 0, 512, 512);
  if (typeof fctx.ellipse === 'function' && typeof fctx.arc === 'function') {
    // Sphere UV: front (+z) is u=0.25 (canvas x=128). Coordinates are the
    // inverse UV of world targets: eyes (+/-0.086, 1.035), cheeks
    // (+/-0.131, 0.960), mouth bottom (0, 0.956) on the panel ellipsoid.
    fctx.fillStyle = '#f2b8c6';
    for (const ex of [78, 178]) {
      fctx.beginPath();
      fctx.ellipse(ex, 282, 17, 11, 0, 0, Math.PI * 2);
      fctx.fill();
    }
    fctx.fillStyle = '#1a1a1a';
    for (const ex of [96, 160]) {
      fctx.beginPath();
      fctx.ellipse(ex, 217, 8, 10, 0, 0, Math.PI * 2);
      fctx.fill();
    }
    fctx.strokeStyle = '#3a3230';
    fctx.lineWidth = 6;
    fctx.beginPath();
    fctx.arc(128, 271, 14, Math.PI * 0.15, Math.PI * 0.85);
    fctx.stroke();
  }
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.needsUpdate = true;
  face.material.map = faceTex;
  const parts = {};
  for (const side of [-1, 1]) {
    const armPivot = new THREE.Group();
    armPivot.name = side < 0 ? 'avatar_arm_left' : 'avatar_arm_right';
    armPivot.position.set(side * 0.33, 0.82, 0);
    armPivot.rotation.z = side * 0.314;
    const arm = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), bodyMat);
    setScale(arm, 0.19, 0.55, 0.17);
    arm.position.set(side * 0.045, -0.27, 0);
    armPivot.add(arm);
    group.add(armPivot);
    parts[side < 0 ? 'armLeft' : 'armRight'] = armPivot;
    const legPivot = new THREE.Group();
    legPivot.name = side < 0 ? 'avatar_leg_left' : 'avatar_leg_right';
    legPivot.position.set(side * 0.156, 0.2, 0);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.145, 0.24, 10), bodyMat);
    setScale(leg, 1.15, 1, 1);
    leg.position.set(0, -0.08, 0);
    legPivot.add(leg);
    group.add(legPivot);
    parts[side < 0 ? 'legLeft' : 'legRight'] = legPivot;
  }
  group.userData.parts = parts;
  group.userData.walkPhase = 0;
  group.userData.walkAmount = 0;
  const badge = isNpc ? `[NPC] ${handle}` : normalizedRole === 'guest' ? `[guest] ${handle}` : `[MUSE] ${handle}`;
  const fg = isNpc ? '#ffbe55' : normalizedRole === 'guest' ? '#f2e8d5' : '#9be0ff';
  const tex = makeTextTexture(THREE, [badge], {
    width: 384,
    height: 96,
    titleSize: 30,
    bg: '#161b28',
    border: fg,
    fg,
  });
  const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.name = 'nametag_sprite';
  sprite.position.set(0, 1.8 + nametagLift, 0);
  sprite.scale.set(1.5, 0.375, 1);
  group.add(sprite);
  group.userData.nametagSprite = sprite;
  return group;
}

export function animateAvatarWalk(avatar, phase, amount) {
  const parts = avatar?.userData?.parts;
  if (!parts) return;
  const a = Math.max(0, Math.min(1, amount || 0));
  const swing = Math.sin(phase || 0) * 0.42 * a;
  parts.armLeft.rotation.x = swing;
  parts.armRight.rotation.x = -swing;
  parts.armLeft.rotation.z = -0.314 - Math.abs(Math.cos(phase || 0)) * 0.05 * a;
  parts.armRight.rotation.z = 0.314 + Math.abs(Math.cos(phase || 0)) * 0.05 * a;
  parts.legLeft.rotation.x = -swing * 0.85;
  parts.legRight.rotation.x = swing * 0.85;
  if (avatar.userData.bodyBaseY === undefined) avatar.userData.bodyBaseY = 0;
  const bob = Math.abs(Math.sin(phase || 0)) * 0.035 * a;
  for (const child of avatar.children) {
    if (child.name !== 'nametag_sprite') child.position.y = (child.userData.baseY ?? (child.userData.baseY = child.position.y)) + bob;
  }
  avatar.rotation.z = Math.sin(phase || 0) * 0.06 * a;
}

export function getPlotTargetPosition(layout, indexAtPlot = 0) {
  const fwdX = Math.sin(layout.rotY);
  const fwdZ = Math.cos(layout.rotY);
  const sideX = Math.cos(layout.rotY);
  const sideZ = -Math.sin(layout.rotY);
  const lateral = indexAtPlot === 0 ? 0 : ((indexAtPlot % 2 === 1 ? 1 : -1) * Math.ceil(indexAtPlot / 2) * 0.9);
  return {
    x: +(layout.x + fwdX * 3.6 + sideX * lateral).toFixed(4),
    y: 0,
    z: +(layout.z + fwdZ * 3.6 + sideZ * lateral).toFixed(4),
    rotY: layout.rotY,
  };
}

export function pickBandstandSpot(avatarSpots, usedSpots, preferredSlot = null) {
  if (
    Number.isInteger(preferredSlot) &&
    preferredSlot >= 0 &&
    preferredSlot < avatarSpots.length &&
    !usedSpots.has(preferredSlot)
  ) {
    usedSpots.add(preferredSlot);
    const s = avatarSpots[preferredSlot];
    return { x: s.x, y: s.y, z: s.z, rotY: s.rotY, slot: preferredSlot, nametagLift: (preferredSlot % 2) * 0.5 };
  }
  for (let i = 0; i < avatarSpots.length; i++) {
    if (!usedSpots.has(i)) {
      usedSpots.add(i);
      const s = avatarSpots[i];
      return { x: s.x, y: s.y, z: s.z, rotY: s.rotY, slot: i, nametagLift: (i % 2) * 0.5 };
    }
  }
  // Overflow (>10 avatars at bandstand): place on an outer ring so capsules never stack
  const overflowIdx = usedSpots.size;
  usedSpots.add(overflowIdx);
  const angle = ((overflowIdx % 10) / 10) * Math.PI * 2 + 0.15;
  const r = TOWN_LAYOUT.bandstand.radius + 1.2 + Math.floor(overflowIdx / 10) * 0.9;
  const x = +(Math.sin(angle) * r).toFixed(4);
  const z = +(Math.cos(angle) * r).toFixed(4);
  return { x, y: 0, z, rotY: +Math.atan2(-x, -z).toFixed(4), slot: overflowIdx, nametagLift: (overflowIdx % 2) * 0.5 };
}

/**
 * Update an avatar's nametag sprite in place to show or clear a 1-line status below the badge.
 * @param {object} THREE
 * @param {object} avatar
 * @param {string|null|undefined} statusText
 */
export function setAvatarStatusText(THREE, avatar, statusText) {
  const sprite = avatar?.userData?.nametagSprite;
  if (!sprite || !sprite.material) return;

  const raw = typeof statusText === 'string' ? statusText.trim() : '';
  const nextStatus = raw ? (raw.length > 24 ? `${raw.slice(0, 23)}…` : raw) : null;
  const prevStatus = avatar.userData.statusText ?? null;
  if (prevStatus === nextStatus) {
    avatar.userData.statusText = nextStatus;
    return;
  }

  const handle = avatar.userData.handle || 'muse';
  const isNpc = avatar.userData.role === 'npc';
  const badge = isNpc ? `[NPC] ${handle}` : avatar.userData.role === 'guest' ? `[guest] ${handle}` : `[MUSE] ${handle}`;
  const fg = isNpc ? '#ffbe55' : avatar.userData.role === 'guest' ? '#f2e8d5' : '#9be0ff';

  const lines = nextStatus ? [badge, nextStatus] : [badge];
  const opts = nextStatus
    ? { width: 384, height: 144, titleSize: 30, subSize: 22, bg: '#161b28', border: fg, fg }
    : { width: 384, height: 96, titleSize: 30, bg: '#161b28', border: fg, fg };

  sprite.material.map?.dispose?.();
  sprite.material.map = makeTextTexture(THREE, lines, opts);
  sprite.material.needsUpdate = true;
  sprite.scale.set(1.5, nextStatus ? 0.5625 : 0.375, 1);
  avatar.userData.statusText = nextStatus;
}
