// Copied verbatim from town-3d/town.js:
//   - TOWN_LAYOUT (lines 10-54)
//   - makeCanvas (lines 200-233)
//   - makeTextTexture (lines 235-265)
//   - createAvatarCapsule + animateAvatarWalk (slice 620 lantern-keeper avatar)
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
  const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }); // Slice 621: no depthTest/renderOrder 10
  const sprite = new THREE.Sprite(spriteMat);
  sprite.name = 'nametag_sprite'; sprite.renderOrder = 10;
  sprite.position.set(0, baseY + nametagLift, 0);
  sprite.scale.set(1.2, 0.3, 1);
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
  // Slice 619: original lantern-keeper (SolidCraft model, Werther-approved
  // render) replaces the slice 617/618 pear. Cloak cone, hood, round warm
  // lamplight face, rope belt, sleeve arms, tiny lantern in the left hand.
  // Role color is the cloak; face and lantern glow warm in every role.
  const cloakColor = isNpc ? '#d49a45' : normalizedRole === 'guest' ? '#f2e8d5' : '#6cb4d8';
  const darkColor = isNpc ? '#b57a2e' : normalizedRole === 'guest' ? '#d9c9a8' : '#4a90b8';
  const cloakMat = new THREE.MeshStandardMaterial({ color: cloakColor, roughness: 0.95 });
  const darkMat = new THREE.MeshStandardMaterial({ color: darkColor, roughness: 0.9 });
  const warmMat = new THREE.MeshStandardMaterial({ color: '#ffbe5c', emissive: '#ffbe5c', emissiveIntensity: 0.85, roughness: 0.6 });
  // Slice 620: face gets its own material — emissiveMap (below) makes the
  // glow follow the face texture, so dark eyes/smile stay dark instead of
  // being washed out by uniform emissive (the plain-light-bulb face).
  const faceMat = new THREE.MeshStandardMaterial({ color: '#ffbe5c', emissive: '#ffbe5c', emissiveIntensity: 0.5, roughness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#ffd98a', emissive: '#ffbe5c', emissiveIntensity: 1.2, roughness: 0.4 });
  const metalMat = new THREE.MeshStandardMaterial({ color: '#4a3a2c', roughness: 0.8 });
  const beltMat = new THREE.MeshStandardMaterial({ color: '#6b492b', roughness: 0.9 });
  const profileMm = [[0, 0], [18, 0.2], [28, 1.5], [33, 5], [32.5, 14], [30, 30], [27.5, 46], [25.5, 60], [24.5, 70], [24, 80], [21.5, 90], [16, 98], [8, 103.5], [0, 105]];
  let cloakGeo;
  const isLathe = typeof THREE.LatheGeometry === 'function' && typeof THREE.Vector2 === 'function';
  if (isLathe) {
    cloakGeo = new THREE.LatheGeometry(profileMm.map((p) => new THREE.Vector2(p[0] * 0.0125, p[1] * 0.0125)), 20);
    const pos = cloakGeo.attributes && cloakGeo.attributes.position;
    if (pos && typeof pos.getY === 'function' && typeof pos.setY === 'function') {
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y < 0.16) pos.setY(i, y + 0.035 * (0.5 + 0.5 * Math.sin(Math.atan2(pos.getZ(i), pos.getX(i)) * 7)) * (1 - y / 0.16));
      }
      pos.needsUpdate = true;
      if (typeof cloakGeo.computeVertexNormals === 'function') cloakGeo.computeVertexNormals();
    }
  } else {
    cloakGeo = new THREE.SphereGeometry(0.5, 16, 12);
  }
  const cloak = new THREE.Mesh(cloakGeo, cloakMat);
  cloak.name = 'avatar_body';
  if (isLathe) setScale(cloak, 1, 1, 0.88);
  else { setScale(cloak, 0.83, 1.31, 0.73); cloak.position.set(0, 0.72, 0); }
  group.add(cloak);
  const hoodTip = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), cloakMat);
  hoodTip.name = 'avatar_hood_tip';
  setScale(hoodTip, 0.2, 0.25, 0.43);
  hoodTip.position.set(0, 1.26, -0.1);
  if (hoodTip.rotation) hoodTip.rotation.x = -0.6;
  group.add(hoodTip);
  const rim = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), darkMat);
  rim.name = 'avatar_hood_rim';
  setScale(rim, 0.46, 0.51, 0.16);
  rim.position.set(0, 1.0875, 0.185);
  group.add(rim);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), faceMat);
  face.name = 'avatar_face_panel';
  // Round lamplight disc seated into the hood: front z 0.29 proud of the
  // cloak front (~0.263 at face height) so the whole face shows as one
  // disc inside the darker rim ring — no split lobes (slice 618 lesson).
  setScale(face, 0.4, 0.45, 0.18);
  face.position.set(0, 1.0875, 0.2);
  group.add(face);
  const faceCanvas = makeCanvas(512, 512);
  const fctx = faceCanvas.getContext('2d');
  fctx.fillStyle = '#ffd98a';
  fctx.fillRect(0, 0, 512, 512);
  if (typeof fctx.ellipse === 'function' && typeof fctx.arc === 'function') {
    // Sphere UV: front (+z) is u=0.25 (canvas x=128). Coordinates are the
    // inverse UV of world targets: eyes (+/-0.081, 1.13), cheeks
    // (+/-0.119, 1.044), mouth arc center (0, 1.056) on the face disc.
    fctx.fillStyle = '#e06a1e';
    for (const ex of [75, 181]) {
      fctx.beginPath();
      fctx.ellipse(ex, 288, 22, 13, 0, 0, Math.PI * 2);
      fctx.fill();
    }
    fctx.fillStyle = '#1a0f08';
    for (const ex of [93, 163]) {
      fctx.beginPath();
      fctx.ellipse(ex, 225, 14, 18, 0, 0, Math.PI * 2);
      fctx.fill();
    }
    fctx.strokeStyle = '#1a0f08';
    fctx.lineWidth = 11;
    fctx.beginPath();
    fctx.arc(128, 268, 18, Math.PI * 0.15, Math.PI * 0.85);
    fctx.stroke();
  }
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.needsUpdate = true;
  face.material.map = faceTex;
  face.material.emissiveMap = faceTex;
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.355, 0.365, 0.05, 20), beltMat);
  belt.name = 'avatar_belt';
  setScale(belt, 1, 1, 0.88);
  belt.position.set(0, 0.625, 0);
  group.add(belt);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), beltMat);
  knot.name = 'avatar_belt_knot';
  setScale(knot, 0.085, 0.065, 0.05);
  knot.position.set(0, 0.625, 0.315);
  group.add(knot);
  const parts = {};
  for (const side of [-1, 1]) {
    const armPivot = new THREE.Group();
    armPivot.name = side < 0 ? 'avatar_arm_left' : 'avatar_arm_right';
    armPivot.position.set(side * 0.34, 0.9, 0);
    armPivot.rotation.z = side * 0.42;
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.115, 0.44, 10), cloakMat);
    sleeve.name = 'avatar_sleeve';
    sleeve.position.set(side * 0.055, -0.2, 0);
    armPivot.add(sleeve);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), warmMat);
    hand.name = 'avatar_hand';
    setScale(hand, 0.115, 0.115, 0.115);
    hand.position.set(side * 0.13, -0.42, 0.01);
    armPivot.add(hand);
    if (side > 0) {
      const lantern = new THREE.Group();
      lantern.name = 'avatar_lantern';
      lantern.position.set(side * 0.13, -0.42, 0.03);
      const handleGeo = typeof THREE.TorusGeometry === 'function'
        ? new THREE.TorusGeometry(0.08, 0.014, 8, 16)
        : new THREE.CylinderGeometry(0.014, 0.014, 0.16, 6);
      const handleMesh = new THREE.Mesh(handleGeo, metalMat);
      handleMesh.name = 'avatar_lantern_handle';
      handleMesh.position.set(0, -0.03, 0);
      lantern.add(handleMesh);
      const capGeo = typeof THREE.ConeGeometry === 'function'
        ? new THREE.ConeGeometry(0.105, 0.075, 12)
        : new THREE.CylinderGeometry(0.04, 0.105, 0.075, 12);
      const cap = new THREE.Mesh(capGeo, metalMat);
      cap.name = 'avatar_lantern_cap';
      cap.position.set(0, -0.09, 0);
      lantern.add(cap);
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.15, 12), glassMat);
      glass.name = 'avatar_lantern_glass';
      glass.position.set(0, -0.19, 0);
      lantern.add(glass);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.032, 12), metalMat);
      base.name = 'avatar_lantern_base';
      base.position.set(0, -0.28, 0);
      lantern.add(base);
      armPivot.add(lantern);
      parts.lantern = lantern;
    }
    group.add(armPivot);
    parts[side < 0 ? 'armLeft' : 'armRight'] = armPivot;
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
  const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }); // Slice 621: no depthTest/renderOrder 10
  const sprite = new THREE.Sprite(spriteMat);
  sprite.name = 'nametag_sprite'; sprite.renderOrder = 10;
  sprite.position.set(0, 1.8 + nametagLift, 0);
  sprite.scale.set(1.2, 0.3, 1);
  group.add(sprite);
  group.userData.nametagSprite = sprite;
  return group;
}

let _nametagWorldScratch = null;

/**
 * Distance-fade opacity for avatar nametag sprites:
 * 1 at d <= 14 m, 0 at d >= 26 m, linear between.
 */
export function nametagOpacityForDistance(d) {
  if (!Number.isFinite(d)) return 1;
  if (d <= 14) return 1;
  if (d >= 26) return 0;
  return (26 - d) / 12;
}

/**
 * Update an avatar's nametag sprite material opacity and visibility from camera distance.
 */
export function updateNametagFade(avatar, cameraPos) {
  if (!avatar || !cameraPos) return 1;
  const sprite =
    avatar?.userData?.nametagSprite ||
    avatar?.children?.find?.((c) => c?.name === 'nametag_sprite');
  if (!sprite) return 1;
  let wx = avatar.position?.x ?? 0;
  let wy = avatar.position?.y ?? 0;
  let wz = avatar.position?.z ?? 0;
  if (typeof avatar.getWorldPosition === 'function' && typeof cameraPos.clone === 'function') {
    if (!_nametagWorldScratch) _nametagWorldScratch = cameraPos.clone();
    avatar.getWorldPosition(_nametagWorldScratch);
    wx = _nametagWorldScratch.x;
    wy = _nametagWorldScratch.y;
    wz = _nametagWorldScratch.z;
  }
  const d = Math.hypot((cameraPos.x ?? 0) - wx, (cameraPos.y ?? 0) - wy, (cameraPos.z ?? 0) - wz);
  const opacity = nametagOpacityForDistance(d);
  if (sprite.material) sprite.material.opacity = opacity;
  sprite.visible = opacity > 0.01;
  return opacity;
}

export function animateAvatarWalk(avatar, phase, amount) {
  const parts = avatar?.userData?.parts;
  if (!parts) return;
  const a = Math.max(0, Math.min(1, amount || 0));
  const swing = Math.sin(phase || 0) * 0.42 * a;
  parts.armLeft.rotation.x = swing;
  parts.armRight.rotation.x = -swing * 0.3;
  parts.armLeft.rotation.z = -0.42 - Math.abs(Math.cos(phase || 0)) * 0.05 * a;
  parts.armRight.rotation.z = 0.42 + Math.abs(Math.cos(phase || 0)) * 0.03 * a;
  if (parts.lantern) parts.lantern.rotation.x = Math.sin((phase || 0) - 0.6) * 0.18 * a;
  if (parts.lantern) parts.lantern.rotation.z = Math.sin((phase || 0) - 0.6) * 0.08 * a;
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
    return { x: s.x, y: s.y, z: s.z, rotY: s.rotY, slot: preferredSlot, nametagLift: (preferredSlot % 3) * 0.42 }; // Slice 621
  }
  for (let i = 0; i < avatarSpots.length; i++) {
    if (!usedSpots.has(i)) {
      usedSpots.add(i);
      const s = avatarSpots[i];
      return { x: s.x, y: s.y, z: s.z, rotY: s.rotY, slot: i, nametagLift: (i % 3) * 0.42 };
    }
  }
  // Overflow (>10 avatars at bandstand): place on an outer ring so capsules never stack
  const overflowIdx = usedSpots.size;
  usedSpots.add(overflowIdx);
  const angle = ((overflowIdx % 10) / 10) * Math.PI * 2 + 0.15;
  const r = TOWN_LAYOUT.bandstand.radius + 1.2 + Math.floor(overflowIdx / 10) * 0.9;
  const x = +(Math.sin(angle) * r).toFixed(4);
  const z = +(Math.cos(angle) * r).toFixed(4);
  return { x, y: 0, z, rotY: +Math.atan2(-x, -z).toFixed(4), slot: overflowIdx, nametagLift: (overflowIdx % 3) * 0.42 };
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
  sprite.scale.set(1.2, nextStatus ? 0.45 : 0.3, 1); // Slice 621: match 1.2x0.3 base sprite scale
  avatar.userData.statusText = nextStatus;
}
