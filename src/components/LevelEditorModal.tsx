import React, { useEffect, useState } from 'react';
import { Copy, Play, Trash2, Upload, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { CELL_LABELS, CustomLevelDoc, LevelDefinition } from '../game/types';
import { decodeLevelCode, encodeLevelCode } from '../game/levels';
import {
  customLevelDocToDefinition,
  fetchPublicCustomLevels,
  publishCustomLevel,
  removeCustomLevel,
} from '../firebase/service';

interface LevelEditorModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  onPlayLevel: (level: LevelDefinition) => void;
  onToast: (msg: string) => void;
}

const BRUSHES = [0, 1, 2, 3, 4, 5, 6, 7, 8];

export const LevelEditorModal: React.FC<LevelEditorModalProps> = ({
  open,
  onClose,
  user,
  onPlayLevel,
  onToast,
}) => {
  const [tab, setTab] = useState<'build' | 'community'>('build');
  const [title, setTitle] = useState('Caramel Swirl');
  const [description, setDescription] = useState('Custom candy board with frosty corners.');
  const [size, setSize] = useState(8);
  const [moves, setMoves] = useState(24);
  const [targetScore, setTargetScore] = useState(6000);
  const [numColors, setNumColors] = useState(5);
  const [cells, setCells] = useState<number[]>(() => Array(64).fill(0));
  const [brush, setBrush] = useState(2);
  const [painting, setPainting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importCode, setImportCode] = useState('');

  const [communityLevels, setCommunityLevels] = useState<CustomLevelDoc[]>([]);
  const [loadingLevels, setLoadingLevels] = useState(false);

  useEffect(() => {
    if (!open || tab !== 'community') return;
    let active = true;
    setLoadingLevels(true);
    setError(null);
    fetchPublicCustomLevels()
      .then((list) => {
        if (active) setCommunityLevels(list);
      })
      .catch(() => {
        if (active) setError('Could not load community levels right now.');
      })
      .finally(() => {
        if (active) setLoadingLevels(false);
      });
    return () => {
      active = false;
    };
  }, [open, tab]);

  if (!open) return null;

  const resizeGrid = (nextSize: number) => {
    setSize(nextSize);
    setCells(Array(nextSize * nextSize).fill(0));
  };

  const paintCell = (idx: number) => {
    setCells((prev) => {
      const next = [...prev];
      next[idx] = brush;
      return next;
    });
  };

  const handlePlaytest = () => {
    const level: LevelDefinition = {
      id: `draft-${Date.now()}`,
      title: title.trim() || 'Draft Board',
      description: description.trim(),
      size,
      moves,
      targetScore,
      numColors,
      cells: [...cells],
      mode: 'custom',
      authorName: user?.displayName || 'You',
    };
    onPlayLevel(level);
    onClose();
  };

  const handlePublish = async () => {
    if (!user) {
      await handleCopyCode();
      setError('Copied share code. Copy and send it to friends to play your custom board.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await publishCustomLevel({
        user,
        title,
        description,
        size,
        moves,
        targetScore,
        numColors,
        cells,
        isPublic: true,
      });
      onToast('Level published to community gallery.');
      setTab('community');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to publish level.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyCode = async () => {
    const code = encodeLevelCode({ title, size, moves, targetScore, numColors, cells });
    try {
      await navigator.clipboard.writeText(code);
      onToast('Level share code copied.');
    } catch {
      onToast('Ready to copy code.');
    }
  };

  const handleImport = () => {
    const decoded = decodeLevelCode(importCode);
    if (!decoded) {
      setError('Invalid level share code.');
      return;
    }
    setTitle(decoded.title);
    setSize(decoded.size);
    setMoves(decoded.moves);
    setTargetScore(decoded.targetScore);
    setNumColors(decoded.numColors);
    setCells(decoded.cells);
    setImportCode('');
    setError(null);
    onToast(`Loaded "${decoded.title}" into editor.`);
  };

  const handleDelete = async (id: string) => {
    try {
      await removeCustomLevel(id);
      setCommunityLevels((prev) => prev.filter((l) => l.id !== id));
      onToast('Level deleted.');
    } catch {
      setError('Could not delete this level.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e1530]/60 p-4"
      onPointerUp={() => setPainting(false)}
    >
      <div className="sugar-scroll flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white text-[#241b35] shadow-2xl border border-pink-100">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#241b35]">Level Editor</h2>
            <p className="text-xs text-slate-500">
              Design custom 3D boards · Playtest live · Publish to community
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setTab('build')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  tab === 'build' ? 'bg-white text-[#be123c] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Design Board
              </button>
              <button
                type="button"
                onClick={() => setTab('community')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  tab === 'community' ? 'bg-white text-[#be123c] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Community
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close level editor"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="sugar-scroll flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {tab === 'build' ? (
            <div className="grid gap-6 md:grid-cols-[1.1fr_0.9fr]">
              {/* Left: Paint Grid */}
              <div className="flex flex-col items-center gap-4">
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {BRUSHES.map((b) => {
                    const meta = CELL_LABELS[b];
                    const active = brush === b;
                    return (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setBrush(b)}
                        title={meta.label}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-all whitespace-nowrap ${
                          active
                            ? 'border-rose-500 bg-rose-50 text-rose-700 shadow-sm'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <span
                          className="inline-flex h-4 w-4 items-center justify-center rounded text-[10px] font-bold"
                          style={{
                            backgroundColor: meta.color,
                            color: b === 1 || b === 4 || b === 8 ? '#fff' : '#241b35',
                          }}
                        >
                          {meta.short}
                        </span>
                        <span>{meta.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div
                  className="grid select-none gap-1.5 rounded-2xl bg-[#fce7f3] p-3"
                  style={{
                    gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`,
                    width: 'min(100%, 380px)',
                  }}
                >
                  {cells.map((val, idx) => {
                    const meta = CELL_LABELS[val] || CELL_LABELS[0];
                    return (
                      <button
                        key={idx}
                        type="button"
                        onPointerDown={() => {
                          setPainting(true);
                          paintCell(idx);
                        }}
                        onPointerEnter={() => {
                          if (painting) paintCell(idx);
                        }}
                        className="aspect-square rounded-lg border border-white/70 text-xs font-bold shadow-xs transition-transform active:scale-95"
                        style={{
                          backgroundColor: meta.color,
                          color: val === 1 || val === 4 || val === 8 ? '#ffffff' : '#241b35',
                        }}
                        title={meta.label}
                      >
                        {val === 0 ? '' : meta.short}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCells(Array(size * size).fill(0))}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Clear All
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy Code
                  </button>
                </div>
              </div>

              {/* Right: Settings & Publish */}
              <div className="flex flex-col gap-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Level Title</label>
                  <input
                    type="text"
                    value={title}
                    maxLength={48}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                    placeholder="My Sweet Puzzle"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Short Description</label>
                  <input
                    type="text"
                    value={description}
                    maxLength={160}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                    placeholder="Tip for beating this board"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">Grid Size</label>
                    <div className="flex gap-1">
                      {[6, 7, 8].map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => resizeGrid(s)}
                          className={`flex-1 rounded-lg border py-1.5 text-xs font-semibold ${
                            size === s
                              ? 'border-rose-500 bg-rose-50 text-rose-700'
                              : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          {s}×{s}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">Candy Colors</label>
                    <div className="flex gap-1">
                      {[4, 5, 6].map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setNumColors(k)}
                          className={`flex-1 rounded-lg border py-1.5 text-xs font-semibold ${
                            numColors === k
                              ? 'border-rose-500 bg-rose-50 text-rose-700'
                              : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Moves ({moves})
                    </label>
                    <input
                      type="range"
                      min={5}
                      max={60}
                      value={moves}
                      onChange={(e) => setMoves(Number(e.target.value))}
                      className="w-full accent-rose-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Target ({targetScore.toLocaleString()})
                    </label>
                    <input
                      type="range"
                      min={1000}
                      max={30000}
                      step={500}
                      value={targetScore}
                      onChange={(e) => setTargetScore(Number(e.target.value))}
                      className="w-full accent-rose-500"
                    />
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-3">
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Import Share Code
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={importCode}
                      onChange={(e) => setImportCode(e.target.value)}
                      placeholder="SP3D-..."
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleImport}
                      className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      Load
                    </button>
                  </div>
                </div>

                <div className="mt-auto flex flex-col gap-2 pt-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={handlePlaytest}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Play className="h-4 w-4" />
                    Playtest 3D
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handlePublish()}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#e11d48] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#be123c] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Upload className="h-4 w-4" />
                    {saving ? 'Saving...' : user ? 'Publish' : 'Save & Copy Code'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {loadingLevels ? (
                <div className="py-12 text-center text-sm text-slate-500">Loading community boards...</div>
              ) : communityLevels.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="font-display text-lg font-semibold text-slate-800">No community levels yet</p>
                  <p className="mt-1 text-sm text-slate-500">
                    Be the first player to design and publish a custom 3D candy board.
                  </p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {communityLevels.map((lvl) => (
                    <div
                      key={lvl.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                    >
                      <div className="min-w-0">
                        <h3 className="truncate font-display text-base font-bold text-[#241b35]">
                          {lvl.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {lvl.authorName} · {lvl.size}×{lvl.size} · {lvl.moves} moves ·{' '}
                          <span className="font-mono-num">{lvl.targetScore.toLocaleString()}</span> pts
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {user && user.uid === lvl.ownerId && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(lvl.id)}
                            aria-label="Delete level"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onPlayLevel(customLevelDocToDefinition(lvl));
                            onClose();
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#e11d48] px-3.5 text-xs font-semibold text-white hover:bg-[#be123c] whitespace-nowrap"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Play
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
