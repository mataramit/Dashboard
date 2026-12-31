import { isOfferOverdueOrNewCycle, type FoDatabaseState } from './foStore.ts';
import type { MealRoleSnapshot } from './mealStore.ts';
import type { ModSnapshot } from './modStore.ts';
import type { HkSnapshot } from './hkStore.ts';
import type { SalesCallRecord } from './salesStore.ts';
import type { KitchenStoreSnapshot } from './kitchenStore.ts';
import { doesDepartmentMatch } from './webPush.ts';
import { TV_OFFLINE_ALERT_THRESHOLD_MS } from './fleetStore.ts';
import type { FleetSnapshot } from '../src/types/fleet.ts';

export type NotificationCategory =
  | 'access_request'
  | 'work_order'
  | 'fo_offer'
  | 'meal_feedback'
  | 'mod_report'
  | 'hk_pa'
  | 'sales_call'
  | 'tv_alert'
  | 'kitchen_expiry';

export type NotificationSeverity = 'info' | 'warning' | 'urgent';

export type NotificationTargetTab =
  | 'dashboard'
  | 'fo'
  | 'workorder'
  | 'meal'
  | 'mod'
  | 'hk'
  | 'sales'
  | 'finance'
  | 'it';

export type NotificationTargetSubTab =
  | 'signage'
  | 'dashboard-tv'
  | 'users'
  | 'offer-handle'
  | 'pa'
  | 'room'
  | 'leader'
  | 'report'
  | 'fb-store'
  | 'kitchen-store'
  | 'settings';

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
  authType?: 'staff' | string;
  email?: string;
  username?: string;
  displayName: string;
  department: string;
  createdAt: string;
}

export function buildUserNotifications(params: {
  actor: NotificationActorContext;
  accessRequests: NotificationAccessRequestLite[];
  foState: FoDatabaseState;
  mealSnapshot?: MealRoleSnapshot | null;
  modSnapshot?: ModSnapshot | null;
  hkSnapshot?: HkSnapshot | null;
  salesCalls?: SalesCallRecord[] | null;
  fleetSnapshot?: FleetSnapshot | null;
  kitchenSnapshot?: KitchenStoreSnapshot | null;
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
    hkSnapshot,
    salesCalls,
    fleetSnapshot,
    kitchenSnapshot,
    readState,
  } = params;

  const perms = new Set(actor.permissions);
  const canUsers = Boolean(actor.isOwner || perms.has('users'));
  const canWorkOrder = Boolean(perms.has('workorder'));
  const canOfferHandle = Boolean(perms.has('fo') || perms.has('fo-offer-handle'));
  const canMealStaff = Boolean(perms.has('meal'));
  const canMealHr = Boolean(perms.has('meal-hr'));
  const canMod = Boolean(perms.has('mod'));
  const canModSettings = Boolean(actor.isOwner || perms.has('mod-settings'));
  const canHkPa = Boolean(perms.has('hk-pa') || perms.has('hk-settings'));
  const canHkLeader = Boolean(actor.isOwner || perms.has('hk-leader'));
  const canHkRoom = Boolean(perms.has('hk-room') || perms.has('hk-settings'));
  const canHkRoomLeader = Boolean(actor.isOwner || perms.has('hk-room-leader'));
  const canSalesAdmin = Boolean(actor.isOwner || perms.has('sales-admin'));
  const canDashboardTv = Boolean(actor.isOwner || perms.has('dashboard-tv'));
  const canFinance = Boolean(
    actor.isOwner ||
      perms.has('finance-fb-in') ||
      perms.has('finance-fb-out') ||
      perms.has('finance-fb-adjust') ||
      perms.has('finance-fb-settings')
  );

  const readIdSet = new Set(readState?.readIds ?? []);
  const readAllBeforeMs = readState?.readAllBefore
    ? Date.parse(readState.readAllBefore)
    : Number.NaN;

  const items: Omit<UserNotificationItem, 'isRead'>[] = [];

  // 1. Pending Access Requests -> Admin ('users' permission or Owner)
  if (canUsers) {
    for (const req of accessRequests) {
      if (req.status !== 'pending') continue;
      const identityLabel = req.username ? `@${req.username}` : req.email || '-';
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

  // 2. Work Orders -> Strictly users with 'workorder' permission (matching dept or owner pending, plus creator updates)
  if (canWorkOrder) {
    for (const wo of foState.workOrders.slice(0, 120)) {
      const isForMyDept = doesDepartmentMatch(actor.department, wo.department);
      const isCreator = wo.createdByKey === actor.actorKey;

      // Incoming / active work orders for my department (or pending for owner)
      if (
        wo.status !== 'done' &&
        (isForMyDept || (actor.isOwner && wo.status === 'pending'))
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
      const deptMatch = doesDepartmentMatch(actor.department, offer.department);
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

  // 5b. HK Public Area -> HK Leader Approver (shift ready for approval & team submissions) + HK PA staff approvals
  if (hkSnapshot) {
    if (canHkLeader) {
      for (const pendingShift of hkSnapshot.recentPendingShifts.slice(0, 6)) {
        if (
          pendingShift.status !== 'pending_approval' &&
          pendingShift.status !== 'in_progress'
        ) {
          continue;
        }
        const pendingAreas = Math.max(
          0,
          pendingShift.totalAreas - pendingShift.submittedCount
        );
        items.push({
          id: `hk-pending:${pendingShift.reportDate}:${pendingShift.shift}:${pendingShift.lastSubmittedAt || pendingShift.submittedCount}`,
          category: 'hk_pa',
          severity:
            pendingShift.status === 'pending_approval' ? 'urgent' : 'warning',
          title: `Menunggu Approval HK Leader · ${pendingShift.shiftLabel}`,
          message:
            pendingAreas > 0
              ? `${pendingShift.submittedCount}/${pendingShift.totalAreas} area tanggal ${pendingShift.reportDate} disubmit (${pendingAreas} Pending / Tidak Tuntas) — dapat langsung di-approve.`
              : `Semua area PA (${pendingShift.submittedCount}/${pendingShift.totalAreas}) tanggal ${pendingShift.reportDate} telah disubmit (${pendingShift.lastSubmittedBy || 'Tim HK'}).`,
          timestamp: pendingShift.lastSubmittedAt || new Date().toISOString(),
          targetTab: 'hk',
          targetSubTab: 'leader',
        });
      }

      const recentPaSubs = hkSnapshot.reportSubmissions
        .filter((s) => {
          const ts = Date.parse(s.submittedAt);
          return (
            Number.isFinite(ts) &&
            Date.now() - ts <= 48 * 60 * 60 * 1000 &&
            s.staffKey.toLowerCase() !== actor.actorKey.toLowerCase()
          );
        })
        .slice(0, 8);
      for (const sub of recentPaSubs) {
        const shiftTitle =
          sub.shift === 'pagi'
            ? 'Pagi'
            : sub.shift === 'sore'
              ? 'Sore'
              : 'Malam';
        items.push({
          id: `hk-sub:${sub.id}:${sub.submittedAt}`,
          category: 'hk_pa',
          severity: 'info',
          title: `HK PA ${shiftTitle}: ${sub.areaTitleSnapshot}`,
          message: `${sub.staffName} (${sub.staffDepartment}) submit pukul ${sub.submittedTimeWita} (${sub.reportDate}).`,
          timestamp: sub.submittedAt,
          targetTab: 'hk',
          targetSubTab: 'leader',
        });
      }
    } else if (canHkPa) {
      const recentApprovals = hkSnapshot.reportApprovals
        .filter((a) => {
          const ts = Date.parse(a.approvedAt);
          return Number.isFinite(ts) && Date.now() - ts <= 48 * 60 * 60 * 1000;
        })
        .slice(0, 5);
      for (const appItem of recentApprovals) {
        const shiftTitle =
          appItem.shift === 'pagi'
            ? 'Pagi'
            : appItem.shift === 'sore'
              ? 'Sore'
              : 'Malam';
        items.push({
          id: `hk-app:${appItem.id}:${appItem.approvedAt}`,
          category: 'hk_pa',
          severity: 'info',
          title: `HK PA Shift ${shiftTitle} Approved (Done)`,
          message: `Disetujui oleh ${appItem.approvedByName} pukul ${appItem.approvedTimeWita} (${appItem.reportDate}).`,
          timestamp: appItem.approvedAt,
          targetTab: 'hk',
          targetSubTab: 'report',
        });
      }
    }

    // 5c. HK Room Inspection -> HK Room Leader (pending approvals) + HK Room staff (approved)
    const roomList = Array.isArray(hkSnapshot.roomInspections)
      ? hkSnapshot.roomInspections
      : [];
    if (canHkRoomLeader) {
      const pendingRooms = roomList
        .filter(
          (r) =>
            r.status === 'pending_approval' &&
            r.checkedByKey.toLowerCase() !== actor.actorKey.toLowerCase()
        )
        .slice(0, 8);
      for (const room of pendingRooms) {
        items.push({
          id: `hk-ri-pending:${room.id}:${room.submittedAt}`,
          category: 'hk_pa',
          severity: room.noCount > 0 ? 'urgent' : 'info',
          title: `Menunggu Approval Room · Kamar ${room.roomNumber}`,
          message: `${room.checkedByName} submit inspeksi kamar ${room.roomNumber} (✓ ${room.yesCount} · No ${room.noCount} · ${room.submittedTimeWita}).`,
          timestamp: room.submittedAt,
          targetTab: 'hk',
          targetSubTab: 'room',
        });
      }
    } else if (canHkRoom) {
      const recentRoomApprovals = roomList
        .filter((r) => {
          if (r.status !== 'approved' || !r.approvedAt) return false;
          const ts = Date.parse(r.approvedAt);
          return Number.isFinite(ts) && Date.now() - ts <= 48 * 60 * 60 * 1000;
        })
        .slice(0, 5);
      for (const room of recentRoomApprovals) {
        items.push({
          id: `hk-ri-app:${room.id}:${room.approvedAt}`,
          category: 'hk_pa',
          severity: 'info',
          title: `Room Inspection Kamar ${room.roomNumber} Approved`,
          message: `Disetujui oleh ${room.approvedByName || 'HK Room Leader'} pukul ${room.approvedTimeWita || ''} (${room.reportDate}).`,
          timestamp: room.approvedAt || room.submittedAt,
          targetTab: 'hk',
          targetSubTab: 'room',
        });
      }
    }
  }

  // 6. Sales Call -> Sales Admin / Owner (last 48h calls from other reps)
  if (canSalesAdmin && Array.isArray(salesCalls) && salesCalls.length > 0) {
    const cutoffMs = Date.now() - 48 * 60 * 60 * 1000;
    const recentSales = salesCalls
      .filter((c) => {
        if (c.salesKey.toLowerCase() === actor.actorKey.toLowerCase()) {
          return false;
        }
        const ts = Date.parse(c.capturedAt || c.createdAt);
        return Number.isFinite(ts) && ts >= cutoffMs;
      })
      .slice(0, 8);
    for (const call of recentSales) {
      items.push({
        id: `sales-call:${call.id}`,
        category: 'sales_call',
        severity: 'info',
        title: `Sales Call: ${call.clientLocation}`,
        message: `${call.salesName} · ${call.capturedTimeWita}${call.gpsAddress ? ` (${call.gpsAddress})` : ''}`,
        timestamp: call.createdAt,
        targetTab: 'sales',
      });
    }
  }

  // 7. TV Armada Alerts -> Hanya jika TV real offline lebih dari 7 hari
  if (canDashboardTv && fleetSnapshot?.devices) {
    const nowMs = Date.now();
    const longOfflineDevices = fleetSnapshot.devices
      .filter((dev) => {
        if (dev.connectionMode !== 'real' || dev.status !== 'offline') return false;
        const lastHbMs = Date.parse(dev.lastHeartbeat);
        return Number.isFinite(lastHbMs) && nowMs - lastHbMs > TV_OFFLINE_ALERT_THRESHOLD_MS;
      })
      .slice(0, 10);
    for (const dev of longOfflineDevices) {
      const offlineDays = Math.floor(
        (nowMs - Date.parse(dev.lastHeartbeat)) / (24 * 60 * 60 * 1000)
      );
      items.push({
        id: `tv-offline-7d:${dev.id}:${dev.lastHeartbeat}`,
        category: 'tv_alert',
        severity: 'warning',
        title: `TV Offline > 7 Hari: ${dev.name}`,
        message: `Tidak aktif selama ${offlineDays} hari (${dev.location})`,
        timestamp: dev.lastHeartbeat,
        targetTab: 'it',
        targetSubTab: 'dashboard-tv',
      });
    }
  }

  // 8. Kitchen Store H-7 Expiry Reminders
  if (canFinance && kitchenSnapshot?.items?.length) {
    const expiringItems = kitchenSnapshot.items
      .filter(
        (it) =>
          it.status === 'active' &&
          it.qty > 0 &&
          (it.expiryStatus === 'expired' || it.expiryStatus === 'urgent')
      )
      .slice(0, 12);
    for (const item of expiringItems) {
      const isExpired = item.expiryStatus === 'expired';
      const dayLabel = isExpired
        ? `EXPIRED${item.daysLeft !== null && item.daysLeft < 0 ? ` (${Math.abs(item.daysLeft)} hari lalu)` : ''}`
        : item.daysLeft === 0
          ? 'Expired HARI INI'
          : `H-${item.daysLeft} menuju expired`;
      items.push({
        id: `kitchen-exp:${item.id}:${item.expiryDate || 'na'}:${isExpired ? 'exp' : 'h7'}`,
        category: 'kitchen_expiry',
        severity: isExpired || (item.daysLeft !== null && item.daysLeft <= 2) ? 'urgent' : 'warning',
        title: `Kitchen Store · ${item.itemName} (${dayLabel})`,
        message: `Stok aktif ${item.qty} · Expired ${item.expiryDate || '-'}. Segera gunakan atau tindak lanjuti.`,
        timestamp: item.updatedAt || item.createdAt,
        targetTab: 'finance',
        targetSubTab: 'kitchen-store',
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
