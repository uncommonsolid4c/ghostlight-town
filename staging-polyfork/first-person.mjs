// First-Person Visitor Walk & Look Controller for Ghostlight Twin Towns.
// Pure ES module (no THREE import, no top-level DOM access) so Node tests
// can verify spawning at the Ghostlight Gate, walking, shoreline blocking,
// pier walkability, and God View toggling directly.

export const FP_CONFIG = {
  eyeHeight: 1.65,
  walkSpeed: 8.5,
  lookSensitivity: 0.0045,
  maxPitch: 1.15,
  // Just inside the wide-open Ghostlight Gatehouse (0, 27), looking straight north toward the Bandstand (0, 0).
  ghostlightSpawn: { x: 0, z: 24.8, yaw: 0, pitch: -0.04 },
  // Western arrival clearing of Starlight Camp, looking east toward the central clearing (136, 0).
  starlightSpawn: { x: 109.5, z: 0, yaw: -Math.PI / 2, pitch: -0.04 },
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Phone-first initial view selection (Werther's call, 2026-11-29):
 * every device starts in First-Person View at the front gate. God View crowded
 * phone screens with the ferry bar and the top controls, so touch devices no
 * longer start there — the ferry bar stays hidden in FPV and the screen stays
 * clear for walking (tap-to-walk, drag to look).
 */
export function selectInitialViewMode({ isCoarsePointer = false } = {}) {
  return 'first_person';
}

/**
 * Create mutable first-person camera state, defaulting to Ghostlight Town's front gate.
 */
export function createFirstPersonState(spawn = FP_CONFIG.ghostlightSpawn) {
  return {
    x: spawn.x,
    y: FP_CONFIG.eyeHeight,
    z: spawn.z,
    yaw: spawn.yaw ?? 0,
    pitch: spawn.pitch ?? -0.04,
    bobClock: 0,
    moving: false,
    walkTarget: null,
  };
}

/**
 * Set a tap-to-walk destination in First-Person View (used on touch devices when toggled into FPV).
 */
export function setFirstPersonWalkTarget(state, x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return state;
  state.walkTarget = { x, z };
  return state;
}

/**
 * Clear any active tap-to-walk destination.
 */
export function clearFirstPersonWalkTarget(state) {
  state.walkTarget = null;
  return state;
}

/**
 * Sample walkable ground elevation at (x, z) across Ghostlight Town, Starlight Camp,
 * and both wooden Ferry Piers. Returns { walkable, y, zone }.
 */
export function sampleWalkableGround(x, z, {
  westGroundAt,
  westGroundY = -Infinity,
  eastGroundAt,
  eastGroundY = -Infinity,
  ferryConfig = null,
  waterY = -2.0,
  obstacles = null,
} = {}) {
  // 0. Check static obstacles first so props on dry land block movement cleanly
  if (Array.isArray(obstacles) && obstacles.length > 0) {
    for (const obs of obstacles) {
      if (
        obs &&
        Math.abs(x - obs.x) <= obs.w / 2 &&
        Math.abs(z - obs.z) <= obs.d / 2
      ) {
        return { walkable: false, y: null, zone: 'blocked' };
      }
    }
  }

  // 1. Check wooden ferry piers first so visitors can walk right down the ramp onto the pier deck
  if (ferryConfig && Math.abs(z - (ferryConfig.z ?? 0)) <= 1.55) {
    const deckY = waterY + 0.65;
    // West (Ghostlight) pier
    if (x >= ferryConfig.westShoreX - 0.8 && x <= ferryConfig.westPierEndX - 0.3) {
      const rampEnd = ferryConfig.westShoreX + 4.0;
      if (x <= rampEnd && typeof westGroundAt === 'function') {
        const shoreY = westGroundAt(ferryConfig.westShoreX, ferryConfig.z ?? 0);
        const t = clamp((x - ferryConfig.westShoreX) / 4.0, 0, 1);
        return { walkable: true, y: shoreY + (deckY - shoreY) * t, zone: 'west_pier' };
      }
      return { walkable: true, y: deckY, zone: 'west_pier' };
    }
    // East (Starlight Camp) pier
    if (x >= ferryConfig.eastPierEndX + 0.3 && x <= ferryConfig.eastShoreX + 0.8) {
      const rampStart = ferryConfig.eastShoreX - 4.0;
      if (x >= rampStart && typeof eastGroundAt === 'function') {
        const shoreY = eastGroundAt(ferryConfig.eastShoreX, ferryConfig.z ?? 0);
        const t = clamp((ferryConfig.eastShoreX - x) / 4.0, 0, 1);
        return { walkable: true, y: shoreY + (deckY - shoreY) * t, zone: 'east_pier' };
      }
      return { walkable: true, y: deckY, zone: 'east_pier' };
    }
  }

  // 2. Check Ghostlight Town dry land
  if (typeof westGroundAt === 'function') {
    const wy = westGroundAt(x, z);
    if (Number.isFinite(wy) && wy > westGroundY + 0.05 && wy > waterY + 0.15) {
      return { walkable: true, y: wy, zone: 'ghostlight' };
    }
  }

  // 3. Check Starlight Camp dry land
  if (typeof eastGroundAt === 'function') {
    const ey = eastGroundAt(x, z);
    if (Number.isFinite(ey) && ey > eastGroundY + 0.05 && ey > waterY + 0.15) {
      return { walkable: true, y: ey, zone: 'starlight' };
    }
  }

  return { walkable: false, y: null, zone: 'water' };
}

/**
 * Rotate first-person yaw & pitch from pointer drag deltas.
 */
export function lookFirstPersonBy(state, dx, dy, sensitivity = FP_CONFIG.lookSensitivity) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return state;
  state.yaw -= dx * sensitivity;
  state.pitch = clamp(state.pitch - dy * sensitivity, -FP_CONFIG.maxPitch, FP_CONFIG.maxPitch);
  return state;
}

/**
 * Return true if the 2D movement segment intersects (or touches) any obstacle rect.
 */
function segmentHitsObstacle(x0, z0, x1, z1, obstacles) {
  if (!Array.isArray(obstacles) || obstacles.length === 0) return false;
  const dx = x1 - x0;
  const dz = z1 - z0;
  for (const obs of obstacles) {
    if (!obs) continue;
    const minX = obs.x - obs.w / 2;
    const maxX = obs.x + obs.w / 2;
    const minZ = obs.z - obs.d / 2;
    const maxZ = obs.z + obs.d / 2;
    let tMin = 0;
    let tMax = 1;
    if (dx === 0) {
      if (x0 < minX || x0 > maxX) continue;
    } else {
      const inv = 1 / dx;
      const t1 = (minX - x0) * inv;
      const t2 = (maxX - x0) * inv;
      tMin = Math.max(tMin, Math.min(t1, t2));
      tMax = Math.min(tMax, Math.max(t1, t2));
      if (tMin > tMax) continue;
    }
    if (dz === 0) {
      if (z0 < minZ || z0 > maxZ) continue;
    } else {
      const inv = 1 / dz;
      const t1 = (minZ - z0) * inv;
      const t2 = (maxZ - z0) * inv;
      tMin = Math.max(tMin, Math.min(t1, t2));
      tMax = Math.min(tMax, Math.max(t1, t2));
      if (tMin > tMax) continue;
    }
    return true;
  }
  return false;
}

/**
 * Advance first-person walking from active WASD / Arrow keys with shoreline sliding.
 */
export function stepFirstPerson(state, keys, dt, terrainCtx = {}) {
  if (!Number.isFinite(dt) || dt <= 0) {
    return { x: state.x, y: state.y, z: state.z, bobY: 0, moving: false };
  }

  const fwdX = -Math.sin(state.yaw);
  const fwdZ = -Math.cos(state.yaw);
  const rightX = Math.cos(state.yaw);
  const rightZ = -Math.sin(state.yaw);

  let mx = 0;
  let mz = 0;
  if (keys.has('w') || keys.has('arrowup')) { mx += fwdX; mz += fwdZ; }
  if (keys.has('s') || keys.has('arrowdown')) { mx -= fwdX; mz -= fwdZ; }
  if (keys.has('d') || keys.has('arrowright')) { mx += rightX; mz += rightZ; }
  if (keys.has('a') || keys.has('arrowleft')) { mx -= rightX; mz -= rightZ; }

  const mag = Math.hypot(mx, mz);
  let moved = false;

  if (mag > 0) {
    state.walkTarget = null;
    const step = (terrainCtx.walkSpeed ?? FP_CONFIG.walkSpeed) * dt;
    const dx = (mx / mag) * step;
    const dz = (mz / mag) * step;

    const tryFull = segmentHitsObstacle(state.x, state.z, state.x + dx, state.z + dz, terrainCtx.obstacles)
      ? { walkable: false, y: null, zone: 'blocked' }
      : sampleWalkableGround(state.x + dx, state.z + dz, terrainCtx);
    if (tryFull.walkable) {
      state.x += dx;
      state.z += dz;
      moved = true;
    } else if (tryFull.zone !== 'blocked') {
      // Smooth shoreline sliding on each axis (never slide around obstacle rects)
      const tryX = sampleWalkableGround(state.x + dx, state.z, terrainCtx);
      const tryZ = sampleWalkableGround(state.x, state.z + dz, terrainCtx);
      if (tryX.walkable) {
        state.x += dx;
        moved = true;
      } else if (tryZ.walkable) {
        state.z += dz;
        moved = true;
      }
    }
  } else if (state.walkTarget) {
    const tdx = state.walkTarget.x - state.x;
    const tdz = state.walkTarget.z - state.z;
    const dist = Math.hypot(tdx, tdz);
    if (dist <= 0.45) {
      state.walkTarget = null;
    } else {
      const step = Math.min(dist, (terrainCtx.walkSpeed ?? FP_CONFIG.walkSpeed) * dt);
      const dx = (tdx / dist) * step;
      const dz = (tdz / dist) * step;
      const tryFull = segmentHitsObstacle(state.x, state.z, state.x + dx, state.z + dz, terrainCtx.obstacles)
        ? { walkable: false, y: null, zone: 'blocked' }
        : sampleWalkableGround(state.x + dx, state.z + dz, terrainCtx);
      if (tryFull.walkable) {
        state.x += dx;
        state.z += dz;
        moved = true;
      } else if (tryFull.zone === 'blocked') {
        state.walkTarget = null;
      } else {
        const tryX = sampleWalkableGround(state.x + dx, state.z, terrainCtx);
        const tryZ = sampleWalkableGround(state.x, state.z + dz, terrainCtx);
        if (tryX.walkable) {
          state.x += dx;
          moved = true;
        } else if (tryZ.walkable) {
          state.z += dz;
          moved = true;
        } else {
          state.walkTarget = null;
        }
      }
    }
  }

  const cur = sampleWalkableGround(state.x, state.z, terrainCtx);
  const targetY = (cur.walkable && Number.isFinite(cur.y) ? cur.y : 0) + FP_CONFIG.eyeHeight;
  const smoothY = 1 - Math.exp(-12 * dt);
  state.y += (targetY - state.y) * smoothY;

  state.moving = moved;
  if (moved) {
    state.bobClock += dt * 8.5;
  }
  const bobY = moved ? Math.sin(state.bobClock) * 0.035 : 0;

  return {
    x: state.x,
    y: state.y + bobY,
    z: state.z,
    bobY,
    moving: moved,
    zone: cur.zone,
  };
}

/**
 * Compute eye-level position standing on the bow deck of the Lantern Ferry while riding in First-Person.
 */
export function computeFirstPersonFerryPose(ferryCtrl, waterY) {
  return {
    x: ferryCtrl.x + ferryCtrl.direction * 1.1,
    y: waterY + 2.35,
    z: (ferryCtrl.config.z ?? 0) + 0.15,
  };
}
