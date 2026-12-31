/** Finds a walkable way across town: cheapest path over a coarse grid, then straightened wherever the way is clear. */
type P = [number, number];
const CELL = 0.5, HALF = 46, N = Math.round((HALF * 2) / CELL) + 1;
const STEPS: [number, number, number][] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

let ground: Float64Array | null = null; // what never changes is worked out once per grid cell
/** Costs are 1 for open ground, more for places better avoided, Infinity where nobody can go. `fixed` never changes; `extra` is who is standing where. */
export function findWay(from: P, to: P, fixed: (x: number, z: number) => number, extra: (x: number, z: number) => number): P[] {
  const memo = (ground ??= new Float64Array(N * N).fill(-1)), cost = (x: number, z: number) => Math.max(fixed(x, z), extra(x, z));
  const at = (i: number): P => [(i % N) * CELL - HALF, Math.floor(i / N) * CELL - HALF];
  const near = ([x, z]: P) => { // closest open cell, so a start or end beside a wall still works
    let best = -1, d = Infinity; const cx = Math.round((x + HALF) / CELL), cz = Math.round((z + HALF) / CELL);
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
      const u = cx + a, v = cz + b; if (u < 0 || v < 0 || u >= N || v >= N) continue;
      const i = v * N + u, q = at(i), e = Math.hypot(q[0] - x, q[1] - z); if (e < d && cost(...q) < Infinity) { d = e; best = i; }
    }
    return best;
  };
  const s = near(from), e = near(to); if (s < 0 || e < 0) return [to];
  const dist = new Float64Array(N * N).fill(Infinity), back = new Int32Array(N * N).fill(-1), price = new Float64Array(N * N).fill(-1), queue: number[][] = [[s]]; dist[s] = 0;
  const priceOf = (i: number) => (price[i] < 0 ? (price[i] = Math.max(memo[i] < 0 ? (memo[i] = fixed(...at(i))) : memo[i], extra(...at(i)))) : price[i]);
  search: for (let b = 0; b < queue.length; b++) for (let n = 0; n < (queue[b]?.length ?? 0); n++) {
    const i = queue[b][n]; if (i === e) break search; if (Math.floor(dist[i]) < b) continue;
    for (const [a, c, len] of STEPS) {
      const u = (i % N) + a, v = Math.floor(i / N) + c; if (u < 0 || v < 0 || u >= N || v >= N) continue;
      const j = v * N + u, d = dist[i] + len * priceOf(j); if (d < dist[j]) { dist[j] = d; back[j] = i; (queue[Math.floor(d)] ??= []).push(j); }
    }
  }
  if (back[e] < 0 && e !== s) return [to];
  const cells: P[] = []; for (let i = e; i >= 0; i = back[i]) cells.unshift(at(i));
  const pts: P[] = [from, ...cells, to], out: P[] = [];
  const clear = (a: P, b: P) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.15); for (let i = 1; i < n; i++) if (cost(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) > 1) return false; return true; };
  for (let i = 0; i < pts.length - 1;) { let j = pts.length - 1; while (j > i + 1 && !clear(pts[i], pts[j])) j--; out.push(pts[j]); i = j; }
  return out;
}
