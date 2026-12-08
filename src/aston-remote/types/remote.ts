export type BandwidthMode = 'hd' | 'balanced' | 'data-saver';

export type SessionRole = 'idle' | 'host' | 'viewer';

export type ConnectionPhase =
  | 'disconnected'
  | 'connecting-ws'
  | 'ready'
  | 'requesting'
  | 'handshaking'
  | 'connected';

export interface BandwidthPreset {
  id: BandwidthMode;
  label: string;
  shortDesc: string;
  maxBitrateBps: number;
  maxFramerate: number;
  scaleDownBy: number;
  estimatedUsage: string;
}

export const BANDWIDTH_PRESETS: Record<BandwidthMode, BandwidthPreset> = {
  hd: {
    id: 'hd',
    label: 'Kualitas Penuh (HD)',
    shortDesc: 'Resolusi asli · hingga 30 fps · latensi rendah',
    maxBitrateBps: 2_500_000,
    maxFramerate: 30,
    scaleDownBy: 1,
    estimatedUsage: '~18 MB/menit',
  },
  balanced: {
    id: 'balanced',
    label: 'Seimbang',
    shortDesc: 'Skala 75% · hingga 20 fps · hemat stabil',
    maxBitrateBps: 900_000,
    maxFramerate: 20,
    scaleDownBy: 1.35,
    estimatedUsage: '~6,5 MB/menit',
  },
  'data-saver': {
    id: 'data-saver',
    label: 'Mode Hemat Data',
    shortDesc: 'Skala 50% · 8 fps · kompresi bitrate rendah',
    maxBitrateBps: 240_000,
    maxFramerate: 8,
    scaleDownBy: 2,
    estimatedUsage: '~1,8 MB/menit',
  },
};

export interface WebRtcTelemetry {
  bitrateKbps: number;
  fps: number;
  width: number;
  height: number;
  rttMs: number | null;
  bytesReceivedOrSent: number;
  transportMode: 'p2p-datachannel' | 'encrypted-relay' | 'connecting';
}

export interface FileTransferItem {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  direction: 'outgoing' | 'incoming';
  receivedBytes: number;
  progress: number;
  status: 'encrypting' | 'transferring' | 'verifying' | 'completed' | 'error';
  sha256?: string;
  errorMessage?: string;
  downloadUrl?: string;
  timestamp: number;
}

export interface RemotePointerState {
  xRatio: number; // 0..1
  yRatio: number; // 0..1
  visible: boolean;
  lastAction?: string;
  updatedAt: number;
}

export interface RemoteInputLog {
  id: string;
  kind: 'pointer' | 'click' | 'keyboard' | 'scroll' | 'lock';
  detail: string;
  timestamp: number;
}

export interface RemoteInputEvent {
  type:
    | 'move'
    | 'mousedown'
    | 'mouseup'
    | 'click'
    | 'dblclick'
    | 'keydown'
    | 'keyup'
    | 'text'
    | 'scroll'
    | 'shortcut';
  xRatio?: number;
  yRatio?: number;
  button?: number;
  key?: string;
  code?: string;
  text?: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
  deltaY?: number;
  deltaX?: number;
  keys?: string[];
}

export interface IncomingConnectionPrompt {
  sessionId: string;
  viewerDeskId: string;
  viewerName: string;
  viewerOs: string;
  viewerPublicKeyJwk: JsonWebKey | null;
}

export interface EncryptedEnvelope {
  kind: 'control' | 'input' | 'file-meta' | 'file-chunk' | 'file-complete' | 'clipboard';
  ivB64: string;
  cipherB64: string;
}

export interface OfficeDeviceEntry {
  deskId: string;
  deviceName: string;
  osName: string;
  online: boolean;
  isHosting: boolean;
  autoAccept: boolean;
  lastSeen: number;
  isBookmarked?: boolean;
}

export interface SavedBookmarkDevice {
  deskId: string;
  label: string;
  addedAt: number;
}
