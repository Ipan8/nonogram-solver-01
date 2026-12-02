// Nonogram solver entry (make.fun nonogram-solver-01-run-20261202, program/v1).
// Exact DP line solver + work-queue propagation + probing + DFS search.
// Budget is WORK (line solves), never the wall clock: the run is deterministic,
// so two executions on the same set write byte-identical outputs.
// Per-puzzle cap is dynamic: remaining work / remaining puzzles, so one hard
// puzzle cannot starve the rest. Unsolved puzzles fall back to line-guess output
// (valid format, scores 0 on that instance).
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { readPuzzle, resetWork, WORK, FILLED, search, propagate, gridText } from './solver-lib.ts';

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const GLOBAL_LIMIT = 500000;

function lineGuessOutput(p) {
  resetWork(10000);
  const grid = new Int8Array(p.w * p.h);
  propagate(p, grid);
  return gridText(p, grid);
}

const ids = readdirSync(INPUT).filter((d) => d.startsWith('i')).sort();
let cumulative = 0;
for (let k = 0; k < ids.length; k++) {
  const id = ids[k];
  const puzzle = readPuzzle(readFileSync(join(INPUT, id, 'puzzle.txt'), 'utf8'));
  const puzzlesLeft = ids.length - k;
  const perPuzzleCap = Math.floor((GLOBAL_LIMIT - cumulative) / puzzlesLeft);
  resetWork(Math.max(0, perPuzzleCap));
  const grid = new Int8Array(puzzle.w * puzzle.h);
  const solved = search(puzzle, grid);
  const spent = WORK;
  cumulative += spent;
  const outDir = join(OUTPUT, id);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'solution.txt'), solved ? gridText(puzzle, grid) : lineGuessOutput(puzzle));
  console.log(`${id} ${puzzle.w}x${puzzle.h} solved=${solved} work=${spent} cumulative=${cumulative}`);
}
console.log(`DONE cumulativeWork=${cumulative}`);
