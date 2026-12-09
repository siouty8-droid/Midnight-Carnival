/**
 * Player capsule physics controller (independent of Babylon.js).
 * - Standing height: 1.75 m (eye 1.60 m), Crouched height: 1.05 m (eye 0.90 m), radius: 0.36 m.
 * - Sprint stamina starts full, drains in ~5.5 s, recovers in ~4.5 s.
 * - Under a low ceiling, posture remains crouched even after releasing Ctrl.
 */

import { type Vec3, clamp, resolveCircleAabbXZ } from './math';
import { type PhysicsWorld } from './world';

export const CAPSULE_RADIUS = 0.36;
export const STAND_HEIGHT = 1.75;
export const CROUCH_HEIGHT = 1.05;
export const STAND_EYE_HEIGHT = 1.6;
export const CROUCH_EYE_HEIGHT = 0.9;

export const WALK_SPEED = 4.5;
export const SPRINT_SPEED = 7.4;
export const CROUCH_SPEED = 2.45;
export const JUMP_VELOCITY = 5.4;
export const GRAVITY = 15.5;

export const STAMINA_DRAIN_RATE = 1 / 5.5; // ~5.5s to empty
export const STAMINA_RECOVERY_RATE = 1 / 4.5; // ~4.5s to full

export interface MoveInput {
  forward: number; // -1..1
  strafe: number; // -1..1
  sprint: boolean;
  crouch: boolean;
  jump: boolean;
}

export interface CapsuleModifiers {
  staminaDrainMultiplier?: number;
  speedMultiplier?: number;
}

export interface CapsuleState {
  pos: Vec3; // feet position
  velY: number;
  yaw: number;
  pitch: number;
  height: number;
  eyeHeight: number;
  crouched: boolean;
  forcedCrouch: boolean;
  grounded: boolean;
  stamina: number; // 0..1
  exhausted: boolean;
  sprinting: boolean;
  inShelterId: string | null;
  surface: 'asphalt' | 'wood' | 'metal' | 'concrete' | 'water';
  horizontalSpeed: number;
  stepAccumulator: number;
  justStepped: boolean;
}

export function createCapsuleState(spawn: Vec3, yaw: number = 0): CapsuleState {
  return {
    pos: { x: spawn.x, y: spawn.y, z: spawn.z },
    velY: 0,
    yaw,
    pitch: 0,
    height: STAND_HEIGHT,
    eyeHeight: STAND_EYE_HEIGHT,
    crouched: false,
    forcedCrouch: false,
    grounded: true,
    stamina: 1,
    exhausted: false,
    sprinting: false,
    inShelterId: null,
    surface: 'asphalt',
    horizontalSpeed: 0,
    stepAccumulator: 0,
    justStepped: false,
  };
}

export function stepCapsule(
  state: CapsuleState,
  input: MoveInput,
  world: PhysicsWorld,
  dt: number,
  modifiers: CapsuleModifiers = {},
): void {
  const safeDt = clamp(dt, 0.0001, 0.05);
  state.justStepped = false;

  // 1. Crouch & low-ceiling persistence check
  const canStand = world.hasHeadClearance(
    state.pos.x,
    state.pos.y,
    state.pos.z,
    CAPSULE_RADIUS,
    STAND_HEIGHT,
  );
  if (input.crouch) {
    state.crouched = true;
    state.forcedCrouch = false;
  } else if (state.crouched && !canStand) {
    state.crouched = true;
    state.forcedCrouch = true;
  } else {
    state.crouched = false;
    state.forcedCrouch = false;
  }

  state.height = state.crouched ? CROUCH_HEIGHT : STAND_HEIGHT;
  const targetEye = state.crouched ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT;
  state.eyeHeight += (targetEye - state.eyeHeight) * Math.min(1, safeDt * 14);

  // 2. Desired horizontal movement vector in world space
  const sinY = Math.sin(state.yaw);
  const cosY = Math.cos(state.yaw);
  // Forward in Babylon left-handed coords with yaw=0 looking along +Z: (sin(yaw), 0, cos(yaw))
  // Right is (cos(yaw), 0, -sin(yaw))
  let moveX = sinY * input.forward + cosY * input.strafe;
  let moveZ = cosY * input.forward - sinY * input.strafe;
  const moveLen = Math.hypot(moveX, moveZ);
  if (moveLen > 1) {
    moveX /= moveLen;
    moveZ /= moveLen;
  }

  const moving = moveLen > 0.05;

  // 3. Stamina & sprint state
  const drainMult = modifiers.staminaDrainMultiplier ?? 1.0;
  const wantsSprint = input.sprint && moving && !state.crouched && !state.exhausted;
  if (wantsSprint && state.stamina > 0) {
    state.sprinting = true;
    state.stamina = Math.max(0, state.stamina - STAMINA_DRAIN_RATE * drainMult * safeDt);
    if (state.stamina <= 0) {
      state.exhausted = true;
      state.sprinting = false;
    }
  } else {
    state.sprinting = false;
    state.stamina = Math.min(1, state.stamina + STAMINA_RECOVERY_RATE * safeDt);
    if (state.exhausted && state.stamina >= 0.22) {
      state.exhausted = false;
    }
  }

  const baseSpeed = state.crouched
    ? CROUCH_SPEED
    : state.sprinting
      ? SPRINT_SPEED
      : WALK_SPEED;
  const speed = baseSpeed * (modifiers.speedMultiplier ?? 1.0);

  // 4. Horizontal integration with sub-steps to prevent tunneling
  const dispX = moveX * speed * safeDt;
  const dispZ = moveZ * speed * safeDt;
  const steps = Math.max(1, Math.ceil(Math.hypot(dispX, dispZ) / 0.16));
  const stepX = dispX / steps;
  const stepZ = dispZ / steps;

  const prevX = state.pos.x;
  const prevZ = state.pos.z;

  for (let s = 0; s < steps; s++) {
    state.pos.x += stepX;
    state.pos.z += stepZ;
    resolveHorizontalCollisions(state, world);

    // Follow ramps smoothly while grounded
    if (state.grounded && state.velY <= 0) {
      const floor = world.sampleFloorHeight(state.pos.x, state.pos.z, state.pos.y);
      if (Math.abs(floor.y - state.pos.y) <= 0.65) {
        state.pos.y = floor.y;
        state.surface = floor.surface;
      }
    }
  }

  // 5. Jump & vertical integration
  if (input.jump && state.grounded && !state.crouched) {
    state.velY = JUMP_VELOCITY;
    state.grounded = false;
  }

  const floorAfter = world.sampleFloorHeight(state.pos.x, state.pos.z, state.pos.y);
  state.surface = floorAfter.surface;

  if (!state.grounded || state.velY > 0 || state.pos.y > floorAfter.y + 0.04) {
    state.velY -= GRAVITY * safeDt;
    const nextY = state.pos.y + state.velY * safeDt;

    // Ceiling bump check when jumping
    if (state.velY > 0) {
      const clear = world.hasHeadClearance(
        state.pos.x,
        nextY,
        state.pos.z,
        CAPSULE_RADIUS,
        state.height,
      );
      if (!clear) {
        state.velY = 0;
      } else {
        state.pos.y = nextY;
      }
    } else if (nextY <= floorAfter.y) {
      state.pos.y = floorAfter.y;
      state.velY = 0;
      state.grounded = true;
    } else {
      state.pos.y = nextY;
      state.grounded = false;
    }
  } else {
    state.pos.y = floorAfter.y;
    state.velY = 0;
    state.grounded = true;
  }

  // 6. Shelter & footstep tracking
  const midPoint: Vec3 = { x: state.pos.x, y: state.pos.y + state.height * 0.5, z: state.pos.z };
  state.inShelterId = world.getShelterAt(midPoint);

  const actualDist = Math.hypot(state.pos.x - prevX, state.pos.z - prevZ);
  state.horizontalSpeed = actualDist / safeDt;

  if (state.grounded && actualDist > 0.001) {
    const stride = state.sprinting ? 2.15 : state.crouched ? 1.45 : 1.85;
    state.stepAccumulator += actualDist;
    if (state.stepAccumulator >= stride) {
      state.stepAccumulator -= stride;
      state.justStepped = true;
    }
  }
}

function resolveHorizontalCollisions(state: CapsuleState, world: PhysicsWorld): void {
  const minY = state.pos.y + 0.14; // allow minor ramp lips
  const maxY = state.pos.y + state.height - 0.04;

  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const c of world.colliders) {
      if (!c.enabled) continue;
      if (maxY <= c.box.minY || minY >= c.box.maxY) continue;
      const push = resolveCircleAabbXZ(state.pos.x, state.pos.z, CAPSULE_RADIUS, c.box);
      if (push) {
        state.pos.x += push.pushX;
        state.pos.z += push.pushZ;
        moved = true;
      }
    }
    if (!moved) break;
  }
}

export function getEyePosition(state: CapsuleState): Vec3 {
  return {
    x: state.pos.x,
    y: state.pos.y + state.eyeHeight,
    z: state.pos.z,
  };
}
