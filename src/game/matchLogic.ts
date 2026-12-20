import { BoardCell, CandyPiece, LevelDefinition, SpecialKind } from './types';
import { createSeededRng } from './levels';

let nextCandyId = 1;
export function allocCandyId(): number {
  return nextCandyId++;
}

export interface CellCoord {
  r: number;
  c: number;
}

export interface MatchGroup {
  cells: CellCoord[];
  color: number;
  spawnSpecial: SpecialKind;
  spawnAt: CellCoord;
}

export function buildBoardFromLevel(level: LevelDefinition, seedOverride?: number): BoardCell[][] {
  const size = level.size;
  const rng = createSeededRng(seedOverride ?? level.seed ?? Math.floor(Math.random() * 1e9));
  const board: BoardCell[][] = [];

  for (let r = 0; r < size; r++) {
    const row: BoardCell[] = [];
    for (let c = 0; c < size; c++) {
      const code = level.cells[r * size + c] ?? 0;
      if (code === 1) {
        row.push({ kind: 'void', frosting: 0, candy: null });
      } else if (code === 4) {
        row.push({ kind: 'wafer', frosting: 0, candy: null });
      } else {
        const frosting = code === 2 ? 1 : code === 3 ? 2 : 0;
        let special: SpecialKind = 'none';
        if (code === 5) special = 'striped-h';
        else if (code === 6) special = 'striped-v';
        else if (code === 7) special = 'wrapped';
        else if (code === 8) special = 'color-bomb';

        if (special === 'color-bomb') {
          row.push({
            kind: 'active',
            frosting,
            candy: { id: allocCandyId(), color: -1, special: 'color-bomb' },
          });
        } else {
          // Pick color that avoids initial 3-in-a-row
          let color = Math.floor(rng() * level.numColors);
          for (let tries = 0; tries < 12; tries++) {
            const left2 =
              c >= 2 &&
              row[c - 1].candy?.color === color &&
              row[c - 2].candy?.color === color;
            const up2 =
              r >= 2 &&
              board[r - 1][c].candy?.color === color &&
              board[r - 2][c].candy?.color === color;
            if (!left2 && !up2) break;
            color = (color + 1) % level.numColors;
          }
          row.push({
            kind: 'active',
            frosting,
            candy: { id: allocCandyId(), color, special },
          });
        }
      }
    }
    board.push(row);
  }

  // Ensure at least one valid move exists at start
  if (!findHintMove(board)) {
    shuffleBoardCandies(board, level.numColors, rng);
  }
  return board;
}

export function findMatches(board: BoardCell[][], preferred?: CellCoord[]): MatchGroup[] {
  const size = board.length;
  const hRuns: CellCoord[][] = [];
  const vRuns: CellCoord[][] = [];

  // Horizontal runs
  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      const piece = board[r][c].candy;
      if (!piece || piece.color < 0) {
        c++;
        continue;
      }
      const color = piece.color;
      let end = c + 1;
      while (end < size && board[r][end].candy?.color === color) end++;
      if (end - c >= 3) {
        const run: CellCoord[] = [];
        for (let k = c; k < end; k++) run.push({ r, c: k });
        hRuns.push(run);
      }
      c = end;
    }
  }

  // Vertical runs
  for (let c = 0; c < size; c++) {
    let r = 0;
    while (r < size) {
      const piece = board[r][c].candy;
      if (!piece || piece.color < 0) {
        r++;
        continue;
      }
      const color = piece.color;
      let end = r + 1;
      while (end < size && board[end][c].candy?.color === color) end++;
      if (end - r >= 3) {
        const run: CellCoord[] = [];
        for (let k = r; k < end; k++) run.push({ r: k, c });
        vRuns.push(run);
      }
      r = end;
    }
  }

  const allRuns = [...hRuns.map((cells) => ({ cells, dir: 'h' as const })), ...vRuns.map((cells) => ({ cells, dir: 'v' as const }))];
  if (allRuns.length === 0) return [];

  // Merge intersecting runs of the same color (detect L / T shapes -> Wrapped Bomb!)
  const used = new Array(allRuns.length).fill(false);
  const groups: MatchGroup[] = [];

  const shareCell = (a: CellCoord[], b: CellCoord[]): boolean =>
    a.some((p) => b.some((q) => p.r === q.r && p.c === q.c));

  for (let i = 0; i < allRuns.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const baseColor = board[allRuns[i].cells[0].r][allRuns[i].cells[0].c].candy!.color;
    const queue = [allRuns[i]];
    const mergedMap = new Map<string, CellCoord>();
    let hasH = allRuns[i].dir === 'h';
    let hasV = allRuns[i].dir === 'v';
    let maxRun = allRuns[i].cells.length;
    let firstDir = allRuns[i].dir;

    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const cell of cur.cells) mergedMap.set(`${cell.r},${cell.c}`, cell);
      for (let j = 0; j < allRuns.length; j++) {
        if (used[j]) continue;
        const jColor = board[allRuns[j].cells[0].r][allRuns[j].cells[0].c].candy!.color;
        if (jColor !== baseColor) continue;
        if (shareCell(cur.cells, allRuns[j].cells)) {
          used[j] = true;
          hasH = hasH || allRuns[j].dir === 'h';
          hasV = hasV || allRuns[j].dir === 'v';
          maxRun = Math.max(maxRun, allRuns[j].cells.length);
          queue.push(allRuns[j]);
        }
      }
    }

    const cells = Array.from(mergedMap.values());
    let spawnSpecial: SpecialKind = 'none';
    if (maxRun >= 5) {
      spawnSpecial = 'color-bomb';
    } else if (hasH && hasV) {
      spawnSpecial = 'wrapped';
    } else if (maxRun === 4) {
      spawnSpecial = firstDir === 'h' ? 'striped-v' : 'striped-h';
    }

    let spawnAt = cells[Math.floor(cells.length / 2)];
    if (preferred) {
      const hit = cells.find((p) => preferred.some((q) => q.r === p.r && q.c === p.c));
      if (hit) spawnAt = hit;
    }

    groups.push({ cells, color: baseColor, spawnSpecial, spawnAt });
  }

  return groups;
}

export function findHintMove(board: BoardCell[][]): [CellCoord, CellCoord] | null {
  const size = board.length;
  const dirs = [
    [0, 1],
    [1, 0],
  ];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const a = board[r][c].candy;
      if (!a) continue;
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= size || nc >= size) continue;
        const b = board[nr][nc].candy;
        if (!b) continue;

        // Swapping with a color bomb or two specials is always valid
        if (
          a.special === 'color-bomb' ||
          b.special === 'color-bomb' ||
          (a.special !== 'none' && b.special !== 'none')
        ) {
          return [{ r, c }, { r: nr, c: nc }];
        }

        // Test swap
        board[r][c].candy = b;
        board[nr][nc].candy = a;
        const matched = findMatches(board).length > 0;
        board[r][c].candy = a;
        board[nr][nc].candy = b;

        if (matched) return [{ r, c }, { r: nr, c: nc }];
      }
    }
  }
  return null;
}

export function shuffleBoardCandies(
  board: BoardCell[][],
  numColors: number,
  rng: () => number = Math.random,
): void {
  const size = board.length;
  const pool: CandyPiece[] = [];
  const slots: CellCoord[] = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r][c].kind === 'active' && board[r][c].candy) {
        pool.push(board[r][c].candy!);
        slots.push({ r, c });
      }
    }
  }

  for (let attempt = 0; attempt < 20; attempt++) {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    for (let i = 0; i < slots.length; i++) {
      board[slots[i].r][slots[i].c].candy = pool[i];
    }
    if (findMatches(board).length === 0 && findHintMove(board)) {
      return;
    }
  }

  // Guaranteed solvable fallback: recolor one L-pattern
  if (slots.length >= 4) {
    const col = Math.floor(rng() * numColors);
    for (let i = 0; i < Math.min(3, slots.length); i++) {
      const p = board[slots[i].r][slots[i].c].candy;
      if (p && p.color >= 0) p.color = col;
    }
  }
}

export function countFrosting(board: BoardCell[][]): number {
  let total = 0;
  for (const row of board) {
    for (const cell of row) total += cell.frosting;
  }
  return total;
}

export function expandSpecialClears(
  board: BoardCell[][],
  initial: CellCoord[],
): {
  cleared: CellCoord[];
  triggeredRows: number[];
  triggeredCols: number[];
  bombCenters: CellCoord[];
} {
  const size = board.length;
  const visited = new Set<string>();
  const queue: CellCoord[] = [];
  const triggeredRows: number[] = [];
  const triggeredCols: number[] = [];
  const bombCenters: CellCoord[] = [];

  const enqueue = (r: number, c: number) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    if (board[r][c].kind === 'void') return;
    const key = `${r},${c}`;
    if (visited.has(key)) return;
    visited.add(key);
    queue.push({ r, c });
  };

  for (const p of initial) enqueue(p.r, p.c);

  const cleared: CellCoord[] = [];
  while (queue.length > 0) {
    const { r, c } = queue.shift()!;
    cleared.push({ r, c });
    const candy = board[r][c].candy;
    if (!candy) continue;

    if (candy.special === 'striped-h') {
      triggeredRows.push(r);
      for (let cc = 0; cc < size; cc++) enqueue(r, cc);
    } else if (candy.special === 'striped-v') {
      triggeredCols.push(c);
      for (let rr = 0; rr < size; rr++) enqueue(rr, c);
    } else if (candy.special === 'wrapped') {
      bombCenters.push({ r, c });
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          enqueue(r + dr, c + dc);
        }
      }
    }
  }

  return { cleared, triggeredRows, triggeredCols, bombCenters };
}
