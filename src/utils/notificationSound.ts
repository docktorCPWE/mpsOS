import { NotificationSoundId } from '../types';

export interface SoundPresetOption {
  id: NotificationSoundId;
  label: string;
  description: string;
}

export const NOTIFICATION_SOUND_OPTIONS: SoundPresetOption[] = [
  { id: 'chime', label: 'Soft Chime', description: 'Warm two-note studio chime (default)' },
  { id: 'pop', label: 'Bubble Pop', description: 'Quick, crisp chat message blip' },
  { id: 'ding', label: 'Crystal Bell', description: 'Clear single resonant bell ping' },
  { id: 'triple', label: 'Ascending Triad', description: 'Upbeat three-note chord for tags & tasks' },
  { id: 'marimba', label: 'Warm Marimba', description: 'Gentle wooden double-tap tone' },
  { id: 'pulse', label: 'Digital Sonar', description: 'Modern dual-tone workspace ping' },
  { id: 'urgent', label: 'Attention Alert', description: 'Distinct double-ring for urgent items' },
  { id: 'none', label: 'Silent', description: 'No sound (visual & push alerts only)' },
];

let sharedAudioCtx: AudioContext | null = null;
let audioUnlocked = false;
let lastPlayedAtMs = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

/**
 * Unlocks the browser's Web AudioContext on the first user gesture so subsequent
 * real-time incoming notifications play reliably without autoplay restrictions.
 */
export function initNotificationAudioUnlock(): () => void {
  if (typeof window === 'undefined') return () => {};

  const unlock = () => {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    audioUnlocked = true;
  };

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });

  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    window.removeEventListener('touchstart', unlock);
  };
}

export function isNotificationAudioUnlocked(): boolean {
  return audioUnlocked || (sharedAudioCtx?.state === 'running');
}

function scheduleTone(
  ctx: AudioContext,
  masterGain: GainNode,
  options: {
    type: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    startOffsetSec: number;
    durationSec: number;
    peakGain: number;
    attackSec?: number;
  }
) {
  const now = ctx.currentTime + options.startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = options.type;
  osc.frequency.setValueAtTime(options.freqStart, now);
  if (options.freqEnd && options.freqEnd !== options.freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, options.freqEnd), now + options.durationSec);
  }

  const attack = Math.min(options.attackSec ?? 0.012, options.durationSec * 0.4);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(Math.max(0.001, options.peakGain), now + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + options.durationSec);

  osc.connect(gain);
  gain.connect(masterGain);

  osc.start(now);
  osc.stop(now + options.durationSec + 0.02);
}

/**
 * Plays a synthesized notification sound using Web Audio API.
 * `volume` is expected between 0 and 1 (defaults to 0.7).
 */
export async function playNotificationSound(
  soundId: NotificationSoundId,
  volume: number = 0.7,
  options?: { bypassThrottle?: boolean }
): Promise<boolean> {
  if (!soundId || soundId === 'none') return false;
  const clampedVol = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.7));
  if (clampedVol <= 0.001) return false;

  const nowMs = Date.now();
  if (!options?.bypassThrottle && nowMs - lastPlayedAtMs < 350) {
    return false;
  }
  lastPlayedAtMs = nowMs;

  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') {
      return false;
    }

    const masterGain = ctx.createGain();
    // Scale comfortable maximum loudness so 100% is clear without ever clipping
    masterGain.gain.setValueAtTime(clampedVol * 0.42, ctx.currentTime);
    masterGain.connect(ctx.destination);

    switch (soundId) {
      case 'chime': {
        // Warm C5 -> E5 harmonic studio chime
        scheduleTone(ctx, masterGain, { type: 'sine', freqStart: 523.25, startOffsetSec: 0, durationSec: 0.24, peakGain: 0.85 });
        scheduleTone(ctx, masterGain, { type: 'triangle', freqStart: 1046.5, startOffsetSec: 0, durationSec: 0.14, peakGain: 0.22 });
        scheduleTone(ctx, masterGain, { type: 'sine', freqStart: 659.25, startOffsetSec: 0.11, durationSec: 0.34, peakGain: 0.9 });
        scheduleTone(ctx, masterGain, { type: 'triangle', freqStart: 1318.5, startOffsetSec: 0.11, durationSec: 0.18, peakGain: 0.18 });
        break;
      }
      case 'pop': {
        // Crisp modern chat bubble pop
        scheduleTone(ctx, masterGain, { type: 'sine', freqStart: 390, freqEnd: 820, startOffsetSec: 0, durationSec: 0.095, peakGain: 0.95, attackSec: 0.006 });
        scheduleTone(ctx, masterGain, { type: 'sine', freqStart: 980, freqEnd: 1180, startOffsetSec: 0.07, durationSec: 0.08, peakGain: 0.45, attackSec: 0.005 });
        break;
      }
      case 'ding': {
        // Clean crystal bell ping (A5 + soft overtone)
        scheduleTone(ctx, masterGain, { type: 'sine', freqStart: 880, startOffsetSec: 0, durationSec: 0.45, peakGain: 0.9, attackSec: 0.006 });
        scheduleTone(ctx, masterGain, { type: 'sine', freqStart: 1760, startOffsetSec: 0, durationSec: 0.26, peakGain: 0.28, attackSec: 0.005 });
        break;
      }
      case 'triple': {
        // Ascending major triad C5 -> E5 -> G5
        scheduleTone(ctx, masterGain, { type: 'sine', freqStart: 523.25, startOffsetSec: 0, durationSec: 0.16, peakGain: 0.8 });
        scheduleTone(ctx, masterGain, { type: 'sine', freqStart: 659.25, startOffsetSec: 0.09, durationSec: 0.18, peakGain: 0.85 });
        scheduleTone(ctx, masterGain, { type: 'sine', freqStart: 783.99, startOffsetSec: 0.18, durationSec: 0.32, peakGain: 0.92 });
        break;
      }
      case 'marimba': {
        // Woody calm percussive double-tap
        scheduleTone(ctx, masterGain, { type: 'triangle', freqStart: 440, freqEnd: 432, startOffsetSec: 0, durationSec: 0.11, peakGain: 0.95, attackSec: 0.004 });
        scheduleTone(ctx, masterGain, { type: 'triangle', freqStart: 587.33, freqEnd: 580, startOffsetSec: 0.105, durationSec: 0.16, peakGain: 0.9, attackSec: 0.004 });
        break;
      }
      case 'pulse': {
        // Modern crisp sonar ping
        scheduleTone(ctx, masterGain, { type: 'sine', freqStart: 698.46, startOffsetSec: 0, durationSec: 0.13, peakGain: 0.85, attackSec: 0.008 });
        scheduleTone(ctx, masterGain, { type: 'sine', freqStart: 1046.5, startOffsetSec: 0.13, durationSec: 0.24, peakGain: 0.8, attackSec: 0.008 });
        break;
      }
      case 'urgent': {
        // Attention double-ring for urgent mentions / roadblocks
        scheduleTone(ctx, masterGain, { type: 'triangle', freqStart: 740, startOffsetSec: 0, durationSec: 0.12, peakGain: 0.9, attackSec: 0.006 });
        scheduleTone(ctx, masterGain, { type: 'triangle', freqStart: 987.77, startOffsetSec: 0.10, durationSec: 0.14, peakGain: 0.9, attackSec: 0.006 });
        scheduleTone(ctx, masterGain, { type: 'triangle', freqStart: 740, startOffsetSec: 0.28, durationSec: 0.12, peakGain: 0.85, attackSec: 0.006 });
        scheduleTone(ctx, masterGain, { type: 'triangle', freqStart: 987.77, startOffsetSec: 0.38, durationSec: 0.22, peakGain: 0.95, attackSec: 0.006 });
        break;
      }
      default:
        return false;
    }

    return true;
  } catch {
    return false;
  }
}
