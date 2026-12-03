import { normalizeTargetLanguageCode } from '../data/liveTranslateLanguages';

export const LIVE_INPUT_SAMPLE_RATE = 16000;
export const LIVE_OUTPUT_SAMPLE_RATE = 24000;
export const LIVE_CAPTURE_BUFFER_SIZE = 2048; // 128ms frames at 16kHz for lower oral latency

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined' && typeof globalThis.btoa !== 'function') {
    return Buffer.from(bytes).toString('base64');
  }
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined' && typeof globalThis.atob !== 'function') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Downsample Float32 PCM audio from sourceSampleRate to targetSampleRate using linear interpolation.
 */
export function resampleFloat32Pcm(
  input: Float32Array,
  sourceSampleRate: number,
  targetSampleRate: number
): Float32Array {
  if (
    !sourceSampleRate ||
    !targetSampleRate ||
    sourceSampleRate === targetSampleRate ||
    input.length === 0
  ) {
    return input;
  }

  const ratio = sourceSampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const lower = Math.floor(srcIndex);
    const upper = Math.min(lower + 1, input.length - 1);
    const weight = srcIndex - lower;
    output[i] = input[lower] * (1 - weight) + input[upper] * weight;
  }

  return output;
}

/**
 * Encodes Float32 [-1, 1] mono audio frames into base64 16-bit little-endian PCM.
 */
export function float32ToInt16PcmBase64(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);

  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(i * 2, int16, true);
  }

  return bytesToBase64(new Uint8Array(buffer));
}

/**
 * Decodes base64 16-bit little-endian PCM bytes into normalized Float32 [-1, 1] samples.
 */
export function int16PcmBase64ToFloat32(base64: string): Float32Array {
  if (!base64) return new Float32Array(0);
  const bytes = base64ToBytes(base64);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const float32 = new Float32Array(sampleCount);

  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 / 32768;
  }

  return float32;
}

export function computeRmsLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSquares += samples[i] * samples[i];
  }
  const rms = Math.sqrt(sumSquares / samples.length);
  return Math.min(1, rms * 3.2);
}

export function buildLiveTranslateWsUrl(params: {
  targetLanguageCode: string;
  echoTargetLanguage?: boolean;
  locationLike?: { protocol: string; host: string };
}): string {
  const loc =
    params.locationLike ??
    (typeof window !== 'undefined'
      ? { protocol: window.location.protocol, host: window.location.host }
      : { protocol: 'http:', host: 'localhost:3000' });

  const wsProtocol = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  const query = new URLSearchParams({
    targetLanguageCode: normalizeTargetLanguageCode(params.targetLanguageCode),
    echoTargetLanguage: params.echoTargetLanguage ? 'true' : 'false'
  });

  return `${wsProtocol}//${loc.host}/ws/live-translate?${query.toString()}`;
}

export interface MicCaptureController {
  stop: () => Promise<void>;
}

export async function startMicPcmCapture(options: {
  onAudioChunk: (base64Pcm16k: string, rmsLevel: number) => void;
  onLevel?: (level: number) => void;
}): Promise<MicCaptureController> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("La capture microphone n'est pas prise en charge par ce navigateur.");
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    }
  });

  const AudioCtxCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtxCtor) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error('Web Audio API indisponible dans ce navigateur.');
  }

  const inputAudioCtx = new AudioCtxCtor({ sampleRate: LIVE_INPUT_SAMPLE_RATE });
  if (inputAudioCtx.state === 'suspended') {
    await inputAudioCtx.resume();
  }

  const source = inputAudioCtx.createMediaStreamSource(stream);
  const processor = inputAudioCtx.createScriptProcessor(LIVE_CAPTURE_BUFFER_SIZE, 1, 1);
  const silentGain = inputAudioCtx.createGain();
  silentGain.gain.value = 0;

  let stopped = false;

  processor.onaudioprocess = (event) => {
    if (stopped) return;
    const rawChannel = event.inputBuffer.getChannelData(0);
    const resampled =
      inputAudioCtx.sampleRate !== LIVE_INPUT_SAMPLE_RATE
        ? resampleFloat32Pcm(rawChannel, inputAudioCtx.sampleRate, LIVE_INPUT_SAMPLE_RATE)
        : rawChannel;

    const level = computeRmsLevel(resampled);
    options.onLevel?.(level);
    const base64 = float32ToInt16PcmBase64(resampled);
    options.onAudioChunk(base64, level);
  };

  source.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(inputAudioCtx.destination);

  return {
    stop: async () => {
      if (stopped) return;
      stopped = true;
      processor.onaudioprocess = null;
      try {
        source.disconnect();
        processor.disconnect();
        silentGain.disconnect();
      } catch {
        // Ignore already disconnected nodes
      }
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop failure
        }
      });
      if (inputAudioCtx.state !== 'closed') {
        try {
          await inputAudioCtx.close();
        } catch {
          // Ignore close error
        }
      }
    }
  };
}

/**
 * Dedicated 24kHz Web Audio gapless PCM player for Gemini Live API audio output.
 */
export class LivePcmOutputPlayer {
  private audioCtx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private nextStartTime = 0;
  private readonly activeSources = new Set<AudioBufferSourceNode>();
  private onSpeakingStateChange?: (isSpeaking: boolean) => void;
  private muted = false;

  constructor(onSpeakingStateChange?: (isSpeaking: boolean) => void) {
    this.onSpeakingStateChange = onSpeakingStateChange;
  }

  private ensureContext(): { ctx: AudioContext; gain: GainNode } {
    if (this.audioCtx && this.audioCtx.state !== 'closed' && this.gainNode) {
      return { ctx: this.audioCtx, gain: this.gainNode };
    }
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) {
      throw new Error('Web Audio API indisponible pour la lecture audio.');
    }
    const ctx = new AudioCtxCtor({ sampleRate: LIVE_OUTPUT_SAMPLE_RATE });
    const gain = ctx.createGain();
    gain.gain.value = this.muted ? 0 : 1;
    gain.connect(ctx.destination);
    this.audioCtx = ctx;
    this.gainNode = gain;
    return { ctx, gain };
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.gainNode && this.audioCtx) {
      this.gainNode.gain.setValueAtTime(muted ? 0 : 1, this.audioCtx.currentTime);
    }
    if (muted) {
      this.clearQueue();
    }
  }

  public async warmUp(): Promise<void> {
    const { ctx } = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  }

  public enqueueBase64Pcm(base64: string): void {
    const samples = int16PcmBase64ToFloat32(base64);
    if (samples.length === 0) return;

    const { ctx, gain } = this.ensureContext();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const buffer = ctx.createBuffer(1, samples.length, LIVE_OUTPUT_SAMPLE_RATE);
    const channelData = new Float32Array(samples.length);
    channelData.set(samples);
    buffer.copyToChannel(channelData, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.012, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    if (this.activeSources.size === 1) {
      this.onSpeakingStateChange?.(true);
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.onSpeakingStateChange?.(false);
        if (this.audioCtx && this.nextStartTime < this.audioCtx.currentTime) {
          this.nextStartTime = this.audioCtx.currentTime;
        }
      }
    };

    source.start(startAt);
  }

  public async replayChunks(chunks: string[]): Promise<void> {
    if (!chunks.length) return;
    await this.warmUp();
    this.clearQueue();
    for (const chunk of chunks) {
      this.enqueueBase64Pcm(chunk);
    }
  }

  public clearQueue(): void {
    for (const source of this.activeSources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Ignore if already ended
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    this.onSpeakingStateChange?.(false);
  }

  public async dispose(): Promise<void> {
    this.clearQueue();
    if (this.gainNode) {
      try {
        this.gainNode.disconnect();
      } catch {
        // Ignore
      }
      this.gainNode = null;
    }
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      try {
        await this.audioCtx.close();
      } catch {
        // Ignore close error
      }
    }
    this.audioCtx = null;
  }
}
