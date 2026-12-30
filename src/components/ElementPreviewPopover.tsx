import { useEffect, useRef } from 'react';
import {
  buildProjectFromPreset,
  createCountdownLayer,
  createKineticLayer,
  createLowerThirdLayer,
  createScriptureLayer,
  createShaderLayer,
  createShapeLayer,
  createTextLayer,
} from '../data/presets';
import { AuroraCompositor } from '../engine/compositor';
import type {
  BackgroundConfig,
  KineticKind,
  Project,
  ShaderKind,
  ShapeKind,
} from '../types/project';

export type PreviewTarget =
  | { kind: 'preset'; id: string; title: string; subtitle: string; tag: string; top: number }
  | { kind: 'shader'; id: ShaderKind; title: string; subtitle: string; tag: string; top: number }
  | { kind: 'shape'; id: ShapeKind; title: string; subtitle: string; tag: string; top: number }
  | { kind: 'kinetic'; id: KineticKind; title: string; subtitle: string; tag: string; top: number }
  | {
      kind: 'text';
      id: 'title' | 'scripture' | 'lower-third' | 'countdown';
      title: string;
      subtitle: string;
      tag: string;
      top: number;
    };

interface ElementPreviewPopoverProps {
  target: PreviewTarget | null;
  background: BackgroundConfig;
}

const PREVIEW_W = 240;
const PREVIEW_H = 135;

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
        vignette: 0.28,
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

    const presetProject = target.kind === 'preset' ? buildProjectFromPreset(target.id) : null;
    const layer =
      target.kind === 'preset'
        ? null
        : target.kind === 'shader'
        ? createShaderLayer(target.id, { seed: 14, opacity: 1 })
        : target.kind === 'shape'
        ? createShapeLayer(target.id, {
            opacity: target.id === 'wave-divider' ? 0.85 : 0.92,
            strokeWidth: 3.5,
            fillColor: '#ece9e2',
            strokeColor: '#ece9e2',
          })
        : target.kind === 'kinetic'
        ? createKineticLayer(target.id, { opacity: 0.96 })
        : target.id === 'scripture'
        ? createScriptureLayer()
        : target.id === 'lower-third'
        ? createLowerThirdLayer()
        : target.id === 'countdown'
        ? createCountdownLayer()
        : createTextLayer();

    const render = (now: number) => {
      const canvas = canvasRef.current;
      const compositor = compositorRef.current;
      if (canvas && compositor) {
        const elapsed = (now - startMs) / 1000;
        if (presetProject) {
          const dur = Math.max(4, presetProject.duration);
          const t = (elapsed / dur) % 1;
          compositor.renderFrame(canvas, presetProject, t, {
            includeLyricOverlay: false,
            shaderScale: 1,
          });
        } else if (layer) {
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
    <div className="element-preview-popover" style={{ top: clampedTop }} aria-hidden="true">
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
