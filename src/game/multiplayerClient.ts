import type { MultiplayerRoomState, MultiplayerRoomSummary } from './types';

export interface MultiplayerEvents {
  onStatusChange?: (connected: boolean) => void;
  onLobbyUpdate?: (rooms: MultiplayerRoomSummary[]) => void;
  onRoomJoined?: (roomId: string, playerId: string, room: MultiplayerRoomState) => void;
  onRoomState?: (room: MultiplayerRoomState) => void;
  onAttackReceived?: (fromName: string, frostCount: number) => void;
  onError?: (message: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private events: MultiplayerEvents;
  private playerId: string;
  private closedManually = false;
  private reconnectTimer: number | null = null;

  constructor(events: MultiplayerEvents) {
    this.events = events;
    const saved =
      typeof window !== 'undefined' ? window.sessionStorage.getItem('sugarpop_mp_pid') : null;
    this.playerId = saved || `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem('sugarpop_mp_pid', this.playerId);
    }
  }

  public getPlayerId(): string {
    return this.playerId;
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.closedManually = false;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.events.onStatusChange?.(true);
        this.send({ type: 'lobby:subscribe' });
      });

      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          switch (msg.type) {
            case 'lobby:update':
              this.events.onLobbyUpdate?.(msg.rooms as MultiplayerRoomSummary[]);
              break;
            case 'room:joined':
              this.events.onRoomJoined?.(
                String(msg.roomId),
                String(msg.playerId),
                msg.room as MultiplayerRoomState,
              );
              break;
            case 'room:state':
              this.events.onRoomState?.(msg.room as MultiplayerRoomState);
              break;
            case 'game:attack':
              this.events.onAttackReceived?.(
                String(msg.fromName || 'Opponent'),
                Number(msg.frostCount || 1),
              );
              break;
            case 'room:error':
              this.events.onError?.(String(msg.message || 'Multiplayer error'));
              break;
          }
        } catch {
          // ignore malformed payload
        }
      });

      ws.addEventListener('close', () => {
        this.events.onStatusChange?.(false);
        if (!this.closedManually) {
          this.reconnectTimer = window.setTimeout(() => this.connect(), 2500);
        }
      });

      ws.addEventListener('error', () => {
        this.events.onStatusChange?.(false);
      });
    } catch {
      this.events.onStatusChange?.(false);
    }
  }

  private send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public createRoom(name: string, durationSec = 90): void {
    this.send({ type: 'room:create', name, playerId: this.playerId, durationSec });
  }

  public joinRoom(roomId: string, name: string): void {
    this.send({ type: 'room:join', roomId: roomId.trim().toUpperCase(), name, playerId: this.playerId });
  }

  public leaveRoom(): void {
    this.send({ type: 'room:leave' });
  }

  public requestRematch(): void {
    this.send({ type: 'room:rematch' });
  }

  public sendScore(deltaScore: number, combo: number, clearedCount: number): void {
    this.send({ type: 'game:score', deltaScore, combo, clearedCount });
  }

  public disconnect(): void {
    this.closedManually = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
