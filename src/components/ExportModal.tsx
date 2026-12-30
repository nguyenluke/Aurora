import { AlertTriangle, CheckCircle2, Download, Film, Image as ImageIcon, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DURATION_OPTIONS } from '../data/presets';
import {
  exportMedia,
  makeEven,
  probeEncoderCapabilities,
  type EncoderCapability,
} from '../engine/exporter';
import type { ExportOptions, ExportProgress, Project } from '../types/project';
import { formatBytes } from '../utils/id';
import { triggerBlobDownload } from '../utils/storage';

interface ExportModalProps {
  project: Project;
  currentT: number;
  onClose: () => void;
  onNotify: (text: string, kind?: 'success' | 'error' | 'info') => void;
}

type ResChoice = 'canvas' | '1080p' | '1440p' | '4k';

const BITRATE_PRESETS = [
  { id: 'balanced', label: 'Balanced (15 Mbps)', mbps: 15 },
  { id: 'high', label: 'High Worship (28 Mbps)', mbps: 28 },
  { id: 'master', label: '4K LED Master (50 Mbps)', mbps: 50 },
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

  const handleStart = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setIsExporting(true);
    setProgress({
      phase: 'preparing',
      currentFrame: 0,
      totalFrames: isVideo ? duration * fps : 1,
      percent: 0,
      etaSeconds: null,
      message: 'Starting deterministic GPU render…',
    });

    try {
      const result = await exportMedia(
        project,
        {
          format,
          width: targetDims.width,
          height: targetDims.height,
          fps,
          duration,
          bitrateMbps,
          includeLyricOverlay: includeLyrics,
          jpgQuality: 0.94,
        },
        currentT,
        (p) => setProgress(p),
        controller.signal
      );

      triggerBlobDownload(result.blob, result.filename);
      onNotify(`Exported ${result.filename} (${formatBytes(result.blob.size)})`, 'success');
      setIsExporting(false);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setProgress({
          phase: 'cancelled',
          currentFrame: 0,
          totalFrames: 1,
          percent: 0,
          etaSeconds: null,
          message: 'Export cancelled.',
        });
        onNotify('Export cancelled', 'info');
      } else {
        const msg = err instanceof Error ? err.message : 'Export failed unexpectedly';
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
          <div>
            <h2 id="export-modal-title" className="modal-title">
              Export Seamless Background
            </h2>
            <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
              Frame-accurate GPU rendering for ProPresenter, EasyWorship & OBS
            </div>
          </div>
          <button
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            disabled={isExporting}
            aria-label="Close export dialog"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="field-row">
            <span className="section-label">Format</span>
            <div className="format-cards">
              {(
                [
                  { id: 'mp4', label: 'MP4 Loop', sub: 'H.264', icon: Film },
                  { id: 'webm', label: 'WebM Loop', sub: 'VP9/VP8', icon: Film },
                  { id: 'png', label: 'PNG Still', sub: 'Lossless', icon: ImageIcon },
                  { id: 'jpg', label: 'JPG Still', sub: 'Compact', icon: ImageIcon },
                ] as const
              ).map(({ id, label, sub, icon: Icon }) => (
                <button
                  key={id}
                  className={`format-card ${format === id ? 'active' : ''}`}
                  disabled={isExporting}
                  onClick={() => setFormat(id)}
                >
                  <Icon size={16} />
                  <strong style={{ fontSize: 12 }}>{label}</strong>
                  <span style={{ fontSize: 10, color: '#64748b' }}>{sub}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="field-row">
            <span className="section-label">Resolution</span>
            <div className="seg-group">
              {(
                [
                  { id: '1080p', label: 'Full HD 1080p' },
                  { id: '1440p', label: 'QHD 1440p' },
                  { id: '4k', label: '4K UHD 2160p' },
                  { id: 'canvas', label: 'Match Canvas' },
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
            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
              Output dimensions: <strong style={{ color: '#f1f5f9' }}>{targetDims.width} × {targetDims.height}px</strong>
            </div>
          </div>

          {isVideo && (
            <>
              <div className="field-grid-2">
                <div className="field-row">
                  <span className="section-label">Loop Duration</span>
                  <select
                    className="studio-select"
                    disabled={isExporting}
                    value={duration}
                    onChange={(e) => setDuration(Number(e.target.value))}
                  >
                    {DURATION_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d} seconds ({d * fps} frames)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-row">
                  <span className="section-label">Frame Rate</span>
                  <select
                    className="studio-select"
                    disabled={isExporting}
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value) as 30 | 60)}
                  >
                    <option value={30}>30 fps (Smooth, Fast Export)</option>
                    <option value={60}>60 fps (Ultra Fluid LED)</option>
                  </select>
                </div>
              </div>

              <div className="field-row">
                <span className="section-label">Video Bitrate</span>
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

          {project.lyricOverlay.enabled && (
            <div
              className="toggle-row"
              onClick={() => !isExporting && setIncludeLyrics((v) => !v)}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.08)',
              }}
            >
              <span>Bake Lyric Preview Overlay into export</span>
              <div className={`toggle-switch ${includeLyrics ? 'on' : ''}`}>
                <div className="toggle-knob" />
              </div>
            </div>
          )}

          {isVideo && caps && (() => {
            const mp4Ready = format === 'mp4' && caps.mp4Supported;
            const webmReady = format === 'webm' && caps.webmSupported;
            const isWarn = (format === 'mp4' && !caps.mp4Supported) || (format === 'webm' && !caps.webmSupported);
            const statusText = mp4Ready
              ? caps.hardwareHint
              : webmReady
              ? `WebCodecs WebM Ready (${caps.webmCodec})`
              : format === 'mp4'
              ? 'MP4 H.264 unavailable in this browser — will fall back to WebM.'
              : 'WebCodecs VP9/VP8 unavailable — will use MediaRecorder WebM fallback.';

            return (
              <div className={`info-banner ${isWarn ? 'warn' : ''}`}>
                {isWarn ? (
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                ) : (
                  <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1, color: '#34d399' }} />
                )}
                <div>
                  <div>{statusText}</div>
                  <div style={{ opacity: 0.78, marginTop: 2 }}>
                    Estimated size: <strong>~{formatBytes(estSizeBytes)}</strong> • Zero dropped frames (deterministic frame clock)
                  </div>
                </div>
              </div>
            );
          })()}

          {progress && (
            <div
              style={{
                padding: '12px',
                borderRadius: 10,
                background: 'rgba(0,0,0,0.28)',
                border: '1px solid rgba(255,255,255,0.08)',
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                <span style={{ color: progress.phase === 'error' ? '#fb7185' : '#e2e8f0' }}>
                  {progress.message}
                </span>
                <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{progress.percent}%</strong>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${progress.percent}%` }} />
              </div>
              {progress.etaSeconds !== null && progress.phase === 'rendering' && (
                <div style={{ fontSize: 11, color: '#64748b' }}>
                  Estimated time remaining: ~{Math.max(1, Math.round(progress.etaSeconds))}s
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <div style={{ fontSize: 11, color: '#64748b' }}>
            Tip: Keep Lyric Overlay off for clean worship backgrounds.
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {isExporting ? (
              <button
                className="btn btn-danger"
                onClick={() => abortRef.current?.abort()}
              >
                Cancel Export
              </button>
            ) : (
              <>
                <button className="btn" onClick={onClose}>
                  Close
                </button>
                <button className="btn btn-primary" onClick={handleStart}>
                  <Download size={14} />
                  <span>
                    Export {targetDims.height >= 2160 ? '4K' : `${targetDims.height}p`} {format.toUpperCase()}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
