import { Platform, Vibration } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';

export type AlertTone = 'bill' | 'order' | 'ready';

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function encodeBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;

    out += BASE64_CHARS[b0 >> 2];
    out += BASE64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? BASE64_CHARS[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[b2 & 63] : '=';
  }
  return out;
}

interface ToneNote {
  freq: number;
  startSec: number;
  durSec: number;
}

const TONE_NOTES: Record<AlertTone, { notes: ToneNote[]; volume: number }> = {
  bill: {
    notes: [
      { freq: 880, startSec: 0, durSec: 0.18 },
      { freq: 1174.66, startSec: 0.14, durSec: 0.18 },
      { freq: 1567.98, startSec: 0.28, durSec: 0.34 },
    ],
    volume: 0.65,
  },
  order: {
    notes: [
      { freq: 987.77, startSec: 0, durSec: 0.16 },
      { freq: 1318.51, startSec: 0.15, durSec: 0.28 },
    ],
    volume: 0.58,
  },
  ready: {
    notes: [
      { freq: 659.25, startSec: 0, durSec: 0.16 },
      { freq: 880, startSec: 0.14, durSec: 0.24 },
    ],
    volume: 0.52,
  },
};

function buildChimeWavBytes(tone: AlertTone): Uint8Array {
  const { notes, volume } = TONE_NOTES[tone];
  const sampleRate = 16000;
  const totalDurSec = notes.reduce((max, n) => Math.max(max, n.startSec + n.durSec), 0.25) + 0.05;
  const numSamples = Math.floor(sampleRate * totalDurSec);
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    for (const note of notes) {
      if (t >= note.startSec && t < note.startSec + note.durSec) {
        const localT = t - note.startSec;
        const attack = Math.min(1, localT / 0.015);
        const decay = Math.exp(-5.5 * (localT / note.durSec));
        sample += Math.sin(2 * Math.PI * note.freq * localT) * attack * decay * volume;
      }
    }
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return new Uint8Array(buffer);
}

let audioModeConfigured = false;
const cachedPlayers: Partial<Record<AlertTone, AudioPlayer>> = {};
const lastPlayedAt: Partial<Record<AlertTone, number>> = {};

export async function playAlertSound(tone: AlertTone, vibratePattern?: number[]) {
  const now = Date.now();
  if (lastPlayedAt[tone] && now - (lastPlayedAt[tone] as number) < 1200) {
    return;
  }
  lastPlayedAt[tone] = now;

  try {
    if (vibratePattern) {
      Vibration.vibrate(vibratePattern);
    }
  } catch {
    // ignore vibration issues
  }

  try {
    const Haptics = require('expo-haptics');
    if (Haptics?.notificationAsync) {
      Haptics.notificationAsync(
        tone === 'bill'
          ? Haptics.NotificationFeedbackType?.Warning
          : Haptics.NotificationFeedbackType?.Success
      ).catch(() => {});
    }
  } catch {
    // ignore if unavailable
  }

  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof (window as any).Audio !== 'undefined') {
    try {
      const dataUri = `data:audio/wav;base64,${encodeBase64(buildChimeWavBytes(tone))}`;
      const el = new (window as any).Audio(dataUri);
      el.play().catch(() => {});
      return;
    } catch {
      // fall through
    }
  }

  try {
    if (!audioModeConfigured) {
      await setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: false,
        interruptionMode: 'duckOthers',
      });
      audioModeConfigured = true;
    }

    let player = cachedPlayers[tone];
    if (!player) {
      const wavFile = new File(Paths.cache, `atithiflow-${tone}.wav`);
      if (!wavFile.exists) {
        await wavFile.write(buildChimeWavBytes(tone));
      }
      player = createAudioPlayer(wavFile.uri);
      cachedPlayers[tone] = player;
    } else {
      await player.seekTo(0).catch(() => {});
    }
    player.play();
  } catch {
    // Silent fallback if audio subsystem is unavailable
  }
}
