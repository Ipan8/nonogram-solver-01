# Nonogram solver — make.fun nonogram-solver-01-run-20261202

Own implementation from first principles (no copied solver code; the kit's
reference solver was read only as research for the probing technique).

## Method

1. **Exact DP line solver** — prefix/suffix DP over block placements; returns
   exactly the cells forced in all consistent placements of a line
   (differential-tested: 0 mismatches vs the kit's `solveLine` on 50,000
   random lines).
2. **Work-queue propagation** to a fixpoint.
3. **Probing** — try every unknown cell both ways; a value that contradicts
   is ruled out, cells both trials agree on are kept. Trials seed only the
   trial cell's row and column (a full re-solve per trial would cost ~40x).
4. **DFS search** with probing at every node, branching on the first unknown
   cell of the line with fewest unknowns.

## Budget

Work is counted in line solves, never the wall clock, so runs are
deterministic (two executions on the same set write byte-identical outputs).
Global budget 500,000 line solves; per-puzzle cap is dynamic
(remaining work / remaining puzzles) so one hard puzzle cannot starve the
rest. Unsolved puzzles fall back to line-guess output (valid format).

## Measured on the practice set (kit scorer + grade-local)

- **Score 600,000 (6/10: i001–i006), passed, wall ~15s per execution**
  (limit 60s; grade-local `--driver process`: status finished, valid, both
  executions 15.0s / 14.6s, result_sha256
  `f72e63bc8bce151c3b043bf0b76f2dd4e801f4e481976a30fac1288383df7ea5`).
- House baseline line-guess 1.0.0 scores 200,000 (2/10) on the same set.
- Robustness on 3 freshly generated sets (same generator): 700,000 / 600,000 /
  500,000 — the 60–70 tier is a lottery (the kit's own reference search also
  fails it at 400,000 work), and one 40–50 puzzle in four sets proved
  unsolvable even at 400,000 work.

## Layout

- `main.ts` — entry point (`node /bot/main.ts`), reads `/input/<id>/puzzle.txt`,
  writes `/output/<id>/solution.txt`.
- `solver-lib.ts` — the solver (pure functions, no side effects on import).
- `.makefun/owner.json` — payout wallet.
