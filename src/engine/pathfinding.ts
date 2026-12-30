import type { GridPoint } from '../types/game';
import { MAP_COLS, MAP_ROWS } from '../data/mapLayout';

interface NodeRecord {
  x: number;
  y: number;
  g: number;
  f: number;
  parent: number;
}

const DIRS: GridPoint[] = [
  { x: 0, y: -1 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
];

export function isWalkableTile(solid: boolean[][], x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= MAP_COLS || y >= MAP_ROWS) return false;
  return !solid[y][x];
}

export function findNearestWalkableTile(solid: boolean[][], fx: number, fy: number): GridPoint {
  const sx = Math.max(0, Math.min(MAP_COLS - 1, Math.round(fx)));
  const sy = Math.max(0, Math.min(MAP_ROWS - 1, Math.round(fy)));
  if (isWalkableTile(solid, sx, sy)) return { x: sx, y: sy };

  for (let r = 1; r <= 4; r++) {
    let best: GridPoint | null = null;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const nx = sx + dx;
        const ny = sy + dy;
        if (!isWalkableTile(solid, nx, ny)) continue;
        const d = (nx - fx) ** 2 + (ny - fy) ** 2;
        if (d < bestD) {
          bestD = d;
          best = { x: nx, y: ny };
        }
      }
    }
    if (best) return best;
  }
  return { x: 11, y: 23 };
}

export function findPath(
  solid: boolean[][],
  startFloat: GridPoint,
  goalTile: GridPoint
): GridPoint[] {
  const start = findNearestWalkableTile(solid, startFloat.x, startFloat.y);
  const goal = isWalkableTile(solid, goalTile.x, goalTile.y)
    ? goalTile
    : findNearestWalkableTile(solid, goalTile.x, goalTile.y);

  if (start.x === goal.x && start.y === goal.y) {
    return [{ x: goal.x, y: goal.y }];
  }

  const total = MAP_COLS * MAP_ROWS;
  const gScore = new Float32Array(total).fill(Infinity);
  const closed = new Uint8Array(total);
  const parent = new Int32Array(total).fill(-1);

  const idxOf = (x: number, y: number) => y * MAP_COLS + x;
  const startIdx = idxOf(start.x, start.y);
  const goalIdx = idxOf(goal.x, goal.y);

  gScore[startIdx] = 0;
  const open: NodeRecord[] = [
    {
      x: start.x,
      y: start.y,
      g: 0,
      f: Math.abs(start.x - goal.x) + Math.abs(start.y - goal.y),
      parent: -1,
    },
  ];

  while (open.length > 0) {
    // Pick lowest f
    let bestI = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestI].f) bestI = i;
    }
    const cur = open[bestI];
    open.splice(bestI, 1);

    const cIdx = idxOf(cur.x, cur.y);
    if (closed[cIdx]) continue;
    closed[cIdx] = 1;

    if (cIdx === goalIdx) {
      const path: GridPoint[] = [];
      let trace = goalIdx;
      while (trace !== -1 && trace !== startIdx) {
        const tx = trace % MAP_COLS;
        const ty = (trace - tx) / MAP_COLS;
        path.push({ x: tx, y: ty });
        trace = parent[trace];
      }
      path.reverse();
      return path;
    }

    for (const dir of DIRS) {
      const nx = cur.x + dir.x;
      const ny = cur.y + dir.y;
      if (!isWalkableTile(solid, nx, ny)) continue;
      const nIdx = idxOf(nx, ny);
      if (closed[nIdx]) continue;

      const tentativeG = cur.g + 1;
      if (tentativeG < gScore[nIdx]) {
        gScore[nIdx] = tentativeG;
        parent[nIdx] = cIdx;
        const h = Math.abs(nx - goal.x) + Math.abs(ny - goal.y);
        open.push({ x: nx, y: ny, g: tentativeG, f: tentativeG + h, parent: cIdx });
      }
    }
  }

  return [];
}

export function findBestPathToAny(
  solid: boolean[][],
  startFloat: GridPoint,
  candidates: GridPoint[]
): GridPoint[] {
  let bestPath: GridPoint[] = [];
  let bestLen = Infinity;

  // Sort candidates by Manhattan distance first for speed
  const sorted = [...candidates]
    .filter((c) => isWalkableTile(solid, c.x, c.y))
    .sort(
      (a, b) =>
        Math.hypot(a.x - startFloat.x, a.y - startFloat.y) -
        Math.hypot(b.x - startFloat.x, b.y - startFloat.y)
    );

  for (const cand of sorted.slice(0, 4)) {
    const p = findPath(solid, startFloat, cand);
    if (p.length > 0 && p.length < bestLen) {
      bestLen = p.length;
      bestPath = p;
      if (bestLen <= 2) break;
    }
  }
  return bestPath;
}
