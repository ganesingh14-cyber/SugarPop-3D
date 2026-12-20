export type GameMode = 'classic' | 'daily' | 'custom' | 'multiplayer';

export type SpecialKind = 'none' | 'striped-h' | 'striped-v' | 'wrapped' | 'color-bomb';

export type BoosterKind = 'mallet' | 'row-blast' | 'prism' | 'shuffle';

export type CellKind = 'active' | 'void' | 'wafer';

export interface CandyPiece {
  id: number;
  color: number; // 0..5, or -1 for color-bomb
  special: SpecialKind;
}

export interface BoardCell {
  kind: CellKind;
  frosting: number; // 0, 1, or 2 layers
  candy: CandyPiece | null;
}

export interface LevelDefinition {
  id: string;
  title: string;
  description: string;
  size: number; // 6..8
  moves: number;
  targetScore: number;
  numColors: number; // 4..6
  cells: number[]; // flat array length == size * size
  // Cell encoding:
  // 0 = active random candy
  // 1 = void hole
  // 2 = active with frosting layer 1
  // 3 = active with frosting layer 2
  // 4 = wafer blocker (solid)
  // 5 = pre-placed horizontal striped candy
  // 6 = pre-placed vertical striped candy
  // 7 = pre-placed wrapped bomb candy
  // 8 = pre-placed color bomb
  seed?: number;
  dateKey?: string;
  mode: GameMode;
  authorName?: string;
  ownerId?: string;
  playsCount?: number;
}

export interface GameHudSnapshot {
  score: number;
  targetScore: number;
  movesLeft: number;
  maxMoves: number;
  frostingLeft: number;
  combo: number;
  maxCombo: number;
  stars: number;
  phase: 'playing' | 'won' | 'lost';
  busy: boolean;
  boosters: Record<BoosterKind, number>;
  activeBooster: BoosterKind | null;
  timeLeft?: number; // used in multiplayer sprint
  hintAvailable: boolean;
}

export interface UserProfile {
  ownerId: string;
  displayName: string;
  bestScore: number;
  gamesPlayed: number;
  wins: number;
  dailyStreak: number;
  lastDailyDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeaderboardEntry {
  id: string;
  ownerId: string;
  displayName: string;
  score: number;
  mode: GameMode;
  levelRef: string;
  dateKey: string;
  maxCombo: number;
  stars: number;
  isPublic: boolean;
  createdAtMs: number;
}

export interface CustomLevelDoc {
  id: string;
  ownerId: string;
  authorName: string;
  title: string;
  description: string;
  size: number;
  moves: number;
  targetScore: number;
  numColors: number;
  cells: number[];
  playsCount: number;
  isPublic: boolean;
  createdAtMs: number;
}

export interface MultiplayerRoomSummary {
  roomId: string;
  hostName: string;
  playerCount: number;
  mode: 'sprint';
  durationSec: number;
  status: 'waiting' | 'playing' | 'finished';
}

export interface MultiplayerPlayerState {
  id: string;
  name: string;
  color: string;
  score: number;
  combo: number;
  maxCombo: number;
  moves: number;
  connected: boolean;
  ready: boolean;
}

export interface MultiplayerRoomState {
  roomId: string;
  seed: number;
  durationSec: number;
  timeLeft: number;
  status: 'waiting' | 'countdown' | 'playing' | 'finished';
  countdown: number;
  players: MultiplayerPlayerState[];
  winnerId: string | null;
  boardSize: number;
  numColors: number;
}

export interface CandyVisualSpec {
  id: number;
  name: string;
  hex: string;
  darkHex: string;
  emissiveHex: string;
  accentHex: string;
  shape: 'youtube' | 'instagram' | 'snapchat' | 'whatsapp' | 'facebook' | 'x';
}

export const CANDY_PALETTE: CandyVisualSpec[] = [
  {
    id: 0,
    name: 'YouTube',
    hex: '#ef4444',
    darkHex: '#b91c1c',
    emissiveHex: '#7f1d1d',
    accentHex: '#ffffff',
    shape: 'youtube',
  },
  {
    id: 1,
    name: 'Instagram',
    hex: '#e1306c',
    darkHex: '#a21caf',
    emissiveHex: '#701a75',
    accentHex: '#ffffff',
    shape: 'instagram',
  },
  {
    id: 2,
    name: 'Snapchat',
    hex: '#facc15',
    darkHex: '#ca8a04',
    emissiveHex: '#713f12',
    accentHex: '#ffffff',
    shape: 'snapchat',
  },
  {
    id: 3,
    name: 'WhatsApp',
    hex: '#22c55e',
    darkHex: '#15803d',
    emissiveHex: '#14532d',
    accentHex: '#ffffff',
    shape: 'whatsapp',
  },
  {
    id: 4,
    name: 'Facebook',
    hex: '#1877f2',
    darkHex: '#1d4ed8',
    emissiveHex: '#1e3a8a',
    accentHex: '#ffffff',
    shape: 'facebook',
  },
  {
    id: 5,
    name: 'X',
    hex: '#18181b',
    darkHex: '#09090b',
    emissiveHex: '#27272a',
    accentHex: '#ffffff',
    shape: 'x',
  },
];

export const CELL_LABELS: Record<number, { label: string; short: string; color: string }> = {
  0: { label: 'Candy Tile', short: 'C', color: '#fdf2f8' },
  1: { label: 'Void Hole', short: '·', color: '#1e1b2e' },
  2: { label: 'Frosting x1', short: 'F1', color: '#bae6fd' },
  3: { label: 'Frosting x2', short: 'F2', color: '#38bdf8' },
  4: { label: 'Wafer Block', short: 'W', color: '#92400e' },
  5: { label: 'Stripe H', short: '↔', color: '#fb7185' },
  6: { label: 'Stripe V', short: '↕', color: '#f97316' },
  7: { label: 'Bomb Wrap', short: 'B', color: '#facc15' },
  8: { label: 'Color Bomb', short: '★', color: '#8b5cf6' },
};
