import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { appTranslations, type AppTranslation } from '../i18n/appTranslations';

interface PWAInstallButtonProps {
  labels?: AppTranslation['pwa'];
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  labels = appTranslations.id.pwa,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        aria-label={labels.installApp}
        className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A853] px-2 sm:px-3.5 py-1.5 sm:py-2 text-xs font-bold text-[#081428] hover:bg-[#E2BA6A] transition-colors whitespace-nowrap shrink-0 min-h-[36px] sm:min-h-[40px]"
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="hidden min-[400px]:inline sm:hidden">{labels.installShort}</span>
        <span className="hidden sm:inline">{labels.installApp}</span>
      </button>
    );
  }

  const modalMarkup =
    showGuide && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-[#040B16]/75 backdrop-blur-xs p-2 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-title"
          >
            <div
              className="fixed inset-0"
              onClick={() => setShowGuide(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 w-full max-w-md rounded-2xl bg-[#0E2242] shadow-2xl border border-[#254578] flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-3rem)] overflow-hidden">
              <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3 border-b border-[#1E3A63] flex items-start justify-between gap-3 shrink-0 bg-[#0B1B36]">
                <div className="min-w-0">
                  <h3
                    id="pwa-install-title"
                    className="font-display text-base sm:text-lg font-semibold text-white leading-snug"
                  >
                    {labels.modalTitle}
                  </h3>
                  <p className="mt-1 text-xs sm:text-sm text-slate-300 leading-snug">
                    {labels.modalDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="min-h-[40px] min-w-[40px] -mr-1 -mt-1 flex items-center justify-center rounded-lg text-slate-400 hover:bg-[#132B52] hover:text-white shrink-0"
                  aria-label={labels.closeGuide}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-4 text-sm text-slate-200">
                <div className="rounded-xl bg-[#132B52] border border-[#254578] p-4">
                  <p className="font-semibold text-[#E7C675] text-xs sm:text-sm">
                    {labels.appleTitle}
                  </p>
                  <ol className="mt-2 space-y-1.5 list-decimal list-inside text-xs sm:text-sm text-slate-300">
                    <li>
                      {labels.appleStep1Start}{' '}
                      <span className="inline-flex items-center gap-1 font-medium text-white">
                        <Share className="w-3.5 h-3.5 text-[#E7C675]" /> {labels.appleShareLabel}
                      </span>{' '}
                      {labels.appleStep1End}
                    </li>
                    <li>
                      {labels.appleStep2Start}{' '}
                      <strong className="text-white">
                        {labels.appleStep2Strong}
                      </strong>{' '}
                      {labels.appleStep2End}
                    </li>
                    <li>
                      {labels.appleStep3Start}{' '}
                      <strong className="text-white">
                        {labels.appleStep3Strong}
                      </strong>{' '}
                      {labels.appleStep3End}
                    </li>
                  </ol>
                </div>

                <div className="rounded-xl bg-[#132B52] border border-[#254578] p-4">
                  <p className="font-semibold text-[#E7C675] text-xs sm:text-sm">
                    {labels.androidTitle}
                  </p>
                  <ol className="mt-2 space-y-1.5 list-decimal list-inside text-xs sm:text-sm text-slate-300">
                    <li>
                      {labels.androidStep1Start} {labels.androidStep1End}
                    </li>
                    <li>
                      {labels.androidStep2Start}{' '}
                      <strong className="text-white">
                        {labels.androidStep2Strong1}
                      </strong>{' '}
                      {labels.androidStep2Mid}{' '}
                      <strong className="text-white">
                        {labels.androidStep2Strong2}
                      </strong>
                    </li>
                    <li>
                      {labels.androidStep3Start}{' '}
                      <strong className="text-white">
                        {labels.androidStep3Strong}
                      </strong>
                      .
                    </li>
                  </ol>
                </div>
              </div>

              <div className="px-4 sm:px-6 pb-4 sm:pb-5 pt-3 border-t border-[#1E3A63] shrink-0 bg-[#0B1B36]">
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="w-full min-h-[44px] rounded-xl bg-[#D4A853] py-2.5 text-sm font-bold text-[#081428] hover:bg-[#E2BA6A] transition-colors"
                >
                  {labels.understood}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        aria-label={isIOS ? labels.installIphone : labels.installPhone}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#254578] bg-[#132B52] px-2 sm:px-3.5 py-1.5 sm:py-2 text-xs font-medium text-slate-100 hover:bg-[#193768] transition-colors whitespace-nowrap shrink-0 min-h-[36px] sm:min-h-[40px]"
      >
        <Smartphone className="w-4 h-4 text-[#E7C675] shrink-0" aria-hidden="true" />
        <span className="hidden min-[400px]:inline sm:hidden">{labels.installShort}</span>
        <span className="hidden sm:inline">
          {isIOS ? labels.installIphone : labels.installPhone}
        </span>
      </button>

      {modalMarkup}
    </>
  );
};

interface OfflineIndicatorProps {
  message?: string;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  message = appTranslations.id.pwa.offlineNotice,
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 sm:bottom-4 left-3 right-3 sm:left-4 sm:right-auto sm:max-w-sm z-50 flex items-center gap-2.5 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-medium text-white shadow-lg"
    >
      <span className="h-2 w-2 rounded-full bg-white shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
};
