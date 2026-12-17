let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioContextCtor) {
      return null;
    }

    if (!audioCtx) {
      audioCtx = new AudioContextCtor();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(
  frequency: number,
  durationSec: number,
  type: OscillatorType,
  volume: number,
  delaySec = 0,
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    const startTime = ctx.currentTime + delaySec;
    const endTime = startTime + durationSec;

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startTime);

    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.exponentialRampToValueAtTime(volume, startTime + 0.015);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, endTime);

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.start(startTime);
    oscillator.stop(endTime + 0.02);
  } catch {
    // Trình duyệt có thể chặn autoplay trước khi người dùng tương tác
  }
}

export function playCorrectSound(combo = 1): void {
  const step = Math.min(Math.max(combo - 1, 0), 8);
  const baseFreq = 523.25 * Math.pow(1.04, step);
  playTone(baseFreq, 0.12, 'triangle', 0.12, 0);
  playTone(baseFreq * 1.25, 0.18, 'triangle', 0.11, 0.08);
}

export function playWrongSound(): void {
  playTone(220, 0.14, 'sawtooth', 0.06, 0);
  playTone(175, 0.22, 'sawtooth', 0.06, 0.1);
}

export function playCompleteSound(): void {
  playTone(523.25, 0.14, 'triangle', 0.11, 0);
  playTone(659.25, 0.14, 'triangle', 0.11, 0.1);
  playTone(783.99, 0.16, 'triangle', 0.11, 0.2);
  playTone(1046.5, 0.3, 'triangle', 0.12, 0.3);
}