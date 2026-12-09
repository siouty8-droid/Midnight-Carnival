/**
 * Pure TypeScript 3D math primitives (zero Babylon.js dependency).
 * Used by physics, navgraph, Director AI, autopilot, and Node tests.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Aabb {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export function vec3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function cloneVec3(v: Vec3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scaleVec3(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function dist3(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.hypot(dx, dy, dz);
}

export function distXZ(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function normalizeXZ(dx: number, dz: number): { x: number; z: number; len: number } {
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return { x: 0, z: 0, len: 0 };
  return { x: dx / len, z: dz / len, len };
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function aabbFromCenterSize(
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
): Aabb {
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  return {
    minX: cx - hx,
    minY: cy - hy,
    minZ: cz - hz,
    maxX: cx + hx,
    maxY: cy + hy,
    maxZ: cz + hz,
  };
}

export function pointInAabb(p: Vec3, box: Aabb): boolean {
  return (
    p.x >= box.minX &&
    p.x <= box.maxX &&
    p.y >= box.minY &&
    p.y <= box.maxY &&
    p.z >= box.minZ &&
    p.z <= box.maxZ
  );
}

/**
 * Segment-AABB intersection (slab method).
 * Returns t in [0, 1] of earliest hit, or null if no hit.
 */
export function intersectSegmentAabb(a: Vec3, b: Vec3, box: Aabb): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;

  let tMin = 0;
  let tMax = 1;

  const axes: readonly [number, number, number, number][] = [
    [a.x, dx, box.minX, box.maxX],
    [a.y, dy, box.minY, box.maxY],
    [a.z, dz, box.minZ, box.maxZ],
  ];

  for (const [origin, dir, minB, maxB] of axes) {
    if (Math.abs(dir) < 1e-8) {
      if (origin < minB || origin > maxB) return null;
    } else {
      const inv = 1 / dir;
      let t1 = (minB - origin) * inv;
      let t2 = (maxB - origin) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
  }

  return tMin;
}

/**
 * Shortest distance from a 2D point (px, pz) to an XZ AABB,
 * plus the push-out normal if overlapping a circle of radius `r`.
 */
export function resolveCircleAabbXZ(
  px: number,
  pz: number,
  radius: number,
  box: Aabb,
): { pushX: number; pushZ: number } | null {
  const closestX = clamp(px, box.minX, box.maxX);
  const closestZ = clamp(pz, box.minZ, box.maxZ);
  const dx = px - closestX;
  const dz = pz - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) return null;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const overlap = radius - dist;
    return {
      pushX: (dx / dist) * overlap,
      pushZ: (dz / dist) * overlap,
    };
  }

  // Center is inside box: push out along shallowest axis.
  const left = px - box.minX;
  const right = box.maxX - px;
  const back = pz - box.minZ;
  const front = box.maxZ - pz;
  const minPen = Math.min(left, right, back, front);
  if (minPen === left) return { pushX: -(left + radius), pushZ: 0 };
  if (minPen === right) return { pushX: right + radius, pushZ: 0 };
  if (minPen === back) return { pushX: 0, pushZ: -(back + radius) };
  return { pushX: 0, pushZ: front + radius };
}
