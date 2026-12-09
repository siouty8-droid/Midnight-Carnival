/**
 * Walkable navigation graph & A* pathfinder shared by:
 * - QA diagnostic `pathTo(sectorId)` (read-only)
 * - Director AI patrol/investigate/chase
 * - Autopilot real-capsule path execution
 * - Seed temporal planner
 */

import { type Vec3, dist3 } from './math';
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
  readonly points: Vec3[];
  readonly nodeIds: string[];
  readonly length: number;
}

export interface PathQueryOptions {
  readonly canPassDoor?: (doorId: string) => boolean;
  readonly allowCrouch?: boolean;
  readonly isDirector?: boolean;
}

export class NavGraph {
  readonly nodes = new Map<string, NavNode>();
  private readonly adjacency = new Map<string, Array<{ to: string; cost: number; edge: NavEdge }>>();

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

  findNearestNode(pos: Vec3, opts: PathQueryOptions = {}): NavNode | null {
    let best: NavNode | null = null;
    let bestDist = Infinity;
    for (const n of this.nodes.values()) {
      if (opts.isDirector && n.crouchOnly) continue;
      if (opts.allowCrouch === false && n.crouchOnly) continue;
      const d = dist3(pos, n.pos);
      // Prefer same elevation level strongly so ramp/underground don't cross-snap.
      const elevationPenalty = Math.abs(pos.y - n.pos.y) * 2.5;
      const score = d + elevationPenalty;
      if (score < bestDist) {
        bestDist = score;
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
    const startNode = this.findNearestNode(fromPos, opts);
    const goalNode = this.findNearestNode(toPos, opts);
    if (!startNode || !goalNode) {
      return { reachable: false, points: [], nodeIds: [], length: 0 };
    }

    const nodeResult = this.findNodePath(startNode.id, goalNode.id, opts);
    if (!nodeResult.reachable) {
      return { reachable: false, points: [], nodeIds: [], length: 0 };
    }

    const points: Vec3[] = [
      { ...fromPos },
      ...nodeResult.nodeIds.map((id) => ({ ...this.nodes.get(id)!.pos })),
      { ...toPos },
    ];

    // Prune redundant start/end near-duplicates
    const cleaned: Vec3[] = [points[0]];
    for (let i = 1; i < points.length; i++) {
      if (dist3(cleaned[cleaned.length - 1], points[i]) > 0.25 || i === points.length - 1) {
        cleaned.push(points[i]);
      }
    }

    let totalLen = 0;
    for (let i = 1; i < cleaned.length; i++) {
      totalLen += dist3(cleaned[i - 1], cleaned[i]);
    }

    return {
      reachable: true,
      points: cleaned,
      nodeIds: nodeResult.nodeIds,
      length: Math.round(totalLen * 100) / 100,
    };
  }

  findNodePath(startId: string, goalId: string, opts: PathQueryOptions = {}): { reachable: boolean; nodeIds: string[]; cost: number } {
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
        const path: string[] = [current];
        let cur = current;
        while (cameFrom.has(cur)) {
          cur = cameFrom.get(cur)!;
          path.push(cur);
        }
        path.reverse();
        return { reachable: true, nodeIds: path, cost: gScore.get(goalId) ?? 0 };
      }

      open.delete(current);
      const neighbors = this.adjacency.get(current) ?? [];
      for (const { to, cost, edge } of neighbors) {
        const targetNode = this.nodes.get(to);
        if (!targetNode) continue;

        if (opts.isDirector) {
          if (edge.directorAllowed === false || edge.crouchOnly || targetNode.crouchOnly) continue;
        }
        if (opts.allowCrouch === false && (edge.crouchOnly || targetNode.crouchOnly)) continue;
        if (edge.doorId && opts.canPassDoor && !opts.canPassDoor(edge.doorId)) continue;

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
}
