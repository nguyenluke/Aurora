import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DURATION_OPTIONS } from '../data/presets';
import {
  buildExportFilename,
  exportMedia,
  makeEven,
  probeEncoderCapabilities,
  type EncoderCapability,
} from '../engine/exporter';
import type { ExportOptions, ExportProgress, Project } from '../types/project';
import { formatBytes } from '../utils/id';
import {
  pickSaveFileHandle,
  supportsSaveFilePicker,
  triggerBlobDownload,
  writeBlobToHandle,
  type SaveFileHandleLike,
} from '../utils/storage';

const EXPORT_FILE_TYPES: Record<
  ExportOptions['format'],
  { mime: string; description: string; extensions: string[] }
> = {
  mp4: { mime: 'video/mp4', description: 'MP4 Video (H.264)', extensions: ['.mp4'] },
  webm: { mime: 'video/webm', description: 'WebM Video', extensions: ['.webm'] },
  png: { mime: 'image/png', description: 'PNG Image', extensions: ['.png'] },
  jpg: { mime: 'image/jpeg', description: 'JPEG Image', extensions: ['.jpg', '.jpeg'] },
};

interface ExportModalProps {
  project: Project;
  currentT: number;
  onClose: () => void;
  onNotify: (text: string, kind?: 'success' | 'error' | 'info') => void;
}

type ResChoice = 'canvas' | '1080p' | '1440p' | '4k';

const BITRATE_PRESETS = [
  { id: 'balanced', label: '15 Mbps — Standard', mbps: 15 },
  { id: 'high', label: '28 Mbps — High', mbps: 28 },
  { id: 'master', label: '50 Mbps — LED Master', mbps: 50 },
] as const;

export function ExportModal({ project, currentT, onClose, onNotify }: ExportModalProps) {
  const [format, setFormat] = useState<ExportOptions['format']>('mp4');
  const [resChoice, setResChoice] = useState<ResChoice>('4k');
  const [fps, setFps] = useState<30 | 60>(project.fps);
  const [duration, setDuration] = useState<number>(project.duration);
  const [bitrateMbps, setBitrateMbps] = useState<number>(28);
  const [includeLyrics, setIncludeLyrics] = useState<boolean>(false);
  const [caps, setCaps] = useState<EncoderCapability | null>(null);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const aspect = project.width / Math.max(1, project.height);
  const targetDims = (() => {
    if (resChoice === 'canvas') return { width: makeEven(project.width), height: makeEven(project.height) };
    if (resChoice === '1080p') {
      return aspect >= 1
        ? { width: makeEven(1080 * aspect), height: 1080 }
        : { width: 1080, height: makeEven(1080 / aspect) };
    }
    if (resChoice === '1440p') {
      return aspect >= 1
        ? { width: makeEven(1440 * aspect), height: 1440 }
        : { width: 1440, height: makeEven(1440 / aspect) };
    }
    return aspect >= 1
      ? { width: makeEven(2160 * aspect), height: 2160 }
      : { width: 2160, height: makeEven(2160 / aspect) };
  })();

  const isVideo = format === 'mp4' || format === 'webm';
  const estSizeBytes = isVideo ? ((bitrateMbps * 1_000_000) / 8) * duration : 0;

  useEffect(() => {
    let active = true;
    probeEncoderCapabilities(targetDims.width, targetDims.height, fps, bitrateMbps * 1_000_000).then(
      (res) => {
        if (active) setCaps(res);
      }
    );
    return () => {
      active = false;
    };
  }, [targetDims.width, targetDims.height, fps, bitrateMbps]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const canPickLocation = supportsSaveFilePicker();

  const handleStart = async () => {
    const exportOptions: ExportOptions = {
      format,
      width: targetDims.width,
      height: targetDims.height,
      fps,
      duration,
      bitrateMbps,
      includeLyricOverlay: includeLyrics,
      jpgQuality: 0.94,
    };

    // Match the picker extension if WebCodecs H.264 is unavailable and export falls back to WebM
    const expectedFormat: ExportOptions['format'] =
      format === 'mp4' && caps && !caps.mp4Supported ? 'webm' : format;
    const suggestedName = buildExportFilename(project, {
      ...exportOptions,
      format: expectedFormat,
    });
    const fileType = EXPORT_FILE_TYPES[expectedFormat];

    // Open Save dialog immediately inside the user click gesture before long GPU encoding starts
    let fileHandle: SaveFileHandleLike | null = null;
    if (canPickLocation) {
      const picked = await pickSaveFileHandle(
        suggestedName,
        fileType.mime,
        fileType.description,
        fileType.extensions
      );
      if (picked.status === 'cancelled') {
        return;
      }
      if (picked.status === 'picked') {
        fileHandle = picked.handle;
      }
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsExporting(true);
    setProgress({
      phase: 'preparing',
      currentFrame: 0,
      totalFrames: isVideo ? duration * fps : 1,
      percent: 0,
      etaSeconds: null,
      message: 'Preparing GPU context',
    });

    try {
      const result = await exportMedia(
        project,
        exportOptions,
        currentT,
        (p) => setProgress(p),
        controller.signal
      );

      const expectedExt = `.${expectedFormat}`;
      const extMatches = result.filename.toLowerCase().endsWith(expectedExt);

      if (fileHandle && extMatches) {
        setProgress({
          phase: 'finalizing',
          currentFrame: isVideo ? duration * fps : 1,
          totalFrames: isVideo ? duration * fps : 1,
          percent: 100,
          etaSeconds: 0,
          message: `Writing ${fileHandle.name}`,
        });
        await writeBlobToHandle(fileHandle, result.blob);
        onNotify(`Saved ${fileHandle.name} (${formatBytes(result.blob.size)})`, 'success');
      } else {
        triggerBlobDownload(result.blob, result.filename);
        onNotify(
          fileHandle && !extMatches
            ? `Format fell back — downloaded ${result.filename} (${formatBytes(result.blob.size)})`
            : `Saved ${result.filename} (${formatBytes(result.blob.size)})`,
          'success'
        );
      }
      setIsExporting(false);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setProgress({
          phase: 'cancelled',
          currentFrame: 0,
          totalFrames: 1,
          percent: 0,
          etaSeconds: null,
          message: 'Cancelled',
        });
        onNotify('Export cancelled', 'info');
      } else {
        const msg = err instanceof Error ? err.message : 'Export failed';
        setProgress({
          phase: 'error',
          currentFrame: 0,
          totalFrames: 1,
          percent: 0,
          etaSeconds: null,
          message: msg,
        });
        onNotify(msg, 'error');
      }
      setIsExporting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => !isExporting && onClose()}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="export-modal-title" className="modal-title">
            Export
          </h2>
          <button
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            disabled={isExporting}
            aria-label="Close export dialog"
          >
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          <div className="field-row">
            <span className="section-label">Format</span>
            <div className="format-cards">
              {(
                [
                  { id: 'mp4', label: 'MP4', sub: 'H.264' },
                  { id: 'webm', label: 'WebM', sub: 'VP9/VP8' },
                  { id: 'png', label: 'PNG', sub: 'STILL' },
                  { id: 'jpg', label: 'JPG', sub: 'STILL' },
                ] as const
              ).map(({ id, label, sub }) => (
                <button
                  key={id}
                  className={`format-card ${format === id ? 'active' : ''}`}
                  disabled={isExporting}
                  onClick={() => setFormat(id)}
                >
                  <strong style={{ fontSize: 12.5 }}>{label}</strong>
                  <span className="format-sub">{sub}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="field-row">
            <span className="section-label">Resolution</span>
            <div className="seg-group">
              {(
                [
                  { id: '1080p', label: '1080p' },
                  { id: '1440p', label: '1440p' },
                  { id: '4k', label: '4K' },
                  { id: 'canvas', label: 'Canvas' },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  className={`seg-btn ${resChoice === r.id ? 'active' : ''}`}
                  disabled={isExporting}
                  onClick={() => setResChoice(r.id)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {isVideo && (
            <>
              <div className="field-grid-2">
                <div className="field-row">
                  <span className="section-label">Duration</span>
                  <select
                    className="studio-select"
                    disabled={isExporting}
                    value={duration}
                    onChange={(e) => setDuration(Number(e.target.value))}
                  >
                    {DURATION_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}s · {d * fps} frames
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-row">
                  <span className="section-label">Rate</span>
                  <select
                    className="studio-select"
                    disabled={isExporting}
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value) as 30 | 60)}
                  >
                    <option value={30}>30 FPS</option>
                    <option value={60}>60 FPS</option>
                  </select>
                </div>
              </div>

              <div className="field-row">
                <span className="section-label">Bitrate</span>
                <select
                  className="studio-select"
                  disabled={isExporting}
                  value={bitrateMbps}
                  onChange={(e) => setBitrateMbps(Number(e.target.value))}
                >
                  {BITRATE_PRESETS.map((b) => (
                    <option key={b.id} value={b.mbps}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div className="spec-row">
            <span>
              {targetDims.width}×{targetDims.height}px
              {isVideo ? ` · ${duration * fps}f · ${fps}fps` : ' · single frame'}
            </span>
            <strong>{isVideo ? `~${formatBytes(estSizeBytes)}` : format.toUpperCase()}</strong>
          </div>

          <div className="spec-row">
            <span>Save location</span>
            <strong style={{ color: 'var(--ink-2)', fontWeight: 500 }}>
              {canPickLocation ? 'Choose folder on export' : 'Browser download prompt'}
            </strong>
          </div>

          {project.lyricOverlay.enabled && (
            <div
              className="toggle-row"
              onClick={() => !isExporting && setIncludeLyrics((v) => !v)}
            >
              <span>Include lyric overlay</span>
              <div className={`toggle-switch ${includeLyrics ? 'on' : ''}`}>
                <div className="toggle-knob" />
              </div>
            </div>
          )}

          {isVideo && caps && (() => {
            const mp4Ready = format === 'mp4' && caps.mp4Supported;
            const webmReady = format === 'webm' && caps.webmSupported;
            const isWarn =
              (format === 'mp4' && !caps.mp4Supported) ||
              (format === 'webm' && !caps.webmSupported);
            const statusText = mp4Ready
              ? caps.hardwareHint
              : webmReady
              ? `WebCodecs WebM Ready (${caps.webmCodec})`
              : format === 'mp4'
              ? 'MP4 H.264 unavailable — falls back to WebM'
              : 'WebCodecs VP9/VP8 unavailable — MediaRecorder fallback';

            return (
              <div className={`info-banner ${isWarn ? 'warn' : ''}`}>
                <span>{statusText}</span>
              </div>
            );
          })()}

          {progress && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>
                <span style={{ color: progress.phase === 'error' ? 'var(--err)' : 'var(--ink-2)' }}>
                  {progress.message}
                </span>
                <strong>{progress.percent}%</strong>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${progress.percent}%` }} />
              </div>
              {progress.etaSeconds !== null && progress.phase === 'rendering' && (
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--ink-3)' }}>
                  ETA ~{Math.max(1, Math.round(progress.etaSeconds))}s
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--ink-3)' }}>
            {project.name}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            {isExporting ? (
              <button className="btn btn-danger" onClick={() => abortRef.current?.abort()}>
                Cancel
              </button>
            ) : (
              <>
                <button className="btn" onClick={onClose}>
                  Close
                </button>
                <button
                  className="btn btn-primary"
                  onClick={handleStart}
                  title={
                    canPickLocation
                      ? 'Opens Save As dialog to choose folder and filename'
                      : 'Exports via browser download'
                  }
                >
                  Export {targetDims.height >= 2160 ? '4K' : `${targetDims.height}p`} {format.toUpperCase()}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
