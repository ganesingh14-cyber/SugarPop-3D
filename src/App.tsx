import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Moon, Star, Sun, Volume2, VolumeX } from 'lucide-react';
import { auth, testFirestoreConnection } from './firebase/config';
import {
  incrementCustomLevelPlay,
  recordMatchResult,
} from './firebase/service';
import { CandySceneController } from './game/CandySceneController';
import {
  CLASSIC_LEVELS,
  createMultiplayerLevel,
  generateDailyChallenge,
  getTodayDateKey,
} from './game/levels';
import { MultiplayerClient } from './game/multiplayerClient';
import { soundEngine } from './game/soundEngine';
import type {
  GameHudSnapshot,
  GameMode,
  LevelDefinition,
  MultiplayerRoomState,
  MultiplayerRoomSummary,
} from './game/types';
import { LevelEditorModal } from './components/LevelEditorModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { MultiplayerModal } from './components/MultiplayerModal';

interface FloatingCombo {
  id: number;
  label: string;
  points: number;
  combo: number;
  x: number;
  y: number;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected error' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center bg-[#fff1f5] p-6 text-center text-[#241b35]">
          <h1 className="font-display text-2xl font-bold">Something went wrong</h1>
          <p className="mt-2 max-w-md text-sm text-slate-600">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-xl bg-[#e11d48] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Reload Game
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const DEFAULT_HUD: GameHudSnapshot = {
  score: 0,
  targetScore: CLASSIC_LEVELS[0].targetScore,
  movesLeft: CLASSIC_LEVELS[0].moves,
  maxMoves: CLASSIC_LEVELS[0].moves,
  frostingLeft: 0,
  combo: 0,
  maxCombo: 0,
  stars: 0,
  phase: 'playing',
  busy: false,
  boosters: { mallet: 2, 'row-blast': 1, prism: 1, shuffle: 2 },
  activeBooster: null,
  hintAvailable: true,
};

function SugarPopApp() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CandySceneController | null>(null);
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const comboIdRef = useRef(1);
  const currentLevelRef = useRef<LevelDefinition>(CLASSIC_LEVELS[0]);
  const userRef = useRef<User | null>(null);
  const submittedMatchRef = useRef<string>('');
  const prevRoomStatusRef = useRef<string>('');
  const prevRoomSeedRef = useRef<number>(0);

  // Auth & toast state
  const [user, setUser] = useState<User | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Game & HUD state
  const [currentLevel, setCurrentLevel] = useState<LevelDefinition>(CLASSIC_LEVELS[0]);
  const [classicIdx, setClassicIdx] = useState(0);
  const [hud, setHud] = useState<GameHudSnapshot>(DEFAULT_HUD);
  const [combos, setCombos] = useState<FloatingCombo[]>([]);
  const [muted, setMuted] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [viewMode, setViewMode] = useState<'3d' | 'top'>('3d');

  // Modals
  const [editorOpen, setEditorOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardFilter, setLeaderboardFilter] = useState<'all' | GameMode>('all');
  const [multiplayerOpen, setMultiplayerOpen] = useState(false);

  // Multiplayer state
  const [mpConnected, setMpConnected] = useState(false);
  const [lobbyRooms, setLobbyRooms] = useState<MultiplayerRoomSummary[]>([]);
  const [mpRoom, setMpRoom] = useState<MultiplayerRoomState | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    currentLevelRef.current = currentLevel;
  }, [currentLevel]);

  // Firebase auth + startup connection test
  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
    });
    return unsub;
  }, []);

  // Load a specific level into the 3D engine
  const launchLevel = useCallback((level: LevelDefinition, seedOverride?: number) => {
    currentLevelRef.current = level;
    setCurrentLevel(level);
    submittedMatchRef.current = '';
    if (engineRef.current) {
      engineRef.current.loadLevel(level, seedOverride);
    }
    if (level.mode === 'custom' && level.id.startsWith('lvl_')) {
      void incrementCustomLevelPlay(level.id);
    }
  }, []);

  // Initialize Three.js 3D Engine ONCE
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const controller = new CandySceneController(mount, CLASSIC_LEVELS[0], {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onComboEvent: (label, points, combo, x, y) => {
        const id = comboIdRef.current++;
        setCombos((prev) => [...prev.slice(-4), { id, label, points, combo, x, y }]);
        window.setTimeout(() => {
          setCombos((prev) => prev.filter((c) => c.id !== id));
        }, 1050);
      },
      onMoveScored: (deltaScore, combo, clearedCount) => {
        if (currentLevelRef.current.mode === 'multiplayer') {
          mpClientRef.current?.sendScore(deltaScore, combo, clearedCount);
        }
      },
      onGameEnd: (phase, score, maxCombo, stars) => {
        const u = userRef.current;
        const lvl = currentLevelRef.current;
        const key = `${lvl.id}_${score}_${maxCombo}`;
        if (u && lvl.mode !== 'multiplayer' && submittedMatchRef.current !== key) {
          submittedMatchRef.current = key;
          void recordMatchResult({
            user: u,
            score,
            mode: lvl.mode,
            levelRef: lvl.id,
            maxCombo,
            stars,
            won: phase === 'won',
            dateKey: lvl.dateKey || '',
          })
            .then(() => showToast('Score saved to Online Leaderboard!'))
            .catch(() => {});
        }
      },
      onBoosterError: (msg) => showToast(msg),
    });
    engineRef.current = controller;

    return () => {
      controller.dispose();
      engineRef.current = null;
    };
  }, [showToast]);

  // Initialize WebSocket Multiplayer client
  useEffect(() => {
    const client = new MultiplayerClient({
      onStatusChange: (ok) => setMpConnected(ok),
      onLobbyUpdate: (rooms) => setLobbyRooms(rooms),
      onRoomJoined: (_roomId, _pid, room) => {
        setMpError(null);
        setMpRoom(room);
      },
      onRoomState: (room) => {
        setMpRoom(room);
        const prevStatus = prevRoomStatusRef.current;
        const prevSeed = prevRoomSeedRef.current;
        prevRoomStatusRef.current = room.status;
        prevRoomSeedRef.current = room.seed;

        if ((room.status === 'countdown' || room.status === 'playing') && prevSeed !== room.seed) {
          setMultiplayerOpen(false);
          const mpLvl = createMultiplayerLevel(room.seed, room.durationSec);
          launchLevel(mpLvl, room.seed);
          showToast('Live Versus Sprint starting!');
        }
        if (room.status === 'finished' && prevStatus === 'playing') {
          engineRef.current?.forceTimeUp();
          const me = room.players.find((p) => p.id === client.getPlayerId());
          const won = room.winnerId === client.getPlayerId();
          if (me && userRef.current) {
            void recordMatchResult({
              user: userRef.current,
              score: me.score,
              mode: 'multiplayer',
              levelRef: `mp-${room.roomId}`,
              maxCombo: me.maxCombo,
              stars: won ? 3 : 1,
              won,
            }).catch(() => {});
          }
          if (won) soundEngine.playWin();
          else soundEngine.playLose();
        }
      },
      onAttackReceived: (fromName, frostCount) => {
        engineRef.current?.receiveAttackFrost(frostCount);
        showToast(`${fromName} dropped ${frostCount} frosting tile${frostCount > 1 ? 's' : ''}!`);
      },
      onError: (msg) => setMpError(msg),
    });
    mpClientRef.current = client;
    client.connect();

    return () => {
      client.disconnect();
      mpClientRef.current = null;
    };
  }, [launchLevel, showToast]);

  const handleStartDaily = () => {
    if (mpRoom) {
      mpClientRef.current?.leaveRoom();
      setMpRoom(null);
    }
    const daily = generateDailyChallenge(getTodayDateKey());
    launchLevel(daily);
    showToast(`Daily Challenge · ${daily.dateKey}`);
  };

  const handleStartClassic = (idx = classicIdx) => {
    if (mpRoom) {
      mpClientRef.current?.leaveRoom();
      setMpRoom(null);
    }
    setClassicIdx(idx);
    launchLevel(CLASSIC_LEVELS[idx]);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleToggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle('dark', next);
    engineRef.current?.setDisplayMode(next);
  };

  const handleToggleViewMode = () => {
    const next: '3d' | 'top' = viewMode === '3d' ? 'top' : '3d';
    setViewMode(next);
    engineRef.current?.setViewMode(next);
  };

  const handleLeaveMultiplayer = () => {
    mpClientRef.current?.leaveRoom();
    setMpRoom(null);
    handleStartClassic(0);
  };

  // Quiet keyboard shortcuts: H for hint, R for restart
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') engineRef.current?.showHintNow();
      if (e.key === 'r' || e.key === 'R') launchLevel(currentLevelRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [launchLevel]);

  const progressPct = Math.min(100, Math.round((hud.score / Math.max(1, hud.targetScore)) * 100));
  const myMpId = mpClientRef.current?.getPlayerId();
  const mePlayer = mpRoom?.players.find((p) => p.id === myMpId) || null;
  const rivalPlayer = mpRoom?.players.find((p) => p.id !== myMpId) || null;

  const isMpFinished = currentLevel.mode === 'multiplayer' && mpRoom?.status === 'finished';
  const showEndModal = (hud.phase !== 'playing' && currentLevel.mode !== 'multiplayer') || isMpFinished;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#fce7f3] dark:bg-[#120e24] select-none transition-colors duration-200">
      {/* Isolated full-viewport 3D WebGL canvas */}
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

      {/* Floating 3D-projected combo popups */}
      <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
        {combos.map((c) => (
          <div
            key={c.id}
            style={{ left: c.x, top: c.y }}
            className="animate-combo-pop absolute whitespace-nowrap text-center"
          >
            <div className="font-display text-2xl font-bold text-white drop-shadow-[0_2px_6px_rgba(190,18,60,0.65)]">
              {c.label}
            </div>
            {c.combo >= 2 && (
              <div className="font-mono-num text-xs font-bold text-amber-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]">
                {c.combo}x · +{c.points}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Top Bar (Clean single row with Wordmark — Nav — Display/Audio/New Game) */}
      <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between gap-6 border-b border-pink-200/70 dark:border-white/10 bg-white/94 dark:bg-[#18122b]/94 px-5 shadow-xs transition-colors">
        <button
          type="button"
          onClick={() => handleStartClassic(0)}
          className="font-display text-xl font-bold tracking-tight text-[#be123c] dark:text-[#fb7185] whitespace-nowrap shrink-0"
        >
          SugarPop 3D
        </button>

        <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-600 dark:text-slate-300">
          <button
            type="button"
            onClick={() => handleStartClassic(classicIdx)}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#be123c] dark:hover:text-[#fb7185] ${
              currentLevel.mode === 'classic' ? 'text-[#be123c] dark:text-[#fb7185] underline underline-offset-4' : ''
            }`}
          >
            Play
          </button>
          <button
            type="button"
            onClick={handleStartDaily}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#be123c] dark:hover:text-[#fb7185] ${
              currentLevel.mode === 'daily' ? 'text-[#be123c] dark:text-[#fb7185] underline underline-offset-4' : ''
            }`}
          >
            Daily
          </button>
          <button
            type="button"
            onClick={() => setEditorOpen(true)}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#be123c] dark:hover:text-[#fb7185]"
          >
            Editor
          </button>
          <button
            type="button"
            onClick={() => {
              setLeaderboardFilter(currentLevel.mode === 'daily' ? 'daily' : 'all');
              setLeaderboardOpen(true);
            }}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#be123c] dark:hover:text-[#fb7185]"
          >
            Leaderboard
          </button>
          <button
            type="button"
            onClick={() => setMultiplayerOpen(true)}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#be123c] dark:hover:text-[#fb7185] ${
              currentLevel.mode === 'multiplayer' ? 'text-[#be123c] dark:text-[#fb7185] underline underline-offset-4' : ''
            }`}
          >
            Multiplayer
          </button>
        </nav>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleViewMode}
            title="Switch between 3D and Top view"
            className="inline-flex h-9 items-center rounded-xl bg-slate-100 dark:bg-white/10 px-3 text-xs font-semibold text-slate-700 dark:text-slate-100 transition-colors hover:bg-slate-200 dark:hover:bg-white/20 whitespace-nowrap shrink-0"
          >
            {viewMode === '3d' ? 'Top View' : '3D View'}
          </button>
          <button
            type="button"
            onClick={handleToggleDarkMode}
            title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-amber-300 transition-colors hover:bg-slate-200 dark:hover:bg-white/20 shrink-0"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleToggleMute}
            title={muted ? 'Unmute sound' : 'Mute sound'}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-100 transition-colors hover:bg-slate-200 dark:hover:bg-white/20 shrink-0"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => launchLevel(currentLevel)}
            className="inline-flex h-9 items-center rounded-xl bg-[#e11d48] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#be123c] whitespace-nowrap shrink-0"
          >
            New Game
          </button>
        </div>
      </header>

      {/* Sleek Centered Top Score Bar */}
      <div className="fixed left-1/2 top-[64px] z-20 flex -translate-x-1/2 items-center gap-4 sm:gap-6 rounded-2xl border border-pink-100 dark:border-white/10 bg-white/95 dark:bg-[#1b1433]/95 px-5 py-2.5 shadow-md max-w-[94vw] transition-colors">
        <div className="min-w-0 hidden sm:block">
          <h1 className="truncate font-display text-sm font-bold leading-tight text-[#241b35] dark:text-white">
            {currentLevel.title}
          </h1>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {currentLevel.mode === 'multiplayer'
              ? `Room ${mpRoom?.roomId || ''}`
              : `${hud.frostingLeft} frost left`}
          </p>
        </div>

        <div className="hidden h-7 w-px bg-pink-100 dark:bg-white/10 sm:block" />

        <div className="flex items-baseline gap-2 shrink-0">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Score</span>
          <span className="font-mono-num text-xl font-bold leading-none text-[#be123c] dark:text-[#fb7185]">
            {hud.score.toLocaleString()}
          </span>
        </div>

        {currentLevel.mode !== 'multiplayer' && (
          <div className="hidden w-32 md:flex flex-col gap-1 shrink-0">
            <div className="h-2 w-full overflow-hidden rounded-full bg-pink-100 dark:bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#f43f5e] to-[#f59e0b] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              <span>Goal</span>
              <span className="font-mono-num">{hud.targetScore.toLocaleString()}</span>
            </div>
          </div>
        )}

        <div className="flex items-baseline gap-2 shrink-0">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {currentLevel.mode === 'multiplayer' ? 'Time' : 'Moves'}
          </span>
          <span className="font-mono-num text-xl font-bold leading-none text-[#241b35] dark:text-white">
            {currentLevel.mode === 'multiplayer' ? `${mpRoom?.timeLeft ?? 0}s` : hud.movesLeft}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {[1, 2, 3].map((s) => (
            <Star
              key={s}
              className={`h-4 w-4 ${
                hud.stars >= s ? 'fill-amber-400 text-amber-500' : 'text-slate-300 dark:text-slate-600'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Live Multiplayer Opponent Score Card (Top-Right, only in active multiplayer) */}
      {currentLevel.mode === 'multiplayer' && mpRoom && (
        <div className="fixed right-4 top-[68px] z-20 w-[210px] rounded-2xl border border-sky-100 bg-white/92 p-3.5 shadow-md">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Live Versus</span>
            <button
              type="button"
              onClick={handleLeaveMultiplayer}
              className="text-rose-600 hover:underline"
            >
              Leave
            </button>
          </div>
          <div className="mt-2 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="truncate text-[#241b35]">{mePlayer?.name || 'You'} (You)</span>
              <span className="font-mono-num text-[#be123c]">
                {(mePlayer?.score ?? hud.score).toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="truncate text-slate-600">{rivalPlayer?.name || 'Rival'}</span>
              <span className="font-mono-num text-sky-600">
                {(rivalPlayer?.score ?? 0).toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Multiplayer Countdown Overlay */}
      {mpRoom?.status === 'countdown' && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-black/20">
          <div className="rounded-3xl bg-white/95 px-12 py-8 text-center shadow-2xl">
            <div className="text-xs font-semibold text-slate-500">Versus Sprint Starts In</div>
            <div className="font-display text-7xl font-bold text-[#e11d48]">{mpRoom.countdown}</div>
          </div>
        </div>
      )}

      {/* Active Booster Instruction Banner */}
      {hud.activeBooster && (
        <div className="fixed left-1/2 top-[68px] z-30 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-lg">
          Click any tile on the board to use{' '}
          <span className="capitalize text-amber-300">{hud.activeBooster.replace('-', ' ')}</span> ·{' '}
          <button
            type="button"
            onClick={() => engineRef.current?.activateBooster(hud.activeBooster!)}
            className="underline"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Notification Toast */}
      {toast && (
        <div className="pointer-events-none fixed left-1/2 top-[128px] z-50 -translate-x-1/2 rounded-xl bg-[#241b35] px-4 py-2 text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Match Complete / Victory / Multiplayer Results Overlay */}
      {showEndModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#1e1530]/55 p-4">
          <div className="w-full max-w-md rounded-2xl border border-pink-100 bg-white p-6 text-center text-[#241b35] shadow-2xl">
            <h2 className="font-display text-3xl font-bold text-[#be123c]">
              {isMpFinished
                ? mpRoom?.winnerId === 'draw'
                  ? 'Tie Game!'
                  : mpRoom?.winnerId === myMpId
                  ? 'Victory!'
                  : 'Good Match!'
                : hud.phase === 'won'
                ? 'Level Clear!'
                : 'Out of Moves'}
            </h2>
            <p className="mt-1 text-xs text-slate-500">{currentLevel.title}</p>

            {!isMpFinished && (
              <div className="mt-4 flex justify-center gap-2">
                {[1, 2, 3].map((s) => (
                  <Star
                    key={s}
                    className={`h-8 w-8 ${
                      hud.stars >= s ? 'fill-amber-400 text-amber-500' : 'text-slate-200'
                    }`}
                  />
                ))}
              </div>
            )}

            <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3.5">
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Final Score</div>
                <div className="font-mono-num text-2xl font-bold text-[#241b35]">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Max Combo</div>
                <div className="font-mono-num text-2xl font-bold text-[#be123c]">
                  {hud.maxCombo}x
                </div>
              </div>
            </div>

            <div className="mt-6 flex gap-2">
              {isMpFinished ? (
                <>
                  <button
                    type="button"
                    onClick={handleLeaveMultiplayer}
                    className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Exit
                  </button>
                  <button
                    type="button"
                    onClick={() => mpClientRef.current?.requestRematch()}
                    className="flex-1 rounded-xl bg-[#e11d48] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#be123c]"
                  >
                    Rematch
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => launchLevel(currentLevel)}
                    className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Replay
                  </button>
                  {hud.phase === 'won' && currentLevel.mode === 'classic' ? (
                    <button
                      type="button"
                      onClick={() => handleStartClassic((classicIdx + 1) % CLASSIC_LEVELS.length)}
                      className="flex-1 rounded-xl bg-[#e11d48] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#be123c]"
                    >
                      Next Level
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setLeaderboardFilter(currentLevel.mode === 'daily' ? 'daily' : 'all');
                        setLeaderboardOpen(true);
                      }}
                      className="flex-1 rounded-xl bg-[#e11d48] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#be123c]"
                    >
                      Leaderboard
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <LevelEditorModal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        user={user}
        onPlayLevel={(lvl) => {
          if (mpRoom) {
            mpClientRef.current?.leaveRoom();
            setMpRoom(null);
          }
          launchLevel(lvl);
        }}
        onToast={showToast}
      />

      <LeaderboardModal
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        user={user}
        initialFilter={leaderboardFilter}
      />

      <MultiplayerModal
        open={multiplayerOpen}
        onClose={() => setMultiplayerOpen(false)}
        connected={mpConnected}
        playerNameDefault={user?.displayName || 'Sugar Player'}
        lobbyRooms={lobbyRooms}
        currentRoom={mpRoom}
        error={mpError}
        onCreateRoom={(name, dur) => mpClientRef.current?.createRoom(name, dur)}
        onJoinRoom={(code, name) => mpClientRef.current?.joinRoom(code, name)}
        onLeaveRoom={handleLeaveMultiplayer}
        onToast={showToast}
      />
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <SugarPopApp />
    </AppErrorBoundary>
  );
}
