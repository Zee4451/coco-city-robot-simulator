import NavWorker from "./nav.worker?worker&inline";
import { findPath } from "./astar";
import { NW, navCost, navIndex, navLevel, navPos } from "../world/raster";

export interface Pt { x: number; z: number }

export class Nav {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, { done: (p: number[] | null) => void; fallback: () => number[] | null }>();
  usingWorker = false;

  constructor() {
    try {
      this.worker = new NavWorker();
      this.worker.postMessage({ type: "init", cost: navCost, level: navLevel, n: NW });
      this.worker.onmessage = (e) => {
        this.pending.get(e.data.id)?.done(e.data.path);
        this.pending.delete(e.data.id);
      };
      this.worker.onerror = () => {
        this.worker = null;
        this.usingWorker = false;
        const queued = [...this.pending.values()];
        this.pending.clear();
        for (const q of queued) q.done(q.fallback());
      };
      this.usingWorker = true;
    } catch {
      this.worker = null;
    }
  }

  route(a: Pt, b: Pt, blocked: number[] = [], maxExpand = 200000): Promise<Pt[] | null> {
    const start = navIndex(a.x, a.z), goal = navIndex(b.x, b.z);
    const fallback = () => findPath({ cost: navCost, level: navLevel, n: NW }, start, goal, blocked, maxExpand);
    const done = (cells: number[] | null) => {
      if (!cells || !cells.length) return null;
      const pts = cells.map(navPos);
      if (navCost[goal] > 0) pts[pts.length - 1] = { x: b.x, z: b.z };
      else if (pts.length > 1 && navCost[cells[cells.length - 1]] === 0) pts.pop();
      return pts;
    };
    if (!this.worker) return Promise.resolve(done(fallback()));
    const id = ++this.seq;
    return new Promise((res) => {
      this.pending.set(id, { done: (p) => res(done(p)), fallback });
      this.worker!.postMessage({ type: "path", id, start, goal, blocked, maxExpand });
    });
  }

  dispose() {
    this.worker?.terminate();
    this.worker = null;
    this.usingWorker = false;
    const queued = [...this.pending.values()];
    this.pending.clear();
    for (const q of queued) q.done(null);
  }
}

export const pathLength = (p: Pt[], from = 0) => {
  let l = 0;
  for (let i = from + 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z);
  return l;
};
