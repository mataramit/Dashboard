export type OnlinePresenceStatus = 'active' | 'idle';

export interface PresenceRecordInternal {
  userKey: string;
  displayName: string;
  department: string;
  roleLabel: string;
  isOwner: boolean;
  lastActiveMs: number;
  lastActivityIso: string;
  reportedIdle: boolean;
}

export interface OnlineUserDto {
  id: string;
  displayName: string;
  department: string;
  roleLabel: string;
  status: OnlinePresenceStatus;
  lastActivityIso: string;
  lastActivityWita: string;
}

export interface OnlinePresenceSnapshot {
  ok: true;
  restrictedView: boolean;
  users: OnlineUserDto[];
  totalOnline: number;
  activeCount: number;
  idleCount: number;
  updatedAtIso: string;
  updatedAtWita: string;
}

const WITA_TZ = 'Asia/Makassar';
const ACTIVE_WINDOW_MS = 2 * 60 * 1000;
const ONLINE_WINDOW_MS = 10 * 60 * 1000;

function formatWitaTimestamp(isoOrDate: string | Date): string {
  try {
    const dt = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: WITA_TZ,
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(dt);
    const d = parts.find((p) => p.type === 'day')?.value ?? '';
    const mon = parts.find((p) => p.type === 'month')?.value ?? '';
    const h = String(Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24).padStart(2, '0');
    const min = parts.find((p) => p.type === 'minute')?.value ?? '00';
    return `${d} ${mon} ${h}:${min} WITA`.trim();
  } catch {
    return 'WITA';
  }
}

function buildRoleLabel(params: {
  isOwner: boolean;
  isDepartmentAdmin?: boolean;
  department?: string;
}): string {
  if (params.isOwner) return 'Owner';
  const dept = (params.department || '').trim();
  if (params.isDepartmentAdmin) {
    return dept ? `Admin · ${dept}` : 'Admin';
  }
  return dept || 'Staff';
}

export class PresenceTracker {
  private readonly records = new Map<string, PresenceRecordInternal>();

  private prune(nowMs: number): void {
    for (const [key, rec] of this.records.entries()) {
      if (nowMs - rec.lastActiveMs > ONLINE_WINDOW_MS) {
        this.records.delete(key);
      }
    }
  }

  public touch(params: {
    userKey: string;
    displayName: string;
    department?: string;
    isOwner?: boolean;
    isDepartmentAdmin?: boolean;
    state?: OnlinePresenceStatus;
  }): void {
    const userKey = params.userKey.trim().toLowerCase();
    if (!userKey) return;
    const nowMs = Date.now();
    this.prune(nowMs);
    const existing = this.records.get(userKey);
    const department = (params.department || existing?.department || '').trim();
    const isOwner = Boolean(params.isOwner);
    const displayName = (params.displayName || existing?.displayName || 'Staff').trim().slice(0, 80);
    const roleLabel = buildRoleLabel({
      isOwner,
      isDepartmentAdmin: params.isDepartmentAdmin,
      department,
    });
    const reportedIdle = params.state === 'idle';
    this.records.set(userKey, {
      userKey,
      displayName,
      department,
      roleLabel,
      isOwner,
      lastActiveMs: nowMs,
      lastActivityIso: new Date(nowMs).toISOString(),
      reportedIdle,
    });
  }

  public remove(userKey: string): void {
    const normalized = userKey.trim().toLowerCase();
    if (!normalized) return;
    this.records.delete(normalized);
  }

  public getSnapshot(options: { includeDetails: boolean }): OnlinePresenceSnapshot {
    const nowMs = Date.now();
    this.prune(nowMs);

    const list: OnlineUserDto[] = [];
    let activeCount = 0;
    let idleCount = 0;

    for (const rec of this.records.values()) {
      const elapsed = nowMs - rec.lastActiveMs;
      const status: OnlinePresenceStatus =
        rec.reportedIdle || elapsed > ACTIVE_WINDOW_MS ? 'idle' : 'active';
      if (status === 'active') activeCount += 1;
      else idleCount += 1;

      if (options.includeDetails) {
        list.push({
          id: rec.userKey,
          displayName: rec.displayName,
          department: rec.department,
          roleLabel: rec.roleLabel,
          status,
          lastActivityIso: rec.lastActivityIso,
          lastActivityWita: formatWitaTimestamp(rec.lastActivityIso),
        });
      }
    }

    list.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
      return b.lastActivityIso.localeCompare(a.lastActivityIso);
    });

    const nowIso = new Date(nowMs).toISOString();
    return {
      ok: true,
      restrictedView: !options.includeDetails,
      users: list,
      totalOnline: activeCount + idleCount,
      activeCount,
      idleCount,
      updatedAtIso: nowIso,
      updatedAtWita: formatWitaTimestamp(nowIso),
    };
  }
}
