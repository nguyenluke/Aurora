import { ArrayBufferTarget as Mp4ArrayBufferTarget, Muxer as Mp4Muxer } from 'mp4-muxer';
import { ArrayBufferTarget as WebmArrayBufferTarget, Muxer as WebmMuxer } from 'webm-muxer';
import type { ExportOptions, ExportProgress, Project } from '../types/project';
import { AuroraCompositor } from './compositor';

export interface EncoderCapability {
  mp4Supported: boolean;
  mp4Codec: string | null;
  webmSupported: boolean;
  webmCodec: string | null;
  hardwareHint: string;
}

const H264_CANDIDATES = [
  'avc1.640034', // High Profile Level 5.2 (4K60)
  'avc1.640033', // High Profile Level 5.1 (4K30)
  'avc1.64002a', // High Profile Level 4.2 (1080p60)
  'avc1.640028', // High Profile Level 4.0 (1080p30)
  'avc1.4d0033', // Main Level 5.1
  'avc1.4d002a', // Main Level 4.2
  'avc1.4d0028', // Main Level 4.0
  'avc1.42001f', // Baseline Level 3.1
];

const WEBM_CANDIDATES = [
  { webCodecs: 'vp09.00.51.08', muxer: 'V_VP9' as const },
  { webCodecs: 'vp09.00.41.08', muxer: 'V_VP9' as const },
  { webCodecs: 'vp09.00.10.08', muxer: 'V_VP9' as const },
  { webCodecs: 'vp8', muxer: 'V_VP8' as const },
];

export function makeEven(n: number): number {
  const rounded = Math.max(2, Math.round(n));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

export async function probeEncoderCapabilities(
  width: number,
  height: number,
  fps: number,
  bitrateBps: number
): Promise<EncoderCapability> {
  const evenW = makeEven(width);
  const evenH = makeEven(height);
  const hasWebCodecs =
    typeof window !== 'undefined' &&
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined';

  if (!hasWebCodecs) {
    return {
      mp4Supported: false,
      mp4Codec: null,
      webmSupported: false,
      webmCodec: null,
      hardwareHint: 'WebCodecs unavailable — use Chrome, Edge, or Safari for fast MP4 export.',
    };
  }

  let mp4Codec: string | null = null;
  let usedHardware = false;

  for (const codec of H264_CANDIDATES) {
    for (const hw of ['prefer-hardware', 'no-preference'] as const) {
      try {
        const res = await VideoEncoder.isConfigSupported({
          codec,
          width: evenW,
          height: evenH,
          bitrate: bitrateBps,
          framerate: fps,
          hardwareAcceleration: hw,
          avc: { format: 'avc' },
        });
        if (res.supported) {
          mp4Codec = codec;
          usedHardware = hw === 'prefer-hardware';
          break;
        }
      } catch {
        // Try next candidate
      }
    }
    if (mp4Codec) break;
  }

  let webmCodec: string | null = null;
  for (const cand of WEBM_CANDIDATES) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec: cand.webCodecs,
        width: evenW,
        height: evenH,
        bitrate: bitrateBps,
        framerate: fps,
      });
      if (res.supported) {
        webmCodec = cand.webCodecs;
        break;
      }
    } catch {
      // Try next candidate
    }
  }

  return {
    mp4Supported: mp4Codec !== null,
    mp4Codec,
    webmSupported: webmCodec !== null,
    webmCodec,
    hardwareHint: mp4Codec
      ? usedHardware
        ? `Hardware H.264 Ready (${mp4Codec})`
        : `H.264 WebCodecs Ready (${mp4Codec})`
      : webmCodec
      ? `VP9/VP8 WebCodecs Ready (MP4 unavailable in this browser)`
      : 'MediaRecorder fallback (slower real-time capture)',
  };
}

function safeFileBase(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-|-$/g, '') || 'aurora-loop'
  );
}

export function buildExportFilename(project: Project, options: ExportOptions): string {
  const tag =
    options.height >= 2160
      ? '4k'
      : options.height >= 1440
      ? '1440p'
      : options.height >= 1080
      ? '1080p'
      : `${options.width}x${options.height}`;
  const loopTag =
    options.format === 'png' || options.format === 'jpg'
      ? 'still'
      : `${options.duration}s-${options.fps}fps`;
  return `${safeFileBase(project.name)}-${tag}-${loopTag}.${options.format}`;
}

async function yieldToUi(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

export async function exportMedia(
  project: Project,
  options: ExportOptions,
  currentT: number,
  onProgress: (p: ExportProgress) => void,
  signal: AbortSignal
): Promise<{ blob: Blob; filename: string; encoderLabel: string }> {
  const width = makeEven(options.width);
  const height = makeEven(options.height);
  const filename = buildExportFilename(project, { ...options, width, height });

  const compositor = new AuroraCompositor();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  try {
    onProgress({
      phase: 'preparing',
      currentFrame: 0,
      totalFrames: 1,
      percent: 0,
      etaSeconds: null,
      message: 'Preparing GPU shaders and image assets…',
    });

    await compositor.preloadImages(project);

    // Still image export (PNG / JPG)
    if (options.format === 'png' || options.format === 'jpg') {
      compositor.renderFrame(canvas, project, currentT, {
        includeLyricOverlay: options.includeLyricOverlay,
        shaderScale: 1,
      });
      const mime = options.format === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode image frame'))),
          mime,
          options.format === 'jpg' ? options.jpgQuality : undefined
        );
      });
      onProgress({
        phase: 'done',
        currentFrame: 1,
        totalFrames: 1,
        percent: 100,
        etaSeconds: 0,
        message: 'Image exported successfully.',
      });
      return { blob, filename, encoderLabel: options.format.toUpperCase() };
    }

    // Video Loop Export (Deterministic frame-by-frame WebCodecs)
    const fps = options.fps;
    const duration = Math.max(1, options.duration);
    const totalFrames = Math.round(duration * fps);
    const bitrateBps = Math.round(options.bitrateMbps * 1_000_000);
    const caps = await probeEncoderCapabilities(width, height, fps, bitrateBps);

    if (options.format === 'mp4' && caps.mp4Supported && caps.mp4Codec) {
      const blob = await encodeWithWebCodecsMp4(
        compositor,
        canvas,
        project,
        options,
        width,
        height,
        totalFrames,
        bitrateBps,
        caps.mp4Codec,
        onProgress,
        signal
      );
      return { blob, filename, encoderLabel: `WebCodecs H.264 (${caps.mp4Codec})` };
    }

    if (options.format === 'webm' && caps.webmSupported && caps.webmCodec) {
      const muxCodec = caps.webmCodec.startsWith('vp09') ? 'V_VP9' : 'V_VP8';
      const blob = await encodeWithWebCodecsWebm(
        compositor,
        canvas,
        project,
        options,
        width,
        height,
        totalFrames,
        bitrateBps,
        caps.webmCodec,
        muxCodec,
        onProgress,
        signal
      );
      return { blob, filename, encoderLabel: `WebCodecs ${muxCodec}` };
    }

    // Fallback to MediaRecorder WebM if requested MP4/WebM codec unavailable
    const blob = await encodeWithMediaRecorder(
      compositor,
      canvas,
      project,
      options,
      totalFrames,
      bitrateBps,
      onProgress,
      signal
    );
    const fallbackName = filename.replace(/\.mp4$/, '.webm');
    return { blob, filename: fallbackName, encoderLabel: 'MediaRecorder WebM fallback' };
  } finally {
    compositor.dispose();
  }
}

async function encodeWithWebCodecsMp4(
  compositor: AuroraCompositor,
  canvas: HTMLCanvasElement,
  project: Project,
  options: ExportOptions,
  width: number,
  height: number,
  totalFrames: number,
  bitrateBps: number,
  codec: string,
  onProgress: (p: ExportProgress) => void,
  signal: AbortSignal
): Promise<Blob> {
  const target = new Mp4ArrayBufferTarget();
  const muxer = new Mp4Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
    },
    fastStart: 'in-memory',
  });

  let encoderError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  encoder.configure({
    codec,
    width,
    height,
    bitrate: bitrateBps,
    framerate: options.fps,
    latencyMode: 'quality',
    avc: { format: 'avc' },
  });

  const frameDurationUs = Math.round(1_000_000 / options.fps);
  const keyFrameEvery = options.fps * 2;
  const startMs = performance.now();

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) {
        throw new DOMException('Export cancelled', 'AbortError');
      }
      if (encoderError) throw encoderError;

      // Exact periodic clock [0, 1) so frame N-1 flows seamlessly into frame 0
      const t = i / totalFrames;
      compositor.renderFrame(canvas, project, t, {
        includeLyricOverlay: options.includeLyricOverlay,
        shaderScale: 1,
      });

      const videoFrame = new VideoFrame(canvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });

      encoder.encode(videoFrame, { keyFrame: i % keyFrameEvery === 0 });
      videoFrame.close();

      // Backpressure so memory stays flat on 4K renders
      while (encoder.encodeQueueSize > 6) {
        if (signal.aborted) throw new DOMException('Export cancelled', 'AbortError');
        if (encoderError) throw encoderError;
        await yieldToUi();
      }

      if (i % 2 === 0 || i === totalFrames - 1) {
        const elapsed = (performance.now() - startMs) / 1000;
        const done = i + 1;
        const eta = done > 3 ? ((elapsed / done) * (totalFrames - done)) : null;
        onProgress({
          phase: 'rendering',
          currentFrame: done,
          totalFrames,
          percent: Math.round((done / totalFrames) * 95),
          etaSeconds: eta,
          message: `Rendering & encoding frame ${done} / ${totalFrames}`,
          encoderLabel: `H.264 (${codec})`,
        });
        await yieldToUi();
      }
    }

    onProgress({
      phase: 'finalizing',
      currentFrame: totalFrames,
      totalFrames,
      percent: 97,
      etaSeconds: 1,
      message: 'Finalizing MP4 container for ProPresenter & OBS…',
    });

    await encoder.flush();
    if (encoderError) throw encoderError;
    muxer.finalize();

    onProgress({
      phase: 'done',
      currentFrame: totalFrames,
      totalFrames,
      percent: 100,
      etaSeconds: 0,
      message: 'Seamless MP4 loop ready!',
    });

    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    if (encoder.state !== 'closed') {
      encoder.close();
    }
  }
}

async function encodeWithWebCodecsWebm(
  compositor: AuroraCompositor,
  canvas: HTMLCanvasElement,
  project: Project,
  options: ExportOptions,
  width: number,
  height: number,
  totalFrames: number,
  bitrateBps: number,
  codec: string,
  muxCodec: 'V_VP9' | 'V_VP8',
  onProgress: (p: ExportProgress) => void,
  signal: AbortSignal
): Promise<Blob> {
  const target = new WebmArrayBufferTarget();
  const muxer = new WebmMuxer({
    target,
    video: {
      codec: muxCodec,
      width,
      height,
      frameRate: options.fps,
    },
  });

  let encoderError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  encoder.configure({
    codec,
    width,
    height,
    bitrate: bitrateBps,
    framerate: options.fps,
  });

  const frameDurationUs = Math.round(1_000_000 / options.fps);
  const keyFrameEvery = options.fps * 2;
  const startMs = performance.now();

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) throw new DOMException('Export cancelled', 'AbortError');
      if (encoderError) throw encoderError;

      const t = i / totalFrames;
      compositor.renderFrame(canvas, project, t, {
        includeLyricOverlay: options.includeLyricOverlay,
        shaderScale: 1,
      });

      const videoFrame = new VideoFrame(canvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });
      encoder.encode(videoFrame, { keyFrame: i % keyFrameEvery === 0 });
      videoFrame.close();

      while (encoder.encodeQueueSize > 6) {
        if (signal.aborted) throw new DOMException('Export cancelled', 'AbortError');
        if (encoderError) throw encoderError;
        await yieldToUi();
      }

      if (i % 2 === 0 || i === totalFrames - 1) {
        const elapsed = (performance.now() - startMs) / 1000;
        const done = i + 1;
        onProgress({
          phase: 'rendering',
          currentFrame: done,
          totalFrames,
          percent: Math.round((done / totalFrames) * 95),
          etaSeconds: done > 3 ? (elapsed / done) * (totalFrames - done) : null,
          message: `Rendering & encoding frame ${done} / ${totalFrames}`,
          encoderLabel: muxCodec,
        });
        await yieldToUi();
      }
    }

    await encoder.flush();
    if (encoderError) throw encoderError;
    muxer.finalize();
    return new Blob([target.buffer], { type: 'video/webm' });
  } finally {
    if (encoder.state !== 'closed') {
      encoder.close();
    }
  }
}

async function encodeWithMediaRecorder(
  compositor: AuroraCompositor,
  canvas: HTMLCanvasElement,
  project: Project,
  options: ExportOptions,
  totalFrames: number,
  bitrateBps: number,
  onProgress: (p: ExportProgress) => void,
  signal: AbortSignal
): Promise<Blob> {
  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';
  const stream = canvas.captureStream(0);
  const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrateBps });
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const finished = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
    recorder.onerror = () => reject(new Error('MediaRecorder encoding failed'));
  });

  recorder.start();
  const frameIntervalMs = 1000 / options.fps;
  for (let i = 0; i < totalFrames; i++) {
    if (signal.aborted) {
      recorder.stop();
      throw new DOMException('Export cancelled', 'AbortError');
    }
    const t = i / totalFrames;
    compositor.renderFrame(canvas, project, t, {
      includeLyricOverlay: options.includeLyricOverlay,
      shaderScale: 1,
    });
    track.requestFrame?.();
    onProgress({
      phase: 'rendering',
      currentFrame: i + 1,
      totalFrames,
      percent: Math.round(((i + 1) / totalFrames) * 96),
      etaSeconds: ((totalFrames - i - 1) * frameIntervalMs) / 1000,
      message: `Capturing frame ${i + 1} / ${totalFrames} (WebM fallback)`,
    });
    await new Promise((r) => setTimeout(r, frameIntervalMs));
  }
  recorder.stop();
  return finished;
}
