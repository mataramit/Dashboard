// Shared audio player utility designed for reliable playback on Desktop, Android Chrome, and Apple iOS Safari

let sharedAudio: HTMLAudioElement | null = null;
let activeUrl: string | null = null;

// Tiny silent WAV (44 bytes + 2 bytes of silence) used to unlock iOS Safari audio inside a user gesture
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function getAudioElement(): HTMLAudioElement {
  if (!sharedAudio) {
    sharedAudio = new Audio();
    sharedAudio.setAttribute('playsinline', 'true');
  }
  return sharedAudio;
}

export function unlockAudioPlayback(): void {
  try {
    const audio = getAudioElement();
    if (audio.paused && !audio.src) {
      audio.src = SILENT_WAV_DATA_URI;
      audio.volume = 0.01;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            audio.pause();
            audio.currentTime = 0;
            audio.volume = 1;
          })
          .catch(() => {
            audio.volume = 1;
          });
      }
    }
  } catch {
    // Ignore unlock errors on restricted environments
  }
}

export function stopAudioPlayback(): void {
  if (sharedAudio) {
    sharedAudio.pause();
    sharedAudio.currentTime = 0;
  }
  if (activeUrl) {
    URL.revokeObjectURL(activeUrl);
    activeUrl = null;
  }
}

export async function playBase64Wav(
  base64Data: string,
  mimeType = 'audio/wav',
  callbacks?: {
    onStart?: () => void;
    onEnded?: () => void;
    onError?: (msg: string) => void;
  }
): Promise<void> {
  stopAudioPlayback();

  const byteCharacters = atob(base64Data);
  const byteNumbers = new Uint8Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const blob = new Blob([byteNumbers], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  activeUrl = blobUrl;

  const audio = getAudioElement();
  audio.volume = 1;
  audio.src = blobUrl;

  audio.onended = () => {
    if (activeUrl === blobUrl) {
      URL.revokeObjectURL(blobUrl);
      activeUrl = null;
    }
    callbacks?.onEnded?.();
  };

  audio.onerror = () => {
    if (activeUrl === blobUrl) {
      URL.revokeObjectURL(blobUrl);
      activeUrl = null;
    }
    callbacks?.onError?.('Gagal memutar audio terjemahan.');
  };

  try {
    callbacks?.onStart?.();
    await audio.play();
  } catch {
    callbacks?.onEnded?.();
    callbacks?.onError?.(
      'Browser menahan pemutaran otomatis. Ketuk tombol "Putar Suara Pria" untuk mendengarkan.'
    );
  }
}
