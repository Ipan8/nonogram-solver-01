// Solver library v2 (own implementation, from first principles).
// Allocation-free hot path: the line solver reads the grid in place and reuses
// module-level scratch buffers, so a line solve allocates nothing. This is the
// same DP logic as v1 (differential-tested vs the kit's solveLine) — only the
// memory layout changed. Work is counted in line solves (never the clock).
// No side effects on import.
export const UNKNOWN = 0;
export const FILLED = 1;
export const EMPTY = 2;

// Work budget: counted in line-solve calls, shared across the whole set.
export let WORK = 0;
export let WORK_LIMIT = 500000;
export function resetWork(limit: number): void {
  WORK = 0;
  WORK_LIMIT = limit;
}

export interface Puzzle {
  w: number;
  h: number;
  rows: number[][];
  cols: number[][];
}

export function readPuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [w, h] = lines[0]!.split(' ').map(Number);
  const clue = (l: string): number[] => (l.trim() === '0' ? [] : l.trim().split(' ').map(Number));
  return {
    w: w!,
    h: h!,
    rows: lines.slice(1, 1 + h!).map(clue),
    cols: lines.slice(1 + h!, 1 + h! + w!).map(clue),
  };
}

// Scratch buffers for the line solver (reused; lineForced is not re-entrant).
// Max line length 128, max blocks 64 — far above any instance (max side 70).
const MAXN = 128;
const MAXK = 64;
const _canF = new Uint8Array(MAXN);
const _canE = new Uint8Array(MAXN);
const _prefF = new Int32Array(MAXN + 1);
const _pref = new Uint8Array((MAXN + 1) * (MAXK + 1));
const _suff = new Uint8Array((MAXN + 1) * (MAXK + 1));
const _forced = new Int8Array(MAXN);

// Exact line solver via prefix/suffix DP over block placements, reading the
// line in place from grid at offset `off` with stride `stride` (row: off=y*w,
// stride=1; column: off=x, stride=w). Returns forced cells (0 = not forced)
// in the shared _forced buffer, or 'contradiction'.
export function lineForcedGrid(grid: Int8Array, off: number, stride: number, n: number, clue: number[]): { status: string; forced: Int8Array } {
  const k = clue.length;
  _forced.fill(0, 0, n);
  if (k === 0) {
    for (let i = 0; i < n; i++) {
      if (grid[off + i * stride] === FILLED) return { status: 'contradiction', forced: _forced };
      _forced[i] = EMPTY;
    }
    return { status: 'ok', forced: _forced };
  }
  for (let i = 0; i < n; i++) {
    const c = grid[off + i * stride]!;
    _canF[i] = c !== EMPTY ? 1 : 0;
    _canE[i] = c !== FILLED ? 1 : 0;
    _prefF[i + 1] = _prefF[i]! + _canF[i]!;
  }
  const allF = (a: number, b: number): boolean => _prefF[b]! - _prefF[a]! === b - a;
  const W = k + 1;
  _pref.fill(0, 0, (n + 1) * W);
  _pref[0] = 1;
  for (let i = 1; i <= n; i++) _pref[i * W] = _pref[(i - 1) * W]! && _canE[i - 1] === 1 ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const L = clue[j - 1]!;
    for (let i = 0; i <= n; i++) {
      let v = 0;
      if (i > 0 && _pref[(i - 1) * W + j]! === 1 && _canE[i - 1] === 1) v = 1;
      if (v === 0 && i >= L && allF(i - L, i)) {
        if (i - L === 0) { if (j - 1 === 0) v = 1; }
        else if (_pref[(i - L - 1) * W + j - 1]! === 1 && _canE[i - L - 1] === 1) v = 1;
      }
      _pref[i * W + j] = v;
    }
  }
  if (_pref[n * W + k] !== 1) return { status: 'contradiction', forced: _forced };
  _suff.fill(0, 0, (n + 1) * W);
  _suff[n * W + k] = 1;
  for (let i = n - 1; i >= 0; i--) _suff[i * W + k] = _suff[(i + 1) * W + k]! === 1 && _canE[i] === 1 ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const L = clue[j]!;
    for (let i = n; i >= 0; i--) {
      let v = 0;
      if (i < n && _suff[(i + 1) * W + j]! === 1 && _canE[i] === 1) v = 1;
      if (v === 0 && i + L <= n && allF(i, i + L)) {
        if (i + L === n) { if (j + 1 === k) v = 1; }
        else if (_canE[i + L] === 1 && _suff[(i + L + 1) * W + j + 1]! === 1) v = 1;
      }
      _suff[i * W + j] = v;
    }
  }
  for (let i = 0; i < n; i++) {
    let canBeEmpty = false;
    if (_canE[i] === 1) {
      for (let j = 0; j <= k; j++) {
        if (_pref[i * W + j]! === 1 && _suff[(i + 1) * W + j]! === 1) { canBeEmpty = true; break; }
      }
    }
    let canBeFilled = false;
    if (_canF[i] === 1) {
      for (let j = 0; j < k && !canBeFilled; j++) {
        const L = clue[j]!;
        for (let s = Math.max(0, i - L + 1); s <= i && s + L <= n; s++) {
          if (!allF(s, s + L)) continue;
          // Blocks before j must fit in [0, s-1) with cell s-1 empty as separator.
          const before = s === 0 ? j === 0 : _pref[(s - 1) * W + j]! === 1 && _canE[s - 1] === 1;
          if (!before) continue;
          const after = s + L === n ? j + 1 === k : _canE[s + L] === 1 && _suff[(s + L + 1) * W + j + 1]! === 1;
          if (after) { canBeFilled = true; break; }
        }
      }
    }
    if (!canBeEmpty && !canBeFilled) return { status: 'contradiction', forced: _forced };
    if (canBeFilled && !canBeEmpty) _forced[i] = FILLED;
    else if (canBeEmpty && !canBeFilled) _forced[i] = EMPTY;
  }
  return { status: 'ok', forced: _forced };
}

// Thin wrapper for the differential test: line in a standalone array.
export function lineForced(n: number, clue: number[], cells: Int8Array): { status: string; forced: Int8Array } {
  return lineForcedGrid(cells, 0, 1, n, clue);
}

// Work-queue propagation to a fixpoint. Counts line solves in WORK.
// seedRows/seedCols: only these lines start dirty (a trial that changed one
// cell seeds just its row and column). No seeds = all lines dirty (fresh grid).
// Returns 'solved' | 'stuck' | 'contradiction'. Stops early when WORK exceeds the limit.
export function propagate(p: Puzzle, grid: Int8Array, seedRows?: number[], seedCols?: number[]): string {
  const dirtyR = new Uint8Array(p.h);
  const dirtyC = new Uint8Array(p.w);
  const q: number[] = [];
  if (seedRows === undefined && seedCols === undefined) {
    dirtyR.fill(1);
    dirtyC.fill(1);
    for (let y = 0; y < p.h; y++) q.push(y);
    for (let x = 0; x < p.w; x++) q.push(p.h + x);
  } else {
    for (const y of seedRows ?? []) { if (dirtyR[y] === 0) { dirtyR[y] = 1; q.push(y); } }
    for (const x of seedCols ?? []) { if (dirtyC[x] === 0) { dirtyC[x] = 1; q.push(p.h + x); } }
  }
  let head = 0;
  while (head < q.length) {
    if (WORK > WORK_LIMIT) return 'stuck';
    const code = q[head++]!;
    if (code < p.h) {
      const y = code;
      if (dirtyR[y] === 0) continue;
      dirtyR[y] = 0;
      WORK++;
      const r = lineForcedGrid(grid, y * p.w, 1, p.w, p.rows[y]!);
      if (r.status === 'contradiction') return 'contradiction';
      for (let x = 0; x < p.w; x++) {
        const i = y * p.w + x;
        if (r.forced[x] !== UNKNOWN && grid[i] === UNKNOWN) {
          grid[i] = r.forced[x]!;
          if (dirtyC[x] === 0) { dirtyC[x] = 1; q.push(p.h + x); }
        }
      }
    } else {
      const x = code - p.h;
      if (dirtyC[x] === 0) continue;
      dirtyC[x] = 0;
      WORK++;
      const r = lineForcedGrid(grid, x, p.w, p.h, p.cols[x]!);
      if (r.status === 'contradiction') return 'contradiction';
      for (let y = 0; y < p.h; y++) {
        const i = y * p.w + x;
        if (r.forced[y] !== UNKNOWN && grid[i] === UNKNOWN) {
          grid[i] = r.forced[y]!;
          if (dirtyR[y] === 0) { dirtyR[y] = 1; q.push(y); }
        }
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
  return 'solved';
}

function hasUnknown(grid: Int8Array): boolean {
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return true;
  return false;
}

// Scratch grids for probe trials (reused; avoids a slice() per trial).
// Sized exactly to the current puzzle: probe is called per puzzle, and a
// leftover larger buffer would break grid.set() (source longer than target).
let _gF = new Int8Array(0);
let _gE = new Int8Array(0);
function trialGrids(n: number): void {
  if (_gF.length !== n) { _gF = new Int8Array(n); _gE = new Int8Array(n); }
}

// Probing: after propagation stalls, try every unknown cell both ways.
// A value that contradicts is ruled out; cells both trials agree on are set.
// Repeats until a full pass moves nothing. Trials seed only the trial cell's
// row and column. Returns 'solved' | 'stuck' | 'contradiction'.
export function probe(p: Puzzle, grid: Int8Array, seedRows?: number[], seedCols?: number[]): string {
  trialGrids(grid.length);
  let r = propagate(p, grid, seedRows, seedCols);
  if (r !== 'stuck') return r;
  for (let moved = true; moved;) {
    moved = false;
    for (let cell = 0; cell < grid.length; cell++) {
      if (grid[cell] !== UNKNOWN) continue;
      if (WORK > WORK_LIMIT) return 'stuck';
      const cy = (cell / p.w) | 0;
      const cx = cell % p.w;
      _gF.set(grid);
      _gF[cell] = FILLED;
      const sF = propagate(p, _gF, [cy], [cx]);
      if (sF === 'solved') { grid.set(_gF); return 'solved'; }
      _gE.set(grid);
      _gE[cell] = EMPTY;
      const sE = propagate(p, _gE, [cy], [cx]);
      if (sE === 'solved' && sF === 'contradiction') { grid.set(_gE); return 'solved'; }
      if (sF === 'contradiction' && sE === 'contradiction') return 'contradiction';
      if (sF === 'contradiction') { grid.set(_gE); moved = true; continue; }
      if (sE === 'contradiction') { grid.set(_gF); moved = true; continue; }
      // Both stalled: keep cells the two trials agree on.
      let agreed = false;
      const rowsChanged: number[] = [];
      const colsChanged: number[] = [];
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] === UNKNOWN && _gF[i] !== UNKNOWN && _gF[i] === _gE[i]) {
          grid[i] = _gF[i]!;
          agreed = true;
          rowsChanged.push((i / p.w) | 0);
          colsChanged.push(i % p.w);
        }
      }
      if (agreed) {
        moved = true;
        const rr = propagate(p, grid, rowsChanged, colsChanged);
        if (rr !== 'stuck') return rr;
      }
    }
  }
  return hasUnknown(grid) ? 'stuck' : 'solved';
}

// Branch cell: first unknown cell of the line (row or column) with fewest unknowns.
function branchCell(p: Puzzle, grid: Int8Array): number {
  let best = -1;
  let bestCount = Infinity;
  for (let y = 0; y < p.h; y++) {
    let n = 0;
    let first = -1;
    for (let x = 0; x < p.w; x++) if (grid[y * p.w + x] === UNKNOWN) {
      n++;
      if (first < 0) first = y * p.w + x;
    }
    if (n > 0 && n < bestCount) { bestCount = n; best = first; }
  }
  for (let x = 0; x < p.w; x++) {
    let n = 0;
    let first = -1;
    for (let y = 0; y < p.h; y++) if (grid[y * p.w + x] === UNKNOWN) {
      n++;
      if (first < 0) first = y * p.w + x;
    }
    if (n > 0 && n < bestCount) { bestCount = n; best = first; }
  }
  return best;
}

// DFS search with probing at every node. Returns true when solved (grid complete).
// Budget is WORK (line solves); exceeding it returns false (caller falls back).
// seedRows/seedCols seed the first propagation (the branch cell's row/column).
export function search(p: Puzzle, grid: Int8Array, seedRows?: number[], seedCols?: number[]): boolean {
  const status = probe(p, grid, seedRows, seedCols);
  if (status === 'contradiction') return false;
  if (status === 'solved') return true;
  if (WORK > WORK_LIMIT) return false;
  const cell = branchCell(p, grid);
  if (cell < 0) return false;
  const cy = (cell / p.w) | 0;
  const cx = cell % p.w;
  for (const v of [FILLED, EMPTY]) {
    const trial = grid.slice();
    trial[cell] = v;
    if (search(p, trial, [cy], [cx])) {
      grid.set(trial);
      return true;
    }
    if (WORK > WORK_LIMIT) return false;
  }
  return false;
}

export function gridText(p: Puzzle, grid: Int8Array): string {
  const lines: string[] = [];
  for (let y = 0; y < p.h; y++) {
    let s = '';
    for (let x = 0; x < p.w; x++) s += grid[y * p.w + x] === FILLED ? '#' : '.';
    lines.push(s);
  }
  return lines.join('\n') + '\n';
}
