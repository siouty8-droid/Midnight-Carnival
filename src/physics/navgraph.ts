/**
 * Walkable navigation graph & A* pathfinder shared by:
 * - QA diagnostic `pathTo(sectorId)` (read-only)
 * - Director AI patrol/investigate/chase (with wall-aware snapping, string-pulling, and closest-reachable fallback)
 * - Autopilot real-capsule path execution
 * - Seed temporal planner
 */

import { type Vec3, dist3, distXZ } from './math';
import { type SectorId } from '../core/query';

export interface NavNode {
  readonly id: string;
  readonly sector: SectorId;
  readonly pos: Vec3;
  readonly crouchOnly?: boolean;
}

export interface NavEdge {
  readonly from: string;
  readonly to: string;
  readonly doorId?: string;
  readonly crouchOnly?: boolean;
  readonly directorAllowed?: boolean;
}

export interface PathResult {
  readonly reachable: boolean;
  readonly partial?: boolean;
  readonly points: Vec3[];
  readonly nodeIds: string[];
  readonly length: number;
}

export interface PathQueryOptions {
  readonly canPassDoor?: (doorId: string) => boolean;
  readonly allowCrouch?: boolean;
  readonly isDirector?: boolean;
  /** Optional physical corridor check to avoid snapping across walls and to smooth/shortcut waypoints. */
  readonly canShortcut?: (from: Vec3, to: Vec3) => boolean;
  /** If true, returns a path to the closest reachable node when the exact goal lies behind a closed door or crouch duct. */
  readonly allowPartialToClosest?: boolean;
}

export class NavGraph {
  readonly nodes = new Map<string, NavNode>();
  private readonly adjacency = new Map<
    string,
    Array<{ to: string; cost: number; edge: NavEdge }>
  >();

  addNode(node: NavNode): void {
    this.nodes.set(node.id, node);
    if (!this.adjacency.has(node.id)) {
      this.adjacency.set(node.id, []);
    }
  }

  addEdge(edge: NavEdge, bidirectional = true): void {
    const a = this.nodes.get(edge.from);
    const b = this.nodes.get(edge.to);
    if (!a || !b) {
      throw new Error(`NavGraph.addEdge: missing node ${edge.from} -> ${edge.to}`);
    }
    const cost = dist3(a.pos, b.pos);
    this.adjacency.get(edge.from)!.push({ to: edge.to, cost, edge });
    if (bidirectional) {
      const rev: NavEdge = { ...edge, from: edge.to, to: edge.from };
      this.adjacency.get(edge.to)!.push({ to: edge.from, cost, edge: rev });
    }
  }

  getEdges(): NavEdge[] {
    const out: NavEdge[] = [];
    for (const list of this.adjacency.values()) {
      for (const item of list) {
        out.push(item.edge);
      }
    }
    return out;
  }

  findNearestNode(pos: Vec3, opts: PathQueryOptions = {}): NavNode | null {
    let best: NavNode | null = null;
    let bestScore = Infinity;

    for (const n of this.nodes.values()) {
      if (opts.isDirector && n.crouchOnly) continue;
      if (opts.allowCrouch === false && n.crouchOnly) continue;

      const d = dist3(pos, n.pos);
      const elevationPenalty = Math.abs(pos.y - n.pos.y) * 2.8;
      // Strongly penalize snapping across a solid wall or closed door when corridor test is supplied!
      const wallPenalty =
        opts.canShortcut && d > 0.35 && !opts.canShortcut(pos, n.pos) ? 18.0 : 0;
      const score = d + elevationPenalty + wallPenalty;

      if (score < bestScore) {
        bestScore = score;
        best = n;
      }
    }
    return best;
  }

  getSectorCenterNode(sector: SectorId): NavNode | null {
    const direct = this.nodes.get(`${sector}_center`);
    if (direct) return direct;
    for (const n of this.nodes.values()) {
      if (n.sector === sector) return n;
    }
    return null;
  }

  findPath(fromPos: Vec3, toPos: Vec3, opts: PathQueryOptions = {}): PathResult {
    // Fast direct corridor check: if we have a clean walkable corridor right to `toPos`, go straight there!
    if (opts.canShortcut && opts.canShortcut(fromPos, toPos)) {
      const len = Math.round(dist3(fromPos, toPos) * 100) / 100;
      return {
        reachable: true,
        partial: false,
        points: [{ ...fromPos }, { ...toPos }],
        nodeIds: [],
        length: len,
      };
    }

    const startNode = this.findNearestNode(fromPos, opts);
    // Goal snapping uses unweighted distance when partial fallback is allowed (e.g. noise behind locked door)
    const goalSnapOpts = opts.allowPartialToClosest
      ? { ...opts, canShortcut: undefined }
      : opts;
    const goalNode = this.findNearestNode(toPos, goalSnapOpts);

    if (!startNode || !goalNode) {
      return { reachable: false, points: [], nodeIds: [], length: 0 };
    }

    let nodeResult = this.findNodePath(startNode.id, goalNode.id, opts);
    let partial = false;

    if (!nodeResult.reachable && opts.allowPartialToClosest) {
      const fallback = this.findClosestReachableNodePath(startNode.id, toPos, opts);
      if (fallback.reachable) {
        nodeResult = fallback;
        partial = true;
      }
    }

    if (!nodeResult.reachable) {
      return { reachable: false, points: [], nodeIds: [], length: 0 };
    }

    const rawPoints: Vec3[] = [
      { ...fromPos },
      ...nodeResult.nodeIds.map((id) => ({ ...this.nodes.get(id)!.pos })),
    ];

    // Only append raw `toPos` if the full goal was reached AND final leg isn't blocked by a wall
    if (!partial) {
      const lastNodePos = rawPoints[rawPoints.length - 1];
      if (!opts.canShortcut || opts.canShortcut(lastNodePos, toPos)) {
        rawPoints.push({ ...toPos });
      }
    }

    // Prune near-duplicate points
    const cleaned: Vec3[] = [rawPoints[0]];
    for (let i = 1; i < rawPoints.length; i++) {
      if (dist3(cleaned[cleaned.length - 1], rawPoints[i]) > 0.3 || i === rawPoints.length - 1) {
        cleaned.push(rawPoints[i]);
      }
    }

    // String-pulling / anti-backtracking:
    // If `cleaned[2]` is directly walkable from `cleaned[0]`, drop `cleaned[1]` so agents NEVER turn 180° backward to `startNode`!
    if (cleaned.length >= 3) {
      if (opts.canShortcut) {
        while (cleaned.length >= 3 && opts.canShortcut(cleaned[0], cleaned[2])) {
          cleaned.splice(1, 1);
        }
      } else {
        // Pure geometry anti-backtrack when `fromPos` already lies between `cleaned[1]` and `cleaned[2]`
        const ax = cleaned[1].x - cleaned[0].x;
        const az = cleaned[1].z - cleaned[0].z;
        const bx = cleaned[2].x - cleaned[0].x;
        const bz = cleaned[2].z - cleaned[0].z;
        if (
          Math.abs(cleaned[0].y - cleaned[2].y) < 0.5 &&
          ax * bx + az * bz < -0.15 &&
          distXZ(cleaned[0], cleaned[1]) < distXZ(cleaned[1], cleaned[2])
        ) {
          cleaned.splice(1, 1);
        }
      }
    }

    let totalLen = 0;
    for (let i = 1; i < cleaned.length; i++) {
      totalLen += dist3(cleaned[i - 1], cleaned[i]);
    }

    return {
      reachable: true,
      partial,
      points: cleaned,
      nodeIds: nodeResult.nodeIds,
      length: Math.round(totalLen * 100) / 100,
    };
  }

  findNodePath(
    startId: string,
    goalId: string,
    opts: PathQueryOptions = {},
  ): { reachable: boolean; nodeIds: string[]; cost: number } {
    const start = this.nodes.get(startId);
    const goal = this.nodes.get(goalId);
    if (!start || !goal) return { reachable: false, nodeIds: [], cost: Infinity };
    if (startId === goalId) return { reachable: true, nodeIds: [startId], cost: 0 };

    const open = new Set<string>([startId]);
    const cameFrom = new Map<string, string>();
    const gScore = new Map<string, number>([[startId, 0]]);
    const fScore = new Map<string, number>([[startId, dist3(start.pos, goal.pos)]]);

    while (open.size > 0) {
      let current = '';
      let lowestF = Infinity;
      for (const id of open) {
        const f = fScore.get(id) ?? Infinity;
        if (f < lowestF) {
          lowestF = f;
          current = id;
        }
      }

      if (current === goalId) {
        return {
          reachable: true,
          nodeIds: this.reconstructPath(cameFrom, current),
          cost: gScore.get(goalId) ?? 0,
        };
      }

      open.delete(current);
      const neighbors = this.adjacency.get(current) ?? [];
      for (const { to, cost, edge } of neighbors) {
        if (!this.canTraverseEdge(to, edge, opts)) continue;
        const targetNode = this.nodes.get(to)!;

        const tentativeG = (gScore.get(current) ?? Infinity) + cost;
        if (tentativeG < (gScore.get(to) ?? Infinity)) {
          cameFrom.set(to, current);
          gScore.set(to, tentativeG);
          fScore.set(to, tentativeG + dist3(targetNode.pos, goal.pos));
          open.add(to);
        }
      }
    }

    return { reachable: false, nodeIds: [], cost: Infinity };
  }

  /**
   * Flood-fills all reachable nodes from `startId` and returns the path to the node
   * physically closest to `targetPos` (e.g. right outside a locked door!).
   */
  findClosestReachableNodePath(
    startId: string,
    targetPos: Vec3,
    opts: PathQueryOptions = {},
  ): { reachable: boolean; nodeIds: string[]; cost: number } {
    const start = this.nodes.get(startId);
    if (!start) return { reachable: false, nodeIds: [], cost: Infinity };

    const open = new Set<string>([startId]);
    const visited = new Set<string>();
    const cameFrom = new Map<string, string>();
    const gScore = new Map<string, number>([[startId, 0]]);

    let bestId = startId;
    let bestTargetDist = dist3(start.pos, targetPos) + Math.abs(start.pos.y - targetPos.y) * 2.0;

    while (open.size > 0) {
      let current = '';
      let lowestG = Infinity;
      for (const id of open) {
        const g = gScore.get(id) ?? Infinity;
        if (g < lowestG) {
          lowestG = g;
          current = id;
        }
      }

      open.delete(current);
      visited.add(current);

      const curNode = this.nodes.get(current)!;
      const dToTarget = dist3(curNode.pos, targetPos) + Math.abs(curNode.pos.y - targetPos.y) * 2.0;
      if (dToTarget < bestTargetDist) {
        bestTargetDist = dToTarget;
        bestId = current;
      }

      const neighbors = this.adjacency.get(current) ?? [];
      for (const { to, cost, edge } of neighbors) {
        if (visited.has(to)) continue;
        if (!this.canTraverseEdge(to, edge, opts)) continue;

        const tentativeG = (gScore.get(current) ?? Infinity) + cost;
        if (tentativeG < (gScore.get(to) ?? Infinity)) {
          cameFrom.set(to, current);
          gScore.set(to, tentativeG);
          open.add(to);
        }
      }
    }

    return {
      reachable: true,
      nodeIds: this.reconstructPath(cameFrom, bestId),
      cost: gScore.get(bestId) ?? 0,
    };
  }

  private canTraverseEdge(to: string, edge: NavEdge, opts: PathQueryOptions): boolean {
    const targetNode = this.nodes.get(to);
    if (!targetNode) return false;
    if (opts.isDirector) {
      if (edge.directorAllowed === false || edge.crouchOnly || targetNode.crouchOnly) return false;
    }
    if (opts.allowCrouch === false && (edge.crouchOnly || targetNode.crouchOnly)) return false;
    if (edge.doorId && opts.canPassDoor && !opts.canPassDoor(edge.doorId)) return false;
    return true;
  }

  private reconstructPath(cameFrom: Map<string, string>, endId: string): string[] {
    const path: string[] = [endId];
    let cur = endId;
    while (cameFrom.has(cur)) {
      cur = cameFrom.get(cur)!;
      path.push(cur);
    }
    path.reverse();
    return path;
  }
}
