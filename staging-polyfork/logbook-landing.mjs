// Minimal lakeside logbook landing for staging-polyfork (Slice 543):
// Cedar plank walkway from the fishing spot to the water's edge, with a post and open logbook.

const CREAM = '#f5efe0';
const CEDAR = '#6b492b';
const BRASS = '#b59449';

const DECK_WIDTH = 1.2;
const LANDWARD_EXTEND_M = 2.0;
const PLANK_COUNT = 6;
const PLANK_GAP = 0.04;
const PLANK_THICKNESS = 0.08;
const POST_HEIGHT = 1.1;

/**
 * Build the 3D logbook landing group anchored at `spot` and extending toward the water.
 */
export function buildLogbookLanding(THREE, spot, { waterY, makeTextTexture } = {}) {
  const group = new THREE.Group();
  group.name = 'logbook-landing';
  group.position.set(spot.x, spot.y, spot.z);
  group.rotation.y = spot.bearingRad;

  const cedarMat = new THREE.MeshStandardMaterial({ color: CEDAR, roughness: 0.85 });
  const creamMat = new THREE.MeshStandardMaterial({ color: CREAM, roughness: 0.7 });

  const shoreOffset = Math.max(0, (spot.shoreR ?? spot.r) - spot.r);
  const zStart = -LANDWARD_EXTEND_M;
  const zEnd = shoreOffset;
  const deckLength = zEnd - zStart;

  const totalGap = (PLANK_COUNT - 1) * PLANK_GAP;
  const plankDepth = (deckLength - totalGap) / PLANK_COUNT;
  const plankGeom = new THREE.BoxGeometry(DECK_WIDTH, PLANK_THICKNESS, plankDepth);

  for (let i = 0; i < PLANK_COUNT; i++) {
    const plank = new THREE.Mesh(plankGeom, cedarMat);
    plank.name = `logbook-plank-${i}`;
    const zCenter = zStart + plankDepth / 2 + i * (plankDepth + PLANK_GAP);
    plank.position.set(0, -PLANK_THICKNESS / 2, zCenter);
    group.add(plank);
  }

  // Two side posts at the water end.
  const localWaterY = Number.isFinite(waterY) ? waterY - spot.y : -0.5;
  const postBottom = Math.min(-0.4, localWaterY - 0.2);
  const postTop = 0.55;
  const sidePostLen = postTop - postBottom;
  const sidePostGeom = new THREE.CylinderGeometry(0.05, 0.055, sidePostLen, 8);
  const sidePostY = (postTop + postBottom) / 2;
  const sidePostZ = zEnd - 0.08;

  for (const [label, xPos] of [['left', -DECK_WIDTH / 2 + 0.08], ['right', DECK_WIDTH / 2 - 0.08]]) {
    const sidePost = new THREE.Mesh(sidePostGeom, cedarMat);
    sidePost.name = `logbook-water-post-${label}`;
    sidePost.position.set(xPos, sidePostY, sidePostZ);
    group.add(sidePost);
  }

  // Logbook post at the land end.
  const postZ = zStart + 0.25;
  const postX = DECK_WIDTH / 2 - 0.16;
  const postGeom = new THREE.CylinderGeometry(0.055, 0.065, POST_HEIGHT, 8);
  const post = new THREE.Mesh(postGeom, cedarMat);
  post.name = 'logbook-post';
  post.position.set(postX, POST_HEIGHT / 2, postZ);
  post.userData = { clickable: true, kind: 'logbook' };
  group.add(post);

  // Slanted open book on top of the post.
  const bookHolder = new THREE.Group();
  bookHolder.name = 'logbook-book';
  bookHolder.position.set(postX, POST_HEIGHT + 0.02, postZ);
  bookHolder.rotation.x = 0.35;
  group.add(bookHolder);

  const coverGeom = new THREE.BoxGeometry(0.36, 0.025, 0.26);
  const cover = new THREE.Mesh(coverGeom, cedarMat);
  cover.name = 'logbook-cover';
  cover.userData = { clickable: true, kind: 'logbook' };
  bookHolder.add(cover);

  const pageGeom = new THREE.BoxGeometry(0.155, 0.02, 0.23);
  const leftPage = new THREE.Mesh(pageGeom, creamMat);
  leftPage.name = 'logbook-page-left';
  leftPage.position.set(-0.082, 0.02, 0);
  leftPage.rotation.z = -0.14;
  leftPage.userData = { clickable: true, kind: 'logbook' };
  bookHolder.add(leftPage);

  const rightPage = new THREE.Mesh(pageGeom, creamMat);
  rightPage.name = 'logbook-page-right';
  rightPage.position.set(0.082, 0.02, 0);
  rightPage.rotation.z = 0.14;
  rightPage.userData = { clickable: true, kind: 'logbook' };
  bookHolder.add(rightPage);

  // Tilted signboard above the book so it reads well.
  if (typeof makeTextTexture === 'function') {
    const tex = makeTextTexture(THREE, ['Logbook', "at the water's edge"], {
      width: 512,
      height: 160,
      titleSize: 36,
      subSize: 20,
      bg: CEDAR,
      fg: CREAM,
      border: BRASS,
    });
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.32, 0.06),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78 })
    );
    sign.name = 'logbook-signboard';
    sign.position.set(postX, POST_HEIGHT + 0.55, postZ);
    sign.rotation.x = 0.35;
    sign.userData = { clickable: true, kind: 'logbook' };
    group.add(sign);
  }

  return group;
}
