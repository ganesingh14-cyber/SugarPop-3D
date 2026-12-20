import React, { useState } from 'react';
import { Copy, Users, X } from 'lucide-react';
import type { MultiplayerRoomState, MultiplayerRoomSummary } from '../game/types';

interface MultiplayerModalProps {
  open: boolean;
  onClose: () => void;
  connected: boolean;
  playerNameDefault: string;
  lobbyRooms: MultiplayerRoomSummary[];
  currentRoom: MultiplayerRoomState | null;
  error: string | null;
  onCreateRoom: (name: string, durationSec: number) => void;
  onJoinRoom: (roomId: string, name: string) => void;
  onLeaveRoom: () => void;
  onToast: (msg: string) => void;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  open,
  onClose,
  connected,
  playerNameDefault,
  lobbyRooms,
  currentRoom,
  error,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToast,
}) => {
  const [name, setName] = useState(playerNameDefault || 'Sugar Player');
  const [joinCode, setJoinCode] = useState('');
  const [durationSec, setDurationSec] = useState(90);

  if (!open) return null;

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onToast(`Room code ${code} copied.`);
    } catch {
      onToast(`Room code: ${code}`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e1530]/60 p-4">
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-pink-100 bg-white text-[#241b35] shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-sky-500" />
            <div>
              <h2 className="font-display text-xl font-bold leading-tight">Live Multiplayer</h2>
              <p className="text-xs text-slate-500">
                {connected ? 'Connected to live game server' : 'Reconnecting to server...'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close multiplayer lobby"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="sugar-scroll flex-1 space-y-5 overflow-y-auto p-6">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {currentRoom && currentRoom.status === 'waiting' ? (
            <div className="flex flex-col items-center rounded-2xl border border-sky-100 bg-sky-50/70 p-6 text-center">
              <p className="text-xs font-semibold text-sky-700">Waiting for opponent to join</p>
              <div className="mt-2 flex items-center gap-2">
                <span className="font-mono-num text-3xl font-bold tracking-widest text-[#241b35]">
                  {currentRoom.roomId}
                </span>
                <button
                  type="button"
                  onClick={() => void copyCode(currentRoom.roomId)}
                  aria-label="Copy room code"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-600 shadow-xs hover:text-sky-600"
                >
                  <Copy className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-3 max-w-xs text-xs text-slate-600">
                Share this room code with a friend or open a second tab to start the {currentRoom.durationSec}s Versus Sprint immediately.
              </p>
              <button
                type="button"
                onClick={onLeaveRoom}
                className="mt-5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Leave Room
              </button>
            </div>
          ) : (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Display Name</label>
                <input
                  type="text"
                  maxLength={28}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900"
                  placeholder="Enter your player name"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <h3 className="font-display text-base font-bold text-[#241b35]">Create Match</h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Same seeded board. Big combos send frosting to your rival.
                  </p>
                  <div className="mt-3 flex gap-1">
                    {[60, 90, 120].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDurationSec(d)}
                        className={`flex-1 rounded-lg border py-1.5 text-xs font-semibold ${
                          durationSec === d
                            ? 'border-rose-500 bg-white text-rose-700'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        {d}s
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={!connected}
                    onClick={() => onCreateRoom(name.trim() || 'Sugar Host', durationSec)}
                    className="mt-3 w-full rounded-xl bg-[#e11d48] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#be123c] disabled:opacity-50"
                  >
                    Create Room
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <h3 className="font-display text-base font-bold text-[#241b35]">Join by Code</h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Enter your friend&apos;s 6-character code to jump right in.
                  </p>
                  <input
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="e.g. A7K2P9"
                    className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono-num text-sm uppercase tracking-wider"
                  />
                  <button
                    type="button"
                    disabled={!connected || joinCode.trim().length < 4}
                    onClick={() => onJoinRoom(joinCode.trim(), name.trim() || 'Sugar Rival')}
                    className="mt-3 w-full rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
                  >
                    Join Room
                  </button>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <h3 className="mb-2 text-xs font-semibold text-slate-500">Open Rooms</h3>
                {lobbyRooms.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No waiting rooms right now. Create one to invite a rival.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {lobbyRooms.map((rm) => (
                      <div
                        key={rm.roomId}
                        className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5"
                      >
                        <div>
                          <span className="font-semibold text-[#241b35]">{rm.hostName}</span>
                          <span className="ml-2 text-xs text-slate-500">
                            · {rm.roomId} · {rm.durationSec}s
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onJoinRoom(rm.roomId, name.trim() || 'Sugar Rival')}
                          className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                        >
                          Join
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
