/**
 * Player capsule physics controller (independent of Babylon.js).
 * - Standing height: 1.75 m (eye 1.60 m), Crouched height: 1.05 m (eye 0.90 m), radius: 0.36 m.
 * - Sprint stamina starts full, drains in ~5.5 s, recovers in ~4.5 s.
 * - Under a low ceiling, posture remains crouched even after releasing Ctrl.
 * - Smooth responsive ground acceleration/friction + landing/jump/exhaustion events for natural feel.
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

const GROUND_ACCEL = 58.0; // reaches walk/sprint speed smoothly in ~0.1s
const GROUND_FRICTION = 42.0; // crisp speedrun stop without ice-sliding
const AIR_ACCEL = 22.0;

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
  velX: number;
  velY: number;
  velZ: number;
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
  justJumped: boolean;
  justLanded: boolean;
  landingImpact: number;
  justExhausted: boolean;
  justCrouchToggled: boolean;
}

export function createCapsuleState(spawn: Vec3, yaw: number = 0): CapsuleState {
  return {
    pos: { x: spawn.x, y: spawn.y, z: spawn.z },
    velX: 0,
    velY: 0,
    velZ: 0,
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
    justJumped: false,
    justLanded: false,
    landingImpact: 0,
    justExhausted: false,
    justCrouchToggled: false,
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
  state.justJumped = false;
  state.justLanded = false;
  state.landingImpact = 0;
  state.justExhausted = false;
  state.justCrouchToggled = false;

  const wasCrouched = state.crouched;
  const wasGrounded = state.grounded;
  const preVelY = state.velY;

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

  if (state.crouched !== wasCrouched) {
    state.justCrouchToggled = true;
  }

  state.height = state.crouched ? CROUCH_HEIGHT : STAND_HEIGHT;
  const targetEye = state.crouched ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT;
  state.eyeHeight += (targetEye - state.eyeHeight) * Math.min(1, safeDt * 15);

  // 2. Desired horizontal movement vector in world space
  const sinY = Math.sin(state.yaw);
  const cosY = Math.cos(state.yaw);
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
      state.justExhausted = true;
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

  // 4. Smooth velocity acceleration & friction for natural, fluid locomotion
  const targetVelX = moveX * speed;
  const targetVelZ = moveZ * speed;
  const accelRate = state.grounded ? (moving ? GROUND_ACCEL : GROUND_FRICTION) : AIR_ACCEL;
  const dvX = targetVelX - state.velX;
  const dvZ = targetVelZ - state.velZ;
  const dvLen = Math.hypot(dvX, dvZ);
  const maxDv = accelRate * safeDt;
  if (dvLen <= maxDv || dvLen < 1e-5) {
    state.velX = targetVelX;
    state.velZ = targetVelZ;
  } else {
    state.velX += (dvX / dvLen) * maxDv;
    state.velZ += (dvZ / dvLen) * maxDv;
  }

  // Horizontal integration with sub-steps to prevent tunneling
  const dispX = state.velX * safeDt;
  const dispZ = state.velZ * safeDt;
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

  // Dampen velocity along wall normal if blocked against an obstacle
  const actualDx = state.pos.x - prevX;
  const actualDz = state.pos.z - prevZ;
  state.velX = actualDx / safeDt;
  state.velZ = actualDz / safeDt;

  // 5. Jump & vertical integration
  if (input.jump && state.grounded && !state.crouched) {
    state.velY = JUMP_VELOCITY;
    state.grounded = false;
    state.justJumped = true;
  }

  const floorAfter = world.sampleFloorHeight(state.pos.x, state.pos.z, state.pos.y);
  state.surface = floorAfter.surface;

  if (!state.grounded || state.velY > 0 || state.pos.y > floorAfter.y + 0.04) {
    state.velY -= GRAVITY * safeDt;
    const nextY = state.pos.y + state.velY * safeDt;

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
      if (!wasGrounded && preVelY < -1.5) {
        state.justLanded = true;
        state.landingImpact = clamp(-preVelY / 8.0, 0.15, 1.0);
      }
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

  const actualDist = Math.hypot(actualDx, actualDz);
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
  const minY = state.pos.y + 0.14;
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
