// A* over the district navigation grid with path smoothing. Runs inside a Web Worker.
export interface NavGrid { cost: Uint8Array; level: Uint8Array; n: number }

export function findPath(g: NavGrid, start: number, goal: number, blocked: number[], maxExpand = 200000): number[] | null {
  const { cost, level, n } = g;
  const extra = new Set(blocked);
  extra.delete(start);
  const size = n * n;
  const gs = new Float32Array(size).fill(Infinity);
  const from = new Int32Array(size).fill(-1);
  const closed = new Uint8Array(size);
  const heap: number[] = [], pri: number[] = [];
  const push = (k: number, p: number) => {
    let i = heap.length;
    heap.push(k); pri.push(p);
    while (i > 0) {
      const q = (i - 1) >> 1;
      if (pri[q] <= p) break;
      heap[i] = heap[q]; pri[i] = pri[q]; i = q;
    }
    heap[i] = k; pri[i] = p;
  };
  const pop = () => {
    const top = heap[0];
    const k = heap.pop()!, p = pri.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && pri[c + 1] < pri[c]) c++;
        if (pri[c] >= p) break;
        heap[i] = heap[c]; pri[i] = pri[c]; i = c;
      }
      heap[i] = k; pri[i] = p;
    }
    return top;
  };
  const gx = goal % n, gy = (goal / n) | 0;
  const heur = (k: number) => {
    const dx = Math.abs((k % n) - gx), dy = Math.abs(((k / n) | 0) - gy);
    return 10 * (Math.max(dx, dy) + 0.414 * Math.min(dx, dy));
  };
  gs[start] = 0;
  push(start, heur(start));
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  let expanded = 0;
  while (heap.length) {
    const k = pop();
    if (closed[k]) continue;
    closed[k] = 1;
    if (k === goal) break;
    if (++expanded > maxExpand) return null;
    const x = k % n, y = (k / n) | 0;
    for (const [dx, dy] of dirs) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
      const m = ny * n + nx;
      if (closed[m] || (!cost[m] && m !== goal) || extra.has(m)) continue;
      if (dx && dy && (!cost[y * n + nx] || !cost[ny * n + x] || extra.has(y * n + nx) || extra.has(ny * n + x))) continue;
      const curb = Math.abs(level[m] - level[k]) > 8 ? 180 : 0; // unsafe drop without a ramp
      const ng = gs[k] + (cost[m] || 20) * (dx && dy ? 1.414 : 1) + curb;
      if (ng < gs[m]) { gs[m] = ng; from[m] = k; push(m, ng + heur(m)); }
    }
  }
  if (from[goal] < 0 && goal !== start) return null;
  const path = [goal];
  for (let k = goal; k !== start; k = from[k]) path.push(from[k]);
  path.reverse();

  // String pulling: only shortcut across equally good, level and unblocked cells
  const clear = (a: number, b: number, limit: number) => {
    const ax = a % n, ay = (a / n) | 0, bx = b % n, by = (b / n) | 0;
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * 3);
    let prev = level[a];
    for (let s = 1; s <= steps; s++) {
      const fx = ax + ((bx - ax) * s) / steps, fy = ay + ((by - ay) * s) / steps;
      for (const oy of [-0.3, 0.3]) for (const ox of [-0.3, 0.3]) {
        const cx = Math.round(fx + ox), cy = Math.round(fy + oy);
        if (cx < 0 || cy < 0 || cx >= n || cy >= n) return false;
        const m = cy * n + cx;
        if (!cost[m] || cost[m] > limit || extra.has(m)) return false;
      }
      const cx = Math.round(fx), cy = Math.round(fy);
      if (cx < 0 || cy < 0 || cx >= n || cy >= n) return false;
      const m = cy * n + cx;
      if (Math.abs(level[m] - prev) > 8) return false;
      prev = level[m];
    }
    return true;
  };
  const out = [path[0]];
  let i = 0;
  while (i < path.length - 1) {
    let j = i + 1;
    let limit = Math.max(cost[path[i]], cost[path[j]]);
    while (j + 1 < path.length && j - i < 14) {
      const nl = Math.max(limit, cost[path[j + 1]]);
      if (!clear(path[i], path[j + 1], Math.max(12, Math.min(nl, cost[path[i]])))) break;
      limit = nl; j++;
    }
    out.push(path[j]);
    i = j;
  }
  return out;
}
