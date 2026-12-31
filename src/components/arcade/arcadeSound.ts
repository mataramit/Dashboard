let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      audioCtx = new AudioCtor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function beep(freq: number, durationSec: number, type: OscillatorType = 'sine', gain = 0.08) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationSec);
  } catch {
    // Ignore audio errors on locked browsers
  }
}

export function playArcadeSound(
  kind: 'click' | 'success' | 'error' | 'turn' | 'win',
  muted: boolean
): void {
  if (muted) return;
  switch (kind) {
    case 'click':
      beep(520, 0.06, 'triangle', 0.05);
      break;
    case 'turn':
      beep(660, 0.09, 'sine', 0.07);
      break;
    case 'success':
      beep(587, 0.09, 'triangle', 0.08);
      setTimeout(() => beep(880, 0.14, 'triangle', 0.08), 80);
      break;
    case 'error':
      beep(240, 0.12, 'sawtooth', 0.05);
      break;
    case 'win':
      beep(523, 0.1, 'triangle', 0.09);
      setTimeout(() => beep(659, 0.1, 'triangle', 0.09), 95);
      setTimeout(() => beep(784, 0.22, 'triangle', 0.1), 190);
      break;
  }
}
