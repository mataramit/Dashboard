import React, { createContext, useContext } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useRemoteDesk } from '../hooks/useRemoteDesk';
import { formatDeskId } from '../utils/format';

export type RemoteDeskContextValue = ReturnType<typeof useRemoteDesk>;

const RemoteDeskContext = createContext<RemoteDeskContextValue | null>(null);

interface RemoteDeskProviderProps {
  authToken?: string | null;
  isRemoteAuthorized?: boolean;
  isRemoteAdmin?: boolean;
  children: React.ReactNode;
}

export const RemoteDeskProvider: React.FC<RemoteDeskProviderProps> = ({
  authToken = null,
  isRemoteAuthorized = false,
  isRemoteAdmin = false,
  children,
}) => {
  const desk = useRemoteDesk({ authToken, isRemoteAuthorized, isRemoteAdmin });

  return (
    <RemoteDeskContext.Provider value={desk}>
      {children}

      {/* Global Incoming Remote Access Authorization Modal (Deep Navy Blue + Gold Luxury) */}
      {desk.incomingPrompt && (
        <div className="fixed inset-0 z-50 bg-[#040B17]/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#0E2242] border border-[#254578] rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl text-slate-100">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] shrink-0">
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white">Permintaan Akses Masuk</h3>
                <p className="text-xs text-slate-300 truncate">{desk.incomingPrompt.viewerName}</p>
              </div>
            </div>

            <div className="bg-[#071122] border border-[#1E3A63] rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs">
              <span className="text-slate-400">ID Pengendali</span>
              <span className="font-mono font-semibold text-[#E7C675] tabular-nums">
                {formatDeskId(desk.incomingPrompt.viewerDeskId)}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                data-skip-autoshare="true"
                onClick={() => desk.rejectIncomingSession(desk.incomingPrompt!)}
                className="px-4 min-h-[42px] rounded-xl text-xs font-medium border border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768] transition-colors cursor-pointer"
              >
                Tolak
              </button>
              <button
                type="button"
                data-skip-autoshare="true"
                onClick={() => void desk.acceptIncomingSession(desk.incomingPrompt!)}
                className="px-4 min-h-[42px] rounded-xl text-xs font-semibold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] transition-colors cursor-pointer"
              >
                Terima
              </button>
            </div>
          </div>
        </div>
      )}
    </RemoteDeskContext.Provider>
  );
};

export function useRemoteDeskContext(): RemoteDeskContextValue {
  const ctx = useContext(RemoteDeskContext);
  if (!ctx) {
    throw new Error('useRemoteDeskContext must be used inside RemoteDeskProvider');
  }
  return ctx;
}
