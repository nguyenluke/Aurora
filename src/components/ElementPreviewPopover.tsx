import { useEffect, useRef } from 'react';
import {
  createLowerThirdLayer,
  createScriptureLayer,
  createShaderLayer,
  createShapeLayer,
  createTextLayer,
} from '../data/presets';
import { AuroraCompositor } from '../engine/compositor';
import type { BackgroundConfig, Project, ShaderKind, ShapeKind } from '../types/project';

export type PreviewTarget =
  | { kind: 'shader'; id: ShaderKind; title: string; subtitle: string; tag: string; top: number }
  | { kind: 'shape'; id: ShapeKind; title: string; subtitle: string; tag: string; top: number }
  | { kind: 'text'; id: 'title' | 'scripture' | 'lower-third'; title: string; subtitle: string; tag: string; top: number };

interface ElementPreviewPopoverProps {
  target: PreviewTarget | null;
  background: BackgroundConfig;
}

const PREVIEW_W = 240;
const PREVIEW_H = 135;

/**
 * Live WebGL2 / Canvas2D floating preview card rendered directly next to the
 * Insert list so users see exactly how each element looks before adding it.
 * Uses a single lazily-created AuroraCompositor instance to avoid context churn.
 */
export function ElementPreviewPopover({ target, background }: ElementPreviewPopoverProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const compositorRef = useRef<AuroraCompositor | null>(null);
  const targetRef = useRef<PreviewTarget | null>(target);
  const bgRef = useRef<BackgroundConfig>(background);

  targetRef.current = target;
  bgRef.current = background;

  useEffect(() => {
    const compositor = new AuroraCompositor();
    compositorRef.current = compositor;
    return () => {
      compositor.dispose();
      compositorRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!target) return;
    let rafId = 0;
    const startMs = performance.now();

    const previewProjectBase: Omit<Project, 'layers'> = {
      id: 'preview',
      name: 'Preview',
      width: 1920,
      height: 1080,
      duration: 6,
      fps: 30,
      backgroundColor: bgRef.current.solidColor,
      background: bgRef.current,
      fx: {
        vignette: 0.25,
        centerDim: 0,
        grain: 0,
        brightness: 1,
        contrast: 1,
        saturation: 1,
        warmth: 0,
      },
      lyricOverlay: {
        enabled: false,
        sampleId: 'chorus',
        text: '',
        subtitle: '',
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        fontSize: 72,
        color: '#fff',
        uppercase: false,
        shadow: true,
        showSafeZones: false,
        showGrid: false,
        includeInExport: false,
      },
      updatedAt: 0,
    };

    const layer =
      target.kind === 'shader'
        ? createShaderLayer(target.id, { seed: 14, opacity: 1 })
        : target.kind === 'shape'
        ? createShapeLayer(target.id, {
            opacity: target.id === 'wave-divider' ? 0.85 : 0.92,
            strokeWidth: Math.max(3, 3.5),
            fillColor: '#ece9e2',
            strokeColor: '#ece9e2',
          })
        : target.id === 'scripture'
        ? createScriptureLayer()
        : target.id === 'lower-third'
        ? createLowerThirdLayer()
        : createTextLayer();

    const render = (now: number) => {
      const canvas = canvasRef.current;
      const compositor = compositorRef.current;
      if (canvas && compositor) {
        const elapsed = (now - startMs) / 1000;
        const t = (elapsed / 6) % 1;
        compositor.renderFrame(
          canvas,
          {
            ...previewProjectBase,
            background: bgRef.current,
            backgroundColor: bgRef.current.solidColor,
            layers: [layer],
          },
          t,
          { includeLyricOverlay: false, shaderScale: 1 }
        );
      }
      if (targetRef.current) {
        rafId = requestAnimationFrame(render);
      }
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [target]);

  if (!target) return null;

  const clampedTop = Math.max(54, Math.min(window.innerHeight - 210, target.top - 48));

  return (
    <div
      className="element-preview-popover"
      style={{ top: clampedTop }}
      aria-hidden="true"
    >
      <div className="element-preview-canvas-wrap">
        <canvas ref={canvasRef} width={PREVIEW_W} height={PREVIEW_H} />
        <span className="element-preview-tag">{target.tag}</span>
      </div>
      <div className="element-preview-meta">
        <div className="element-preview-title">{target.title}</div>
        <div className="element-preview-sub">{target.subtitle}</div>
      </div>
    </div>
  );
}
