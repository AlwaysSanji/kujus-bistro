import { GRID_COLS, GRID_ROWS, isWalkable } from './map.js';
import { TileCoord } from './types.js';

interface NodeRecord {
  tx: number;
  ty: number;
  g: number;
  f: number;
  parent: string | null;
}

function key(tx: number, ty: number): string {
  return `${tx},${ty}`;
}

function manhattan(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

const DIRS: TileCoord[] = [
  { tx: 0, ty: -1 },
  { tx: 1, ty: 0 },
  { tx: 0, ty: 1 },
  { tx: -1, ty: 0 }
];

/**
 * Computes a deterministic shortest walkable path from start to goal (inclusive).
 * Returns [] if already on goal or if no path exists.
 */
export function findPath(
  start: TileCoord,
  goal: TileCoord,
  blocked: Set<string>
): TileCoord[] {
  if (start.tx === goal.tx && start.ty === goal.ty) {
    return [];
  }
  if (!isWalkable(goal.tx, goal.ty, blocked)) {
    return [];
  }

  const open = new Map<string, NodeRecord>();
  const closed = new Set<string>();
  const allNodes = new Map<string, NodeRecord>();

  const startKey = key(start.tx, start.ty);
  const startNode: NodeRecord = {
    tx: start.tx,
    ty: start.ty,
    g: 0,
    f: manhattan(start.tx, start.ty, goal.tx, goal.ty),
    parent: null
  };
  open.set(startKey, startNode);
  allNodes.set(startKey, startNode);

  while (open.size > 0) {
    let bestKey = '';
    let bestNode: NodeRecord | null = null;
    for (const [k, node] of open) {
      if (!bestNode || node.f < bestNode.f || (node.f === bestNode.f && node.g < bestNode.g)) {
        bestKey = k;
        bestNode = node;
      }
    }

    if (!bestNode) break;

    if (bestNode.tx === goal.tx && bestNode.ty === goal.ty) {
      const path: TileCoord[] = [];
      let cur: NodeRecord | undefined = bestNode;
      while (cur && cur.parent !== null) {
        path.push({ tx: cur.tx, ty: cur.ty });
        cur = allNodes.get(cur.parent);
      }
      path.reverse();
      return path;
    }

    open.delete(bestKey);
    closed.add(bestKey);

    for (const d of DIRS) {
      const nx = bestNode.tx + d.tx;
      const ny = bestNode.ty + d.ty;
      if (nx < 0 || ny < 0 || nx >= GRID_COLS || ny >= GRID_ROWS) continue;
      if (!isWalkable(nx, ny, blocked)) continue;

      const nk = key(nx, ny);
      if (closed.has(nk)) continue;

      const tentativeG = bestNode.g + 1;
      const existing = open.get(nk);
      if (!existing || tentativeG < existing.g) {
        const nextNode: NodeRecord = {
          tx: nx,
          ty: ny,
          g: tentativeG,
          f: tentativeG + manhattan(nx, ny, goal.tx, goal.ty),
          parent: bestKey
        };
        open.set(nk, nextNode);
        allNodes.set(nk, nextNode);
      }
    }
  }

  return [];
}

/**
 * Picks the best walkable tile to stand on to reach/interact with target.
 * If target itself is walkable, returns path straight to target.
 * Otherwise finds the shortest path to any walkable orthogonal neighbor of target.
 */
export function findPathToTargetOrAdjacent(
  start: TileCoord,
  target: TileCoord,
  blocked: Set<string>
): { goal: TileCoord | null; path: TileCoord[] } {
  if (isWalkable(target.tx, target.ty, blocked)) {
    return {
      goal: target,
      path: findPath(start, target, blocked)
    };
  }

  let bestGoal: TileCoord | null = null;
  let bestPath: TileCoord[] | null = null;

  for (const d of DIRS) {
    const adj = { tx: target.tx + d.tx, ty: target.ty + d.ty };
    if (!isWalkable(adj.tx, adj.ty, blocked)) continue;
    if (adj.tx === start.tx && adj.ty === start.ty) {
      return { goal: adj, path: [] };
    }
    const candidate = findPath(start, adj, blocked);
    if (candidate.length > 0 && (!bestPath || candidate.length < bestPath.length)) {
      bestGoal = adj;
      bestPath = candidate;
    }
  }

  return {
    goal: bestGoal,
    path: bestPath ?? []
  };
}
