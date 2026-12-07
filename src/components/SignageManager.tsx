import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Film,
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
import type {
  SignageEvent,
  SignageMediaItem,
  SignageScreen,
  SignageTransitionType,
} from '../types';
import type { SupportedLocale } from '../types/fleet';
import { FeatureManualButton } from './FeatureManualButton';

interface SignageManagerProps {
  screens: SignageScreen[];
  events: SignageEvent[];
  connectedScreenSlugs: string[];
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
  isActive: true,
  mediaItems: [],
};

export const SignageManager: React.FC<SignageManagerProps> = ({
  screens,
  events,
  connectedScreenSlugs,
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

  const removeMediaItem = (id: string) => {
    setEventForm((prev) => ({
      ...prev,
      mediaItems: prev.mediaItems.filter((item) => item.id !== id),
    }));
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
    <div className="space-y-5">
      {/* Signage Section Header & Sub-tab Switcher */}
      <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
              className="bg-[#0E2242] border border-[#D4A853]/45 rounded-2xl p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-white">
                  {editingScreenId ? t.editScreenTitle : t.addScreenTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowScreenForm(false)}
                  className="text-xs text-slate-300 hover:text-white min-h-[36px] px-2"
                >
                  {t.cancel}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                  >
                    <option value="landscape" className="bg-[#0E2242] text-slate-100">{t.orientationLandscape}</option>
                    <option value="portrait" className="bg-[#0E2242] text-slate-100">{t.orientationPortrait}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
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

                      <p className="font-mono text-xs text-slate-400 truncate">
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
              className="bg-[#0E2242] border border-[#D4A853]/45 rounded-2xl p-4 sm:p-5 space-y-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-white">
                  {editingEventId ? t.editEventTitle : t.newEventTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowEventForm(false)}
                  className="text-xs text-slate-300 hover:text-white min-h-[36px] px-2"
                >
                  {t.cancel}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-1">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {t.durationSecLabel}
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
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white tabular-nums focus:outline-none focus:border-[#D4A853]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {t.transitionLabel}
                  </label>
                  <select
                    value={eventForm.transitionType}
                    onChange={(e) =>
                      setEventForm((p) => ({
                        ...p,
                        transitionType: e.target.value as SignageTransitionType,
                      }))
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {t.startDateLabel}
                  </label>
                  <input
                    type="date"
                    value={eventForm.startDate}
                    onChange={(e) =>
                      setEventForm((p) => ({ ...p, startDate: e.target.value }))
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {t.endDateLabel}
                  </label>
                  <input
                    type="date"
                    value={eventForm.endDate}
                    onChange={(e) =>
                      setEventForm((p) => ({ ...p, endDate: e.target.value }))
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                  />
                </div>

                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2.5 text-xs font-medium text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={eventForm.isActive}
                      onChange={(e) =>
                        setEventForm((p) => ({ ...p, isActive: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#D4A853]"
                    />
                    <span>{t.showLiveLabel}</span>
                  </label>
                </div>
              </div>

              {/* Screen Assignment Checkboxes */}
              <div className="space-y-2">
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {screens.map((scr) => {
                      const checked = eventForm.screenIds.includes(scr.id);
                      return (
                        <label
                          key={scr.id}
                          className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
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

              {/* Multi-file Upload Foto & Video */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-medium text-slate-200 block">
                      {t.mediaListTitle} ({eventForm.mediaItems.length})
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {t.mediaListHint}
                    </span>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/mp4,video/webm,video/quicktime"
                    multiple
                    onChange={handleMediaFileSelection}
                    className="hidden"
                  />

                  <button
                    type="button"
                    disabled={uploadingMedia}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-[#D4A853]/50 bg-[#132B52] text-xs font-semibold text-[#E7C675] hover:bg-[#193768] disabled:opacity-60 whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {uploadingMedia ? t.uploading : t.uploadMedia}
                    </span>
                  </button>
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
                              src={item.url}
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
                              onClick={() => removeMediaItem(item.id)}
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
                    : status === 'scheduled'
                    ? { label: t.statusScheduleScheduled, cls: 'text-[#E7C675]' }
                    : status === 'expired'
                    ? { label: t.statusScheduleExpired, cls: 'text-slate-400' }
                    : { label: t.statusSchedulePaused, cls: 'text-slate-400' };

                return (
                  <div
                    key={ev.id}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#132B52]/50 transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <h3 className="font-display text-base font-semibold text-white">
                          {ev.title}
                        </h3>
                        <span className="text-slate-500" aria-hidden="true">·</span>
                        <span className={`text-xs font-semibold ${statusInfo.cls}`}>
                          {statusInfo.label}
                        </span>
                      </div>

                      <p className="text-xs text-slate-300 tabular-nums">
                        {photoCount} {t.photosWord} · {videoCount} {t.videosWord} ·{' '}
                        {t.photoDurationPrefix} {ev.durationSeconds} {t.secondsWord} ·{' '}
                        {t.transitionPrefix} {t.transitions[ev.transitionType]}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                          {ev.startDate || ev.endDate
                            ? `${ev.startDate || t.dateNow} ${t.dateUntil} ${
                                ev.endDate || t.dateForever
                              }`
                            : t.unlimitedSchedule}
                        </span>
                        <span className="text-slate-500" aria-hidden="true">·</span>
                        <span>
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
                          onClick={() => setConfirmDeleteEventId(ev.id)}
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
    </div>
  );
};
