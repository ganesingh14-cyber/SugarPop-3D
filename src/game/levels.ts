import { LevelDefinition } from './types';

// Deterministic Mulberry32 PRNG for daily challenges and multiplayer seeds
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStringToSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const CLASSIC_LEVELS: LevelDefinition[] = [
  {
    id: 'classic-1',
    title: 'Sugar Meadow',
    description: 'Smooth 8×8 starter tray with crisp clearcoat gems and generous combos.',
    size: 8,
    moves: 24,
    targetScore: 4500,
    numColors: 5,
    mode: 'classic',
    cells: Array(64).fill(0),
  },
  {
    id: 'classic-2',
    title: 'Frosting Crown',
    description: 'Crack the frosted center medallion to uncover explosive cascades.',
    size: 8,
    moves: 26,
    targetScore: 6800,
    numColors: 5,
    mode: 'classic',
    cells: [
      1, 0, 0, 0, 0, 0, 0, 1,
      0, 0, 2, 2, 2, 2, 0, 0,
      0, 2, 0, 7, 0, 0, 2, 0,
      0, 2, 0, 3, 3, 0, 2, 0,
      0, 2, 0, 3, 3, 0, 2, 0,
      0, 2, 0, 0, 7, 0, 2, 0,
      0, 0, 2, 2, 2, 2, 0, 0,
      1, 0, 0, 0, 0, 0, 0, 1,
    ],
  },
  {
    id: 'classic-3',
    title: 'Wafer Fortress',
    description: 'Six vibrant candy types guarded by twin chocolate wafer walls.',
    size: 8,
    moves: 28,
    targetScore: 9500,
    numColors: 6,
    mode: 'classic',
    cells: [
      0, 0, 0, 0, 0, 0, 0, 0,
      0, 5, 0, 2, 2, 0, 6, 0,
      0, 0, 4, 3, 3, 4, 0, 0,
      0, 2, 3, 0, 0, 3, 2, 0,
      0, 2, 3, 0, 0, 3, 2, 0,
      0, 0, 4, 3, 3, 4, 0, 0,
      0, 6, 0, 2, 2, 0, 5, 0,
      0, 0, 0, 0, 0, 0, 0, 0,
    ],
  },
  {
    id: 'classic-4',
    title: 'Prism Diamond',
    description: 'Compact diamond cutout board packed with cascading power-up potential.',
    size: 8,
    moves: 25,
    targetScore: 11000,
    numColors: 5,
    mode: 'classic',
    cells: [
      1, 1, 0, 0, 0, 0, 1, 1,
      1, 0, 2, 0, 0, 2, 0, 1,
      0, 2, 0, 8, 0, 0, 2, 0,
      0, 0, 3, 0, 0, 3, 0, 0,
      0, 0, 3, 0, 0, 3, 0, 0,
      0, 2, 0, 0, 7, 0, 2, 0,
      1, 0, 2, 0, 0, 2, 0, 1,
      1, 1, 0, 0, 0, 0, 1, 1,
    ],
  },
];

export function generateDailyChallenge(dateKey: string = getTodayDateKey()): LevelDefinition {
  const seed = hashStringToSeed(`sugarpop-daily-${dateKey}`);
  const rng = createSeededRng(seed);
  const size = 8;
  const cells = Array(size * size).fill(0);

  // Symmetric carved corners for artistic daily shapes
  const shapeType = Math.floor(rng() * 3);
  if (shapeType === 0) {
    cells[0] = 1;
    cells[7] = 1;
    cells[56] = 1;
    cells[63] = 1;
  } else if (shapeType === 1) {
    cells[0] = cells[1] = cells[6] = cells[7] = 1;
    cells[56] = cells[57] = cells[62] = cells[63] = 1;
  } else {
    cells[27] = cells[28] = cells[35] = cells[36] = 4;
  }

  // Add symmetric frosting patches
  const frostPairs = 5 + Math.floor(rng() * 4);
  for (let i = 0; i < frostPairs; i++) {
    const r = Math.floor(rng() * (size / 2));
    const c = Math.floor(rng() * (size / 2));
    const layer = rng() > 0.55 ? 3 : 2;
    const coords = [
      [r, c],
      [r, size - 1 - c],
      [size - 1 - r, c],
      [size - 1 - r, size - 1 - c],
    ];
    for (const [rr, cc] of coords) {
      const idx = rr * size + cc;
      if (cells[idx] === 0) cells[idx] = layer;
    }
  }

  // Seed one exciting center power-up pair
  const rMid = 2 + Math.floor(rng() * 2);
  const cMid = 2 + Math.floor(rng() * 2);
  if (cells[rMid * size + cMid] === 0) {
    cells[rMid * size + cMid] = rng() > 0.5 ? 7 : 5;
  }
  const rMir = size - 1 - rMid;
  const cMir = size - 1 - cMid;
  if (cells[rMir * size + cMir] === 0) {
    cells[rMir * size + cMir] = rng() > 0.5 ? 6 : 8;
  }

  const moves = 22 + Math.floor(rng() * 6);
  const numColors = rng() > 0.45 ? 5 : 6;
  const targetScore = 7000 + Math.floor(rng() * 5) * 750;

  return {
    id: `daily-${dateKey}`,
    title: `Daily · ${dateKey}`,
    description: 'Same seeded board for every player worldwide today. Top the daily chart!',
    size,
    moves,
    targetScore,
    numColors,
    cells,
    seed,
    dateKey,
    mode: 'daily',
  };
}

export function createMultiplayerLevel(seed: number, durationSec = 90): LevelDefinition {
  return {
    id: `mp-${seed}`,
    title: 'Versus Sprint',
    description: `Live ${durationSec}s match! Combos launch frosting attacks at your rival.`,
    size: 8,
    moves: 99,
    targetScore: 15000,
    numColors: 5,
    cells: Array(64).fill(0),
    seed,
    mode: 'multiplayer',
  };
}

// Shareable level code encode/decode for easy exporting
export function encodeLevelCode(level: Pick<LevelDefinition, 'title' | 'size' | 'moves' | 'targetScore' | 'numColors' | 'cells'>): string {
  const payload = {
    t: level.title.slice(0, 48),
    s: level.size,
    m: level.moves,
    g: level.targetScore,
    k: level.numColors,
    c: level.cells.join(''),
  };
  try {
    return 'SP3D-' + btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  } catch {
    return '';
  }
}

export function decodeLevelCode(code: string): LevelDefinition | null {
  try {
    const clean = code.trim().replace(/^SP3D-/, '');
    const json = decodeURIComponent(escape(atob(clean)));
    const p = JSON.parse(json) as {
      t?: string;
      s?: number;
      m?: number;
      g?: number;
      k?: number;
      c?: string;
    };
    const size = Math.min(8, Math.max(6, Math.round(Number(p.s) || 8)));
    const cellsStr = String(p.c || '');
    if (cellsStr.length !== size * size) return null;
    const cells = cellsStr.split('').map((ch) => {
      const n = parseInt(ch, 10);
      return Number.isFinite(n) && n >= 0 && n <= 8 ? n : 0;
    });
    return {
      id: `imported-${Date.now()}`,
      title: String(p.t || 'Imported Level').slice(0, 48),
      description: 'Imported custom puzzle board.',
      size,
      moves: Math.min(60, Math.max(5, Math.round(Number(p.m) || 20))),
      targetScore: Math.min(100000, Math.max(500, Math.round(Number(p.g) || 5000))),
      numColors: Math.min(6, Math.max(4, Math.round(Number(p.k) || 5))),
      cells,
      mode: 'custom',
    };
  } catch {
    return null;
  }
}
