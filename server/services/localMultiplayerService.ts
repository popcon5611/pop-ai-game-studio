import crypto from 'node:crypto';
import { HttpError } from '../security/pathGuard.js';

export const MAX_ROOMS = 16;
export const MAX_PLAYERS_PER_ROOM = 4;
export const ROOM_TTL_MS = 30 * 60 * 1000;

export interface MpPlayerState {
  playerId: string;
  displayName: string;
  x: number;
  y: number;
  score: number;
  color: string;
  token: string;
}

export interface MpCoinState {
  coinId: string;
  x: number;
  y: number;
  collectedBy: string | null;
}

export interface MpRoom {
  roomId: string;
  roomCode: string;
  hostPlayerId: string;
  createdAtMs: number;
  expiresAtMs: number;
  players: Map<string, MpPlayerState>;
  coins: MpCoinState[];
}

export interface PublicMpRoomSnapshot {
  roomId: string;
  roomCode: string;
  expiresAt: string;
  players: Array<Omit<MpPlayerState, 'token'>>;
  coins: MpCoinState[];
}

const PLAYER_COLORS = ['#22D3EE', '#A855F7', '#22C55E', '#F59E0B'];

export class LocalMultiplayerService {
  private readonly rooms = new Map<string, MpRoom>();

  private cleanupExpired(): void {
    const now = Date.now();
    for (const [id, room] of this.rooms.entries()) {
      if (now > room.expiresAtMs) {
        this.rooms.delete(id);
      }
    }
  }

  private toSnapshot(room: MpRoom): PublicMpRoomSnapshot {
    return {
      roomId: room.roomId,
      roomCode: room.roomCode,
      expiresAt: new Date(room.expiresAtMs).toISOString(),
      players: Array.from(room.players.values()).map(({ token: _t, ...pub }) => pub),
      coins: room.coins.map((c) => ({ ...c })),
    };
  }

  createRoom(displayName: string): {
    snapshot: PublicMpRoomSnapshot;
    playerId: string;
    token: string;
  } {
    this.cleanupExpired();
    if (this.rooms.size >= MAX_ROOMS) {
      throw new HttpError(429, 'ถึงขีดจำกัดจำนวนห้องที่เปิดพร้อมกันได้ (สูงสุด 16 ห้อง)');
    }

    const roomId = `room_${crypto.randomBytes(6).toString('hex')}`;
    const roomCode = crypto.randomBytes(3).toString('hex').toUpperCase();
    const playerId = `ply_${crypto.randomBytes(4).toString('hex')}`;
    const token = crypto.randomBytes(16).toString('hex');
    const cleanName = (displayName || 'Host').trim().slice(0, 32) || 'Host';

    const room: MpRoom = {
      roomId,
      roomCode,
      hostPlayerId: playerId,
      createdAtMs: Date.now(),
      expiresAtMs: Date.now() + ROOM_TTL_MS,
      players: new Map([
        [
          playerId,
          {
            playerId,
            displayName: cleanName,
            x: 120,
            y: 180,
            score: 0,
            color: PLAYER_COLORS[0],
            token,
          },
        ],
      ]),
      coins: [
        { coinId: 'c1', x: 240, y: 180, collectedBy: null },
        { coinId: 'c2', x: 360, y: 140, collectedBy: null },
        { coinId: 'c3', x: 460, y: 220, collectedBy: null },
        { coinId: 'c4', x: 560, y: 180, collectedBy: null },
        { coinId: 'c5', x: 660, y: 240, collectedBy: null },
      ],
    };

    this.rooms.set(roomId, room);
    return { snapshot: this.toSnapshot(room), playerId, token };
  }

  joinRoom(roomCode: string, displayName: string): {
    snapshot: PublicMpRoomSnapshot;
    playerId: string;
    token: string;
  } {
    this.cleanupExpired();
    const normalized = (roomCode || '').trim().toUpperCase();
    const room = Array.from(this.rooms.values()).find((r) => r.roomCode === normalized);
    if (!room) {
      throw new HttpError(403, 'รหัสห้องไม่ถูกต้องหรือหมดอายุแล้ว');
    }
    if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
      throw new HttpError(409, 'ห้องเต็มแล้ว (สูงสุด 4 คน)');
    }

    const playerId = `ply_${crypto.randomBytes(4).toString('hex')}`;
    const token = crypto.randomBytes(16).toString('hex');
    const color = PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];
    const cleanName = (displayName || `Player_${room.players.size + 1}`).trim().slice(0, 32);

    room.players.set(playerId, {
      playerId,
      displayName: cleanName,
      x: 120,
      y: 120 + room.players.size * 50,
      score: 0,
      color,
      token,
    });

    return { snapshot: this.toSnapshot(room), playerId, token };
  }

  getRoomState(roomId: string, token: string): PublicMpRoomSnapshot {
    this.cleanupExpired();
    const room = this.rooms.get(roomId);
    if (!room) throw new HttpError(404, 'ไม่พบห้องเล่นนี้');
    const member = Array.from(room.players.values()).find((p) => p.token === token);
    if (!member) {
      throw new HttpError(401, 'Token ผู้เล่นไม่ถูกต้อง');
    }
    return this.toSnapshot(room);
  }

  submitInput(
    roomId: string,
    token: string,
    input: { dx?: number; dy?: number; collectCoinId?: string }
  ): PublicMpRoomSnapshot {
    this.cleanupExpired();
    const room = this.rooms.get(roomId);
    if (!room) throw new HttpError(404, 'ไม่พบห้องเล่นนี้');

    const player = Array.from(room.players.values()).find((p) => p.token === token);
    if (!player) {
      throw new HttpError(401, 'Token ผู้เล่นไม่ถูกต้อง');
    }

    const dx = typeof input.dx === 'number' && Number.isFinite(input.dx) ? Math.max(-1, Math.min(1, input.dx)) : 0;
    const dy = typeof input.dy === 'number' && Number.isFinite(input.dy) ? Math.max(-1, Math.min(1, input.dy)) : 0;
    player.x = Math.max(20, Math.min(760, Math.round(player.x + dx * 32)));
    player.y = Math.max(20, Math.min(340, Math.round(player.y + dy * 32)));

    if (input.collectCoinId) {
      const coin = room.coins.find((c) => c.coinId === input.collectCoinId && c.collectedBy === null);
      if (coin) {
        const dist = Math.hypot(player.x - coin.x, player.y - coin.y);
        if (dist <= 150) {
          coin.collectedBy = player.playerId;
          player.score += 10;
        }
      }
    }

    return this.toSnapshot(room);
  }

  closeRoom(roomId: string, token: string): { ok: boolean } {
    const room = this.rooms.get(roomId);
    if (!room) throw new HttpError(404, 'ไม่พบห้องเล่นนี้');
    const host = room.players.get(room.hostPlayerId);
    if (!host || host.token !== token) {
      throw new HttpError(403, 'เฉพาะ Host เท่านั้นที่สามารถปิดห้องได้');
    }
    this.rooms.delete(roomId);
    return { ok: true };
  }
}
