import { findPath, type NavGrid } from "./astar";

let grid: NavGrid | null = null;
const ctx = self as unknown as Worker;
ctx.onmessage = (e: MessageEvent) => {
  const m = e.data;
  if (m.type === "init") grid = { cost: m.cost, level: m.level, n: m.n };
  else if (!grid) ctx.postMessage({ id: m.id, path: [] });
  else ctx.postMessage({ id: m.id, path: findPath(grid, m.start, m.goal, m.blocked, m.maxExpand) });
};
