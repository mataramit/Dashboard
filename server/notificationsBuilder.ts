import { isOfferOverdueOrNewCycle, type FoDatabaseState } from './foStore.ts';
import type { MealRoleSnapshot } from './mealStore.ts';
import type { ModSnapshot } from './modStore.ts';
import type { FleetSnapshot } from '../src/types/fleet.ts';

export type NotificationCategory =
  | 'access_request'
  | 'work_order'
  | 'fo_offer'
  | 'meal_feedback'
  | 'mod_report'
  | 'tv_alert';

export type NotificationSeverity = 'info' | 'warning' | 'urgent';

export type NotificationTargetTab =
  | 'dashboard'
  | 'fo'
  | 'workorder'
  | 'meal'
  | 'mod'
  | 'it';

export type NotificationTargetSubTab =
  | 'signage'
  | 'dashboard-tv'
  | 'remote'
  | 'users'
  | 'offer-handle';

export interface UserNotificationItem {
  id: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  timestamp: string;
  isRead: boolean;
  targetTab: NotificationTargetTab;
  targetSubTab?: NotificationTargetSubTab;
}

export interface UserNotificationReadState {
  readIds: string[];
  readAllBefore?: string;
}

export interface NotificationActorContext {
  actorKey: string;
  department?: string;
  isDepartmentAdmin?: boolean;
  isOwner?: boolean;
  permissions: string[];
}

export interface NotificationAccessRequestLite {
  id: string;
  status: 'pending' | 'approved' | 'rejected';
  authType: 'google' | 'staff';
  email?: string;
  username?: string;
  displayName: string;
  department: string;
  createdAt: string;
}

function normDept(raw?: string): string {
  return (raw || '').trim().toLowerCase();
}

export function buildUserNotifications(params: {
  actor: NotificationActorContext;
  accessRequests: NotificationAccessRequestLite[];
  foState: FoDatabaseState;
  mealSnapshot?: MealRoleSnapshot | null;
  modSnapshot?: ModSnapshot | null;
  fleetSnapshot?: FleetSnapshot | null;
  readState?: UserNotificationReadState | null;
}): {
  notifications: UserNotificationItem[];
  unreadCount: number;
} {
  const {
    actor,
    accessRequests,
    foState,
    mealSnapshot,
    modSnapshot,
    fleetSnapshot,
    readState,
  } = params;

  const perms = new Set(actor.permissions);
  const myDept = normDept(actor.department);
  const canUsers = Boolean(actor.isOwner || perms.has('users'));
  const canWorkOrder = Boolean(perms.has('workorder'));
  const canOfferHandle = Boolean(perms.has('fo') || perms.has('fo-offer-handle'));
  const canMealStaff = Boolean(perms.has('meal'));
  const canMealHr = Boolean(perms.has('meal-hr'));
  const canMod = Boolean(perms.has('mod'));
  const canModSettings = Boolean(actor.isOwner || perms.has('mod-settings'));
  const canDashboardTv = Boolean(actor.isOwner || perms.has('dashboard-tv') || perms.has('users'));

  const readIdSet = new Set(readState?.readIds ?? []);
  const readAllBeforeMs = readState?.readAllBefore
    ? Date.parse(readState.readAllBefore)
    : Number.NaN;

  const items: Omit<UserNotificationItem, 'isRead'>[] = [];

  // 1. Pending Access Requests -> Admin ('users' permission or Owner)
  if (canUsers) {
    for (const req of accessRequests) {
      if (req.status !== 'pending') continue;
      const identityLabel =
        req.authType === 'staff'
          ? `@${req.username || '-'}`
          : req.email || '-';
      items.push({
        id: `req:${req.id}`,
        category: 'access_request',
        severity: 'urgent',
        title: `Permintaan Akses: ${req.displayName}`,
        message: `${req.department} · ${identityLabel} menunggu persetujuan admin.`,
        timestamp: req.createdAt,
        targetTab: 'it',
        targetSubTab: 'users',
      });
    }
  }

  // 2. Work Orders -> Target Department members/admins + Creator status updates
  if (canWorkOrder || canUsers) {
    for (const wo of foState.workOrders.slice(0, 120)) {
      const targetDept = normDept(wo.department);
      const isForMyDept = Boolean(myDept && targetDept && myDept === targetDept);
      const isCreator = wo.createdByKey === actor.actorKey;

      // Incoming / active work orders for my department (or urgent/pending for owner/admin)
      if (
        wo.status !== 'done' &&
        (isForMyDept || ((actor.isOwner || canUsers) && wo.status === 'pending'))
      ) {
        const roomLabel = wo.roomNumber ? ` · Kamar/Area ${wo.roomNumber}` : '';
        items.push({
          id: `wo:${wo.id}:${wo.status}:${wo.updatedAt}`,
          category: 'work_order',
          severity:
            wo.priority === 'Urgent' || wo.priority === 'High'
              ? 'urgent'
              : 'warning',
          title: `Work Order ${wo.status === 'pending' ? 'Baru' : 'Diproses'}: ${wo.title}`,
          message: `Untuk ${wo.department}${roomLabel} · Prioritas ${wo.priority} (dari ${wo.createdByName})`,
          timestamp: wo.updatedAt || wo.createdAt,
          targetTab: 'workorder',
        });
        continue;
      }

      // Progress/completion notification for the Work Order creator
      if (isCreator && (wo.status === 'in_progress' || wo.status === 'done')) {
        items.push({
          id: `wo-mine:${wo.id}:${wo.status}:${wo.updatedAt}`,
          category: 'work_order',
          severity: wo.status === 'done' ? 'info' : 'warning',
          title:
            wo.status === 'done'
              ? `Work Order Selesai: ${wo.title}`
              : `Work Order Dikerjakan: ${wo.title}`,
          message: `${wo.department} memperbarui status menjadi ${
            wo.status === 'done' ? 'Selesai' : 'Sedang Diproses'
          }${wo.updatedByName ? ` oleh ${wo.updatedByName}` : ''}.`,
          timestamp: wo.updatedAt || wo.createdAt,
          targetTab: 'workorder',
        });
      }
    }
  }

  // 3. FO Offer Handle -> FO Offer Handle users (especially unacknowledged or overdue)
  if (canOfferHandle) {
    for (const offer of foState.offerHandles.slice(0, 100)) {
      if (offer.status === 'done') continue;
      const overdue = isOfferOverdueOrNewCycle(offer);
      const userAcked = offer.acks.some((a) => a.userKey === actor.actorKey);
      const deptMatch = Boolean(myDept && normDept(offer.department) === myDept);
      if (!overdue && userAcked && !deptMatch) continue;
      items.push({
        id: `offer:${offer.id}:${offer.status}:${overdue ? 'overdue' : 'open'}:${offer.updatedAt}`,
        category: 'fo_offer',
        severity: overdue ? 'urgent' : 'warning',
        title: overdue
          ? `Offer Handle Terlambat: Kamar ${offer.roomNumber || '-'}`
          : `Offer Handle Aktif: Kamar ${offer.roomNumber || '-'}`,
        message: `${offer.guestName ? `${offer.guestName} · ` : ''}${offer.detail.slice(0, 90)} (${offer.department})`,
        timestamp: offer.updatedAt || offer.createdAt,
        targetTab: 'fo',
        targetSubTab: 'offer-handle',
      });
    }
  }

  // 4. Meal Feedback -> Staff (unsubmitted survey) & HR (new submissions today)
  if (mealSnapshot) {
    if (
      canMealStaff &&
      mealSnapshot.activeCampaign &&
      !mealSnapshot.hasSubmittedActiveCampaign
    ) {
      items.push({
        id: `meal-campaign:${mealSnapshot.activeCampaign.id}`,
        category: 'meal_feedback',
        severity: 'info',
        title: `Kuesioner Makan Karyawan: ${mealSnapshot.activeCampaign.title}`,
        message: 'Silakan isi penilaian kantin aktif agar masukan Anda tercatat HR.',
        timestamp: mealSnapshot.activeCampaign.deployedAt,
        targetTab: 'meal',
      });
    }

    if (canMealHr) {
      const todayPrefix = mealSnapshot.todayDate;
      const todaysSubs = mealSnapshot.submissions
        .filter((s) => s.submittedAt.startsWith(todayPrefix))
        .slice(0, 5);
      for (const sub of todaysSubs) {
        items.push({
          id: `meal-sub:${sub.id}`,
          category: 'meal_feedback',
          severity: 'info',
          title: `Feedback Kantin Baru dari ${sub.userName}`,
          message: `Departemen ${sub.department} mengirimkan penilaian makan karyawan.`,
          timestamp: sub.submittedAt,
          targetTab: 'meal',
        });
      }
    }
  }

  // 5. MOD Checklist -> MOD Settings / Owner (today's submissions) & MOD Duty reminder
  if (modSnapshot) {
    if (canModSettings) {
      const recentSubs = modSnapshot.reportSubmissions
        .filter((s) => s.reportDate === modSnapshot.todayDate)
        .slice(0, 6);
      for (const sub of recentSubs) {
        items.push({
          id: `mod-sub:${sub.id}:${sub.submittedAt}`,
          category: 'mod_report',
          severity: 'info',
          title: `Laporan MOD #${sub.subNo} Dikirim`,
          message: `${sub.staffName} (${sub.staffDepartment}) menyelesaikan inspeksi pukul ${sub.submittedTimeWita} WITA.`,
          timestamp: sub.submittedAt,
          targetTab: 'mod',
        });
      }
    } else if (canMod) {
      const totalSubSections = modSnapshot.sections.reduce(
        (acc, sec) => acc + sec.subSections.length,
        0
      );
      const doneToday = modSnapshot.reportSubmissions.filter(
        (s) => s.reportDate === modSnapshot.todayDate
      ).length;
      if (totalSubSections > 0 && doneToday < totalSubSections) {
        items.push({
          id: `mod-pending:${modSnapshot.todayDate}:${doneToday}`,
          category: 'mod_report',
          severity: 'warning',
          title: `Inspeksi MOD Hari Ini (${doneToday}/${totalSubSections})`,
          message: `Masih ada ${totalSubSections - doneToday} area inspeksi MOD yang belum diselesaikan hari ini.`,
          timestamp: new Date().toISOString(),
          targetTab: 'mod',
        });
      }
    }
  }

  // 6. TV Armada Alerts -> TV Dashboard / IT Users
  if (canDashboardTv && fleetSnapshot?.alerts) {
    const activeAlerts = fleetSnapshot.alerts
      .filter((a) => !a.acknowledged)
      .slice(0, 10);
    for (const alert of activeAlerts) {
      items.push({
        id: `tv-alert:${alert.id}`,
        category: 'tv_alert',
        severity: alert.severity === 'critical' ? 'urgent' : 'warning',
        title: `Peringatan TV: ${alert.deviceName}`,
        message: alert.message,
        timestamp: alert.timestamp,
        targetTab: 'it',
        targetSubTab: 'dashboard-tv',
      });
    }
  }

  const withRead: UserNotificationItem[] = items.map((item) => {
    const itemMs = Date.parse(item.timestamp);
    const coveredByReadAll =
      Number.isFinite(readAllBeforeMs) &&
      Number.isFinite(itemMs) &&
      itemMs <= readAllBeforeMs;
    const isRead = readIdSet.has(item.id) || coveredByReadAll;
    return { ...item, isRead };
  });

  withRead.sort((a, b) => {
    if (a.isRead !== b.isRead) {
      return a.isRead ? 1 : -1;
    }
    const ta = Date.parse(a.timestamp) || 0;
    const tb = Date.parse(b.timestamp) || 0;
    return tb - ta;
  });

  const limited = withRead.slice(0, 40);
  const unreadCount = limited.filter((n) => !n.isRead).length;

  return {
    notifications: limited,
    unreadCount,
  };
}
