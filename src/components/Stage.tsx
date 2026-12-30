import { Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  ImageLayer,
  KineticLayer,
  Layer,
  Project,
  ShapeLayer,
  TextLayer,
} from '../types/project';
import { clamp } from '../utils/id';

interface StageProps {
  project: Project;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  selectedLayer: Layer | null;
  contrastRatio: number;
  onSelectLayer: (id: string | null) => void;
  onUpdateLayerLive: (id: string, patch: Partial<Layer>) => void;
  onCommitHistory: () => void;
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'rotate';

interface DragState {
  mode: DragMode;
  layerId: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  origScale: number;
  origFontSize: number;
  origRotation: number;
  centerClientX: number;
  centerClientY: number;
  startAngle: number;
}

function getLayerBoundsNormalized(layer: Layer, project: Project): {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
} | null {
  if (layer.type === 'shape') {
    return { x: layer.x, y: layer.y, w: layer.width, h: layer.height, rotation: layer.rotation };
  }
  if (layer.type === 'text') {
    const lines = layer.text.split('\n');
    const maxLen = Math.max(4, ...lines.map((l) => l.length));
    const unit = project.width / 1920;
    const estW = ((maxLen * layer.fontSize * (0.62 + layer.letterSpacing)) * unit) / project.width;
    const estH = ((lines.length * layer.fontSize * layer.lineHeight * 1.1) * unit) / project.height;
    return {
      x: layer.x,
      y: layer.y,
      w: clamp(estW, 0.08, 0.96),
      h: clamp(estH, 0.06, 0.9),
      rotation: layer.rotation,
    };
  }
  if (layer.type === 'image') {
    const imgAspect = layer.naturalWidth / Math.max(1, layer.naturalHeight);
    let drawW: number;
    let drawH: number;
    if (layer.fit === 'cover') {
      const ca = project.width / Math.max(1, project.height);
      if (imgAspect > ca) {
        drawH = project.height * layer.scale;
        drawW = drawH * imgAspect;
      } else {
        drawW = project.width * layer.scale;
        drawH = drawW / imgAspect;
      }
    } else {
      const baseW = Math.min(project.width, project.height * imgAspect);
      drawW = baseW * layer.scale;
      drawH = drawW / imgAspect;
    }
    return {
      x: layer.x,
      y: layer.y,
      w: clamp(drawW / project.width, 0.04, 1.4),
      h: clamp(drawH / project.height, 0.04, 1.4),
      rotation: layer.rotation,
    };
  }
  if (layer.type === 'kinetic' && layer.style !== 'marquee') {
    const w =
      layer.style === 'matrix-word'
        ? 0.92 * clamp(layer.scale, 0.4, 1.04)
        : layer.style === 'radial-ring'
        ? 0.58 * clamp(layer.scale, 0.4, 1.4)
        : 0.7 * clamp(layer.scale, 0.4, 1.3);
    const h =
      layer.style === 'radial-ring'
        ? 0.76 * clamp(layer.scale, 0.4, 1.3)
        : layer.style === 'matrix-word'
        ? 0.58 * clamp(layer.scale, 0.4, 1.2)
        : 0.48 * clamp(layer.scale, 0.4, 1.4);
    return {
      x: layer.x,
      y: layer.y,
      w: clamp(w, 0.2, 0.98),
      h: clamp(h, 0.16, 0.94),
      rotation: layer.angle,
    };
  }
  return null;
}

export function Stage({
  project,
  canvasRef,
  selectedLayer,
  contrastRatio,
  onSelectLayer,
  onUpdateLayerLive,
  onCommitHistory,
}: StageProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [viewportSize, setViewportSize] = useState({ w: 900, h: 520 });
  const [zoom, setZoom] = useState<'fit' | number>('fit');
  const [snapX, setSnapX] = useState(false);
  const [snapY, setSnapY] = useState(false);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect;
      setViewportSize({
        w: Math.max(200, rect.width - 56),
        h: Math.max(140, rect.height - 64),
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const aspect = project.width / Math.max(1, project.height);
  const fitW = viewportSize.w / viewportSize.h > aspect ? viewportSize.h * aspect : viewportSize.w;
  const fitH = fitW / aspect;
  const displayW = zoom === 'fit' ? fitW : fitW * zoom;
  const displayH = zoom === 'fit' ? fitH : fitH * zoom;

  const previewScale = Math.min(1, 1280 / Math.max(1, project.width));
  const backingW = Math.max(320, Math.round(project.width * previewScale));
  const backingH = Math.max(180, Math.round(project.height * previewScale));

  const startDrag = (e: React.PointerEvent, mode: DragMode, layer: Layer) => {
    if (layer.locked || layer.type === 'shader') return;
    e.stopPropagation();
    e.preventDefault();
    const frameRect = frameRef.current?.getBoundingClientRect();
    if (!frameRect) return;

    const cx = frameRect.left + (layer.x ?? 0.5) * frameRect.width;
    const cy = frameRect.top + (layer.y ?? 0.5) * frameRect.height;

    dragRef.current = {
      mode,
      layerId: layer.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: layer.x,
      origY: layer.y,
      origW: layer.type === 'shape' ? layer.width : 0,
      origH: layer.type === 'shape' ? layer.height : 0,
      origScale: layer.type === 'image' || layer.type === 'kinetic' ? layer.scale : 1,
      origFontSize: layer.type === 'text' ? layer.fontSize : 72,
      origRotation: layer.type === 'kinetic' ? layer.angle : layer.rotation,
      centerClientX: cx,
      centerClientY: cy,
      startAngle: Math.atan2(e.clientY - cy, e.clientX - cx),
    };

    const handleMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      const rect = frameRef.current?.getBoundingClientRect();
      if (!d || !rect) return;

      const dx = (ev.clientX - d.startX) / rect.width;
      const dy = (ev.clientY - d.startY) / rect.height;

      if (d.mode === 'move') {
        let nx = clamp(d.origX + dx, -0.2, 1.2);
        let ny = clamp(d.origY + dy, -0.2, 1.2);
        const isSnapX = Math.abs(nx - 0.5) < 0.015;
        const isSnapY = Math.abs(ny - 0.5) < 0.015;
        if (isSnapX) nx = 0.5;
        if (isSnapY) ny = 0.5;
        setSnapX(isSnapX);
        setSnapY(isSnapY);
        onUpdateLayerLive(d.layerId, { x: nx, y: ny } as Partial<ShapeLayer | TextLayer | ImageLayer>);
      } else if (d.mode === 'rotate') {
        const ang = Math.atan2(ev.clientY - d.centerClientY, ev.clientX - d.centerClientX);
        let deg = d.origRotation + ((ang - d.startAngle) * 180) / Math.PI;
        if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
        const normalized = Math.round(((deg + 180) % 360 + 360) % 360 - 180);
        if (layer.type === 'kinetic') {
          onUpdateLayerLive(d.layerId, { angle: clamp(normalized, -45, 45) } as Partial<KineticLayer>);
        } else {
          onUpdateLayerLive(d.layerId, { rotation: normalized } as Partial<ShapeLayer | TextLayer | ImageLayer>);
        }
      } else {
        const signX = d.mode === 'ne' || d.mode === 'se' ? 1 : -1;
        const signY = d.mode === 'sw' || d.mode === 'se' ? 1 : -1;
        if (layer.type === 'shape') {
          const nw = clamp(d.origW + dx * signX * 2, 0.03, 1.5);
          const nh = clamp(d.origH + dy * signY * 2, 0.03, 1.5);
          onUpdateLayerLive(d.layerId, { width: nw, height: nh } as Partial<ShapeLayer>);
        } else if (layer.type === 'image') {
          const delta = (dx * signX + dy * signY) * 1.4;
          onUpdateLayerLive(d.layerId, {
            scale: clamp(d.origScale + delta, 0.06, 4),
          } as Partial<ImageLayer>);
        } else if (layer.type === 'kinetic') {
          const delta = (dx * signX + dy * signY) * 1.2;
          onUpdateLayerLive(d.layerId, {
            scale: clamp(+(d.origScale + delta).toFixed(2), 0.4, 2.0),
          } as Partial<KineticLayer>);
        } else if (layer.type === 'text') {
          const delta = (dx * signX + dy * signY) * 260;
          onUpdateLayerLive(d.layerId, {
            fontSize: clamp(Math.round(d.origFontSize + delta), 16, 360),
          } as Partial<TextLayer>);
        }
      }
    };

    const handleUp = () => {
      dragRef.current = null;
      setSnapX(false);
      setSnapY(false);
      onCommitHistory();
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const bounds = selectedLayer ? getLayerBoundsNormalized(selectedLayer, project) : null;
  const contrastGrade = contrastRatio >= 7 ? 'AAA' : contrastRatio >= 4.5 ? 'AA' : 'LOW';
  const contrastColor =
    contrastRatio >= 7 ? '#50a86e' : contrastRatio >= 4.5 ? '#d49b38' : '#d64e4e';

  const stageUnit = displayW / 1920;

  return (
    <div className="stage-column">
      <div className="stage-floating-top">
        <div className="stage-readout" title="WCAG contrast ratio at center lyric safe area">
          <span className="contrast-dot" style={{ background: contrastColor }} />
          <span>CONTRAST</span>
          <strong style={{ color: 'var(--ink)', fontWeight: 500 }}>
            {contrastRatio.toFixed(1)}:1
          </strong>
          <span style={{ color: contrastColor }}>{contrastGrade}</span>
        </div>

        <div className="stage-readout" style={{ gap: 2 }}>
          <button
            className="btn btn-ghost btn-icon-sm"
            onClick={() => setZoom((z) => clamp((z === 'fit' ? 1 : z) - 0.15, 0.4, 2))}
            title="Zoom out"
            aria-label="Zoom out"
          >
            <Minus size={11} />
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => setZoom('fit')}
            style={{
              height: 22,
              padding: '0 6px',
              fontFamily: 'var(--font-mono)',
              fontSize: 10.5,
              color: 'var(--ink)',
            }}
            title="Reset zoom to fit"
          >
            {zoom === 'fit' ? 'FIT' : `${Math.round(zoom * 100)}%`}
          </button>
          <button
            className="btn btn-ghost btn-icon-sm"
            onClick={() => setZoom((z) => clamp((z === 'fit' ? 1 : z) + 0.15, 0.4, 2))}
            title="Zoom in"
            aria-label="Zoom in"
          >
            <Plus size={11} />
          </button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className="stage-viewport"
        onClick={(e) => {
          if (e.target === viewportRef.current || e.target === canvasRef.current) {
            onSelectLayer(null);
          }
        }}
      >
        <div className="stage-canvas-outer">
          <span className="crop-tick crop-tl" aria-hidden="true" />
          <span className="crop-tick crop-tr" aria-hidden="true" />
          <span className="crop-tick crop-bl" aria-hidden="true" />
          <span className="crop-tick crop-br" aria-hidden="true" />

          <div
            ref={frameRef}
            className="stage-canvas-frame"
            style={{ width: displayW, height: displayH }}
            onClick={(e) => {
              if (e.target === canvasRef.current) onSelectLayer(null);
            }}
          >
            <canvas ref={canvasRef} width={backingW} height={backingH} />

            {project.lyricOverlay.enabled && (
              <div className="stage-overlay-layer">
                {project.lyricOverlay.showGrid && <div className="grid-thirds" />}
                {project.lyricOverlay.showSafeZones && (
                  <>
                    <div className="safe-zone-action" />
                    <div className="safe-zone-title" />
                  </>
                )}
                <div className="lyric-preview-wrap">
                  <div
                    style={{
                      fontFamily: project.lyricOverlay.fontFamily,
                      fontSize: Math.max(10, project.lyricOverlay.fontSize * stageUnit),
                      fontWeight: 700,
                      lineHeight: 1.28,
                      color: project.lyricOverlay.color,
                      textTransform: project.lyricOverlay.uppercase ? 'uppercase' : 'none',
                      textShadow: project.lyricOverlay.shadow
                        ? `0 ${Math.max(2, 4 * stageUnit)}px ${Math.max(6, 24 * stageUnit)}px rgba(0,0,0,0.72)`
                        : 'none',
                      whiteSpace: 'pre-line',
                    }}
                  >
                    {project.lyricOverlay.text}
                  </div>
                  {project.lyricOverlay.subtitle && (
                    <div
                      style={{
                        fontFamily: project.lyricOverlay.fontFamily,
                        fontSize: Math.max(8, project.lyricOverlay.fontSize * 0.34 * stageUnit),
                        fontWeight: 500,
                        letterSpacing: '0.14em',
                        textTransform: 'uppercase',
                        color: project.lyricOverlay.color,
                        opacity: 0.78,
                        marginTop: Math.max(6, 18 * stageUnit),
                        textShadow: project.lyricOverlay.shadow
                          ? '0 2px 10px rgba(0,0,0,0.7)'
                          : 'none',
                      }}
                    >
                      {project.lyricOverlay.subtitle}
                    </div>
                  )}
                </div>
              </div>
            )}

            {snapX && <div className="snap-guide-v" />}
            {snapY && <div className="snap-guide-h" />}

            {selectedLayer && bounds && !selectedLayer.locked && selectedLayer.visible && (
              <div
                className="selection-box"
                style={{
                  left: `${bounds.x * 100}%`,
                  top: `${bounds.y * 100}%`,
                  width: `${bounds.w * 100}%`,
                  height: `${bounds.h * 100}%`,
                  transform: `translate(-50%, -50%) rotate(${bounds.rotation}deg)`,
                }}
                onPointerDown={(e) => startDrag(e, 'move', selectedLayer)}
              >
                <div className="handle-rotate-stem" />
                <div
                  className="handle-rotate"
                  onPointerDown={(e) => startDrag(e, 'rotate', selectedLayer)}
                  title="Rotate (Shift: 15° snap)"
                />
                <div
                  className="handle-corner handle-nw"
                  onPointerDown={(e) => startDrag(e, 'nw', selectedLayer)}
                />
                <div
                  className="handle-corner handle-ne"
                  onPointerDown={(e) => startDrag(e, 'ne', selectedLayer)}
                />
                <div
                  className="handle-corner handle-sw"
                  onPointerDown={(e) => startDrag(e, 'sw', selectedLayer)}
                />
                <div
                  className="handle-corner handle-se"
                  onPointerDown={(e) => startDrag(e, 'se', selectedLayer)}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
