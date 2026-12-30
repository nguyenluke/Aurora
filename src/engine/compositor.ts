import { resolveBackground } from '../data/presets';
import type {
  BackgroundConfig,
  BlendMode,
  ImageLayer,
  Layer,
  LyricOverlayConfig,
  MotionPreset,
  Project,
  ShapeLayer,
  TextLayer,
} from '../types/project';
import { clamp, hexToRgbNormalized } from '../utils/id';
import { ShaderEngine } from './shaderEngine';

const TAU = Math.PI * 2;
const REFERENCE_WIDTH = 1920;

interface MotionTransform {
  dx: number;
  dy: number;
  scaleMul: number;
  dRotDeg: number;
  opacityMul: number;
}

function evaluateMotion(
  motion: MotionPreset,
  amount: number,
  cycles: number,
  t: number
): MotionTransform {
  const phase = TAU * ((t % 1) + 1) * Math.max(1, Math.round(cycles));
  const a = clamp(amount, 0, 1);
  switch (motion) {
    case 'breathe':
      return { dx: 0, dy: 0, scaleMul: 1 + Math.sin(phase) * 0.08 * a, dRotDeg: 0, opacityMul: 1 };
    case 'float':
      return {
        dx: Math.sin(phase) * 0.012 * a,
        dy: Math.cos(phase * 2) * 0.018 * a,
        scaleMul: 1,
        dRotDeg: Math.sin(phase) * 1.5 * a,
        opacityMul: 1,
      };
    case 'orbit':
      return {
        dx: Math.cos(phase) * 0.03 * a,
        dy: Math.sin(phase) * 0.03 * a,
        scaleMul: 1,
        dRotDeg: 0,
        opacityMul: 1,
      };
    case 'spin':
      return {
        dx: 0,
        dy: 0,
        scaleMul: 1,
        dRotDeg: ((t * Math.max(1, Math.round(cycles))) % 1) * 360 * Math.max(0.25, a),
        opacityMul: 1,
      };
    case 'pulse':
      return {
        dx: 0,
        dy: 0,
        scaleMul: 1 + Math.sin(phase) * 0.025 * a,
        dRotDeg: 0,
        opacityMul: 1 - (0.5 - 0.5 * Math.cos(phase)) * 0.55 * a,
      };
    default:
      return { dx: 0, dy: 0, scaleMul: 1, dRotDeg: 0, opacityMul: 1 };
  }
}

function mapBlendMode(mode: BlendMode): GlobalCompositeOperation {
  if (mode === 'normal') return 'source-over';
  return mode;
}

export class AuroraCompositor {
  public readonly shaderEngine: ShaderEngine;
  private imageCache = new Map<string, HTMLImageElement>();
  private grainCanvas: HTMLCanvasElement;
  private scratchCanvas: HTMLCanvasElement;
  private scratchCtx: CanvasRenderingContext2D | null;

  constructor() {
    this.shaderEngine = new ShaderEngine();
    this.grainCanvas = this.createGrainTile(256);
    this.scratchCanvas = document.createElement('canvas');
    this.scratchCtx = this.scratchCanvas.getContext('2d', { willReadFrequently: true });
  }

  private createGrainTile(size: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(size, size);
      const data = img.data;
      let seed = 1337;
      for (let i = 0; i < data.length; i += 4) {
        // Deterministic fast PRNG for crisp film grain
        seed = (seed * 16807) % 2147483647;
        const v = (seed & 255);
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    }
    return c;
  }

  private getImage(src: string): HTMLImageElement | null {
    const existing = this.imageCache.get(src);
    if (existing) {
      return existing.complete && existing.naturalWidth > 0 ? existing : null;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    this.imageCache.set(src, img);
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  public async preloadImages(project: Project): Promise<void> {
    const promises = project.layers
      .filter((l): l is ImageLayer => l.type === 'image')
      .map(
        (layer) =>
          new Promise<void>((resolve) => {
            const existing = this.imageCache.get(layer.src);
            if (existing && existing.complete) {
              resolve();
              return;
            }
            const img = existing ?? new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve();
            img.onerror = () => resolve();
            if (!existing) {
              img.src = layer.src;
              this.imageCache.set(layer.src, img);
            }
          })
      );
    await Promise.all(promises);
  }

  public renderFrame(
    target: HTMLCanvasElement,
    project: Project,
    t: number,
    options: { includeLyricOverlay?: boolean; shaderScale?: number } = {}
  ): void {
    const width = target.width;
    const height = target.height;
    const ctx = target.getContext('2d');
    if (!ctx) return;

    const unit = width / REFERENCE_WIDTH;
    const shaderScale = clamp(options.shaderScale ?? 1, 0.25, 1);

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.filter = 'none';

    // Base custom background (solid / linear / radial / 4-point mesh)
    const bg = resolveBackground(project);
    this.drawBackground(ctx, bg, width, height);

    // Optional color grade filter applies to scene layers (keep crisp overlays clean)
    const { brightness, contrast, saturation } = project.fx;
    const needsGrade =
      Math.abs(brightness - 1) > 0.005 ||
      Math.abs(contrast - 1) > 0.005 ||
      Math.abs(saturation - 1) > 0.005;

    if (needsGrade) {
      this.ensureScratch(width, height);
      const sctx = this.scratchCtx;
      if (sctx) {
        sctx.save();
        sctx.globalCompositeOperation = 'source-over';
        sctx.globalAlpha = 1;
        this.drawBackground(sctx, bg, width, height);
        this.drawLayers(sctx, project.layers, width, height, unit, t, shaderScale);
        sctx.restore();

        ctx.save();
        ctx.filter = `brightness(${brightness.toFixed(3)}) contrast(${contrast.toFixed(3)}) saturate(${saturation.toFixed(3)})`;
        ctx.drawImage(this.scratchCanvas, 0, 0);
        ctx.restore();
      } else {
        this.drawLayers(ctx, project.layers, width, height, unit, t, shaderScale);
      }
    } else {
      this.drawLayers(ctx, project.layers, width, height, unit, t, shaderScale);
    }

    // Global atmosphere & anti-banding passes
    this.drawGlobalFX(ctx, project, width, height, t);

    // Optional worship lyric overlay (baked only when explicitly requested)
    if (options.includeLyricOverlay && project.lyricOverlay.enabled) {
      this.drawLyricOverlay(ctx, project.lyricOverlay, width, height, unit);
    }

    ctx.restore();
  }

  private drawBackground(
    ctx: CanvasRenderingContext2D,
    bg: BackgroundConfig,
    width: number,
    height: number
  ): void {
    if (bg.mode === 'solid' || (!bg.stops?.length && bg.mode !== 'mesh')) {
      ctx.fillStyle = bg.solidColor || '#060b16';
      ctx.fillRect(0, 0, width, height);
      return;
    }

    const sortedStops = [...bg.stops].sort((a, b) => a.position - b.position);

    if (bg.mode === 'linear') {
      const rad = ((bg.angle - 90) * Math.PI) / 180;
      const halfDiag = Math.sqrt(width * width + height * height) * 0.5;
      const cx = width * 0.5;
      const cy = height * 0.5;
      const grad = ctx.createLinearGradient(
        cx - Math.cos(rad) * halfDiag,
        cy - Math.sin(rad) * halfDiag,
        cx + Math.cos(rad) * halfDiag,
        cy + Math.sin(rad) * halfDiag
      );
      sortedStops.forEach((s) => grad.addColorStop(clamp(s.position / 100, 0, 1), s.color));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      return;
    }

    if (bg.mode === 'radial') {
      const cx = bg.centerX * width;
      const cy = bg.centerY * height;
      const r = Math.max(width, height) * clamp(bg.radius, 0.2, 2.0) * 0.65;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      sortedStops.forEach((s) => grad.addColorStop(clamp(s.position / 100, 0, 1), s.color));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      return;
    }

    // 4-point smooth organic mesh background
    const [c0, c1, c2, c3] = bg.meshColors;
    const spread = Math.max(width, height) * (0.55 + bg.meshSoftness * 0.55);
    ctx.fillStyle = c0 || bg.solidColor || '#060b16';
    ctx.fillRect(0, 0, width, height);

    const lobes: [number, number, string][] = [
      [0.18, 0.22, c1],
      [0.82, 0.28, c2],
      [0.52, 0.85, c3],
      [0.16, 0.82, c0],
    ];
    for (const [lx, ly, color] of lobes) {
      const grad = ctx.createRadialGradient(lx * width, ly * height, 0, lx * width, ly * height, spread);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
  }

  private ensureScratch(width: number, height: number): void {
    if (this.scratchCanvas.width !== width || this.scratchCanvas.height !== height) {
      this.scratchCanvas.width = width;
      this.scratchCanvas.height = height;
    }
  }

  private drawLayers(
    ctx: CanvasRenderingContext2D,
    layers: Layer[],
    width: number,
    height: number,
    unit: number,
    t: number,
    shaderScale: number
  ): void {
    for (const layer of layers) {
      if (!layer.visible || layer.opacity <= 0.001) continue;

      ctx.save();
      ctx.globalCompositeOperation = mapBlendMode(layer.blendMode);
      ctx.globalAlpha = clamp(layer.opacity, 0, 1);

      if (layer.type === 'shader') {
        const sw = Math.max(2, Math.round(width * shaderScale));
        const sh = Math.max(2, Math.round(height * shaderScale));
        const glCanvas = this.shaderEngine.render(layer, sw, sh, t);
        if (glCanvas) {
          ctx.drawImage(glCanvas, 0, 0, width, height);
        } else {
          // Graceful fallback if WebGL2 unavailable
          this.drawShaderFallback(ctx, layer.colors, width, height);
        }
      } else if (layer.type === 'shape') {
        this.drawShapeLayer(ctx, layer, width, height, unit, t);
      } else if (layer.type === 'text') {
        this.drawTextLayer(ctx, layer, width, height, unit, t);
      } else if (layer.type === 'image') {
        this.drawImageLayer(ctx, layer, width, height, unit, t);
      }

      ctx.restore();
    }
  }

  private drawShaderFallback(
    ctx: CanvasRenderingContext2D,
    colors: [string, string, string, string],
    width: number,
    height: number
  ): void {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, colors[0]);
    grad.addColorStop(0.4, colors[1]);
    grad.addColorStop(0.75, colors[2]);
    grad.addColorStop(1, colors[3]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  private drawShapeLayer(
    ctx: CanvasRenderingContext2D,
    layer: ShapeLayer,
    width: number,
    height: number,
    unit: number,
    t: number
  ): void {
    const m = evaluateMotion(layer.motion, layer.motionAmount, layer.motionCycles, t);
    const cx = (layer.x + m.dx) * width;
    const cy = (layer.y + m.dy) * height;
    const w = layer.width * width * m.scaleMul;
    const h = layer.height * height * m.scaleMul;
    const rot = ((layer.rotation + m.dRotDeg) * Math.PI) / 180;

    ctx.globalAlpha = clamp(layer.opacity * m.opacityMul, 0, 1);
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    if (layer.glowBlur > 0.1) {
      ctx.shadowBlur = layer.glowBlur * unit;
      ctx.shadowColor = layer.glowColor || layer.fillColor;
    }

    const hw = w / 2;
    const hh = h / 2;

    const buildPath = () => {
      ctx.beginPath();
      switch (layer.shape) {
        case 'circle':
          ctx.ellipse(0, 0, Math.max(1, hw), Math.max(1, hh), 0, 0, TAU);
          break;
        case 'ring':
          ctx.ellipse(0, 0, Math.max(1, hw), Math.max(1, hh), 0, 0, TAU);
          break;
        case 'arch': {
          const r = Math.min(hw, hh * 0.92);
          ctx.moveTo(-hw, hh);
          ctx.lineTo(-hw, -hh + r);
          ctx.arc(0, -hh + r, r, Math.PI, 0, false);
          ctx.lineTo(hw, hh);
          ctx.closePath();
          break;
        }
        case 'double-arch': {
          const gap = w * 0.08;
          const aw = (w - gap) / 2;
          const r = Math.min(aw / 2, hh * 0.92);
          for (const side of [-1, 1]) {
            const cx = side * (aw / 2 + gap / 2);
            ctx.moveTo(cx - aw / 2, hh);
            ctx.lineTo(cx - aw / 2, -hh + r);
            ctx.arc(cx, -hh + r, r, Math.PI, 0, false);
            ctx.lineTo(cx + aw / 2, hh);
            ctx.closePath();
          }
          break;
        }
        case 'triangle': {
          ctx.moveTo(0, -hh);
          ctx.lineTo(hw, hh);
          ctx.lineTo(-hw, hh);
          ctx.closePath();
          break;
        }
        case 'hexagon': {
          const r = Math.min(hw, hh);
          for (let i = 0; i < 6; i++) {
            const ang = (i / 6) * TAU - Math.PI / 2;
            const px = Math.cos(ang) * r;
            const py = Math.sin(ang) * r;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          break;
        }
        case 'corner-brackets': {
          const len = Math.min(w, h) * 0.16;
          // Top-left
          ctx.moveTo(-hw, -hh + len);
          ctx.lineTo(-hw, -hh);
          ctx.lineTo(-hw + len, -hh);
          // Top-right
          ctx.moveTo(hw - len, -hh);
          ctx.lineTo(hw, -hh);
          ctx.lineTo(hw, -hh + len);
          // Bottom-right
          ctx.moveTo(hw, hh - len);
          ctx.lineTo(hw, hh);
          ctx.lineTo(hw - len, hh);
          // Bottom-left
          ctx.moveTo(-hw + len, hh);
          ctx.lineTo(-hw, hh);
          ctx.lineTo(-hw, hh - len);
          break;
        }
        case 'wave-divider': {
          ctx.moveTo(-hw, hh);
          ctx.lineTo(-hw, -hh * 0.15);
          ctx.bezierCurveTo(-hw * 0.35, -hh * 0.95, hw * 0.35, hh * 0.45, hw, -hh * 0.3);
          ctx.lineTo(hw, hh);
          ctx.closePath();
          break;
        }
        case 'crown': {
          ctx.moveTo(-hw, hh);
          ctx.lineTo(-hw, -hh * 0.25);
          ctx.lineTo(-hw * 0.48, hh * 0.2);
          ctx.lineTo(0, -hh);
          ctx.lineTo(hw * 0.48, hh * 0.2);
          ctx.lineTo(hw, -hh * 0.25);
          ctx.lineTo(hw, hh);
          ctx.closePath();
          break;
        }
        case 'dove': {
          // Minimalist graceful geometric sanctuary dove silhouette
          ctx.moveTo(-hw * 0.92, hh * 0.12);
          ctx.quadraticCurveTo(-hw * 0.42, -hh * 0.85, hw * 0.05, -hh * 0.3);
          ctx.quadraticCurveTo(hw * 0.38, -hh * 0.95, hw * 0.86, -hh * 0.72);
          ctx.quadraticCurveTo(hw * 0.48, -hh * 0.18, hw * 0.32, hh * 0.02);
          ctx.quadraticCurveTo(hw * 0.72, -hh * 0.05, hw * 0.92, hh * 0.22);
          ctx.quadraticCurveTo(hw * 0.45, hh * 0.28, hw * 0.18, hh * 0.26);
          ctx.quadraticCurveTo(-hw * 0.12, hh * 0.78, -hw * 0.78, hh * 0.88);
          ctx.quadraticCurveTo(-hw * 0.42, hh * 0.42, -hw * 0.92, hh * 0.12);
          ctx.closePath();
          break;
        }
        case 'cross': {
          const barW = Math.max(4, w * 0.24);
          const barH = Math.max(4, h * 0.14);
          const armY = -hh + h * 0.28;
          ctx.moveTo(-barW / 2, -hh);
          ctx.lineTo(barW / 2, -hh);
          ctx.lineTo(barW / 2, armY - barH / 2);
          ctx.lineTo(hw, armY - barH / 2);
          ctx.lineTo(hw, armY + barH / 2);
          ctx.lineTo(barW / 2, armY + barH / 2);
          ctx.lineTo(barW / 2, hh);
          ctx.lineTo(-barW / 2, hh);
          ctx.lineTo(-barW / 2, armY + barH / 2);
          ctx.lineTo(-hw, armY + barH / 2);
          ctx.lineTo(-hw, armY - barH / 2);
          ctx.lineTo(-barW / 2, armY - barH / 2);
          ctx.closePath();
          break;
        }
        case 'rounded-rect': {
          const rad = clamp((layer.cornerRadius / 100) * Math.min(hw, hh), 0, Math.min(hw, hh));
          ctx.roundRect(-hw, -hh, w, h, rad);
          break;
        }
        case 'diamond':
          ctx.moveTo(0, -hh);
          ctx.lineTo(hw, 0);
          ctx.lineTo(0, hh);
          ctx.lineTo(-hw, 0);
          ctx.closePath();
          break;
        case 'sunburst': {
          const rays = 12;
          const rOuter = Math.min(hw, hh);
          const rInner = rOuter * 0.18;
          for (let i = 0; i < rays; i++) {
            const ang = (i / rays) * TAU;
            ctx.moveTo(Math.cos(ang) * rInner, Math.sin(ang) * rInner);
            ctx.lineTo(Math.cos(ang) * rOuter, Math.sin(ang) * rOuter);
          }
          break;
        }
        case 'svg-path': {
          // Drawn separately via Path2D scaled from 0..100 viewBox
          break;
        }
      }
    };

    if (layer.shape === 'svg-path' && layer.svgPath.trim()) {
      ctx.save();
      ctx.scale(w / 100, h / 100);
      ctx.translate(-50, -50);
      try {
        const path2d = new Path2D(layer.svgPath);
        if (layer.fillType !== 'none') {
          ctx.fillStyle = layer.fillColor;
          ctx.fill(path2d);
        }
        if (layer.strokeWidth > 0) {
          ctx.strokeStyle = layer.strokeColor;
          ctx.lineWidth = (layer.strokeWidth * unit) / Math.max(w / 100, 0.01);
          if (layer.strokeDashed) ctx.setLineDash([6, 4]);
          ctx.stroke(path2d);
        }
      } catch {
        // Ignore malformed SVG path while user is typing
      }
      ctx.restore();
      return;
    }

    buildPath();

    if (layer.shape === 'sunburst' || layer.shape === 'corner-brackets') {
      ctx.strokeStyle = layer.strokeWidth > 0 ? layer.strokeColor : layer.fillColor;
      ctx.lineWidth = Math.max(1.5, layer.strokeWidth > 0 ? layer.strokeWidth : 2.5) * unit;
      ctx.lineCap = 'square';
      ctx.stroke();
      return;
    }

    if (layer.fillType !== 'none') {
      if (layer.fillType === 'solid') {
        ctx.fillStyle = layer.fillColor;
      } else if (layer.fillType === 'linear') {
        const a = (layer.fillAngle * Math.PI) / 180;
        const r = Math.max(hw, hh);
        const grad = ctx.createLinearGradient(
          -Math.cos(a) * r,
          -Math.sin(a) * r,
          Math.cos(a) * r,
          Math.sin(a) * r
        );
        grad.addColorStop(0, layer.fillColor);
        grad.addColorStop(1, layer.fillColor2);
        ctx.fillStyle = grad;
      } else {
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(hw, hh));
        grad.addColorStop(0, layer.fillColor);
        grad.addColorStop(0.55, layer.fillColor2);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
      }
      ctx.fill();
    }

    if (layer.strokeWidth > 0) {
      ctx.strokeStyle = layer.strokeColor;
      ctx.lineWidth = layer.strokeWidth * unit;
      if (layer.strokeDashed) {
        ctx.setLineDash([12 * unit, 9 * unit]);
      }
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }

  private drawTextLayer(
    ctx: CanvasRenderingContext2D,
    layer: TextLayer,
    width: number,
    height: number,
    unit: number,
    t: number
  ): void {
    const m = evaluateMotion(layer.motion, layer.motionAmount, layer.motionCycles, t);
    const cx = (layer.x + m.dx) * width;
    const cy = (layer.y + m.dy) * height;
    const rot = ((layer.rotation + m.dRotDeg) * Math.PI) / 180;
    const fontSize = Math.max(8, layer.fontSize * unit * m.scaleMul);

    ctx.globalAlpha = clamp(layer.opacity * m.opacityMul, 0, 1);
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    ctx.font = `${layer.italic ? 'italic ' : ''}${layer.fontWeight} ${fontSize}px ${layer.fontFamily}`;
    ctx.textAlign = layer.align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = layer.color;

    if (layer.shadowBlur > 0.1) {
      ctx.shadowBlur = layer.shadowBlur * unit;
      ctx.shadowColor = layer.shadowColor;
      ctx.shadowOffsetY = 4 * unit;
    }

    const content = layer.uppercase ? layer.text.toUpperCase() : layer.text;
    const lines = content.split('\n');
    const lineStep = fontSize * layer.lineHeight;
    const startY = -((lines.length - 1) * lineStep) / 2;

    const trackingPx = layer.letterSpacing * fontSize;
    const canLetterSpacing = 'letterSpacing' in ctx;

    if (canLetterSpacing) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${trackingPx}px`;
    }

    lines.forEach((line, i) => {
      const y = startY + i * lineStep;
      ctx.fillText(line, 0, y);
    });
  }

  private drawImageLayer(
    ctx: CanvasRenderingContext2D,
    layer: ImageLayer,
    width: number,
    height: number,
    unit: number,
    t: number
  ): void {
    const img = this.getImage(layer.src);
    if (!img) return;

    const m = evaluateMotion(layer.motion, layer.motionAmount, layer.motionCycles, t);
    const cx = (layer.x + m.dx) * width;
    const cy = (layer.y + m.dy) * height;
    const rot = ((layer.rotation + m.dRotDeg) * Math.PI) / 180;

    const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
    let drawW: number;
    let drawH: number;

    if (layer.fit === 'cover') {
      const canvasAspect = width / Math.max(1, height);
      if (imgAspect > canvasAspect) {
        drawH = height * layer.scale * m.scaleMul;
        drawW = drawH * imgAspect;
      } else {
        drawW = width * layer.scale * m.scaleMul;
        drawH = drawW / imgAspect;
      }
    } else {
      const baseW = Math.min(width, height * imgAspect);
      drawW = baseW * layer.scale * m.scaleMul;
      drawH = drawW / imgAspect;
    }

    ctx.globalAlpha = clamp(layer.opacity * m.opacityMul, 0, 1);
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    const filters: string[] = [];
    if (layer.blur > 0.1) filters.push(`blur(${(layer.blur * unit).toFixed(1)}px)`);
    if (Math.abs(layer.brightness - 1) > 0.01) filters.push(`brightness(${layer.brightness.toFixed(2)})`);
    if (Math.abs(layer.contrast - 1) > 0.01) filters.push(`contrast(${layer.contrast.toFixed(2)})`);
    if (Math.abs(layer.saturation - 1) > 0.01) filters.push(`saturate(${layer.saturation.toFixed(2)})`);
    if (filters.length > 0) ctx.filter = filters.join(' ');

    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  }

  private drawGlobalFX(
    ctx: CanvasRenderingContext2D,
    project: Project,
    width: number,
    height: number,
    t: number
  ): void {
    const { vignette, centerDim, grain, warmth } = project.fx;

    // Subtle color temperature wash
    if (Math.abs(warmth) > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = Math.abs(warmth) * 0.45;
      ctx.fillStyle = warmth > 0 ? '#ffb56b' : '#6cb4ff';
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // Center readability dimmer for lyrics & scripture
    if (centerDim > 0.005) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      const rOuter = Math.max(width, height) * 0.52;
      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        0,
        width * 0.5,
        height * 0.5,
        rOuter
      );
      grad.addColorStop(0, `rgba(0, 0, 0, ${(centerDim * 0.92).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(0, 0, 0, ${(centerDim * 0.45).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // Cinematic vignette
    if (vignette > 0.005) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      const maxDim = Math.max(width, height);
      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        maxDim * 0.24,
        width * 0.5,
        height * 0.5,
        maxDim * 0.68
      );
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(1, `rgba(0, 0, 0, ${clamp(vignette * 0.92, 0, 0.92).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // Seamless animated anti-banding film grain (eliminates 8-bit H.264 banding on LED walls)
    if (grain > 0.005) {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = clamp(grain * 0.55, 0, 0.28);
      const pattern = ctx.createPattern(this.grainCanvas, 'repeat');
      if (pattern) {
        const frameIndex = Math.round(t * 24);
        const ox = (frameIndex * 73) % 256;
        const oy = (frameIndex * 137) % 256;
        ctx.translate(-ox, -oy);
        ctx.fillStyle = pattern;
        ctx.fillRect(ox, oy, width, height);
      }
      ctx.restore();
    }
  }

  private drawLyricOverlay(
    ctx: CanvasRenderingContext2D,
    overlay: LyricOverlayConfig,
    width: number,
    height: number,
    unit: number
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    const fontSize = overlay.fontSize * unit;
    ctx.font = `700 ${fontSize}px ${overlay.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = overlay.color;

    if (overlay.shadow) {
      ctx.shadowBlur = 24 * unit;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.68)';
      ctx.shadowOffsetY = 4 * unit;
    }

    const raw = overlay.uppercase ? overlay.text.toUpperCase() : overlay.text;
    const lines = raw.split('\n');
    const step = fontSize * 1.28;
    const startY = height * 0.5 - ((lines.length - 1) * step) / 2;
    lines.forEach((line, idx) => ctx.fillText(line, width * 0.5, startY + idx * step));

    if (overlay.subtitle.trim()) {
      ctx.font = `500 ${fontSize * 0.34}px ${overlay.fontFamily}`;
      ctx.globalAlpha = 0.78;
      ctx.fillText(
        overlay.subtitle.toUpperCase(),
        width * 0.5,
        startY + lines.length * step + fontSize * 0.25
      );
    }
    ctx.restore();
  }

  /**
   * Computes WCAG contrast ratio between the lyric text color and the average
   * luminance of the canvas center where worship lyrics sit.
   */
  public sampleCenterContrast(canvas: HTMLCanvasElement, textHex: string): number {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || canvas.width < 10 || canvas.height < 10) return 1;
    try {
      const rw = Math.max(8, Math.round(canvas.width * 0.42));
      const rh = Math.max(8, Math.round(canvas.height * 0.28));
      const rx = Math.round((canvas.width - rw) / 2);
      const ry = Math.round((canvas.height - rh) / 2);
      const img = ctx.getImageData(rx, ry, rw, rh).data;

      const stride = Math.max(1, Math.floor(img.length / 4 / 800)) * 4;
      let lumSum = 0;
      let count = 0;
      const toLin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

      for (let i = 0; i < img.length; i += stride) {
        const r = toLin(img[i] / 255);
        const g = toLin(img[i + 1] / 255);
        const b = toLin(img[i + 2] / 255);
        lumSum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
        count++;
      }

      const bgLum = count > 0 ? lumSum / count : 0.02;
      const [tr, tg, tb] = hexToRgbNormalized(textHex);
      const fgLum = 0.2126 * toLin(tr) + 0.7152 * toLin(tg) + 0.0722 * toLin(tb);
      const light = Math.max(bgLum, fgLum);
      const dark = Math.min(bgLum, fgLum);
      return (light + 0.05) / (dark + 0.05);
    } catch {
      return 1;
    }
  }

  public dispose(): void {
    this.shaderEngine.dispose();
    this.imageCache.clear();
  }
}
