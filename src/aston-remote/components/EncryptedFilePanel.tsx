import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Lock,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { FileTransferItem } from '../types/remote';
import { formatBytes } from '../utils/format';

interface EncryptedFilePanelProps {
  isConnected: boolean;
  safetyFingerprint: string;
  remotePeerName: string;
  transfers: FileTransferItem[];
  onSendFiles: (files: FileList | File[]) => void;
  compact?: boolean;
}

export const EncryptedFilePanel: React.FC<EncryptedFilePanelProps> = ({
  isConnected,
  safetyFingerprint,
  remotePeerName,
  transfers,
  onSendFiles,
  compact = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (!isConnected) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onSendFiles(e.dataTransfer.files);
    }
  };

  return (
    <div className={compact ? 'flex flex-col h-full gap-3' : 'max-w-4xl mx-auto w-full space-y-4'}>
      {/* Status Bar */}
      <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <ShieldCheck
            className={`w-4 h-4 shrink-0 ${isConnected ? 'text-emerald-400' : 'text-slate-400'}`}
          />
          <span className="text-sm font-semibold text-white truncate">
            {isConnected
              ? `AES-256-GCM · ${remotePeerName || 'Terhubung'}`
              : 'Transfer File Terenkripsi'}
          </span>
        </div>
        {isConnected && safetyFingerprint && (
          <span className="font-mono text-xs font-semibold text-[#E7C675] tabular-nums shrink-0">
            {safetyFingerprint}
          </span>
        )}
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (isConnected) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-2xl p-5 text-center transition-colors ${
          !isConnected
            ? 'border-[#1E3A63] bg-[#071122] opacity-80'
            : isDragging
              ? 'border-[#D4A853] bg-[#132B52]'
              : 'border-[#254578] bg-[#0E2242]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onSendFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <button
          type="button"
          disabled={!isConnected}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-xl text-sm font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] disabled:bg-[#132B52] disabled:text-slate-500 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
        >
          {isConnected ? <Upload className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
          {isConnected ? 'Kirim File' : 'Hubungkan Sesi Dahulu'}
        </button>
      </div>

      {/* Transfer List */}
      <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl overflow-hidden flex-1 flex flex-col">
        <div className="px-4 py-3 border-b border-[#1E3A63] flex items-center justify-between">
          <span className="text-xs font-semibold text-white">Daftar File</span>
          <span className="text-xs text-slate-400 tabular-nums">{transfers.length}</span>
        </div>

        {transfers.length === 0 ? (
          <div className="py-10 px-4 text-center">
            <FileText className="w-7 h-7 text-slate-500 mx-auto mb-2" />
            <p className="text-xs text-slate-400">Belum ada file.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#1E3A63] overflow-y-auto max-h-[380px]">
            {transfers.map((item) => (
              <div key={item.id} className="px-4 py-3 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{item.name}</div>
                    <div className="flex items-center gap-2 text-xs text-slate-400 tabular-nums">
                      <span>{item.direction === 'outgoing' ? 'Keluar' : 'Masuk'}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatBytes(item.receivedBytes)} / {formatBytes(item.size)}
                      </span>
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center gap-2">
                    {item.status === 'completed' &&
                      item.direction === 'incoming' &&
                      item.downloadUrl && (
                        <a
                          href={item.downloadUrl}
                          download={item.name}
                          className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Unduh
                        </a>
                      )}
                    {item.status === 'completed' && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-label="Terverifikasi" />
                    )}
                    {item.status === 'error' && (
                      <AlertCircle className="w-4 h-4 text-red-400" aria-label="Gagal" />
                    )}
                    {(item.status === 'encrypting' ||
                      item.status === 'transferring' ||
                      item.status === 'verifying') && (
                      <span className="text-xs font-mono font-medium text-[#E7C675] tabular-nums">
                        {item.progress}%
                      </span>
                    )}
                  </div>
                </div>

                {(item.status === 'encrypting' ||
                  item.status === 'transferring' ||
                  item.status === 'verifying') && (
                  <div className="w-full h-1.5 bg-[#071122] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#D4A853] transition-all duration-150"
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
