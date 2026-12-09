/**
 * Le Directeur — Autonomous patrol/investigate/chase AI (pure TS, no Babylon dependency).
 * - Active in ranked/modified/daily runs; disabled in Visite libre.
 * - Responds to noise events attenuated by distance & intervening walls.
 * - Progressive line-of-sight detection (blocked by walls & crouching inside shelters).
 * - Physical cylinder collision against walls/doors/props/low roofs + tangential obstacle sliding.
 * - Anti-backtrack string-pulling, controlled repath cadence, closest-reachable fallback for locked rooms,
 *   and anti-stuck watchdog so the Director never deadlocks or moonwalks in place.
 * - In Cauchemar (Nightmare), interception predicts only from an actually observed movement
 *   direction with a 3-second delay — never cheats or reads hidden player coordinates.
 * - Final Bell at 8:00 (480 s) increases pressure/speed without revealing player position.
 * - Capture terminates the run without grade or PB.
 */

import { type Vec3, clamp, dist3, distXZ, normalizeXZ } from '../physics/math';
import { type PhysicsWorld } from '../physics/world';
import { type NavGraph } from '../physics/navgraph';
import { type NoiseEvent } from './gameState';

export type DirectorAiState = 'disabled' | 'patrol' | 'investigate' | 'chase' | 'search';
export type DifficultyMode = 'standard' | 'cauchemar';

export const DIRECTOR_RADIUS = 0.36;
export const DIRECTOR_HEIGHT = 2.05; // taller than 1.32m shelters & 1.30m crouch duct -> physically blocked!
const CATCH_RADIUS = 1.25;
const DIRECTOR_EYE_HEIGHT = 1.95;

export interface DirectorConfig {
  enabled: boolean;
  difficulty: DifficultyMode;
  hearingMultiplier: number;
  speedMultiplier: number;
  finalBellTimeSec: number;
}

export interface DirectorState {
  aiState: DirectorAiState;
  pos: Vec3;
  yaw: number;
  currentSpeed: number;
  detectionMeter: number; // 0..1
  playerVisible: boolean;
  finalBellActive: boolean;
  targetPos: Vec3 | null;
  pathPoints: Vec3[];
  pathIndex: number;
  patrolIndex: number;
  searchTimer: number;
  investigateTimer: number;
  scanPauseTimer: number;
  observedPosHistory: Array<{ time: number; pos: Vec3 }>;
  interceptTarget: Vec3 | null;
  interceptDelayTimer: number;
  stepAccumulator: number;
  justStepped: boolean;
  capturedPlayer: boolean;
  distanceToPlayer: number;
}

export class DirectorController {
  readonly state: DirectorState;
  readonly config: DirectorConfig;
  private patrolOrder: readonly string[];
  private readonly physics: PhysicsWorld;
  private readonly nav: NavGraph;
  private simTime = 0;
  private repathCooldown = 0;
  private stuckTimer = 0;
  private lastProgressPos: Vec3;

  constructor(
    spawnPos: Vec3,
    patrolOrder: readonly string[],
    physics: PhysicsWorld,
    nav: NavGraph,
    config: DirectorConfig,
  ) {
    this.patrolOrder = patrolOrder.length > 0 ? patrolOrder : ['B_center'];
    this.physics = physics;
    this.nav = nav;
    this.config = config;
    this.lastProgressPos = { ...spawnPos };
    this.state = {
      aiState: config.enabled ? 'patrol' : 'disabled',
      pos: { ...spawnPos },
      yaw: 0,
      currentSpeed: 0,
      detectionMeter: 0,
      playerVisible: false,
      finalBellActive: false,
      targetPos: null,
      pathPoints: [],
      pathIndex: 0,
      patrolIndex: 0,
      searchTimer: 0,
      investigateTimer: 0,
      scanPauseTimer: 0,
      observedPosHistory: [],
      interceptTarget: null,
      interceptDelayTimer: 0,
      stepAccumulator: 0,
      justStepped: false,
      capturedPlayer: false,
      distanceToPlayer: 999,
    };
  }

  reset(spawnPos: Vec3, patrolOrder: readonly string[], config: DirectorConfig): void {
    Object.assign(this.config, config);
    this.patrolOrder = patrolOrder.length > 0 ? patrolOrder : ['B_center'];
    this.simTime = 0;
    this.repathCooldown = 0;
    this.stuckTimer = 0;
    this.lastProgressPos = { ...spawnPos };

    this.state.aiState = config.enabled ? 'patrol' : 'disabled';
    this.state.pos = { ...spawnPos };
    this.state.yaw = 0;
    this.state.currentSpeed = 0;
    this.state.detectionMeter = 0;
    this.state.playerVisible = false;
    this.state.finalBellActive = false;
    this.state.targetPos = null;
    this.state.pathPoints = [];
    this.state.pathIndex = 0;
    this.state.patrolIndex = 0;
    this.state.searchTimer = 0;
    this.state.investigateTimer = 0;
    this.state.scanPauseTimer = 0;
    this.state.observedPosHistory = [];
    this.state.interceptTarget = null;
    this.state.interceptDelayTimer = 0;
    this.state.stepAccumulator = 0;
    this.state.justStepped = false;
    this.state.capturedPlayer = false;
    this.state.distanceToPlayer = 999;
  }

  /** Evaluates a published noise event attenuated by distance and intervening walls. */
  notifyNoise(ev: NoiseEvent, canPassDoor: (id: string) => boolean): boolean {
    if (!this.config.enabled || this.state.aiState === 'disabled') return false;
    const dist = dist3(this.state.pos, ev.pos);
    const walls = this.physics.countSoundObstacles(
      { x: this.state.pos.x, y: this.state.pos.y + DIRECTOR_EYE_HEIGHT, z: this.state.pos.z },
      { x: ev.pos.x, y: ev.pos.y + 1.0, z: ev.pos.z },
    );
    const wallAttenuation = Math.pow(0.72, walls);
    const effectiveRadius =
      ev.radius * ev.intensity * wallAttenuation * this.config.hearingMultiplier;

    if (dist <= effectiveRadius) {
      if (this.state.aiState !== 'chase') {
        const targetMoved =
          !this.state.targetPos || distXZ(this.state.targetPos, ev.pos) > 1.35;
        const wasPatrol = this.state.aiState === 'patrol';
        this.state.aiState = 'investigate';
        this.state.investigateTimer = 8.5;
        this.state.scanPauseTimer = 0;

        // Avoid re-running A* on every single rapid footstep if already heading to the same spot
        if (wasPatrol || targetMoved || this.reachedPathEnd() || this.repathCooldown <= 0) {
          this.setNavigationTarget(ev.pos, canPassDoor, true);
          this.repathCooldown = 0.32;
        }
      }
      return true;
    }
    return false;
  }

  step(
    dt: number,
    runElapsedSec: number,
    playerFeet: Vec3,
    playerEye: Vec3,
    playerCrouched: boolean,
    playerInShelter: boolean,
    playerSprinting: boolean,
    playerStepped: boolean,
    playerFlashlightOn: boolean,
    canPassDoor: (id: string) => boolean,
  ): void {
    this.state.justStepped = false;
    if (!this.config.enabled || this.state.aiState === 'disabled') {
      this.state.currentSpeed = 0;
      return;
    }

    const safeDt = clamp(dt, 0.001, 0.05);
    this.simTime += safeDt;
    this.repathCooldown = Math.max(0, this.repathCooldown - safeDt);
    this.state.finalBellActive = runElapsedSec >= this.config.finalBellTimeSec;

    const dirEye: Vec3 = {
      x: this.state.pos.x,
      y: this.state.pos.y + DIRECTOR_EYE_HEIGHT,
      z: this.state.pos.z,
    };

    const dist = dist3(this.state.pos, playerFeet);
    this.state.distanceToPlayer = dist;

    // 1. Footstep hearing (fair distance + wall check)
    if (playerStepped) {
      const stepRadius = playerSprinting ? 17 : playerCrouched ? 3.5 : 9.5;
      this.notifyNoise(
        {
          id: 0,
          source: 'player_step',
          pos: playerFeet,
          radius: stepRadius,
          intensity: 1,
          time: this.simTime,
        },
        canPassDoor,
      );
    }

    // 2. Fair Line-of-Sight check (blocked by walls AND by crouching inside any of the 7 shelters!)
    const maxVisionRange = playerFlashlightOn ? 24 : 16;
    const hiddenInShelter = playerInShelter && playerCrouched && dist > 2.2;
    let visible = false;

    if (!hiddenInShelter && dist <= maxVisionRange) {
      const toPlayer = normalizeXZ(
        playerFeet.x - this.state.pos.x,
        playerFeet.z - this.state.pos.z,
      );
      const fwdX = Math.sin(this.state.yaw);
      const fwdZ = Math.cos(this.state.yaw);
      const dot = toPlayer.x * fwdX + toPlayer.z * fwdZ;
      // 130-degree forward FOV, or immediate peripheral notice within 3.2m
      if (dot > 0.25 || dist < 3.2) {
        if (this.physics.hasLineOfSight(dirEye, playerEye)) {
          visible = true;
        }
      }
    }

    this.state.playerVisible = visible;

    // 3. Progressive detection meter
    if (visible) {
      const closeness = clamp(1 - dist / maxVisionRange, 0.15, 1);
      const diffBoost = this.config.difficulty === 'cauchemar' ? 1.35 : 1.0;
      const bellBoost = this.state.finalBellActive ? 1.25 : 1.0;
      const rate = (0.55 + closeness * 1.45) * diffBoost * bellBoost;
      this.state.detectionMeter = clamp(this.state.detectionMeter + rate * safeDt, 0, 1);

      this.state.observedPosHistory.push({ time: this.simTime, pos: { ...playerFeet } });
      if (this.state.observedPosHistory.length > 20) {
        this.state.observedPosHistory.shift();
      }

      if (this.state.detectionMeter >= 1.0 || this.state.aiState === 'chase') {
        const enteringChase = this.state.aiState !== 'chase';
        this.state.aiState = 'chase';
        this.state.scanPauseTimer = 0;
        this.state.searchTimer = this.config.difficulty === 'cauchemar' ? 9.0 : 6.5;
        this.state.interceptTarget = null;
        this.state.interceptDelayTimer = 3.0;

        // Direct corridor pursuit if unobstructed on same floor; otherwise throttled NavGraph update
        if (this.canWalkDirectly(this.state.pos, playerFeet, canPassDoor)) {
          this.state.targetPos = { ...playerFeet };
          this.state.pathPoints = [{ ...this.state.pos }, { ...playerFeet }];
          this.state.pathIndex = 1;
        } else if (
          enteringChase ||
          this.repathCooldown <= 0 ||
          this.reachedPathEnd() ||
          !this.state.targetPos ||
          distXZ(this.state.targetPos, playerFeet) > 1.2
        ) {
          this.setNavigationTarget(playerFeet, canPassDoor, true);
          this.repathCooldown = 0.28;
        }
      }
    } else {
      const decay = this.state.aiState === 'chase' ? 0.22 : 0.35;
      this.state.detectionMeter = clamp(this.state.detectionMeter - decay * safeDt, 0, 1);

      if (this.state.aiState === 'chase') {
        this.state.aiState = 'search';
        // Make sure he walks toward the last genuinely seen player position first
        this.setNavigationTarget(playerFeet, canPassDoor, true);

        // Nightmare interception: only uses actually observed movement direction, with 3s delay
        if (
          this.config.difficulty === 'cauchemar' &&
          this.state.observedPosHistory.length >= 2
        ) {
          const oldest = this.state.observedPosHistory[0];
          const newest =
            this.state.observedPosHistory[this.state.observedPosHistory.length - 1];
          const dtObs = Math.max(0.1, newest.time - oldest.time);
          const vx = (newest.pos.x - oldest.pos.x) / dtObs;
          const vz = (newest.pos.z - oldest.pos.z) / dtObs;
          const dir = normalizeXZ(vx, vz);
          if (dir.len > 0.4) {
            this.state.interceptTarget = {
              x: newest.pos.x + dir.x * 7.0,
              y: newest.pos.y,
              z: newest.pos.z + dir.z * 7.0,
            };
          }
        }
      }
    }

    // 4. State behavior & speed
    const bellSpeed = this.state.finalBellActive ? 1.18 : 1.0;
    const diffSpeed = this.config.difficulty === 'cauchemar' ? 1.1 : 1.0;
    let moveSpeed = 3.25;

    if (this.state.aiState === 'chase') {
      moveSpeed = 5.45 * bellSpeed * diffSpeed * this.config.speedMultiplier;
    } else if (this.state.aiState === 'investigate') {
      moveSpeed = 3.95 * bellSpeed * this.config.speedMultiplier;
      this.state.investigateTimer -= safeDt;
      if (this.reachedPathEnd()) {
        // Pause briefly at investigation spot to scan around naturally before resuming patrol
        if (this.state.scanPauseTimer <= 0) {
          this.state.scanPauseTimer = 1.4;
        }
        this.state.scanPauseTimer -= safeDt;
        this.state.yaw += Math.sin(this.simTime * 2.4) * 1.1 * safeDt;
        if (this.state.scanPauseTimer <= 0 || this.state.investigateTimer <= 0) {
          this.state.aiState = 'patrol';
          this.state.scanPauseTimer = 0;
          this.pickNextPatrolTarget(canPassDoor);
        }
      } else if (this.state.investigateTimer <= 0) {
        this.state.aiState = 'patrol';
        this.pickNextPatrolTarget(canPassDoor);
      }
    } else if (this.state.aiState === 'search') {
      moveSpeed = 4.15 * bellSpeed * this.config.speedMultiplier;
      this.state.searchTimer -= safeDt;
      if (this.state.interceptTarget && this.state.interceptDelayTimer > 0) {
        this.state.interceptDelayTimer -= safeDt;
        if (this.state.interceptDelayTimer <= 0) {
          this.setNavigationTarget(this.state.interceptTarget, canPassDoor, true);
          this.state.interceptTarget = null;
        }
      }
      if (this.reachedPathEnd()) {
        // Scan head/body while searching the last known area
        this.state.yaw += Math.sin(this.simTime * 2.8) * 1.5 * safeDt;
      }
      if (this.state.searchTimer <= 0) {
        this.state.aiState = 'patrol';
        this.state.observedPosHistory = [];
        this.pickNextPatrolTarget(canPassDoor);
      }
    } else {
      // Patrol
      moveSpeed = 3.25 * bellSpeed * this.config.speedMultiplier;
      if (this.reachedPathEnd()) {
        this.pickNextPatrolTarget(canPassDoor);
      }
    }

    // 5. Move along NavGraph waypoints with physical collision, corner sliding & anti-stuck watchdog
    this.advanceAlongPath(moveSpeed, safeDt, canPassDoor);

    // 6. Capture check (cannot capture if player is safely tucked inside a low shelter!)
    const newDist = dist3(this.state.pos, playerFeet);
    this.state.distanceToPlayer = newDist;
    if (
      !playerInShelter &&
      newDist <= CATCH_RADIUS &&
      Math.abs(this.state.pos.y - playerFeet.y) < 1.5
    ) {
      if (this.physics.hasLineOfSight(dirEye, playerEye)) {
        this.state.capturedPlayer = true;
      }
    }
  }

  private canWalkDirectly(from: Vec3, to: Vec3, canPassDoor: (id: string) => boolean): boolean {
    return this.physics.hasWalkableCorridor(
      from,
      to,
      DIRECTOR_RADIUS,
      DIRECTOR_HEIGHT,
      canPassDoor,
    );
  }

  private pickNextPatrolTarget(canPassDoor: (id: string) => boolean): void {
    const count = this.patrolOrder.length;
    for (let attempt = 0; attempt < count; attempt++) {
      const nextNodeId = this.patrolOrder[this.state.patrolIndex % count];
      this.state.patrolIndex = (this.state.patrolIndex + 1) % count;
      const node = this.nav.nodes.get(nextNodeId);
      if (!node) continue;
      if (distXZ(this.state.pos, node.pos) < 1.0 && Math.abs(this.state.pos.y - node.pos.y) < 1.0) {
        continue;
      }
      if (this.setNavigationTarget(node.pos, canPassDoor, false)) {
        return;
      }
    }
  }

  private setNavigationTarget(
    dest: Vec3,
    canPassDoor: (id: string) => boolean,
    allowPartial: boolean,
  ): boolean {
    const path = this.nav.findPath(this.state.pos, dest, {
      isDirector: true,
      allowCrouch: false,
      canPassDoor,
      canShortcut: (a, b) => this.canWalkDirectly(a, b, canPassDoor),
      allowPartialToClosest: allowPartial,
    });

    if (path.reachable && path.points.length >= 2) {
      this.state.targetPos = { ...dest };
      this.state.pathPoints = path.points;
      this.state.pathIndex = 1;
      // Consume any waypoint already inside reach threshold so we never stall for a frame
      while (
        this.state.pathIndex < this.state.pathPoints.length - 1 &&
        distXZ(this.state.pos, this.state.pathPoints[this.state.pathIndex]) < 0.42 &&
        Math.abs(this.state.pos.y - this.state.pathPoints[this.state.pathIndex].y) < 1.0
      ) {
        this.state.pathIndex++;
      }
      return true;
    }
    return false;
  }

  private reachedPathEnd(): boolean {
    return (
      this.state.pathPoints.length === 0 ||
      this.state.pathIndex >= this.state.pathPoints.length
    );
  }

  private advanceAlongPath(
    speed: number,
    dt: number,
    canPassDoor: (id: string) => boolean,
  ): void {
    // Advance past any already-reached waypoints in the same frame (zero dead-frames!)
    while (!this.reachedPathEnd()) {
      const candidate = this.state.pathPoints[this.state.pathIndex];
      if (
        distXZ(this.state.pos, candidate) < 0.42 &&
        Math.abs(this.state.pos.y - candidate.y) < 1.1
      ) {
        this.state.pathIndex++;
      } else {
        break;
      }
    }

    if (this.reachedPathEnd()) {
      this.state.currentSpeed = 0;
      this.stuckTimer = 0;
      this.lastProgressPos = { ...this.state.pos };
      return;
    }

    // Dynamic lookahead shortcut: if next+1 waypoint is directly walkable, skip intermediate corner smoothly!
    if (this.state.pathIndex + 1 < this.state.pathPoints.length) {
      const nextNext = this.state.pathPoints[this.state.pathIndex + 1];
      if (this.canWalkDirectly(this.state.pos, nextNext, canPassDoor)) {
        this.state.pathIndex++;
      }
    }

    const wp = this.state.pathPoints[this.state.pathIndex];
    const dXZ = distXZ(this.state.pos, wp);
    if (dXZ < 1e-4) {
      this.state.pathIndex++;
      this.state.currentSpeed = 0;
      return;
    }

    const prevX = this.state.pos.x;
    const prevZ = this.state.pos.z;

    const dir = normalizeXZ(wp.x - this.state.pos.x, wp.z - this.state.pos.z);
    const desiredStep = Math.min(dXZ, speed * dt);

    // Sub-step horizontal displacement + physical cylinder collision resolution
    const steps = Math.max(1, Math.ceil(desiredStep / 0.16));
    const sx = (dir.x * desiredStep) / steps;
    const sz = (dir.z * desiredStep) / steps;

    for (let s = 0; s < steps; s++) {
      this.state.pos.x += sx;
      this.state.pos.z += sz;
      this.physics.resolveHorizontalCylinder(
        this.state.pos,
        DIRECTOR_RADIUS,
        DIRECTOR_HEIGHT,
        canPassDoor,
      );
      const floor = this.physics.sampleFloorHeight(
        this.state.pos.x,
        this.state.pos.z,
        this.state.pos.y,
      );
      this.state.pos.y = floor.y;
    }

    let actualMoved = Math.hypot(this.state.pos.x - prevX, this.state.pos.z - prevZ);

    // Tangential corner steering if direct vector grazed a corner collider
    if (desiredStep > 0.01 && actualMoved < desiredStep * 0.35) {
      const baseAngle = Math.atan2(dir.x, dir.z);
      for (const offset of [0.65, -0.65, 1.25, -1.25]) {
        const testX = prevX + Math.sin(baseAngle + offset) * desiredStep;
        const testZ = prevZ + Math.cos(baseAngle + offset) * desiredStep;
        const candidate: Vec3 = { x: testX, y: this.state.pos.y, z: testZ };
        this.physics.resolveHorizontalCylinder(
          candidate,
          DIRECTOR_RADIUS,
          DIRECTOR_HEIGHT,
          canPassDoor,
        );
        const gain = Math.hypot(candidate.x - prevX, candidate.z - prevZ);
        if (gain > actualMoved * 1.4) {
          this.state.pos.x = candidate.x;
          this.state.pos.z = candidate.z;
          this.state.pos.y = this.physics.sampleFloorHeight(
            candidate.x,
            candidate.z,
            this.state.pos.y,
          ).y;
          actualMoved = gain;
          break;
        }
      }
    }

    this.state.currentSpeed = actualMoved / Math.max(1e-4, dt);

    // Smooth yaw toward actual movement vector (or waypoint direction)
    const moveDir =
      actualMoved > 0.002
        ? normalizeXZ(this.state.pos.x - prevX, this.state.pos.z - prevZ)
        : dir;
    const targetYaw = Math.atan2(moveDir.x, moveDir.z);
    let diff = targetYaw - this.state.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.state.yaw += diff * Math.min(1, dt * 9.5);

    // Footstep cadence driven strictly by actual distance walked
    this.state.stepAccumulator += actualMoved;
    if (this.state.stepAccumulator >= 1.6) {
      this.state.stepAccumulator -= 1.6;
      this.state.justStepped = true;
    }

    // Anti-stuck watchdog: if blocked for >0.85s, skip stuck waypoint or re-route cleanly!
    if (dist3(this.state.pos, this.lastProgressPos) > 0.28) {
      this.lastProgressPos = { ...this.state.pos };
      this.stuckTimer = 0;
    } else {
      this.stuckTimer += dt;
      if (this.stuckTimer > 0.85) {
        this.stuckTimer = 0;
        this.lastProgressPos = { ...this.state.pos };
        if (this.state.pathIndex < this.state.pathPoints.length - 1) {
          this.state.pathIndex++;
        } else {
          this.state.pathPoints = [];
          this.state.pathIndex = 0;
          if (this.state.aiState === 'patrol') {
            this.pickNextPatrolTarget(canPassDoor);
          } else if (this.state.targetPos) {
            this.setNavigationTarget(this.state.targetPos, canPassDoor, true);
          }
        }
      }
    }
  }
}
