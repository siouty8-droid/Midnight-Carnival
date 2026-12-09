/**
 * Le Directeur — Autonomous patrol/investigate/chase AI (pure TS, no Babylon dependency).
 * - Active in ranked/modified/daily runs; disabled in Visite libre.
 * - Responds to noise events attenuated by distance & intervening walls.
 * - Progressive line-of-sight detection (blocked by walls & crouching inside shelters).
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

export interface DirectorConfig {
  enabled: boolean;
  difficulty: DifficultyMode;
  hearingMultiplier: number; // modifier support
  speedMultiplier: number;
  finalBellTimeSec: number; // default 480 (8:00)
}

export interface DirectorState {
  aiState: DirectorAiState;
  pos: Vec3;
  yaw: number;
  detectionMeter: number; // 0..1
  playerVisible: boolean;
  finalBellActive: boolean;
  targetPos: Vec3 | null;
  pathPoints: Vec3[];
  pathIndex: number;
  patrolIndex: number;
  searchTimer: number;
  investigateTimer: number;
  observedPosHistory: Array<{ time: number; pos: Vec3 }>;
  interceptTarget: Vec3 | null;
  interceptDelayTimer: number;
  stepAccumulator: number;
  justStepped: boolean;
  capturedPlayer: boolean;
  distanceToPlayer: number;
}

const CATCH_RADIUS = 1.25;
const DIRECTOR_EYE_HEIGHT = 1.95;

export class DirectorController {
  readonly state: DirectorState;
  readonly config: DirectorConfig;
  private readonly patrolOrder: readonly string[];
  private readonly physics: PhysicsWorld;
  private readonly nav: NavGraph;
  private simTime = 0;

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
    this.state = {
      aiState: config.enabled ? 'patrol' : 'disabled',
      pos: { ...spawnPos },
      yaw: 0,
      detectionMeter: 0,
      playerVisible: false,
      finalBellActive: false,
      targetPos: null,
      pathPoints: [],
      pathIndex: 0,
      patrolIndex: 0,
      searchTimer: 0,
      investigateTimer: 0,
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
    (this as unknown as { patrolOrder: readonly string[] }).patrolOrder =
      patrolOrder.length > 0 ? patrolOrder : ['B_center'];
    this.simTime = 0;
    this.state.aiState = config.enabled ? 'patrol' : 'disabled';
    this.state.pos = { ...spawnPos };
    this.state.yaw = 0;
    this.state.detectionMeter = 0;
    this.state.playerVisible = false;
    this.state.finalBellActive = false;
    this.state.targetPos = null;
    this.state.pathPoints = [];
    this.state.pathIndex = 0;
    this.state.patrolIndex = 0;
    this.state.searchTimer = 0;
    this.state.investigateTimer = 0;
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
    const effectiveRadius = ev.radius * ev.intensity * wallAttenuation * this.config.hearingMultiplier;

    if (dist <= effectiveRadius) {
      // Do not interrupt an active visible chase, otherwise investigate noise origin!
      if (this.state.aiState !== 'chase') {
        this.state.aiState = 'investigate';
        this.state.investigateTimer = 8.0;
        this.setNavigationTarget(ev.pos, canPassDoor);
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
    if (!this.config.enabled || this.state.aiState === 'disabled') return;

    const safeDt = clamp(dt, 0.001, 0.05);
    this.simTime += safeDt;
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
      const toPlayer = normalizeXZ(playerFeet.x - this.state.pos.x, playerFeet.z - this.state.pos.z);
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

      // Record genuinely observed positions for Nightmare delayed interception
      this.state.observedPosHistory.push({ time: this.simTime, pos: { ...playerFeet } });
      if (this.state.observedPosHistory.length > 20) {
        this.state.observedPosHistory.shift();
      }

      if (this.state.detectionMeter >= 1.0 || this.state.aiState === 'chase') {
        this.state.aiState = 'chase';
        this.state.searchTimer = this.config.difficulty === 'cauchemar' ? 9.0 : 6.5;
        this.state.interceptTarget = null;
        this.state.interceptDelayTimer = 3.0; // 3-second delay if LOS breaks in Cauchemar
        this.setNavigationTarget(playerFeet, canPassDoor);
      }
    } else {
      const decay = this.state.aiState === 'chase' ? 0.22 : 0.35;
      this.state.detectionMeter = clamp(this.state.detectionMeter - decay * safeDt, 0, 1);

      if (this.state.aiState === 'chase') {
        this.state.aiState = 'search';
        // Nightmare interception: only uses actually observed movement direction, with 3s delay
        if (this.config.difficulty === 'cauchemar' && this.state.observedPosHistory.length >= 2) {
          const oldest = this.state.observedPosHistory[0];
          const newest = this.state.observedPosHistory[this.state.observedPosHistory.length - 1];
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
      if (this.state.investigateTimer <= 0 || this.reachedPathEnd()) {
        this.state.aiState = 'patrol';
      }
    } else if (this.state.aiState === 'search') {
      moveSpeed = 4.15 * bellSpeed * this.config.speedMultiplier;
      this.state.searchTimer -= safeDt;
      if (this.state.interceptTarget && this.state.interceptDelayTimer > 0) {
        this.state.interceptDelayTimer -= safeDt;
        if (this.state.interceptDelayTimer <= 0) {
          this.setNavigationTarget(this.state.interceptTarget, canPassDoor);
          this.state.interceptTarget = null;
        }
      }
      if (this.state.searchTimer <= 0) {
        this.state.aiState = 'patrol';
        this.state.observedPosHistory = [];
      }
    } else {
      // Patrol
      moveSpeed = 3.25 * bellSpeed * this.config.speedMultiplier;
      if (this.reachedPathEnd()) {
        const nextNodeId = this.patrolOrder[this.state.patrolIndex % this.patrolOrder.length];
        this.state.patrolIndex = (this.state.patrolIndex + 1) % this.patrolOrder.length;
        const node = this.nav.nodes.get(nextNodeId);
        if (node) {
          this.setNavigationTarget(node.pos, canPassDoor);
        }
      }
    }

    // 5. Move along NavGraph waypoints (respecting floor/ramp heights & door permissions)
    this.advanceAlongPath(moveSpeed, safeDt);

    // 6. Capture check (cannot capture if player is safely tucked inside a low shelter!)
    if (!playerInShelter && dist <= CATCH_RADIUS && Math.abs(this.state.pos.y - playerFeet.y) < 1.5) {
      if (this.physics.hasLineOfSight(dirEye, playerEye)) {
        this.state.capturedPlayer = true;
      }
    }
  }

  private setNavigationTarget(dest: Vec3, canPassDoor: (id: string) => boolean): void {
    const path = this.nav.findPath(this.state.pos, dest, {
      isDirector: true,
      allowCrouch: false,
      canPassDoor,
    });
    if (path.reachable && path.points.length > 0) {
      this.state.targetPos = { ...dest };
      this.state.pathPoints = path.points;
      this.state.pathIndex = path.points.length > 1 ? 1 : 0;
    }
  }

  private reachedPathEnd(): boolean {
    return this.state.pathPoints.length === 0 || this.state.pathIndex >= this.state.pathPoints.length;
  }

  private advanceAlongPath(speed: number, dt: number): void {
    if (this.reachedPathEnd()) return;
    const wp = this.state.pathPoints[this.state.pathIndex];
    const dXZ = distXZ(this.state.pos, wp);
    if (dXZ < 0.45) {
      this.state.pathIndex++;
      return;
    }

    const dir = normalizeXZ(wp.x - this.state.pos.x, wp.z - this.state.pos.z);
    const stepDist = Math.min(dXZ, speed * dt);
    this.state.pos.x += dir.x * stepDist;
    this.state.pos.z += dir.z * stepDist;

    const floor = this.physics.sampleFloorHeight(this.state.pos.x, this.state.pos.z, this.state.pos.y);
    this.state.pos.y = floor.y;

    // Smooth yaw toward movement direction
    const targetYaw = Math.atan2(dir.x, dir.z);
    let diff = targetYaw - this.state.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.state.yaw += diff * Math.min(1, dt * 8);

    this.state.stepAccumulator += stepDist;
    if (this.state.stepAccumulator >= 1.6) {
      this.state.stepAccumulator -= 1.6;
      this.state.justStepped = true;
    }
  }
}
