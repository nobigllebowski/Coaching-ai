/**
 * Pure Web Audio PCM16 utilities designed for iOS Safari / PWA compatibility.
 *
 * - Input: Resamples arbitrary hardware sample rate (e.g. 48 kHz / 44.1 kHz on iPhone)
 *   down to 16 kHz mono 16-bit signed linear PCM little-endian.
 * - Output: Plays raw 24 kHz mono 16-bit PCM chunks gaplessly using nextStartTime
 *   scheduling and AudioBufferSourceNode tracking for instant interruption.
 */

export const TARGET_INPUT_RATE = 16000;
export const TARGET_OUTPUT_RATE = 24000;

export function float32ToPcm16(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    output[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return output;
}

export function downsampleFloat32(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate: number,
): Float32Array {
  if (targetSampleRate >= inputSampleRate) {
    return input;
  }
  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.floor(input.length / ratio);
  const result = new Float32Array(outputLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < outputLength) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < input.length; i++) {
      accum += input[i];
      count += 1;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }

  return result;
}

export function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSq += samples[i] * samples[i];
  }
  return Math.sqrt(sumSq / samples.length);
}

export function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToFloat32Pcm24k(base64: string): {
  samples: Float32Array<ArrayBuffer>;
  rms: number;
} {
  const binary = atob(base64);
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  const sampleCount = Math.floor(byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const samples = new Float32Array(new ArrayBuffer(sampleCount * 4));
  let sumSq = 0;

  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    const val = int16 / 0x8000;
    samples[i] = val;
    sumSq += val * val;
  }

  const rms = sampleCount > 0 ? Math.sqrt(sumSq / sampleCount) : 0;
  return { samples, rms };
}

/**
 * Self-contained AudioWorkletProcessor source string loaded via Blob URL.
 * Buffers ~80 ms chunks of mono Float32 samples off the main thread.
 */
export const MIC_WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = [];
    this._length = 0;
    this._targetChunk = Math.max(1024, Math.floor(sampleRate * 0.08));
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }
    const channel = input[0];
    const copy = new Float32Array(channel.length);
    copy.set(channel);
    this._buffer.push(copy);
    this._length += copy.length;

    if (this._length >= this._targetChunk) {
      const merged = new Float32Array(this._length);
      let offset = 0;
      for (let i = 0; i < this._buffer.length; i++) {
        merged.set(this._buffer[i], offset);
        offset += this._buffer[i].length;
      }
      this._buffer = [];
      this._length = 0;
      this.port.postMessage({ samples: merged, sampleRate }, [merged.buffer]);
    }
    return true;
  }
}
registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
`;

export function createAudioContextCompatible(): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  // Do NOT force sampleRate here: iOS Safari/PWA performs more reliably with native hardware rate
  // while we explicitly resample input to 16 kHz and tag output buffers as 24 kHz.
  return new AudioCtx({ latencyHint: 'interactive' });
}

/**
 * Gapless 24 kHz raw PCM playback scheduler with instant interruption support.
 */
export class PcmStreamPlayer {
  private ctx: AudioContext;
  private gainNode: GainNode;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private speakingCallback: (playing: boolean) => void;
  private levelCallback: (level: number) => void;
  private isPlayingState = false;

  constructor(
    ctx: AudioContext,
    onSpeakingChange: (playing: boolean) => void,
    onLevelChange: (level: number) => void,
  ) {
    this.ctx = ctx;
    this.gainNode = ctx.createGain();
    this.gainNode.gain.value = 1;
    this.gainNode.connect(ctx.destination);
    this.speakingCallback = onSpeakingChange;
    this.levelCallback = onLevelChange;
  }

  public get isPlaying(): boolean {
    return this.isPlayingState;
  }

  public async ensureRunning(): Promise<void> {
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Ignore resume failure if outside user gesture
      }
    }
  }

  public enqueueBase64(base64Pcm24k: string): void {
    const { samples, rms } = base64ToFloat32Pcm24k(base64Pcm24k);
    if (samples.length === 0) return;

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const buffer = this.ctx.createBuffer(1, samples.length, TARGET_OUTPUT_RATE);
    buffer.copyToChannel(samples, 0);

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gainNode);

    const now = this.ctx.currentTime;
    const minJitterLead = 0.04;
    if (this.nextStartTime < now + minJitterLead) {
      this.nextStartTime = now + minJitterLead;
    }

    const startTime = this.nextStartTime;
    this.nextStartTime += buffer.duration;

    this.activeSources.add(source);
    if (!this.isPlayingState) {
      this.isPlayingState = true;
      this.speakingCallback(true);
    }

    // Normalized visual energy (0..1)
    const normalized = Math.min(1, rms * 4.2);
    this.levelCallback(normalized);

    source.onended = () => {
      this.activeSources.delete(source);
      source.disconnect();
      if (this.activeSources.size === 0) {
        this.isPlayingState = false;
        this.speakingCallback(false);
        this.levelCallback(0);
      }
    };

    try {
      source.start(startTime);
    } catch {
      this.activeSources.delete(source);
      source.disconnect();
    }
  }

  public stopAll(): void {
    for (const source of this.activeSources) {
      source.onended = null;
      try {
        source.stop(0);
      } catch {
        // Source may not have started or already stopped
      }
      source.disconnect();
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    if (this.isPlayingState) {
      this.isPlayingState = false;
      this.speakingCallback(false);
    }
    this.levelCallback(0);
  }

  public dispose(): void {
    this.stopAll();
    this.gainNode.disconnect();
  }
}
