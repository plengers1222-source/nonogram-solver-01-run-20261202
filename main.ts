/**
 * Deterministic Nonogram Solver
 * Exact forward/backward boolean reachability DP line solver,
 * propagation to a fixed point, depth-first search with area-based node budget,
 * placement enumeration and branching, whole-grid probing with caps,
 * no clock, no randomness.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const lineCache = new Map<string, { res: Uint8Array } | null>();

function buildLineTables(n: number, clues: number[], known: Uint8Array): { fwd: Uint8Array[], bwd: Uint8Array[], numCols: number } {
  const m = clues.length;
  let maxR = 0;
  for (let b = 0; b < m; b++) {
    if (clues[b] > maxR) maxR = clues[b];
  }
  const numCols = maxR + 1;
  const numStates = (m + 1) * numCols;

  // 1. Forward pass
  const fwd: Uint8Array[] = new Array(n + 1);
  for (let i = 0; i <= n; i++) {
    fwd[i] = new Uint8Array(numStates);
  }
  fwd[0][0] = 1;

  for (let i = 0; i < n; i++) {
    const cur = fwd[i];
    const next = fwd[i + 1];
    const k_i = known[i];

    for (let b = 0; b <= m; b++) {
      for (let r = 0; r <= maxR; r++) {
        if (r > 0 && (b >= m || r > clues[b])) continue;
        const sIdx = b * numCols + r;
        if (!cur[sIdx]) continue;

        // EMPTY: allowed only if known[i] != 1
        if (k_i !== 1) {
          if (r === 0) {
            next[b * numCols + 0] = 1;
          } else if (b < m && r === clues[b]) {
            next[(b + 1) * numCols + 0] = 1;
          }
        }

        // FILLED: allowed only if known[i] != 2
        if (k_i !== 2) {
          if (b < m && r < clues[b]) {
            next[b * numCols + (r + 1)] = 1;
          }
        }
      }
    }
  }

  // 2. Backward pass
  const bwd: Uint8Array[] = new Array(n + 1);
  for (let i = 0; i <= n; i++) {
    bwd[i] = new Uint8Array(numStates);
  }

  bwd[n][m * numCols + 0] = 1;
  if (m > 0) {
    bwd[n][(m - 1) * numCols + clues[m - 1]] = 1;
  }

  for (let i = n - 1; i >= 0; i--) {
    const curBwd = bwd[i + 1];
    const prevBwd = bwd[i];
    const k_i = known[i];

    for (let b = 0; b <= m; b++) {
      for (let r = 0; r <= maxR; r++) {
        if (r > 0 && (b >= m || r > clues[b])) continue;
        const sIdx = b * numCols + r;

        let valid = false;

        // EMPTY: if known[i] != 1
        if (k_i !== 1) {
          if (r === 0) {
            if (curBwd[b * numCols + 0]) valid = true;
          } else if (b < m && r === clues[b]) {
            if (curBwd[(b + 1) * numCols + 0]) valid = true;
          }
        }

        // FILLED: if known[i] != 2
        if (!valid && k_i !== 2) {
          if (b < m && r < clues[b]) {
            if (curBwd[b * numCols + (r + 1)]) valid = true;
          }
        }

        if (valid) {
          prevBwd[sIdx] = 1;
        }
      }
    }
  }

  return { fwd, bwd, numCols };
}

function solveLine(n: number, clues: number[], known: Uint8Array): { res: Uint8Array } | null {
  let keyStr = clues.join(',') + '|';
  for (let i = 0; i < n; i++) keyStr += known[i];

  if (lineCache.has(keyStr)) {
    const cached = lineCache.get(keyStr);
    if (!cached) return null;
    return { res: cached.res.slice() };
  }

  const m = clues.length;
  if (m === 0) {
    const res = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (known[i] === 1) {
        lineCache.set(keyStr, null);
        return null;
      }
      res[i] = 2;
    }
    const result = { res };
    lineCache.set(keyStr, { res: res.slice() });
    return result;
  }

  const { fwd, bwd, numCols } = buildLineTables(n, clues, known);
  let maxR = numCols - 1;

  // 3. Check accepting state
  let hasAccepting = fwd[n][m * numCols + 0] === 1;
  if (m > 0 && fwd[n][(m - 1) * numCols + clues[m - 1]] === 1) {
    hasAccepting = true;
  }
  if (!hasAccepting) {
    lineCache.set(keyStr, null);
    return null;
  }

  // 4. Cell deductions
  const res = new Uint8Array(n);
  for (let j = 0; j < n; j++) {
    let canFill = false;
    let canEmpty = false;
    const fwd_j = fwd[j];
    const bwd_next = bwd[j + 1];
    const k_j = known[j];

    for (let b = 0; b <= m; b++) {
      for (let r = 0; r <= maxR; r++) {
        if (r > 0 && (b >= m || r > clues[b])) continue;
        const sIdx = b * numCols + r;
        if (!fwd_j[sIdx]) continue;

        if (!canFill && k_j !== 2 && b < m && r < clues[b]) {
          if (bwd_next[b * numCols + (r + 1)]) {
            canFill = true;
          }
        }

        if (!canEmpty && k_j !== 1) {
          if (r === 0) {
            if (bwd_next[b * numCols + 0]) {
              canEmpty = true;
            }
          } else if (b < m && r === clues[b]) {
            if (bwd_next[(b + 1) * numCols + 0]) {
              canEmpty = true;
            }
          }
        }

        if (canFill && canEmpty) break;
      }
      if (canFill && canEmpty) break;
    }

    if (!canFill && !canEmpty) {
      lineCache.set(keyStr, null);
      return null;
    }

    if (canFill && !canEmpty) {
      res[j] = 1;
    } else if (canEmpty && !canFill) {
      res[j] = 2;
    } else {
      res[j] = 0;
    }
  }

  const result = { res };
  lineCache.set(keyStr, { res: res.slice() });
  return result;
}

function enumeratePlacements(n: number, clues: number[], known: Uint8Array, cap: number): { placements: Uint8Array[], capped: boolean } {
  const m = clues.length;
  const { fwd, bwd, numCols } = buildLineTables(n, clues, known);

  let hasAccepting = fwd[n][m * numCols + 0] === 1;
  if (m > 0 && fwd[n][(m - 1) * numCols + clues[m - 1]] === 1) {
    hasAccepting = true;
  }
  if (!hasAccepting) {
    return { placements: [], capped: false };
  }

  const placements: Uint8Array[] = [];
  let capped = false;
  const currentPlacement = new Uint8Array(n);

  function dfs(i: number, b: number, r: number) {
    if (capped) return;
    if (i === n) {
      const sIdx = b * numCols + r;
      if (bwd[n][sIdx] === 1) {
        placements.push(currentPlacement.slice());
        if (placements.length > cap) {
          capped = true;
        }
      }
      return;
    }

    const sIdx = b * numCols + r;
    if (!fwd[i][sIdx]) return;

    const k_i = known[i];

    // 1. FILLED first
    if (k_i !== 2) {
      if (b < m && r < clues[b]) {
        const nextB = b;
        const nextR = r + 1;
        const nextSIdx = nextB * numCols + nextR;
        if (bwd[i + 1][nextSIdx] === 1) {
          currentPlacement[i] = 1;
          dfs(i + 1, nextB, nextR);
          if (capped) return;
        }
      }
    }

    // 2. EMPTY second
    if (k_i !== 1) {
      if (r === 0) {
        const nextB = b;
        const nextR = 0;
        const nextSIdx = nextB * numCols + nextR;
        if (bwd[i + 1][nextSIdx] === 1) {
          currentPlacement[i] = 2;
          dfs(i + 1, nextB, nextR);
          if (capped) return;
        }
      } else if (b < m && r === clues[b]) {
        const nextB = b + 1;
        const nextR = 0;
        const nextSIdx = nextB * numCols + nextR;
        if (bwd[i + 1][nextSIdx] === 1) {
          currentPlacement[i] = 2;
          dfs(i + 1, nextB, nextR);
          if (capped) return;
        }
      }
    }
  }

  dfs(0, 0, 0);
  return { placements, capped };
}

function isComplete(grid: Uint8Array): boolean {
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === 0) return false;
  }
  return true;
}

function propagate(W: number, H: number, grid: Uint8Array, rowClues: number[][], colClues: number[][], seedLines?: number[]): boolean {
  const numLines = H + W;
  const queue: number[] = [];
  const inQueue = new Uint8Array(numLines).fill(0);
  let qHead = 0;
  let qTail = 0;

  if (seedLines) {
    for (let i = 0; i < seedLines.length; i++) {
      const l = seedLines[i];
      if (!inQueue[l]) {
        inQueue[l] = 1;
        queue.push(l); qTail++;
      }
    }
  } else {
    for (let i = 0; i < numLines; i++) {
      inQueue[i] = 1;
      queue.push(i); qTail++;
    }
  }

  while (qHead < qTail) {
    const lineIdx = queue[qHead++];
    inQueue[lineIdx] = 0;

    if (lineIdx < H) {
      const r = lineIdx;
      const n = W;
      const clues = rowClues[r];
      const known = new Uint8Array(n);
      for (let c = 0; c < W; c++) known[c] = grid[r * W + c];

      const sol = solveLine(n, clues, known);
      if (!sol) return false;

      const res = sol.res;
      for (let c = 0; c < W; c++) {
        const idx = r * W + c;
        const oldVal = grid[idx];
        const newVal = res[c];
        if (oldVal === 0 && newVal !== 0) {
          grid[idx] = newVal;
          if (!inQueue[r]) {
            inQueue[r] = 1;
            queue.push(r); qTail++;
          }
          const colLine = H + c;
          if (!inQueue[colLine]) {
            inQueue[colLine] = 1;
            queue.push(colLine); qTail++;
          }
        } else if (oldVal !== 0 && newVal !== 0 && oldVal !== newVal) {
          return false;
        }
      }
    } else {
      const c = lineIdx - H;
      const n = H;
      const clues = colClues[c];
      const known = new Uint8Array(n);
      for (let r = 0; r < H; r++) known[r] = grid[r * W + c];

      const sol = solveLine(n, clues, known);
      if (!sol) return false;

      const res = sol.res;
      for (let r = 0; r < H; r++) {
        const idx = r * W + c;
        const oldVal = grid[idx];
        const newVal = res[r];
        if (oldVal === 0 && newVal !== 0) {
          grid[idx] = newVal;
          if (!inQueue[r]) {
            inQueue[r] = 1;
            queue.push(r); qTail++;
          }
          if (!inQueue[lineIdx]) {
            inQueue[lineIdx] = 1;
            queue.push(lineIdx); qTail++;
          }
        } else if (oldVal !== 0 && newVal !== 0 && oldVal !== newVal) {
          return false;
        }
      }
    }
  }
  return true;
}

function solvePuzzle(W: number, H: number, rowClues: number[][], colClues: number[][], nodeBudget: number): Uint8Array {
  const grid = new Uint8Array(W * H).fill(0);
  if (!propagate(W, H, grid, rowClues, colClues)) {
    return grid;
  }

  const ROOT_PROBE_TRIALS = 15000;
  let rootProbeTrialsUsed = 0;

  for (let round = 0; round < 15; round++) {
    let progressThisPass = false;
    let roundProgress = 0;
    if (rootProbeTrialsUsed >= ROOT_PROBE_TRIALS) break;

    let roundTrials = 0;

    for (let cellIdx = 0; cellIdx < W * H; cellIdx++) {
      if (grid[cellIdx] !== 0) continue;
      if (rootProbeTrialsUsed >= ROOT_PROBE_TRIALS || roundTrials >= 4000) break;

      const rT = Math.floor(cellIdx / W);
      const cT = cellIdx % W;

      // Trial A (filled = 1)
      if (rootProbeTrialsUsed >= ROOT_PROBE_TRIALS || roundTrials >= 4000) break;
      rootProbeTrialsUsed++;
      roundTrials++;
      const gridA = grid.slice();
      gridA[cellIdx] = 1;
      const okA = propagate(W, H, gridA, rowClues, colClues, [rT, H + cT]);

      // Trial B (empty = 2)
      if (rootProbeTrialsUsed >= ROOT_PROBE_TRIALS || roundTrials >= 4000) break;
      rootProbeTrialsUsed++;
      roundTrials++;
      const gridB = grid.slice();
      gridB[cellIdx] = 2;
      const okB = propagate(W, H, gridB, rowClues, colClues, [rT, H + cT]);

      if (okA && isComplete(gridA)) return gridA;
      if (okB && isComplete(gridB)) return gridB;

      const contradictA = !okA;
      const contradictB = !okB;

      if (contradictA && contradictB) {
        return grid;
      } else if (contradictA && !contradictB) {
        grid[cellIdx] = 2;
        const okProp = propagate(W, H, grid, rowClues, colClues, [rT, H + cT]);
        if (!okProp) return grid;
        if (isComplete(grid)) return grid;
        progressThisPass = true;
        roundProgress++;
      } else if (contradictB && !contradictA) {
        grid[cellIdx] = 1;
        const okProp = propagate(W, H, grid, rowClues, colClues, [rT, H + cT]);
        if (!okProp) return grid;
        if (isComplete(grid)) return grid;
        progressThisPass = true;
        roundProgress++;
      }
    }

    if (!progressThisPass) break;

    if (roundProgress < 10) {
      let knownCount = 0;
      for (let i = 0; i < W * H; i++) {
        if (grid[i] !== 0) knownCount++;
      }
      if (knownCount < (W * H) / 2) {
        break;
      }
    }
  }

  if (isComplete(grid)) return grid;

  let nodesSearched = 0;
  let probeWorkUsed = 0;
  const PROBE_BUDGET = 4000;

  function search(currentGrid: Uint8Array): Uint8Array | null {
    if (isComplete(currentGrid)) return currentGrid;

    if (nodesSearched >= nodeBudget) {
      return null;
    }
    nodesSearched++;

    // Part 3: Probing
    if (probeWorkUsed < PROBE_BUDGET) {
      let nodeTrialCount = 0;

      for (let cellIdx = 0; cellIdx < W * H; cellIdx++) {
        if (currentGrid[cellIdx] !== 0) continue;
        if (probeWorkUsed >= PROBE_BUDGET || nodeTrialCount >= 100) break;

        const rT = Math.floor(cellIdx / W);
        const cT = cellIdx % W;

        // Trial A (filled = 1)
        if (probeWorkUsed >= PROBE_BUDGET || nodeTrialCount >= 100) break;
        probeWorkUsed++;
        nodeTrialCount++;
        const gridA = currentGrid.slice();
        gridA[cellIdx] = 1;
        const okA = propagate(W, H, gridA, rowClues, colClues, [rT, H + cT]);

        // Trial B (empty = 2)
        if (probeWorkUsed >= PROBE_BUDGET || nodeTrialCount >= 100) break;
        probeWorkUsed++;
        nodeTrialCount++;
        const gridB = currentGrid.slice();
        gridB[cellIdx] = 2;
        const okB = propagate(W, H, gridB, rowClues, colClues, [rT, H + cT]);

        if (okA && isComplete(gridA)) return gridA;
        if (okB && isComplete(gridB)) return gridB;

        const contradictA = !okA;
        const contradictB = !okB;

        if (contradictA && contradictB) {
          return null;
        } else if (contradictA && !contradictB) {
          currentGrid[cellIdx] = 2;
          const okProp = propagate(W, H, currentGrid, rowClues, colClues, [rT, H + cT]);
          if (!okProp) return null;
          if (isComplete(currentGrid)) return currentGrid;
        } else if (contradictB && !contradictA) {
          currentGrid[cellIdx] = 1;
          const okProp = propagate(W, H, currentGrid, rowClues, colClues, [rT, H + cT]);
          if (!okProp) return null;
          if (isComplete(currentGrid)) return currentGrid;
        }
      }
    }

    if (isComplete(currentGrid)) return currentGrid;

    // Part 2: Placement Branching
    const numLines = H + W;
    const lineInfos: { lineIdx: number; unknownCount: number }[] = [];

    for (let l = 0; l < numLines; l++) {
      let unknownCount = 0;
      if (l < H) {
        const r = l;
        for (let c = 0; c < W; c++) {
          if (currentGrid[r * W + c] === 0) unknownCount++;
        }
      } else {
        const c = l - H;
        for (let r = 0; r < H; r++) {
          if (currentGrid[r * W + c] === 0) unknownCount++;
        }
      }
      if (unknownCount > 0) {
        lineInfos.push({ lineIdx: l, unknownCount });
      }
    }

    if (lineInfos.length === 0) return null;

    // Sort by unknownCount asc, then lineIdx asc
    lineInfos.sort((a, b) => {
      if (a.unknownCount !== b.unknownCount) return a.unknownCount - b.unknownCount;
      return a.lineIdx - b.lineIdx;
    });

    const candidateLines = lineInfos.slice(0, 3);
    let bestLineToBranch = -1;
    let bestPlacements: Uint8Array[] = [];
    let allCapped = true;
    let minPlacementsCount = Infinity;

    for (const info of candidateLines) {
      const l = info.lineIdx;
      let n = 0;
      let clues: number[];
      let known = new Uint8Array(0);

      if (l < H) {
        n = W;
        clues = rowClues[l];
        known = new Uint8Array(W);
        for (let c = 0; c < W; c++) known[c] = currentGrid[l * W + c];
      } else {
        n = H;
        clues = colClues[l - H];
        known = new Uint8Array(H);
        for (let r = 0; r < H; r++) known[r] = currentGrid[r * W + (l - H)];
      }

      const { placements, capped } = enumeratePlacements(n, clues, known, 300);
      if (!capped) {
        allCapped = false;
        if (placements.length < minPlacementsCount) {
          minPlacementsCount = placements.length;
          bestLineToBranch = l;
          bestPlacements = placements;
        } else if (placements.length === minPlacementsCount) {
          if (bestLineToBranch === -1 || l < bestLineToBranch) {
            bestLineToBranch = l;
            bestPlacements = placements;
          }
        }
      }
    }

    if (!allCapped && bestLineToBranch !== -1) {
      const l = bestLineToBranch;
      for (const placement of bestPlacements) {
        const nextGrid = currentGrid.slice();
        if (l < H) {
          const r = l;
          for (let c = 0; c < W; c++) {
            nextGrid[r * W + c] = placement[c];
          }
        } else {
          const c = l - H;
          for (let r = 0; r < H; r++) {
            nextGrid[r * W + c] = placement[r];
          }
        }
        const ok = propagate(W, H, nextGrid, rowClues, colClues, [l]);
        if (ok) {
          const res = search(nextGrid);
          if (res) return res;
        }
      }
      return null;
    } else {
      const bestLine = lineInfos[0].lineIdx;
      let targetCellIdx = -1;
      if (bestLine < H) {
        const r = bestLine;
        for (let c = 0; c < W; c++) {
          if (currentGrid[r * W + c] === 0) {
            targetCellIdx = r * W + c;
            break;
          }
        }
      } else {
        const col = bestLine - H;
        for (let r = 0; r < H; r++) {
          if (currentGrid[r * W + col] === 0) {
            targetCellIdx = r * W + col;
            break;
          }
        }
      }

      if (targetCellIdx === -1) return null;

      const rTarget = Math.floor(targetCellIdx / W);
      const cTarget = targetCellIdx % W;

      for (const val of [1, 2]) {
        const nextGrid = currentGrid.slice();
        nextGrid[targetCellIdx] = val;
        const ok = propagate(W, H, nextGrid, rowClues, colClues, [rTarget, H + cTarget]);
        if (ok) {
          const res = search(nextGrid);
          if (res) return res;
        }
      }

      return null;
    }
  }

  const resultGrid = search(grid);
  return resultGrid || grid;
}

function main() {
  if (!fs.existsSync(inputDir)) return;
  const ids = fs.readdirSync(inputDir).filter(name => {
    try {
      return fs.statSync(path.join(inputDir, name)).isDirectory();
    } catch {
      return false;
    }
  }).sort();

  if (ids.length === 0) return;

  interface PuzzleInstance {
    id: string;
    W: number;
    H: number;
    rowClues: number[][];
    colClues: number[][];
    success: boolean;
  }

  const puzzles: PuzzleInstance[] = [];

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    let W = 0, H = 0;
    const rowClues: number[][] = [];
    const colClues: number[][] = [];
    let success = false;
    try {
      const puzzlePath = path.join(inputDir, id, 'puzzle.txt');
      if (fs.existsSync(puzzlePath)) {
        const content = fs.readFileSync(puzzlePath, 'utf8');
        const lines = content.trim().split(/\r?\n/);
        const [W_str, H_str] = lines[0].trim().split(/\s+/);
        W = parseInt(W_str, 10);
        H = parseInt(H_str, 10);

        for (let r = 0; r < H; r++) {
          const line = lines[1 + r].trim();
          if (line === '0' || line === '') {
            rowClues.push([]);
          } else {
            rowClues.push(line.split(/\s+/).map(Number));
          }
        }

        for (let c = 0; c < W; c++) {
          const line = lines[1 + H + c].trim();
          if (line === '0' || line === '') {
            colClues.push([]);
          } else {
            colClues.push(line.split(/\s+/).map(Number));
          }
        }
        success = true;
      }
    } catch {}
    puzzles.push({ id, W, H, rowClues, colClues, success });
  }

  let totalArea = 0;
  for (let i = 0; i < puzzles.length; i++) {
    if (puzzles[i].success) {
      totalArea += puzzles[i].W * puzzles[i].H;
    }
  }
  if (totalArea <= 0) totalArea = 1;

  const TOTAL_NODES = 3000;

  for (let i = 0; i < puzzles.length; i++) {
    const p = puzzles[i];
    if (!p.success) {
      if (p.W > 0 && p.H > 0) {
        let outStr = '';
        for (let r = 0; r < p.H; r++) {
          outStr += '.'.repeat(p.W) + '\n';
        }
        try {
          const outInstanceDir = path.join(outputDir, p.id);
          fs.mkdirSync(outInstanceDir, { recursive: true });
          fs.writeFileSync(path.join(outInstanceDir, 'solution.txt'), outStr, 'utf8');
        } catch {}
      }
      continue;
    }

    try {
      const area = p.W * p.H;
      const budget = Math.max(1000, Math.floor(TOTAL_NODES * area / totalArea));
      const solvedGrid = solvePuzzle(p.W, p.H, p.rowClues, p.colClues, budget);

      let outStr = '';
      for (let r = 0; r < p.H; r++) {
        for (let c = 0; c < p.W; c++) {
          const val = solvedGrid[r * p.W + c];
          outStr += (val === 1 ? '#' : '.');
        }
        outStr += '\n';
      }

      const outInstanceDir = path.join(outputDir, p.id);
      fs.mkdirSync(outInstanceDir, { recursive: true });
      fs.writeFileSync(path.join(outInstanceDir, 'solution.txt'), outStr, 'utf8');
    } catch {
      if (p.W > 0 && p.H > 0) {
        let outStr = '';
        for (let r = 0; r < p.H; r++) {
          outStr += '.'.repeat(p.W) + '\n';
        }
        try {
          const outInstanceDir = path.join(outputDir, p.id);
          fs.mkdirSync(outInstanceDir, { recursive: true });
          fs.writeFileSync(path.join(outInstanceDir, 'solution.txt'), outStr, 'utf8');
        } catch {}
      }
    }
  }
}

main();
