import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  Clock,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Pencil,
  Plus,
  Power,
  Trash2,
  Tv,
  Upload,
  X,
} from 'lucide-react';
import {
  getEventScheduleStatus,
  type EventInput,
  type ScreenInput,
} from '../hooks/useSignageAdmin';
import { appTranslations, type AppTranslation } from '../i18n/appTranslations';
import {
  extractGoogleDriveFileId,
  type DriveSignageFileEntry,
} from '../services/googleDriveSignageService';
import { formatSignageTimeRange } from '../utils/signageScheduleUtils';
import type {
  SignageEvent,
  SignageMediaItem,
  SignageScreen,
  SignageTransitionType,
} from '../types';
import type { SupportedLocale } from '../types/fleet';
import { authFetch } from '../services/authClient';
import { FeatureManualButton } from './FeatureManualButton';

interface SignageManagerProps {
  screens: SignageScreen[];
  events: SignageEvent[];
  connectedScreenSlugs: string[];
  driveConnected?: boolean;
  onConnectDrive?: () => Promise<string>;
  onListDriveMedia?: () => Promise<DriveSignageFileEntry[]>;
  onPickDriveMedia?: (entry: DriveSignageFileEntry) => Promise<SignageMediaItem>;
  onDeleteDriveFile?: (fileId: string) => Promise<void>;
  onCreateScreen: (input: ScreenInput) => Promise<SignageScreen>;
  onUpdateScreen: (
    id: string,
    patch: Partial<ScreenInput>
  ) => Promise<SignageScreen>;
  onDeleteScreen: (id: string) => Promise<void>;
  onUploadMedia: (files: File[]) => Promise<SignageMediaItem[]>;
  onCreateEvent: (input: EventInput) => Promise<SignageEvent>;
  onUpdateEvent: (
    id: string,
    patch: Partial<EventInput>
  ) => Promise<SignageEvent>;
  onDeleteEvent: (id: string) => Promise<void>;
  onPreviewScreen: (slug: string) => void;
  t?: AppTranslation['signage'];
  locale?: SupportedLocale;
}

type SignageSubTab = 'screens' | 'events';

const EMPTY_SCREEN_FORM: ScreenInput = {
  propertyName: 'Aston Inn Mataram',
  location: '',
  screenName: '',
  isEnabled: true,
  orientation: 'landscape',
  fitMode: 'cover',
  muteVideo: true,
};

const EMPTY_EVENT_FORM: EventInput = {
  title: '',
  screenIds: [],
  durationSeconds: 8,
  transitionType: 'fade',
  startDate: '',
  endDate: '',
  startTime: '',
  endTime: '',
  isActive: true,
  mediaItems: [],
};

export const SignageManager: React.FC<SignageManagerProps> = ({
  screens,
  events,
  connectedScreenSlugs,
  driveConnected = false,
  onConnectDrive,
  onListDriveMedia,
  onPickDriveMedia,
  onDeleteDriveFile,
  onCreateScreen,
  onUpdateScreen,
  onDeleteScreen,
  onUploadMedia,
  onCreateEvent,
  onUpdateEvent,
  onDeleteEvent,
  onPreviewScreen,
  t = appTranslations.id.signage,
  locale = 'id',
}) => {
  const [subTab, setSubTab] = useState<SignageSubTab>('screens');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const isAiStudioDevPreview =
    typeof window !== 'undefined' &&
    window.location.hostname.startsWith('ais-dev-');

  // Screen Form State
  const [showScreenForm, setShowScreenForm] = useState(false);
  const [editingScreenId, setEditingScreenId] = useState<string | null>(null);
  const [screenForm, setScreenForm] = useState<ScreenInput>(EMPTY_SCREEN_FORM);
  const [savingScreen, setSavingScreen] = useState(false);
  const [confirmDeleteScreenId, setConfirmDeleteScreenId] = useState<string | null>(
    null
  );

  // Event / Promo Form State
  const [showEventForm, setShowEventForm] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [eventForm, setEventForm] = useState<EventInput>(EMPTY_EVENT_FORM);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [savingEvent, setSavingEvent] = useState(false);
  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(
    null
  );
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [drivePickerOpen, setDrivePickerOpen] = useState(false);
  const [drivePickerLoading, setDrivePickerLoading] = useState(false);
  const [drivePickerFiles, setDrivePickerFiles] = useState<DriveSignageFileEntry[]>(
    []
  );
  const [pickingDriveFileId, setPickingDriveFileId] = useState<string | null>(null);
  const [pendingDriveMediaDelete, setPendingDriveMediaDelete] = useState<{
    item: SignageMediaItem;
    driveFileId: string;
  } | null>(null);
  const [deletingDriveFile, setDeletingDriveFile] = useState(false);
  const [pendingDeleteEvent, setPendingDeleteEvent] = useState<SignageEvent | null>(
    null
  );
  const [alsoDeleteEventDriveFiles, setAlsoDeleteEventDriveFiles] = useState(false);
  const [deletingEventModal, setDeletingEventModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const connectedSet = useMemo(
    () => new Set(connectedScreenSlugs),
    [connectedScreenSlugs]
  );

  const getTvFullUrl = (slug: string) =>
    `${window.location.origin}/tv/${slug}`;

  const handleCopyTvLink = async (slug: string) => {
    const url = getTvFullUrl(slug);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(slug);
      window.setTimeout(() => {
        setCopiedSlug((prev) => (prev === slug ? null : prev));
      }, 2200);
    } catch {
      setFeedbackError(`${url}`);
    }
  };

  // Screen Handlers
  const openCreateScreen = () => {
    setFeedbackError(null);
    setEditingScreenId(null);
    setScreenForm({
      ...EMPTY_SCREEN_FORM,
      propertyName:
        screens[0]?.propertyName || EMPTY_SCREEN_FORM.propertyName,
    });
    setShowScreenForm(true);
  };

  const openEditScreen = (scr: SignageScreen) => {
    setFeedbackError(null);
    setEditingScreenId(scr.id);
    setScreenForm({
      propertyName: scr.propertyName,
      location: scr.location,
      screenName: scr.screenName,
      isEnabled: scr.isEnabled,
      orientation: scr.orientation,
      fitMode: scr.fitMode,
      muteVideo: scr.muteVideo,
    });
    setShowScreenForm(true);
  };

  const handleSubmitScreen = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackError(null);
    if (!screenForm.location.trim() || !screenForm.screenName.trim()) {
      setFeedbackError(t.errRequiredScreen);
      return;
    }
    setSavingScreen(true);
    try {
      if (editingScreenId) {
        await onUpdateScreen(editingScreenId, screenForm);
      } else {
        await onCreateScreen(screenForm);
      }
      setShowScreenForm(false);
      setEditingScreenId(null);
      setScreenForm(EMPTY_SCREEN_FORM);
    } catch (err) {
      setFeedbackError(
        err instanceof Error ? err.message : t.errSaveScreen
      );
    } finally {
      setSavingScreen(false);
    }
  };

  // Event Handlers
  const openCreateEvent = () => {
    setFeedbackError(null);
    setEditingEventId(null);
    setEventForm({
      ...EMPTY_EVENT_FORM,
      screenIds: screens.map((s) => s.id),
    });
    setShowEventForm(true);
  };

  const openEditEvent = (ev: SignageEvent) => {
    setFeedbackError(null);
    setEditingEventId(ev.id);
    setEventForm({
      title: ev.title,
      screenIds: [...ev.screenIds],
      durationSeconds: ev.durationSeconds,
      transitionType: ev.transitionType,
      startDate: ev.startDate,
      endDate: ev.endDate,
      startTime: ev.startTime || '',
      endTime: ev.endTime || '',
      isActive: ev.isActive,
      mediaItems: [...ev.mediaItems],
    });
    setShowEventForm(true);
  };

  const handleToggleScreenSelection = (screenId: string) => {
    setEventForm((prev) => {
      const exists = prev.screenIds.includes(screenId);
      return {
        ...prev,
        screenIds: exists
          ? prev.screenIds.filter((id) => id !== screenId)
          : [...prev.screenIds, screenId],
      };
    });
  };

  const handleMediaFileSelection = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    setFeedbackError(null);
    setUploadingMedia(true);
    try {
      const uploaded = await onUploadMedia(files);
      setEventForm((prev) => ({
        ...prev,
        mediaItems: [...prev.mediaItems, ...uploaded],
      }));
    } catch (err) {
      setFeedbackError(
        err instanceof Error ? err.message : t.errUploadMedia
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const moveMediaItem = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    setEventForm((prev) => {
      if (targetIndex < 0 || targetIndex >= prev.mediaItems.length) {
        return prev;
      }
      const next = [...prev.mediaItems];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return { ...prev, mediaItems: next };
    });
  };

  const handleConnectDriveClick = async () => {
    if (!onConnectDrive) return;
    setFeedbackError(null);
    setConnectingDrive(true);
    try {
      await onConnectDrive();
    } catch (err) {
      setFeedbackError(
        err instanceof Error
          ? err.message
          : 'Gagal menghubungkan akun Google Drive.'
      );
    } finally {
      setConnectingDrive(false);
    }
  };

  const handleOpenDrivePicker = async () => {
    if (!onListDriveMedia) return;
    setFeedbackError(null);
    setDrivePickerOpen(true);
    setDrivePickerLoading(true);
    try {
      const files = await onListDriveMedia();
      setDrivePickerFiles(files);
    } catch (err) {
      setDrivePickerOpen(false);
      setFeedbackError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat daftar media dari Google Drive.'
      );
    } finally {
      setDrivePickerLoading(false);
    }
  };

  const handleSelectDriveEntry = async (entry: DriveSignageFileEntry) => {
    if (!onPickDriveMedia) return;
    setFeedbackError(null);
    setPickingDriveFileId(entry.fileId);
    try {
      const item = await onPickDriveMedia(entry);
      setEventForm((prev) => ({
        ...prev,
        mediaItems: [...prev.mediaItems, item],
      }));
      setDrivePickerOpen(false);
    } catch (err) {
      setFeedbackError(
        err instanceof Error
          ? err.message
          : 'Gagal menambahkan file dari Google Drive.'
      );
    } finally {
      setPickingDriveFileId(null);
    }
  };

  const handleRequestRemoveMediaItem = (item: SignageMediaItem) => {
    const driveId = item.driveFileId || extractGoogleDriveFileId(item.url);
    if (driveId && onDeleteDriveFile) {
      setPendingDriveMediaDelete({ item, driveFileId: driveId });
      return;
    }
    setEventForm((prev) => ({
      ...prev,
      mediaItems: prev.mediaItems.filter((m) => m.id !== item.id),
    }));
  };

  const handleRemoveMediaFromEventOnly = () => {
    if (!pendingDriveMediaDelete) return;
    const targetId = pendingDriveMediaDelete.item.id;
    setEventForm((prev) => ({
      ...prev,
      mediaItems: prev.mediaItems.filter((m) => m.id !== targetId),
    }));
    setPendingDriveMediaDelete(null);
  };

  const handleConfirmDeleteMediaFromDrive = async () => {
    if (!pendingDriveMediaDelete || !onDeleteDriveFile) return;
    setDeletingDriveFile(true);
    setFeedbackError(null);
    try {
      await onDeleteDriveFile(pendingDriveMediaDelete.driveFileId);
      const targetId = pendingDriveMediaDelete.item.id;
      setEventForm((prev) => ({
        ...prev,
        mediaItems: prev.mediaItems.filter((m) => m.id !== targetId),
      }));
      setPendingDriveMediaDelete(null);
    } catch (err) {
      setFeedbackError(
        err instanceof Error
          ? err.message
          : 'Gagal menghapus file dari Google Drive.'
      );
    } finally {
      setDeletingDriveFile(false);
    }
  };

  const getUnreferencedDriveIdsForEvent = (ev: SignageEvent): string[] => {
    const usedElsewhere = new Set<string>();
    for (const other of events) {
      if (other.id === ev.id) continue;
      for (const m of other.mediaItems) {
        const fid = m.driveFileId || extractGoogleDriveFileId(m.url);
        if (fid) usedElsewhere.add(fid);
      }
    }
    const ids = new Set<string>();
    for (const m of ev.mediaItems) {
      const fid = m.driveFileId || extractGoogleDriveFileId(m.url);
      if (fid && !usedElsewhere.has(fid)) {
        ids.add(fid);
      }
    }
    return Array.from(ids);
  };

  const handleRequestDeleteEvent = (ev: SignageEvent) => {
    const driveIds = getUnreferencedDriveIdsForEvent(ev);
    if (driveIds.length > 0 && onDeleteDriveFile) {
      setAlsoDeleteEventDriveFiles(false);
      setPendingDeleteEvent(ev);
      return;
    }
    setConfirmDeleteEventId(ev.id);
  };

  const handleConfirmDeleteEventModal = async () => {
    if (!pendingDeleteEvent) return;
    setDeletingEventModal(true);
    setFeedbackError(null);
    try {
      const driveIds = alsoDeleteEventDriveFiles
        ? getUnreferencedDriveIdsForEvent(pendingDeleteEvent)
        : [];
      await onDeleteEvent(pendingDeleteEvent.id);
      if (alsoDeleteEventDriveFiles && driveIds.length > 0 && onDeleteDriveFile) {
        for (const fid of driveIds) {
          await onDeleteDriveFile(fid).catch(() => undefined);
        }
      }
      setPendingDeleteEvent(null);
      setAlsoDeleteEventDriveFiles(false);
    } catch (err) {
      setFeedbackError(
        err instanceof Error ? err.message : 'Gagal menghapus event.'
      );
    } finally {
      setDeletingEventModal(false);
    }
  };

  const handleSubmitEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackError(null);

    if (!eventForm.title.trim()) {
      setFeedbackError(t.errRequiredEventTitle);
      return;
    }
    if (eventForm.mediaItems.length === 0) {
      setFeedbackError(t.errRequiredEventMedia);
      return;
    }

    setSavingEvent(true);
    try {
      if (editingEventId) {
        await onUpdateEvent(editingEventId, eventForm);
      } else {
        await onCreateEvent(eventForm);
      }
      setShowEventForm(false);
      setEditingEventId(null);
      setEventForm(EMPTY_EVENT_FORM);
    } catch (err) {
      setFeedbackError(
        err instanceof Error ? err.message : t.errSaveEvent
      );
    } finally {
      setSavingEvent(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0 max-w-full overflow-x-hidden">
      {/* Signage Section Header & Sub-tab Switcher */}
      <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <h1 className="font-display text-lg sm:text-xl font-bold text-white">
            {t.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-xl bg-[#071122] border border-[#1E3A63] p-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSubTab('screens');
                setFeedbackError(null);
              }}
              className={`min-h-[40px] px-3 sm:px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors truncate ${
                subTab === 'screens'
                  ? 'bg-[#D4A853] text-[#081428]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {t.tabScreens} ({screens.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('events');
                setFeedbackError(null);
              }}
              className={`min-h-[40px] px-3 sm:px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors truncate ${
                subTab === 'events'
                  ? 'bg-[#D4A853] text-[#081428]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {t.tabEvents} ({events.length})
            </button>
          </div>
          <FeatureManualButton feature="signage" locale={locale} />
        </div>
      </div>

      {feedbackError && (
        <div
          role="alert"
          className="bg-red-500/15 border border-red-400/35 rounded-xl px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm text-red-200"
        >
          <span>{feedbackError}</span>
          <button
            type="button"
            onClick={() => setFeedbackError(null)}
            aria-label={t.closeErrorAria}
            className="text-red-300 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* SUB-TAB 1: SCREENS & TV LINKS */}
      {subTab === 'screens' && (
        <div className="space-y-4">
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={openCreateScreen}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#D4A853] text-xs font-bold text-[#081428] hover:bg-[#E2BA6A] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{t.addScreen}</span>
            </button>
          </div>

          {showScreenForm && (
            <form
              onSubmit={handleSubmitScreen}
              className="bg-[#0E2242] border border-[#D4A853]/45 rounded-2xl p-3.5 sm:p-5 space-y-4 min-w-0 max-w-full overflow-hidden"
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <h2 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                  {editingScreenId ? t.editScreenTitle : t.addScreenTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowScreenForm(false)}
                  className="text-xs text-slate-300 hover:text-white min-h-[34px] px-2 shrink-0"
                >
                  {t.cancel}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-medium text-slate-300 mb-1">
                    {t.propertyName}
                  </label>
                  <input
                    type="text"
                    value={screenForm.propertyName}
                    onChange={(e) =>
                      setScreenForm((p) => ({ ...p, propertyName: e.target.value }))
                    }
                    placeholder="Aston Inn Mataram"
                    required
                    className="w-full min-w-0 max-w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-medium text-slate-300 mb-1">
                    {t.locationLabel}
                  </label>
                  <input
                    type="text"
                    value={screenForm.location}
                    onChange={(e) =>
                      setScreenForm((p) => ({ ...p, location: e.target.value }))
                    }
                    placeholder={t.locationPlaceholder}
                    required
                    className="w-full min-w-0 max-w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-medium text-slate-300 mb-1">
                    {t.screenNameLabel}
                  </label>
                  <input
                    type="text"
                    value={screenForm.screenName}
                    onChange={(e) =>
                      setScreenForm((p) => ({ ...p, screenName: e.target.value }))
                    }
                    placeholder={t.screenNamePlaceholder}
                    required
                    className="w-full min-w-0 max-w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-medium text-slate-300 mb-1">
                    {t.orientationLabel}
                  </label>
                  <select
                    value={screenForm.orientation}
                    onChange={(e) =>
                      setScreenForm((p) => ({
                        ...p,
                        orientation:
                          e.target.value === 'portrait' ? 'portrait' : 'landscape',
                      }))
                    }
                    className="w-full min-w-0 max-w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                  >
                    <option value="landscape" className="bg-[#0E2242] text-slate-100">{t.orientationLandscape}</option>
                    <option value="portrait" className="bg-[#0E2242] text-slate-100">{t.orientationPortrait}</option>
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-medium text-slate-300 mb-1">
                    {t.scaleLabel}
                  </label>
                  <select
                    value={screenForm.fitMode}
                    onChange={(e) =>
                      setScreenForm((p) => ({
                        ...p,
                        fitMode: e.target.value === 'contain' ? 'contain' : 'cover',
                      }))
                    }
                    className="w-full min-w-0 max-w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                  >
                    <option value="cover" className="bg-[#0E2242] text-slate-100">{t.scaleCover}</option>
                    <option value="contain" className="bg-[#0E2242] text-slate-100">{t.scaleContain}</option>
                  </select>
                </div>

                <div className="flex flex-col justify-end gap-2 pb-1">
                  <label className="inline-flex items-center gap-2.5 text-xs font-medium text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={screenForm.muteVideo}
                      onChange={(e) =>
                        setScreenForm((p) => ({ ...p, muteVideo: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#D4A853]"
                    />
                    <span>{t.muteVideoLabel}</span>
                  </label>
                  <label className="inline-flex items-center gap-2.5 text-xs font-medium text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={screenForm.isEnabled}
                      onChange={(e) =>
                        setScreenForm((p) => ({ ...p, isEnabled: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#D4A853]"
                    />
                    <span>{t.screenActiveLabel}</span>
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-3 pt-2 border-t border-[#1E3A63]">
                <button
                  type="button"
                  onClick={() => setShowScreenForm(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-medium text-slate-200 hover:bg-[#193768]"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingScreen}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#D4A853] text-xs font-bold text-[#081428] hover:bg-[#E2BA6A] disabled:opacity-60"
                >
                  {savingScreen ? t.saving : t.saveScreen}
                </button>
              </div>
            </form>
          )}

          {screens.length === 0 ? (
            <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-8 sm:p-10 text-center space-y-2">
              <Tv className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
              <p className="text-sm font-semibold text-white">
                {t.emptyScreensTitle}
              </p>
              <p className="text-xs text-slate-400">
                {t.emptyScreensDesc}
              </p>
            </div>
          ) : (
            <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl divide-y divide-[#1E3A63] overflow-hidden">
              {screens.map((scr) => {
                const isLive = scr.isEnabled && connectedSet.has(scr.slug);
                const tvUrl = getTvFullUrl(scr.slug);
                const assignedEventsCount = events.filter(
                  (ev) =>
                    ev.screenIds.includes(scr.id) &&
                    getEventScheduleStatus(ev) === 'live'
                ).length;

                return (
                  <div
                    key={scr.id}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#132B52]/50 transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <h3 className="font-display text-base font-semibold text-white">
                          {scr.screenName}
                        </h3>
                        <span className="text-slate-500" aria-hidden="true">·</span>
                        <span
                          className={`text-xs font-semibold ${
                            !scr.isEnabled
                              ? 'text-slate-400'
                              : isLive
                              ? 'text-emerald-300'
                              : 'text-[#E7C675]'
                          }`}
                        >
                          {!scr.isEnabled
                            ? t.statusDisabled
                            : isLive
                            ? t.statusLive
                            : t.statusWaiting}
                        </span>
                      </div>

                      <p className="text-xs text-slate-300">
                        {scr.propertyName} · {t.locationPrefix}{' '}
                        <strong className="font-medium text-white">
                          {scr.location}
                        </strong>{' '}
                        · {scr.orientation === 'portrait' ? 'Portrait' : 'Landscape'}{' '}
                        · {assignedEventsCount} {t.activePromoSuffix}
                      </p>

                      <p className="font-mono text-xs text-slate-400 break-all sm:truncate">
                        Link TV: {tvUrl}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyTvLink(scr.slug)}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-medium text-slate-100 hover:bg-[#193768] transition-colors whitespace-nowrap"
                      >
                        {copiedSlug === scr.slug ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-300" />
                            <span className="text-emerald-300">{t.copied}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-[#E7C675]" />
                            <span>{t.copyTvLink}</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onPreviewScreen(scr.slug)}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl bg-[#D4A853] text-xs font-bold text-[#081428] hover:bg-[#E2BA6A] transition-colors whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{t.previewTv}</span>
                      </button>

                      {!isAiStudioDevPreview && (
                        <a
                          href={`/tv/${scr.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-medium text-slate-100 hover:bg-[#193768] transition-colors whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{t.openNewTab}</span>
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          void (async () => {
                            try {
                              const res = await authFetch(
                                `/api/signage/screens/${encodeURIComponent(scr.id)}/download/android-project`
                              );
                              if (!res.ok) return;
                              const blob = await res.blob();
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `signage-android-${scr.slug}.zip`;
                              document.body.appendChild(a);
                              a.click();
                              document.body.removeChild(a);
                              URL.revokeObjectURL(url);
                            } catch {
                              // Ignore download interruption
                            }
                          })();
                        }}
                        title="Download project APK Android TV / Google TV fullscreen untuk layar ini"
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Android APK</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          void (async () => {
                            try {
                              const res = await authFetch(
                                `/api/signage/screens/${encodeURIComponent(scr.id)}/download/lg-webos`
                              );
                              if (!res.ok) return;
                              const blob = await res.blob();
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `signage-lg-webos-${scr.slug}.zip`;
                              document.body.appendChild(a);
                              a.click();
                              document.body.removeChild(a);
                              URL.revokeObjectURL(url);
                            } catch {
                              // Ignore download interruption
                            }
                          })();
                        }}
                        title="Download paket aplikasi LG Smart TV (webOS) fullscreen untuk layar ini"
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Tv className="w-3.5 h-3.5" />
                        <span>
                          {scr.slug.toLowerCase().includes('available') ||
                          scr.screenName.toLowerCase().includes('available')
                            ? 'LG TV (Available)'
                            : 'LG webOS'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateScreen(scr.id, { isEnabled: !scr.isEnabled })
                        }
                        title={scr.isEnabled ? t.statusDisabled : t.activeToggle}
                        aria-label={scr.isEnabled ? t.statusDisabled : t.activeToggle}
                        className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition-colors ${
                          scr.isEnabled
                            ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                            : 'border-[#254578] bg-[#132B52] text-slate-400 hover:bg-[#193768]'
                        }`}
                      >
                        <Power className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditScreen(scr)}
                        title="Edit screen"
                        aria-label={`Edit ${scr.screenName}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>

                      {confirmDeleteScreenId === scr.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteScreen(scr.id);
                              setConfirmDeleteScreenId(null);
                            }}
                            className="min-h-[40px] px-3 rounded-xl bg-red-600 text-xs font-semibold text-white hover:bg-red-700"
                          >
                            {t.deleteBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteScreenId(null)}
                            className="min-h-[40px] px-2.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-slate-200 hover:bg-[#193768]"
                          >
                            {t.cancel}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteScreenId(scr.id)}
                          title={t.deleteBtn}
                          aria-label={`${t.deleteBtn} ${scr.screenName}`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#254578] bg-[#132B52] text-red-300 hover:bg-red-500/20 hover:border-red-400/40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: EVENTS & PROMOS */}
      {subTab === 'events' && (
        <div className="space-y-4">
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={openCreateEvent}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#D4A853] text-xs font-bold text-[#081428] hover:bg-[#E2BA6A] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{t.createEvent}</span>
            </button>
          </div>

          {showEventForm && (
            <form
              onSubmit={handleSubmitEvent}
              className="bg-[#0E2242] border border-[#D4A853]/45 rounded-2xl p-3.5 sm:p-5 space-y-4 min-w-0 max-w-full overflow-hidden"
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <h2 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                  {editingEventId ? t.editEventTitle : t.newEventTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowEventForm(false)}
                  className="text-xs text-slate-300 hover:text-white min-h-[34px] px-2 shrink-0"
                >
                  {t.cancel}
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5 min-w-0">
                <div className="col-span-2 min-w-0">
                  <label className="block text-[11px] sm:text-xs font-medium text-slate-300 mb-1">
                    {t.eventNameLabel}
                  </label>
                  <input
                    type="text"
                    value={eventForm.title}
                    onChange={(e) =>
                      setEventForm((p) => ({ ...p, title: e.target.value }))
                    }
                    placeholder={t.eventNamePlaceholder}
                    required
                    className="w-full min-w-0 max-w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-medium text-slate-300 mb-1 truncate">
                    Durasi Foto (dtk)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={300}
                    value={eventForm.durationSeconds}
                    onChange={(e) =>
                      setEventForm((p) => ({
                        ...p,
                        durationSeconds: Math.max(
                          2,
                          Math.min(300, Number(e.target.value) || 8)
                        ),
                      }))
                    }
                    className="w-full min-w-0 max-w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white tabular-nums focus:outline-none focus:border-[#D4A853]"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-medium text-slate-300 mb-1 truncate">
                    Transisi
                  </label>
                  <select
                    value={eventForm.transitionType}
                    onChange={(e) =>
                      setEventForm((p) => ({
                        ...p,
                        transitionType: e.target.value as SignageTransitionType,
                      }))
                    }
                    className="w-full min-w-0 max-w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                  >
                    {(
                      Object.keys(t.transitions) as SignageTransitionType[]
                    ).map((key) => (
                      <option key={key} value={key} className="bg-[#0E2242] text-slate-100">
                        {t.transitions[key]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5 min-w-0">
                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-medium text-slate-300 mb-1 truncate">
                    Tgl Mulai
                  </label>
                  <input
                    type="date"
                    value={eventForm.startDate}
                    onChange={(e) =>
                      setEventForm((p) => ({ ...p, startDate: e.target.value }))
                    }
                    className="w-full min-w-0 max-w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs sm:text-sm text-white focus:outline-none focus:border-[#D4A853]"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-medium text-slate-300 mb-1 truncate">
                    Tgl Selesai
                  </label>
                  <input
                    type="date"
                    value={eventForm.endDate}
                    onChange={(e) =>
                      setEventForm((p) => ({ ...p, endDate: e.target.value }))
                    }
                    className="w-full min-w-0 max-w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs sm:text-sm text-white focus:outline-none focus:border-[#D4A853]"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-medium text-slate-300 mb-1 truncate">
                    Jam Mulai (WITA)
                  </label>
                  <input
                    type="time"
                    value={eventForm.startTime}
                    onChange={(e) =>
                      setEventForm((p) => ({ ...p, startTime: e.target.value }))
                    }
                    className="w-full min-w-0 max-w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs sm:text-sm text-white focus:outline-none focus:border-[#D4A853]"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] sm:text-xs font-medium text-slate-300 mb-1 truncate">
                    Jam Selesai (WITA)
                  </label>
                  <input
                    type="time"
                    value={eventForm.endTime}
                    onChange={(e) =>
                      setEventForm((p) => ({ ...p, endTime: e.target.value }))
                    }
                    className="w-full min-w-0 max-w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs sm:text-sm text-white focus:outline-none focus:border-[#D4A853]"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={eventForm.isActive}
                  onChange={(e) =>
                    setEventForm((p) => ({ ...p, isActive: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#D4A853] shrink-0"
                />
                <span>{t.showLiveLabel}</span>
              </label>

              {/* Screen Assignment Checkboxes */}
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-300">
                    {t.assignScreensLabel} ({eventForm.screenIds.length})
                  </span>
                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setEventForm((p) => ({
                          ...p,
                          screenIds: screens.map((s) => s.id),
                        }))
                      }
                      className="text-[#E7C675] hover:underline"
                    >
                      {t.selectAll}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEventForm((p) => ({ ...p, screenIds: [] }))
                      }
                      className="text-slate-400 hover:underline"
                    >
                      {t.clearAll}
                    </button>
                  </div>
                </div>

                {screens.length === 0 ? (
                  <p className="text-xs text-amber-200 bg-amber-500/15 border border-amber-400/35 rounded-xl px-3 py-2">
                    {t.noScreensWarning}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 min-w-0">
                    {screens.map((scr) => {
                      const checked = eventForm.screenIds.includes(scr.id);
                      return (
                        <label
                          key={scr.id}
                          className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors min-w-0 ${
                            checked
                              ? 'border-[#D4A853] bg-[#D4A853]/15 text-white font-medium'
                              : 'border-[#254578] bg-[#132B52] text-slate-300 hover:text-white'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleScreenSelection(scr.id)}
                            className="w-4 h-4 accent-[#D4A853] shrink-0"
                          />
                          <span className="truncate">
                            {scr.screenName} · {scr.location}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Multi-file Upload Foto & Video via Google Drive */}
              <div className="space-y-3 min-w-0">
                <div className="rounded-xl border border-[#254578] bg-[#0B1B36] p-3 space-y-2.5 min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-xs font-medium text-slate-200">
                        {t.mediaListTitle} ({eventForm.mediaItems.length})
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                          driveConnected
                            ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                            : 'border-[#254578] bg-[#132B52] text-slate-300'
                        }`}
                      >
                        <Cloud className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>
                          {driveConnected
                            ? 'Drive Terhubung'
                            : 'Google Drive'}
                        </span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      {!driveConnected && onConnectDrive && (
                        <button
                          type="button"
                          disabled={connectingDrive}
                          onClick={handleConnectDriveClick}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-semibold text-slate-100 hover:bg-[#193768] disabled:opacity-60"
                        >
                          <Cloud className="w-3.5 h-3.5 text-[#E7C675] shrink-0" aria-hidden="true" />
                          <span>
                            {connectingDrive ? 'Menghubungkan...' : 'Hubungkan Drive'}
                          </span>
                        </button>
                      )}

                      {onListDriveMedia && (
                        <button
                          type="button"
                          disabled={uploadingMedia}
                          onClick={handleOpenDrivePicker}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-semibold text-slate-100 hover:bg-[#193768] disabled:opacity-60"
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-[#E7C675] shrink-0" aria-hidden="true" />
                          <span>Pilih Drive</span>
                        </button>
                      )}

                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,video/mp4,video/webm,video/quicktime,video/x-m4v,.mp4,.webm,.mov,.m4v"
                        multiple
                        onChange={handleMediaFileSelection}
                        className="hidden"
                      />

                      <button
                        type="button"
                        disabled={uploadingMedia}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#D4A853]/50 bg-[#D4A853] text-xs font-bold text-[#081428] hover:bg-[#E2BA6A] disabled:opacity-60"
                      >
                        <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {uploadingMedia ? t.uploading : 'Unggah Media'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {eventForm.mediaItems.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {eventForm.mediaItems.map((item, idx) => (
                      <div
                        key={item.id}
                        className="border border-[#254578] rounded-xl overflow-hidden bg-[#071122] flex flex-col"
                      >
                        <div className="relative h-36 bg-[#040B16] flex items-center justify-center overflow-hidden">
                          {item.type === 'video' ? (
                            <video
                              src={
                                item.url.startsWith('/api/signage/gdrive/')
                                  ? `${item.url}?type=video${
                                      item.mimeType
                                        ? `&mime=${encodeURIComponent(item.mimeType)}`
                                        : ''
                                    }`
                                  : item.url
                              }
                              muted
                              playsInline
                              preload="metadata"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <img
                              src={item.url}
                              alt={item.originalName}
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>

                        <div className="p-2.5 flex items-center justify-between gap-2 bg-[#132B52]">
                          <div className="min-w-0 flex items-center gap-2">
                            {item.type === 'video' ? (
                              <Film className="w-3.5 h-3.5 text-[#E7C675] shrink-0" />
                            ) : (
                              <ImageIcon className="w-3.5 h-3.5 text-[#E7C675] shrink-0" />
                            )}
                            <span className="text-xs text-slate-200 truncate">
                              {idx + 1}. {item.originalName}
                            </span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => moveMediaItem(idx, -1)}
                              disabled={idx === 0}
                              aria-label="Move up"
                              className="p-1.5 rounded-lg text-slate-300 hover:bg-[#193768] disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveMediaItem(idx, 1)}
                              disabled={idx === eventForm.mediaItems.length - 1}
                              aria-label="Move down"
                              className="p-1.5 rounded-lg text-slate-300 hover:bg-[#193768] disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRequestRemoveMediaItem(item)}
                              aria-label={t.deleteBtn}
                              className="p-1.5 rounded-lg text-red-300 hover:bg-red-500/20"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap justify-end gap-3 pt-3 border-t border-[#1E3A63]">
                <button
                  type="button"
                  onClick={() => setShowEventForm(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-medium text-slate-200 hover:bg-[#193768]"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingEvent || uploadingMedia}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#D4A853] text-xs font-bold text-[#081428] hover:bg-[#E2BA6A] disabled:opacity-60"
                >
                  {savingEvent ? t.saving : t.saveAndLive}
                </button>
              </div>
            </form>
          )}

          {events.length === 0 ? (
            <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-8 sm:p-10 text-center space-y-2">
              <Film className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
              <p className="text-sm font-semibold text-white">
                {t.emptyEventsTitle}
              </p>
              <p className="text-xs text-slate-400">
                {t.emptyEventsDesc}
              </p>
            </div>
          ) : (
            <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl divide-y divide-[#1E3A63] overflow-hidden">
              {events.map((ev) => {
                const status = getEventScheduleStatus(ev);
                const photoCount = ev.mediaItems.filter(
                  (m) => m.type === 'image'
                ).length;
                const videoCount = ev.mediaItems.filter(
                  (m) => m.type === 'video'
                ).length;
                const targetNames = screens
                  .filter((s) => ev.screenIds.includes(s.id))
                  .map((s) => s.screenName);

                const statusInfo =
                  status === 'live'
                    ? { label: t.statusScheduleLive, cls: 'text-emerald-300' }
                    : status === 'outside-hours'
                    ? { label: 'Di Luar Jam Tayang', cls: 'text-sky-300' }
                    : status === 'scheduled'
                    ? { label: t.statusScheduleScheduled, cls: 'text-[#E7C675]' }
                    : status === 'expired'
                    ? { label: t.statusScheduleExpired, cls: 'text-slate-400' }
                    : { label: t.statusSchedulePaused, cls: 'text-slate-400' };

                const hasTimeWindow = Boolean(ev.startTime || ev.endTime);

                return (
                  <div
                    key={ev.id}
                    className="p-3.5 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 hover:bg-[#132B52]/50 transition-colors min-w-0"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <h3 className="font-display text-sm sm:text-base font-semibold text-white break-words">
                          {ev.title}
                        </h3>
                        <span className="text-slate-500" aria-hidden="true">·</span>
                        <span className={`text-xs font-semibold ${statusInfo.cls}`}>
                          {statusInfo.label}
                        </span>
                      </div>

                      <p className="text-xs text-slate-300 tabular-nums">
                        {photoCount} {t.photosWord} · {videoCount} {t.videosWord} ·{' '}
                        {ev.durationSeconds} {t.secondsWord} ·{' '}
                        {t.transitions[ev.transitionType]}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 min-w-0">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          {ev.startDate || ev.endDate
                            ? `${ev.startDate || t.dateNow} ${t.dateUntil} ${
                                ev.endDate || t.dateForever
                              }`
                            : t.unlimitedSchedule}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          {hasTimeWindow
                            ? formatSignageTimeRange(ev.startTime, ev.endTime)
                            : '24 Jam'}
                        </span>
                        <span className="truncate max-w-full">
                          {t.screenPrefix}{' '}
                          {targetNames.length > 0
                            ? targetNames.join(', ')
                            : t.notSelected}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEvent(ev.id, { isActive: !ev.isActive })
                        }
                        className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                          ev.isActive
                            ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                            : 'border-[#254578] bg-[#132B52] text-slate-300 hover:bg-[#193768]'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>{ev.isActive ? t.activeToggle : t.pausedToggle}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditEvent(ev)}
                        aria-label={`Edit ${ev.title}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>

                      {confirmDeleteEventId === ev.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteEvent(ev.id);
                              setConfirmDeleteEventId(null);
                            }}
                            className="min-h-[40px] px-3 rounded-xl bg-red-600 text-xs font-semibold text-white hover:bg-red-700"
                          >
                            {t.deleteBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteEventId(null)}
                            className="min-h-[40px] px-2.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-slate-200 hover:bg-[#193768]"
                          >
                            {t.cancel}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRequestDeleteEvent(ev)}
                          aria-label={`${t.deleteBtn} ${ev.title}`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#254578] bg-[#132B52] text-red-300 hover:bg-red-500/20 hover:border-red-400/40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal: Pilih Media yang Sudah Ada di Google Drive */}
      {drivePickerOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-[#040B18]/80 backdrop-blur-xs p-2 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label="Pilih Media dari Google Drive"
          >
            <div
              className="fixed inset-0"
              onClick={() => setDrivePickerOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 w-full max-w-2xl rounded-2xl bg-[#0E2242] border border-[#254578] shadow-2xl flex flex-col max-h-[calc(100dvh-2rem)] overflow-hidden text-slate-100">
              <div className="px-4 sm:px-6 py-4 border-b border-[#1E3A63] flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Pilih Media dari Google Drive
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Foto & video yang pernah diunggah lewat aplikasi ini.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrivePickerOpen(false)}
                  aria-label="Tutup"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-[#132B52] hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
                {drivePickerLoading ? (
                  <div className="py-10 text-center text-xs text-slate-300">
                    Memuat file dari Google Drive...
                  </div>
                ) : drivePickerFiles.length === 0 ? (
                  <div className="py-10 text-center space-y-1.5">
                    <FolderOpen className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-sm font-medium text-white">
                      Belum ada media di Google Drive
                    </p>
                    <p className="text-xs text-slate-400">
                      Klik "Unggah ke Google Drive" untuk menambahkan foto atau video pertama Anda.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {drivePickerFiles.map((entry) => {
                      const picking = pickingDriveFileId === entry.fileId;
                      return (
                        <button
                          key={entry.fileId}
                          type="button"
                          disabled={Boolean(pickingDriveFileId)}
                          onClick={() => void handleSelectDriveEntry(entry)}
                          className="text-left p-3 rounded-xl border border-[#254578] bg-[#132B52] hover:border-[#D4A853] hover:bg-[#193768] transition-colors flex items-center gap-3 disabled:opacity-60"
                        >
                          <div className="w-12 h-12 rounded-lg bg-[#081428] border border-[#254578] flex items-center justify-center shrink-0 overflow-hidden">
                            {entry.thumbnailLink ? (
                              <img
                                src={entry.thumbnailLink}
                                alt={entry.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : entry.type === 'video' ? (
                              <Film className="w-5 h-5 text-[#E7C675]" />
                            ) : (
                              <ImageIcon className="w-5 h-5 text-[#E7C675]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">
                              {entry.name}
                            </p>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {entry.type === 'video' ? 'Video' : 'Foto'}
                              {entry.sizeBytes
                                ? ` · ${(entry.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                                : ''}
                            </p>
                          </div>
                          <span className="text-[11px] font-semibold text-[#E7C675] shrink-0">
                            {picking ? 'Memilih...' : 'Pilih'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal: Konfirmasi Eksplisit Sebelum Menghapus File Google Drive */}
      {pendingDriveMediaDelete &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[105] flex items-end sm:items-center justify-center bg-[#040B18]/80 backdrop-blur-xs p-2 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi Hapus Media"
          >
            <div
              className="fixed inset-0"
              onClick={() => !deletingDriveFile && setPendingDriveMediaDelete(null)}
              aria-hidden="true"
            />
            <div className="relative z-10 w-full max-w-md rounded-2xl bg-[#0E2242] border border-[#254578] shadow-2xl p-5 space-y-4 text-slate-100">
              <div className="space-y-1.5">
                <h3 className="font-display text-base font-bold text-white">
                  Hapus Media Signage?
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  File{' '}
                  <strong className="text-white">
                    {pendingDriveMediaDelete.item.originalName}
                  </strong>{' '}
                  tersimpan di Google Drive Anda. Pilih apakah hanya melepas dari daftar event ini, atau menghapus permanen dari Google Drive.
                </p>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  disabled={deletingDriveFile}
                  onClick={handleRemoveMediaFromEventOnly}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-semibold text-white hover:bg-[#193768] disabled:opacity-60"
                >
                  Hapus dari Event Saja (Simpan di Google Drive)
                </button>
                <button
                  type="button"
                  disabled={deletingDriveFile}
                  onClick={() => void handleConfirmDeleteMediaFromDrive()}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-red-600 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {deletingDriveFile
                    ? 'Menghapus dari Google Drive...'
                    : 'Hapus Permanen dari Event & Google Drive'}
                </button>
                <button
                  type="button"
                  disabled={deletingDriveFile}
                  onClick={() => setPendingDriveMediaDelete(null)}
                  className="w-full min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white"
                >
                  {t.cancel}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal: Konfirmasi Hapus Event dengan Media Google Drive */}
      {pendingDeleteEvent &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[105] flex items-end sm:items-center justify-center bg-[#040B18]/80 backdrop-blur-xs p-2 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi Hapus Event"
          >
            <div
              className="fixed inset-0"
              onClick={() => !deletingEventModal && setPendingDeleteEvent(null)}
              aria-hidden="true"
            />
            <div className="relative z-10 w-full max-w-md rounded-2xl bg-[#0E2242] border border-[#254578] shadow-2xl p-5 space-y-4 text-slate-100">
              <div className="space-y-1.5">
                <h3 className="font-display text-base font-bold text-white">
                  Hapus Event "{pendingDeleteEvent.title}"?
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Event ini memiliki{' '}
                  {getUnreferencedDriveIdsForEvent(pendingDeleteEvent).length}{' '}
                  file media di Google Drive yang tidak dipakai oleh event lain.
                </p>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoDeleteEventDriveFiles}
                  onChange={(e) => setAlsoDeleteEventDriveFiles(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-red-500 shrink-0"
                />
                <span>
                  Hapus juga file foto/video terkait secara permanen dari Google Drive saya
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={deletingEventModal}
                  onClick={() => setPendingDeleteEvent(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-medium text-slate-200 hover:bg-[#193768]"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  disabled={deletingEventModal}
                  onClick={() => void handleConfirmDeleteEventModal()}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-red-600 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {deletingEventModal ? 'Menghapus...' : t.deleteBtn}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
