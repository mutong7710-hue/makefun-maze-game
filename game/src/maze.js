// Lantern Deep — maze generation and pathfinding.
// A maze is a grid of cells; each cell records which of its four walls stand.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  // xorshift32: tiny, fast, and fully deterministic for a given seed.
  return function next() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

export function hashSeed(...parts) {
  let h = 2166136261;
  for (const part of parts) {
    const text = String(part);
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= 0x9e3779b9;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const DIRS = [
  { name: "north", dx: 0, dy: -1, wall: "n", opposite: "s" },
  { name: "east", dx: 1, dy: 0, wall: "e", opposite: "w" },
  { name: "south", dx: 0, dy: 1, wall: "s", opposite: "n" },
  { name: "west", dx: -1, dy: 0, wall: "w", opposite: "e" },
];

export function key(x, y) {
  return x + "," + y;
}

export function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

export function cellAt(maze, x, y) {
  return maze.cells[y * maze.cols + x];
}

// Recursive-backtracker carving, then a few extra walls knocked down so the
// maze has loops: pure trees punish one wrong turn too hard for a chase game.
export function generateMaze(cols, rows, seed, loopChance = 0.09) {
  const rng = makeRng(seed);
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
    }
  }
  const maze = { cols, rows, cells, seed };
  const stack = [cells[0]];
  cells[0].visited = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRS) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (inBounds(maze, nx, ny)) {
        const neighbour = cellAt(maze, nx, ny);
        if (!neighbour.visited) options.push({ dir, neighbour });
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const { dir, neighbour } = options[Math.floor(rng() * options.length)];
    current.walls[dir.wall] = false;
    neighbour.walls[dir.opposite] = false;
    neighbour.visited = true;
    stack.push(neighbour);
  }
  // Knock down some interior walls to create loops and escape routes.
  for (const cell of cells) {
    for (const dir of DIRS) {
      const nx = cell.x + dir.dx;
      const ny = cell.y + dir.dy;
      if (!inBounds(maze, nx, ny)) continue;
      if (cell.walls[dir.wall] && rng() < loopChance) {
        cell.walls[dir.wall] = false;
        cellAt(maze, nx, ny).walls[dir.opposite] = false;
      }
    }
  }
  for (const cell of cells) delete cell.visited;
  return maze;
}

export function openNeighbours(maze, x, y) {
  const cell = cellAt(maze, x, y);
  const result = [];
  for (const dir of DIRS) {
    if (cell.walls[dir.wall]) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (inBounds(maze, nx, ny)) result.push({ x: nx, y: ny, dir });
  }
  return result;
}

export function canMove(maze, x, y, dir) {
  const cell = cellAt(maze, x, y);
  if (cell.walls[dir.wall]) return false;
  return inBounds(maze, x + dir.dx, y + dir.dy);
}

// Breadth-first distances from one cell to everywhere reachable.
export function distanceMap(maze, start) {
  const dist = new Map();
  const queue = [{ x: start.x, y: start.y }];
  dist.set(key(start.x, start.y), 0);
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const d = dist.get(key(current.x, current.y));
    for (const next of openNeighbours(maze, current.x, current.y)) {
      const k = key(next.x, next.y);
      if (!dist.has(k)) {
        dist.set(k, d + 1);
        queue.push(next);
      }
    }
  }
  return dist;
}

// Shortest path as a list of cells, including both endpoints; [] if none.
export function shortestPath(maze, start, goal) {
  if (start.x === goal.x && start.y === goal.y) return [{ x: start.x, y: start.y }];
  const cameFrom = new Map();
  const seen = new Set([key(start.x, start.y)]);
  const queue = [{ x: start.x, y: start.y }];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    for (const next of openNeighbours(maze, current.x, current.y)) {
      const k = key(next.x, next.y);
      if (seen.has(k)) continue;
      seen.add(k);
      cameFrom.set(k, current);
      if (next.x === goal.x && next.y === goal.y) {
        const path = [{ x: goal.x, y: goal.y }];
        let cursor = current;
        while (cursor) {
          path.push({ x: cursor.x, y: cursor.y });
          cursor = cameFrom.get(key(cursor.x, cursor.y));
        }
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return [];
}

export function deadEnds(maze) {
  const result = [];
  for (const cell of maze.cells) {
    const open = DIRS.filter((dir) => !cell.walls[dir.wall]).length;
    if (open === 1) result.push({ x: cell.x, y: cell.y });
  }
  return result;
}

// Pick `count` spots spread far apart (greedy farthest-point sampling over
// candidate cells), so shards force real detours instead of clustering.
export function spreadPoints(maze, candidates, count, anchors, seed) {
  const rng = makeRng(seed);
  const pool = candidates.slice();
  // Shuffle first so equal-distance ties break differently per seed.
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const chosen = [];
  const reference = anchors.slice();
  while (chosen.length < count && pool.length > 0) {
    let bestIndex = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const dist = distanceMap(maze, pool[i]);
      let nearest = Infinity;
      for (const ref of reference) {
        const d = dist.get(key(ref.x, ref.y));
        if (d !== undefined && d < nearest) nearest = d;
      }
      // Small random jitter keeps layouts from feeling formulaic.
      const score = nearest + rng() * 2;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }
    const pick = pool.splice(bestIndex, 1)[0];
    chosen.push(pick);
    reference.push(pick);
  }
  return chosen;
}

export function farthestCell(maze, from) {
  const dist = distanceMap(maze, from);
  let best = { x: from.x, y: from.y };
  let bestDist = -1;
  for (const cell of maze.cells) {
    const d = dist.get(key(cell.x, cell.y));
    if (d !== undefined && d > bestDist) {
      bestDist = d;
      best = { x: cell.x, y: cell.y };
    }
  }
  return { cell: best, distance: bestDist };
}
