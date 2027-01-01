import type { ArcadeGameType } from './arcadeCore.ts';

export type ArcadeInviteStatus = 'pending' | 'accepted' | 'declined' | 'expired';

export interface ArcadeRoomInvite {
  id: string;
  roomCode: string;
  game: ArcadeGameType;
  inviterUserId: string;
  inviterName: string;
  inviterDepartment: string;
  inviteeUserId: string;
  inviteeName: string;
  inviteeDepartment: string;
  status: ArcadeInviteStatus;
  createdAt: string;
  createdAtMs: number;
  expiresAt: string;
  expiresAtMs: number;
  respondedAt?: string;
}

export const ARCADE_INVITE_TTL_MS = 60_000;
const ARCADE_INVITE_COOLDOWN_MS = 10_000;
const ARCADE_INVITE_RETENTION_MS = 10 * 60_000;

function makeInviteId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `inv_${Date.now().toString(36)}_${rand}`;
}

export class ArcadeInviteStore {
  private readonly invites = new Map<string, ArcadeRoomInvite>();

  public prune(nowMs = Date.now()): ArcadeRoomInvite[] {
    const newlyExpired: ArcadeRoomInvite[] = [];
    for (const [id, inv] of this.invites.entries()) {
      if (inv.status === 'pending' && nowMs >= inv.expiresAtMs) {
        inv.status = 'expired';
        inv.respondedAt = new Date(nowMs).toISOString();
        newlyExpired.push({ ...inv });
      }
      if (
        inv.status !== 'pending' &&
        nowMs - inv.expiresAtMs > ARCADE_INVITE_RETENTION_MS
      ) {
        this.invites.delete(id);
      }
    }
    return newlyExpired;
  }

  public createInvite(params: {
    roomCode: string;
    game: ArcadeGameType;
    inviter: { userId: string; name: string; department: string };
    invitee: { userId: string; name: string; department: string };
    roomMemberIds: string[];
    nowMs?: number;
  }): ArcadeRoomInvite {
    const nowMs = params.nowMs ?? Date.now();
    this.prune(nowMs);

    const code = params.roomCode.trim().toUpperCase();
    if (!code) throw new Error('Kode room tidak valid.');
    if (params.inviter.userId === params.invitee.userId) {
      throw new Error('Tidak dapat mengundang diri sendiri.');
    }
    if (params.roomMemberIds.includes(params.invitee.userId)) {
      throw new Error(`${params.invitee.name} sudah berada di dalam room.`);
    }

    for (const existing of this.invites.values()) {
      if (
        existing.roomCode === code &&
        existing.inviteeUserId === params.invitee.userId
      ) {
        if (existing.status === 'pending' && existing.expiresAtMs > nowMs) {
          return { ...existing };
        }
        if (
          existing.respondedAt &&
          nowMs - Date.parse(existing.respondedAt) < ARCADE_INVITE_COOLDOWN_MS
        ) {
          throw new Error(
            `Tunggu beberapa detik sebelum mengundang ${params.invitee.name} lagi.`
          );
        }
      }
    }

    const invite: ArcadeRoomInvite = {
      id: makeInviteId(),
      roomCode: code,
      game: params.game,
      inviterUserId: params.inviter.userId,
      inviterName: params.inviter.name,
      inviterDepartment: params.inviter.department || '-',
      inviteeUserId: params.invitee.userId,
      inviteeName: params.invitee.name,
      inviteeDepartment: params.invitee.department || '-',
      status: 'pending',
      createdAt: new Date(nowMs).toISOString(),
      createdAtMs: nowMs,
      expiresAt: new Date(nowMs + ARCADE_INVITE_TTL_MS).toISOString(),
      expiresAtMs: nowMs + ARCADE_INVITE_TTL_MS,
    };
    this.invites.set(invite.id, invite);
    return { ...invite };
  }

  public getInvite(inviteId: string, nowMs = Date.now()): ArcadeRoomInvite | null {
    this.prune(nowMs);
    const inv = this.invites.get(inviteId);
    return inv ? { ...inv } : null;
  }

  public markResponse(params: {
    inviteId: string;
    responderUserId: string;
    decision: 'accept' | 'decline';
    nowMs?: number;
  }): ArcadeRoomInvite {
    const nowMs = params.nowMs ?? Date.now();
    this.prune(nowMs);

    const inv = this.invites.get(params.inviteId);
    if (!inv) {
      throw new Error('Undangan tidak ditemukan atau sudah kedaluwarsa.');
    }
    if (inv.inviteeUserId !== params.responderUserId) {
      throw new Error('Undangan ini bukan untuk akun Anda.');
    }
    if (inv.status === 'expired' || nowMs >= inv.expiresAtMs) {
      inv.status = 'expired';
      inv.respondedAt = new Date(nowMs).toISOString();
      throw new Error('Undangan sudah kedaluwarsa (melebihi 60 detik).');
    }
    if (inv.status !== 'pending') {
      throw new Error(
        inv.status === 'accepted'
          ? 'Undangan sudah diterima sebelumnya.'
          : 'Undangan sudah ditolak sebelumnya.'
      );
    }

    inv.status = params.decision === 'accept' ? 'accepted' : 'declined';
    inv.respondedAt = new Date(nowMs).toISOString();
    return { ...inv };
  }

  public expireRoomInvites(roomCode: string, nowMs = Date.now()): ArcadeRoomInvite[] {
    const code = roomCode.trim().toUpperCase();
    const expired: ArcadeRoomInvite[] = [];
    for (const inv of this.invites.values()) {
      if (inv.roomCode === code && inv.status === 'pending') {
        inv.status = 'expired';
        inv.respondedAt = new Date(nowMs).toISOString();
        expired.push({ ...inv });
      }
    }
    return expired;
  }

  public listIncomingForUser(userId: string, nowMs = Date.now()): ArcadeRoomInvite[] {
    this.prune(nowMs);
    return Array.from(this.invites.values())
      .filter((inv) => inv.inviteeUserId === userId && inv.status === 'pending')
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .map((inv) => ({ ...inv }));
  }

  public listOutgoingForRoom(roomCode: string, nowMs = Date.now()): ArcadeRoomInvite[] {
    this.prune(nowMs);
    const code = roomCode.trim().toUpperCase();
    return Array.from(this.invites.values())
      .filter((inv) => inv.roomCode === code)
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .map((inv) => ({ ...inv }));
  }
}
