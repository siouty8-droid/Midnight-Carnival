/**
 * Pure TypeScript collision & floor/ramp world (independent of Babylon.js).
 * Built from the exact same dimensions as the 3D scene meshes.
 */

import {
  type Aabb,
  type Vec3,
  clamp,
  intersectSegmentAabb,
  pointInAabb,
  resolveCircleAabbXZ,
} from './math';

export type ColliderTag = 'wall' | 'prop' | 'shelter_roof' | 'door' | 'floor';

export interface ColliderVolume {
  readonly id: string;
  readonly box: Aabb;
  readonly tag: ColliderTag;
  readonly doorId?: string;
  readonly blocksVision: boolean;
  readonly blocksSound: boolean;
  enabled: boolean;
}

export interface RampSurface {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly axis: 'x' | 'z';
  /** Height at the min coordinate along `axis`. */
  readonly yAtMin: number;
  /** Height at the max coordinate along `axis`. */
  readonly yAtMax: number;
}

export interface FloorPlatform {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly y: number;
  readonly surface: 'asphalt' | 'wood' | 'metal' | 'concrete' | 'water';
}

export interface ShelterZone {
  readonly id: string;
  readonly sector: string;
  readonly box: Aabb;
}

export class PhysicsWorld {
  readonly colliders: ColliderVolume[] = [];
  readonly ramps: RampSurface[] = [];
  readonly floors: FloorPlatform[] = [];
  readonly shelters: ShelterZone[] = [];
  private readonly doorColliders = new Map<string, ColliderVolume[]>();

  addCollider(vol: ColliderVolume): void {
    this.colliders.push(vol);
    if (vol.doorId) {
      const list = this.doorColliders.get(vol.doorId) ?? [];
      list.push(vol);
      this.doorColliders.set(vol.doorId, list);
    }
  }

  addRamp(ramp: RampSurface): void {
    this.ramps.push(ramp);
  }

  addFloor(floor: FloorPlatform): void {
    this.floors.push(floor);
  }

  addShelter(shelter: ShelterZone): void {
    this.shelters.push(shelter);
  }

  /** Opens or closes a physical door collider (toggles both movement & LOS). */
  setDoorOpen(doorId: string, open: boolean): void {
    const list = this.doorColliders.get(doorId);
    if (!list) return;
    for (const c of list) {
      c.enabled = !open;
    }
  }

  isDoorOpen(doorId: string): boolean {
    const list = this.doorColliders.get(doorId);
    if (!list || list.length === 0) return true;
    return !list[0].enabled;
  }

  /**
   * Computes the walkable floor height under (x, z) near `currentY`.
   * Handles multi-level platforms and smooth ramp interpolation.
   */
  sampleFloorHeight(
    x: number,
    z: number,
    currentY: number,
  ): { y: number; surface: FloorPlatform['surface'] } {
    const maxStepUp = 0.9;
    let rampCandidate: { y: number; diff: number } | null = null;

    for (const r of this.ramps) {
      if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
        const t =
          r.axis === 'x'
            ? clamp((x - r.minX) / Math.max(1e-4, r.maxX - r.minX), 0, 1)
            : clamp((z - r.minZ) / Math.max(1e-4, r.maxZ - r.minZ), 0, 1);
        const ry = r.yAtMin + (r.yAtMax - r.yAtMin) * t;
        if (ry <= currentY + maxStepUp && ry >= currentY - 1.4) {
          const diff = Math.abs(currentY - ry);
          if (!rampCandidate || diff < rampCandidate.diff) {
            rampCandidate = { y: ry, diff };
          }
        }
      }
    }

    let floorCandidate: { y: number; surface: FloorPlatform['surface'] } | null = null;
    for (const f of this.floors) {
      if (x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ) {
        if (f.y <= currentY + maxStepUp) {
          if (!floorCandidate || f.y > floorCandidate.y) {
            floorCandidate = { y: f.y, surface: f.surface };
          }
        }
      }
    }

    if (rampCandidate) {
      if (floorCandidate && floorCandidate.y >= rampCandidate.y - 0.02) {
        return floorCandidate;
      }
      return { y: rampCandidate.y, surface: 'metal' };
    }

    if (floorCandidate) {
      return floorCandidate;
    }

    return { y: 0, surface: 'asphalt' };
  }

  /**
   * Resolves horizontal circle-vs-AABB collisions for any moving character
   * (player capsule or Director automaton) at (pos.x, pos.y, pos.z).
   */
  resolveHorizontalCylinder(
    pos: Vec3,
    radius: number,
    height: number,
    canPassDoor?: (doorId: string) => boolean,
  ): boolean {
    const minY = pos.y + 0.14;
    const maxY = pos.y + height - 0.04;
    let anyPush = false;

    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const c of this.colliders) {
        if (!c.enabled) continue;
        if (c.doorId && canPassDoor && canPassDoor(c.doorId)) continue;
        if (maxY <= c.box.minY || minY >= c.box.maxY) continue;
        const push = resolveCircleAabbXZ(pos.x, pos.z, radius, c.box);
        if (push) {
          pos.x += push.pushX;
          pos.z += push.pushZ;
          moved = true;
          anyPush = true;
        }
      }
      if (!moved) break;
    }
    return anyPush;
  }

  /**
   * Checks whether a thick corridor of `radius` and `height` between `from` and `to`
   * on compatible elevation is completely clear of enabled colliders.
   */
  hasWalkableCorridor(
    from: Vec3,
    to: Vec3,
    radius: number,
    height: number,
    canPassDoor?: (doorId: string) => boolean,
  ): boolean {
    // Do not shortcut across large elevation jumps unless connected by a continuous floor/ramp
    if (Math.abs(from.y - to.y) > 0.9) return false;

    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-4) return true;

    const nx = (-dz / dist) * radius * 0.92;
    const nz = (dx / dist) * radius * 0.92;
    const yMidLow = Math.min(from.y, to.y) + 0.35;
    const yMidHigh = Math.max(from.y, to.y) + height - 0.1;

    for (const off of [-1, 0, 1]) {
      for (const testY of [yMidLow, yMidHigh]) {
        const p1: Vec3 = { x: from.x + nx * off, y: testY, z: from.z + nz * off };
        const p2: Vec3 = { x: to.x + nx * off, y: testY, z: to.z + nz * off };
        for (const c of this.colliders) {
          if (!c.enabled) continue;
          if (c.doorId && canPassDoor && canPassDoor(c.doorId)) continue;
          const hit = intersectSegmentAabb(p1, p2, c.box);
          if (hit !== null && hit > 0.001 && hit < 0.999) {
            return false;
          }
        }
      }
    }
    return true;
  }

  /**
   * Checks whether there is vertical ceiling clearance for a capsule of height `targetHeight`
   * standing at (x, feetY, z) with radius `radius`.
   */
  hasHeadClearance(
    x: number,
    feetY: number,
    z: number,
    radius: number,
    targetHeight: number,
  ): boolean {
    const checkBox: Aabb = {
      minX: x - radius * 0.85,
      maxX: x + radius * 0.85,
      minY: feetY + 0.25,
      maxY: feetY + targetHeight,
      minZ: z - radius * 0.85,
      maxZ: z + radius * 0.85,
    };
    for (const c of this.colliders) {
      if (!c.enabled) continue;
      if (
        checkBox.minX < c.box.maxX &&
        checkBox.maxX > c.box.minX &&
        checkBox.minY < c.box.maxY &&
        checkBox.maxY > c.box.minY &&
        checkBox.minZ < c.box.maxZ &&
        checkBox.maxZ > c.box.minZ
      ) {
        return false;
      }
    }
    return true;
  }

  /** Returns the shelter ID if the point lies inside one of the 7 physical crouch shelters. */
  getShelterAt(pos: Vec3): string | null {
    for (const s of this.shelters) {
      if (pointInAabb(pos, s.box)) return s.id;
    }
    return null;
  }

  /** True if line-of-sight between `from` and `to` is unobstructed by enabled vision-blocking geometry. */
  hasLineOfSight(from: Vec3, to: Vec3): boolean {
    for (const c of this.colliders) {
      if (!c.enabled || !c.blocksVision) continue;
      const hit = intersectSegmentAabb(from, to, c.box);
      if (hit !== null && hit > 0.001 && hit < 0.999) {
        return false;
      }
    }
    return true;
  }

  /**
   * True if an interaction ray between `eyePos` and `targetPos` is NOT blocked by a solid wall
   * or closed door (ignores `prop` station pedestals and target door itself).
   */
  hasInteractionLineOfSight(eyePos: Vec3, targetPos: Vec3, targetDoorId?: string): boolean {
    for (const c of this.colliders) {
      if (!c.enabled) continue;
      if (c.tag !== 'wall' && c.tag !== 'door') continue;
      if (targetDoorId && c.doorId === targetDoorId) continue;
      const hit = intersectSegmentAabb(eyePos, targetPos, c.box);
      if (hit !== null && hit > 0.01 && hit < 0.96) {
        return false;
      }
    }
    return true;
  }

  /** Counts how many enabled sound-blocking walls lie between `from` and `to`. */
  countSoundObstacles(from: Vec3, to: Vec3): number {
    let count = 0;
    for (const c of this.colliders) {
      if (!c.enabled || !c.blocksSound) continue;
      const hit = intersectSegmentAabb(from, to, c.box);
      if (hit !== null && hit > 0.001 && hit < 0.999) {
        count++;
      }
    }
    return count;
  }
}
