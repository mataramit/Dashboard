import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, X } from 'lucide-react';
import {
  getFeatureManual,
  type ManualFeatureKey,
} from '../data/featureManuals';
import type { SupportedLocale } from '../types/fleet';

interface FeatureManualButtonProps {
  feature: ManualFeatureKey;
  locale?: SupportedLocale;
  className?: string;
  compactMobile?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
}

export const FeatureManualButton: React.FC<FeatureManualButtonProps> = ({
  feature,
  locale = 'id',
  className = '',
  compactMobile = false,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };
  const manual = getFeatureManual(feature, locale);
  const Icon = manual.icon;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const buttonLabel = locale === 'id' ? 'Manual' : 'Manual';

  return (
    <>
      {!hideTrigger && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={buttonLabel}
          title={buttonLabel}
          className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-semibold text-[#E7C675] hover:bg-[#193768] hover:border-[#D4A853]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${className}`}
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className={compactMobile ? 'hidden sm:inline' : ''}>
            {buttonLabel}
          </span>
        </button>
      )}

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-[#040B16]/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`manual-modal-title-${feature}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setOpen(false);
              }
            }}
          >
            <div className="w-full max-w-2xl max-h-[88dvh] overflow-y-auto bg-[#0E2242] border border-[#254578] rounded-2xl shadow-2xl p-4 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#1E3A63]">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id={`manual-modal-title-${feature}`}
                      className="font-display text-base sm:text-lg font-bold text-white"
                    >
                      {manual.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
                      {manual.subtitle}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={locale === 'id' ? 'Tutup manual' : 'Close manual'}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl border border-[#254578] bg-[#132B52] text-slate-300 hover:text-white hover:bg-[#193768] shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {manual.steps.map((step) => (
                  <div
                    key={step.heading}
                    className="rounded-xl bg-[#132B52] border border-[#254578] p-3.5 space-y-1.5"
                  >
                    <h3 className="text-xs sm:text-sm font-semibold text-[#E7C675]">
                      {step.heading}
                    </h3>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      {step.detail}
                    </p>
                  </div>
                ))}
              </div>

              {manual.notes && manual.notes.length > 0 && (
                <div className="rounded-xl bg-[#071122] border border-[#1E3A63] p-3.5 space-y-1.5">
                  <p className="text-xs font-semibold text-[#E7C675]">
                    {locale === 'id' ? 'Catatan' : 'Notes'}
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-xs text-slate-300 leading-relaxed">
                    {manual.notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold cursor-pointer"
                >
                  {locale === 'id' ? 'Tutup' : 'Close'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
