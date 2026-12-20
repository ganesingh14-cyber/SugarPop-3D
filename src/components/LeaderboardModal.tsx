import React, { useEffect, useState } from 'react';
import { RefreshCw, Trophy, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { GameMode, LeaderboardEntry } from '../game/types';
import { fetchLeaderboard } from '../firebase/service';
import { getTodayDateKey } from '../game/levels';

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  initialFilter?: 'all' | GameMode;
}

const FILTERS: { id: 'all' | GameMode; label: string }[] = [
  { id: 'all', label: 'Global' },
  { id: 'daily', label: 'Daily' },
  { id: 'classic', label: 'Classic' },
  { id: 'custom', label: 'Custom' },
  { id: 'multiplayer', label: 'Versus' },
];

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  open,
  onClose,
  user,
  initialFilter = 'all',
}) => {
  const [filter, setFilter] = useState<'all' | GameMode>(initialFilter);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const today = getTodayDateKey();

  const load = async (target: 'all' | GameMode) => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchLeaderboard(target, target === 'daily' ? today : undefined);
      setEntries(list);
    } catch {
      setError('Unable to load online scores right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setFilter(initialFilter);
    void load(initialFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFilter]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e1530]/60 p-4">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-pink-100 bg-white text-[#241b35] shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-amber-500" />
            <div>
              <h2 className="font-display text-xl font-bold leading-tight">Online Leaderboards</h2>
              <p className="text-xs text-slate-500">
                {filter === 'daily' ? `Today's challenge · ${today}` : 'Top verified player scores'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void load(filter)}
              aria-label="Refresh scores"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close leaderboards"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Filter bar */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-100 bg-slate-50/60 px-6 py-2.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFilter(f.id);
                void load(f.id);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filter === f.id
                  ? 'bg-white text-[#be123c] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Score Table */}
        <div className="sugar-scroll flex-1 overflow-y-auto px-6 py-4">
          {error && (
            <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
          {loading ? (
            <div className="py-14 text-center text-sm text-slate-500">Loading rankings...</div>
          ) : entries.length === 0 ? (
            <div className="py-14 text-center">
              <p className="font-display text-lg font-semibold text-slate-800">No scores posted yet</p>
              <p className="mt-1 text-sm text-slate-500">
                Complete a match to claim rank #1.
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-semibold text-slate-500">
                  <th className="py-2 pr-3">Rank</th>
                  <th className="py-2 pr-3">Player</th>
                  <th className="py-2 pr-3">Mode</th>
                  <th className="py-2 pr-3 text-right">Combo</th>
                  <th className="py-2 text-right">Score</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry, idx) => {
                  const isMe = user?.uid === entry.ownerId;
                  return (
                    <tr
                      key={entry.id}
                      className={`border-b border-slate-100/80 last:border-0 ${
                        isMe ? 'bg-pink-50/70' : ''
                      }`}
                    >
                      <td className="py-3 pr-3 font-mono-num font-bold text-slate-600">
                        {idx === 0 ? '1st' : idx === 1 ? '2nd' : idx === 2 ? '3rd' : `#${idx + 1}`}
                      </td>
                      <td className="py-3 pr-3 font-semibold text-[#241b35]">
                        {entry.displayName}
                        {isMe ? ' (You)' : ''}
                      </td>
                      <td className="py-3 pr-3 text-xs capitalize text-slate-500">{entry.mode}</td>
                      <td className="py-3 pr-3 text-right font-mono-num text-xs text-slate-600">
                        {entry.maxCombo}x
                      </td>
                      <td className="py-3 text-right font-mono-num font-bold text-[#be123c]">
                        {entry.score.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
