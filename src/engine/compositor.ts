import { resolveBackground } from '../data/presets';
import type {
  BackgroundConfig,
  BlendMode,
  ImageLayer,
  KineticLayer,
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
  private kineticCanvas: HTMLCanvasElement;
  private kineticCtx: CanvasRenderingContext2D | null;

  constructor() {
    this.shaderEngine = new ShaderEngine();
    this.grainCanvas = this.createGrainTile(256);
    this.scratchCanvas = document.createElement('canvas');
    this.scratchCtx = this.scratchCanvas.getContext('2d', { willReadFrequently: true });
    this.kineticCanvas = document.createElement('canvas');
    this.kineticCtx = this.kineticCanvas.getContext('2d');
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
      } else if (layer.type === 'kinetic') {
        this.drawKineticLayer(ctx, layer, width, height, unit, t);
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
        case 'neon-cross': {
          // Hollow glowing double-wall neon tube cross
          const barW = Math.max(6, w * 0.2);
          const barH = Math.max(6, h * 0.12);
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
        case 'faceted-gem': {
          // Low-poly geometric ornament / faceted icosahedron silhouette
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

    if (layer.shape === 'neon-cross') {
      const tubeColor = layer.strokeColor || '#f8fafc';
      const glowCol = layer.glowColor || '#cbd5e1';
      ctx.lineJoin = 'round';
      // Wide outer bloom halo
      ctx.strokeStyle = glowCol;
      ctx.lineWidth = Math.max(8, layer.strokeWidth * 3.8) * unit;
      ctx.shadowBlur = Math.max(24, layer.glowBlur * 1.4) * unit;
      ctx.shadowColor = glowCol;
      ctx.globalAlpha = clamp(layer.opacity * m.opacityMul * 0.42, 0, 1);
      ctx.stroke();
      // Mid luminous tube body
      ctx.strokeStyle = tubeColor;
      ctx.lineWidth = Math.max(4, layer.strokeWidth * 1.8) * unit;
      ctx.shadowBlur = Math.max(12, layer.glowBlur * 0.7) * unit;
      ctx.globalAlpha = clamp(layer.opacity * m.opacityMul * 0.85, 0, 1);
      ctx.stroke();
      // Hot crisp inner filament core
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.5, layer.strokeWidth * 0.65) * unit;
      ctx.shadowBlur = 0;
      ctx.globalAlpha = clamp(layer.opacity * m.opacityMul, 0, 1);
      ctx.stroke();
      return;
    }

    if (layer.shape === 'faceted-gem') {
      // Draw shaded hexagonal ornament facets
      const r = Math.min(hw, hh);
      const pts: [number, number][] = [];
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * TAU - Math.PI / 2;
        pts.push([Math.cos(ang) * r, Math.sin(ang) * r]);
      }
      const base = layer.fillColor || '#c27a6e';
      const shade = layer.fillColor2 || '#4a2622';
      const facetAlphas = [0.95, 0.72, 0.48, 0.36, 0.62, 0.84];
      for (let i = 0; i < 6; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % 6];
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? base : shade;
        ctx.globalAlpha = clamp(layer.opacity * m.opacityMul * facetAlphas[i], 0, 1);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = Math.max(0.8, unit * 1.2);
        ctx.stroke();
      }
      // Subtle top ribbon loop
      ctx.beginPath();
      ctx.moveTo(-r * 0.14, -r * 1.02);
      ctx.lineTo(0, -r * 1.26);
      ctx.lineTo(r * 0.14, -r * 1.02);
      ctx.strokeStyle = layer.strokeColor || '#e2c290';
      ctx.lineWidth = Math.max(1.5, 2.2 * unit);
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

  private drawKineticLayer(
    ctx: CanvasRenderingContext2D,
    layer: KineticLayer,
    width: number,
    height: number,
    unit: number,
    t: number
  ): void {
    const wrappedT = ((t % 1) + 1) % 1;
    const cycles = Math.max(1, Math.round(layer.cycles));
    const phase = TAU * wrappedT * cycles;
    const dirSign = layer.reverse ? -1 : 1;
    const rawText = (layer.text ?? '').trim();
    if (!rawText) return;
    const displayText = layer.uppercase ? rawText.toUpperCase() : rawText;

    if (layer.style === 'marquee') {
      ctx.save();
      ctx.translate(layer.x * width, layer.y * height);
      ctx.rotate((layer.angle * Math.PI) / 180);

      const rows = Math.max(3, Math.min(12, Math.round(layer.rows)));
      const diag = Math.sqrt(width * width + height * height) * 1.15;
      const fontSize = Math.max(18, (height / rows) * 0.82 * layer.scale);
      const lineStep = fontSize * (0.94 + layer.spacing * 0.28);
      const totalH = (rows - 1) * lineStep;

      ctx.font = `${layer.italic ? 'italic ' : ''}${layer.fontWeight} ${fontSize}px ${layer.fontFamily}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      const phrase = `${displayText}  `;
      const gapExtra = fontSize * Math.max(0.08, layer.spacing * 0.42);
      const unitW = Math.max(fontSize * 1.5, ctx.measureText(phrase).width + gapExtra);
      const copies = Math.ceil(diag / unitW) + 3;

      if (layer.glowBlur > 0.2) {
        ctx.shadowBlur = layer.glowBlur * unit;
        ctx.shadowColor = layer.accentColor || layer.color;
      }

      for (let r = 0; r < rows; r++) {
        const baseY = -totalH / 2 + r * lineStep;
        const rowDir = (r % 2 === 0 ? 1 : -1) * dirSign;
        const shift = ((rowDir * wrappedT * cycles) % 1 + 1) % 1;
        const startX = -diag / 2 - shift * unitW;
        const isOutline = layer.outlineAlternate && r % 2 === 1;

        for (let c = 0; c < copies; c++) {
          const px = startX + c * unitW;
          const waveY =
            layer.warp > 0.01
              ? Math.sin((px / Math.max(1, width)) * Math.PI * 1.65 + phase * rowDir * 0.5 + r * 0.35) *
                fontSize *
                layer.warp *
                0.75
              : 0;

          if (isOutline) {
            ctx.strokeStyle = layer.accentColor || layer.color;
            ctx.lineWidth = Math.max(1.2, fontSize * 0.028);
            ctx.strokeText(displayText, px, baseY + waveY);
          } else {
            ctx.fillStyle = layer.color;
            ctx.fillText(displayText, px, baseY + waveY);
          }
        }
      }
      ctx.restore();
      return;
    }

    if (layer.style === 'matrix-word') {
      // Render scrolling micro-text / LED dots / brick bars masked inside a giant hero word
      if (this.kineticCanvas.width !== width || this.kineticCanvas.height !== height) {
        this.kineticCanvas.width = width;
        this.kineticCanvas.height = height;
      }
      const kctx = this.kineticCtx;
      if (!kctx) return;

      kctx.save();
      kctx.clearRect(0, 0, width, height);
      kctx.globalCompositeOperation = 'source-over';
      kctx.globalAlpha = 1;

      const fillMode = layer.matrixFill || 'micro-text';

      if (fillMode === 'micro-text') {
        const microBase = ((layer.secondaryText ?? '').trim() || `${displayText} ·`) + '  ';
        const microStr = layer.uppercase ? microBase.toUpperCase() : microBase;
        const cellH = Math.max(6, Math.round(18 * unit * Math.max(0.55, 1.4 - layer.spacing * 0.5)));
        kctx.font = `700 ${Math.round(cellH * 0.85)}px 'IBM Plex Mono', monospace`;
        kctx.textBaseline = 'middle';
        kctx.textAlign = 'left';
        const chunkW = Math.max(60 * unit, kctx.measureText(microStr).width);
        const rows = Math.ceil(height / cellH) + 1;
        const cols = Math.ceil(width / chunkW) + 3;

        for (let r = 0; r < rows; r++) {
          const y = r * cellH + cellH / 2;
          const rowDir = (r % 2 === 0 ? 1 : -1) * dirSign;
          const shift = ((rowDir * wrappedT * cycles + r * 0.13) % 1 + 1) % 1;
          const lum = 0.68 + 0.32 * Math.sin(phase + r * 0.55);
          kctx.fillStyle = r % 3 === 0 ? layer.accentColor || layer.color : layer.color;
          kctx.globalAlpha = lum;
          for (let c = 0; c < cols; c++) {
            kctx.fillText(microStr, -shift * chunkW + c * chunkW, y);
          }
        }
      } else if (fillMode === 'dots') {
        const pitch = Math.max(6, Math.round(20 * unit * (0.65 + layer.spacing * 0.65)));
        const rad = pitch * 0.32;
        const cols = Math.ceil(width / pitch) + 1;
        const rows = Math.ceil(height / pitch) + 1;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const pulse = 0.5 + 0.5 * Math.sin(phase + c * 0.25 - r * 0.32);
            kctx.fillStyle = pulse > 0.65 ? layer.accentColor || layer.color : layer.color;
            kctx.globalAlpha = 0.45 + 0.55 * pulse;
            kctx.beginPath();
            kctx.arc(c * pitch + pitch * 0.5, r * pitch + pitch * 0.5, rad * (0.72 + 0.28 * pulse), 0, TAU);
            kctx.fill();
          }
        }
      } else {
        // Horizontal LED brick bars
        const rowH = Math.max(5, Math.round(14 * unit * (0.7 + layer.spacing * 0.5)));
        const barW = Math.max(18, Math.round(46 * unit));
        const gap = Math.max(3, Math.round(6 * unit));
        const rows = Math.ceil(height / rowH) + 1;
        const cols = Math.ceil(width / (barW + gap)) + 3;
        for (let r = 0; r < rows; r++) {
          const rowDir = (r % 2 === 0 ? 1 : -1) * dirSign;
          const shift = ((rowDir * wrappedT * cycles + r * 0.17) % 1 + 1) % 1;
          for (let c = 0; c < cols; c++) {
            const pulse = 0.4 + 0.6 * Math.sin(phase + c * 0.45 + r * 0.6);
            kctx.fillStyle = pulse > 0.7 ? layer.accentColor || layer.color : layer.color;
            kctx.globalAlpha = pulse;
            const x = -shift * (barW + gap) + c * (barW + gap);
            kctx.fillRect(x, r * rowH + 1, barW, Math.max(2, rowH * 0.68));
          }
        }
      }

      // Punch the giant hero word silhouette out of the matrix texture
      kctx.globalCompositeOperation = 'destination-in';
      kctx.globalAlpha = 1;
      const baseFontSize = Math.min(height * 0.72, width * 0.34) * layer.scale;
      kctx.font = `${layer.italic ? 'italic ' : ''}${layer.fontWeight} ${baseFontSize}px ${layer.fontFamily}`;
      kctx.textAlign = 'center';
      kctx.textBaseline = 'middle';

      // Auto-fit so long words like "HALLELUJAH" stay framed cleanly inside the LED wall
      const measuredW = Math.max(1, kctx.measureText(displayText).width);
      const fitScale = Math.min(1.2, (width * 0.88 * Math.min(1.15, layer.scale)) / measuredW);
      const finalFontSize = Math.max(24, baseFontSize * fitScale);

      kctx.save();
      kctx.translate(layer.x * width, layer.y * height);
      kctx.rotate((layer.angle * Math.PI) / 180);
      kctx.font = `${layer.italic ? 'italic ' : ''}${layer.fontWeight} ${finalFontSize}px ${layer.fontFamily}`;
      kctx.fillStyle = '#ffffff';
      kctx.fillText(displayText, 0, 0);
      kctx.restore();
      kctx.restore();

      // Composite onto main stage with crisp glow
      ctx.save();
      if (layer.glowBlur > 0.2) {
        ctx.shadowBlur = layer.glowBlur * unit;
        ctx.shadowColor = layer.accentColor || layer.color;
      }
      ctx.drawImage(this.kineticCanvas, 0, 0, width, height);
      ctx.restore();
      return;
    }

    if (layer.style === 'editorial-stack') {
      // Dramatic stacked high-contrast serif display (like "BACKGROUND / WORSHIP")
      const breathe = 1 + Math.sin(phase) * 0.018 * Math.max(0.2, layer.warp + 0.5);
      ctx.save();
      ctx.translate(layer.x * width, layer.y * height);
      ctx.rotate((layer.angle * Math.PI) / 180);
      ctx.scale(breathe, breathe);

      const line1 = displayText;
      const line2 = layer.secondaryText
        ? layer.uppercase
          ? layer.secondaryText.toUpperCase()
          : layer.secondaryText
        : '';

      const f1 = Math.max(20, 152 * unit * layer.scale);
      const f2 = Math.max(24, 188 * unit * layer.scale);
      const tracking = (layer.spacing - 0.5) * 0.14;
      const canLS = 'letterSpacing' in ctx;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (layer.glowBlur > 0.2) {
        ctx.shadowBlur = layer.glowBlur * unit;
        ctx.shadowColor = layer.accentColor || 'rgba(0,0,0,0.6)';
      }

      if (line2) {
        if (canLS) {
          (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${tracking * f1}px`;
        }
        ctx.font = `${layer.italic ? 'italic ' : ''}${Math.min(700, layer.fontWeight)} ${f1 * 0.68}px ${layer.fontFamily}`;
        ctx.fillStyle = layer.color;
        ctx.fillText(line1, 0, -f2 * 0.36);

        if (canLS) {
          (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${tracking * f2}px`;
        }
        ctx.font = `${layer.italic ? 'italic ' : ''}${layer.fontWeight} ${f2}px ${layer.fontFamily}`;
        ctx.fillStyle = layer.accentColor || layer.color;
        ctx.fillText(line2, 0, f2 * 0.22);
      } else {
        if (canLS) {
          (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${tracking * f2}px`;
        }
        ctx.font = `${layer.italic ? 'italic ' : ''}${layer.fontWeight} ${f2}px ${layer.fontFamily}`;
        ctx.fillStyle = layer.color;
        ctx.fillText(line1, 0, 0);
      }
      ctx.restore();
      return;
    }

    if (layer.style === 'arch-wall') {
      // Concentric sanctuary arches traced by seamlessly scrolling worship text ("ALPHA AND OMEGA")
      ctx.save();
      ctx.translate(layer.x * width, layer.y * height);
      ctx.rotate((layer.angle * Math.PI) / 180);

      const archCount = Math.max(3, Math.min(9, Math.round(layer.rows)));
      const baseHalfW = Math.min(width, height) * 0.16 * layer.scale;
      const stepW = (Math.max(width, height) * 0.055) * (0.72 + layer.spacing * 0.45) * Math.min(1.3, layer.scale);
      const phrase = `${displayText}  ·  `;

      if (layer.glowBlur > 0.2) {
        ctx.shadowBlur = layer.glowBlur * unit;
        ctx.shadowColor = layer.accentColor || layer.color;
      }

      // Helper sampling position + tangent angle along an inverted U sanctuary arch
      const sampleArchPoint = (sDist: number, hw: number, bottomY: number, straightH: number) => {
        const arcLen = Math.PI * hw;
        if (sDist < straightH) {
          // Left pillar moving upward
          return { px: -hw, py: bottomY - sDist, ang: -Math.PI / 2 };
        }
        const rem = sDist - straightH;
        if (rem < arcLen) {
          // Semicircle top clockwise from PI to 0
          const theta = Math.PI - (rem / arcLen) * Math.PI;
          return {
            px: Math.cos(theta) * hw,
            py: bottomY - straightH - Math.sin(theta) * hw,
            ang: Math.PI / 2 - theta,
          };
        }
        // Right pillar moving downward
        const down = rem - arcLen;
        return { px: hw, py: bottomY - straightH + down, ang: Math.PI / 2 };
      };

      for (let a = 0; a < archCount; a++) {
        const hw = baseHalfW + a * stepW;
        const straightH = height * 0.62 + a * stepW * 0.18;
        const bottomY = height * 0.56;
        const perimeter = straightH * 2 + Math.PI * hw;
        const fSize = Math.max(10, (22 + a * 2.5) * unit * Math.min(1.4, layer.scale));

        ctx.font = `${layer.italic ? 'italic ' : ''}${layer.fontWeight} ${fSize}px ${layer.fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const charStep = fSize * (0.64 + layer.spacing * 0.12);
        const rawCount = Math.max(phrase.length, Math.floor(perimeter / charStep));
        // Round to whole phrase repeats so arches never collide mid-word at the seam
        const repeats = Math.max(1, Math.round(rawCount / phrase.length));
        const charCount = repeats * phrase.length;
        const exactStep = perimeter / charCount;
        const archDir = (a % 2 === 0 ? 1 : -1) * dirSign;
        const scrollPx = ((archDir * wrappedT * cycles) % 1 + 1) % 1 * (exactStep * phrase.length);

        const lum = a === 0 ? 1 : Math.max(0.28, 0.92 - a * 0.1);
        ctx.fillStyle = a % 2 === 0 ? layer.color : layer.accentColor || layer.color;
        ctx.globalAlpha = clamp(layer.opacity * lum, 0.12, 1);

        for (let i = 0; i < charCount; i++) {
          const ch = phrase[i % phrase.length];
          if (ch === ' ') continue;
          const s = ((i * exactStep + scrollPx) % perimeter + perimeter) % perimeter;
          const pt = sampleArchPoint(s, hw, bottomY, straightH);
          ctx.save();
          ctx.translate(pt.px, pt.py);
          ctx.rotate(pt.ang);
          ctx.fillText(ch, 0, 0);
          ctx.restore();
        }
      }
      ctx.restore();
      return;
    }

    if (layer.style === 'ticker-frame') {
      // Rounded stage frame with scrolling perimeter marquee ticker + bold center headline
      ctx.save();
      ctx.translate(layer.x * width, layer.y * height);
      ctx.rotate((layer.angle * Math.PI) / 180);

      const fw = width * 0.72 * clamp(layer.scale, 0.4, 1.35);
      const fh = height * 0.62 * clamp(layer.scale, 0.4, 1.45);
      const rad = Math.min(fw, fh) * 0.16;

      // Subtle rounded frame outline
      ctx.beginPath();
      ctx.roundRect(-fw / 2, -fh / 2, fw, fh, rad);
      ctx.fillStyle = 'rgba(20, 20, 18, 0.35)';
      ctx.fill();
      ctx.strokeStyle = layer.accentColor || '#a8a29e';
      ctx.lineWidth = Math.max(1.5, 2.4 * unit);
      ctx.stroke();

      // Top & bottom clipped scrolling marquee ticker strips
      const tickerMsg = `${displayText}   ·   `;
      const tickerSize = Math.max(10, 22 * unit * layer.scale);
      ctx.font = `600 ${tickerSize}px 'IBM Plex Mono', monospace`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const tickerW = Math.max(80 * unit, ctx.measureText(tickerMsg).width);
      const count = Math.ceil(fw / tickerW) + 3;

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(-fw / 2 + rad * 0.45, -fh / 2, fw - rad * 0.9, fh, 0);
      ctx.clip();
      const shiftTop = (((dirSign * wrappedT * cycles) % 1) + 1) % 1;
      const shiftBot = (((-dirSign * wrappedT * cycles) % 1) + 1) % 1;
      ctx.fillStyle = layer.accentColor || layer.color;
      ctx.globalAlpha = clamp(layer.opacity * 0.72, 0.1, 1);
      for (let i = 0; i < count; i++) {
        ctx.fillText(tickerMsg, -fw / 2 - shiftTop * tickerW + i * tickerW, -fh / 2 + 22 * unit);
        ctx.fillText(tickerMsg, -fw / 2 - shiftBot * tickerW + i * tickerW, fh / 2 - 22 * unit);
      }
      ctx.restore();

      // Hero center stacked title
      const lines = (layer.secondaryText ? `${displayText}\n${layer.uppercase ? layer.secondaryText.toUpperCase() : layer.secondaryText}` : displayText).split('\n');
      const heroSize = Math.max(24, (lines.length > 1 ? 106 : 130) * unit * layer.scale);
      ctx.font = `${layer.italic ? 'italic ' : ''}${layer.fontWeight} ${heroSize}px ${layer.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = layer.color;
      ctx.globalAlpha = clamp(layer.opacity, 0, 1);
      if (layer.glowBlur > 0.2) {
        ctx.shadowBlur = layer.glowBlur * unit;
        ctx.shadowColor = layer.accentColor || layer.color;
      }
      const step = heroSize * 1.04;
      const sy = -((lines.length - 1) * step) / 2;
      lines.forEach((ln, idx) => ctx.fillText(ln, 0, sy + idx * step));
      ctx.restore();
      return;
    }

    if (layer.style === 'hymnal-sheet') {
      // Vintage scrolling golden sheet-music staves & notes (100% seamless loop)
      ctx.save();
      const staffCount = 6;
      const staffH = height / 4.2;
      const totalH = staffCount * staffH;
      const scrollY = wrappedT * cycles * totalH * dirSign;
      const lineGap = 11 * unit * Math.max(0.7, layer.scale);
      const gold = layer.color || '#d4a359';
      const bright = layer.accentColor || '#f5deb3';
      const lyricWords = displayText.split(/\s+/).filter(Boolean);
      const lyricFontSize = Math.max(6, 18 * unit);

      if (layer.glowBlur > 0.2) {
        ctx.shadowBlur = layer.glowBlur * unit;
        ctx.shadowColor = gold;
      }

      for (let s = 0; s < staffCount; s++) {
        const baseY = (((s * staffH + scrollY) % totalH) + totalH) % totalH - staffH;
        const fade = Math.sin(clamp((baseY + lineGap * 2) / Math.max(1, height), 0, 1) * Math.PI);
        if (fade <= 0.04) continue;

        ctx.globalAlpha = clamp(layer.opacity * (0.28 + 0.65 * fade), 0.05, 1);
        ctx.strokeStyle = gold;
        ctx.lineWidth = Math.max(1, 1.5 * unit);

        // 5 horizontal staff lines
        for (let l = 0; l < 5; l++) {
          const ly = baseY + l * lineGap;
          ctx.beginPath();
          ctx.moveTo(width * 0.06, ly);
          ctx.lineTo(width * 0.94, ly);
          ctx.stroke();
        }

        // Measure barlines
        const bars = 4;
        for (let b = 0; b <= bars; b++) {
          const bx = width * (0.08 + (b / bars) * 0.84);
          ctx.beginPath();
          ctx.moveTo(bx, baseY);
          ctx.lineTo(bx, baseY + lineGap * 4);
          ctx.stroke();
        }

        // Seeded noteheads + stems + sequential lyric words
        const notes = 18;
        ctx.fillStyle = bright;
        for (let n = 0; n < notes; n++) {
          const seed = Math.sin((s + 12) * 19.3 + n * 7.7) * 43758.5453;
          const rnd = seed - Math.floor(seed);
          const nx = width * (0.11 + (n / notes) * 0.8);
          const slot = Math.floor(rnd * 7) - 1;
          const ny = baseY + slot * (lineGap * 0.5);
          ctx.beginPath();
          ctx.ellipse(nx, ny, lineGap * 0.56, lineGap * 0.42, -0.35, 0, TAU);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(nx + lineGap * 0.48, ny);
          ctx.lineTo(nx + lineGap * 0.48, ny - lineGap * 2.5);
          ctx.stroke();
          if (n % 3 === 1 && lyricWords.length > 0 && unit >= 0.25) {
            const wordIdx = Math.floor(n / 3);
            ctx.font = `italic 500 ${lyricFontSize}px 'Cormorant Garamond', serif`;
            ctx.textAlign = 'center';
            ctx.fillText(lyricWords[wordIdx % lyricWords.length], nx, baseY + lineGap * 5.8);
          }
        }
      }
      ctx.restore();
      return;
    }

    // radial-ring: concentric rotating LED halo text rings
    ctx.save();
    ctx.translate(layer.x * width, layer.y * height);
    ctx.rotate((layer.angle * Math.PI) / 180);
    const rings = Math.max(1, Math.min(3, Math.round(layer.rows)));
    const baseRadius = Math.min(width, height) * 0.26 * layer.scale;
    const phrase = `${displayText} · `.repeat(2);
    const chars = [...phrase];

    if (layer.glowBlur > 0.2) {
      ctx.shadowBlur = layer.glowBlur * unit;
      ctx.shadowColor = layer.accentColor || layer.color;
    }

    for (let ring = 0; ring < rings; ring++) {
      const r = baseRadius + ring * (72 * unit * (0.7 + layer.spacing * 0.5));
      const fSize = Math.max(10, (38 - ring * 5) * unit * Math.min(1.4, layer.scale));
      const ringDir = (ring % 2 === 0 ? 1 : -1) * dirSign;
      const rotBase = ringDir * phase;

      ctx.font = `${layer.italic ? 'italic ' : ''}${layer.fontWeight} ${fSize}px ${layer.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ring % 2 === 1 ? layer.accentColor || layer.color : layer.color;

      const step = TAU / Math.max(1, chars.length);
      for (let i = 0; i < chars.length; i++) {
        const a = rotBase + i * step;
        ctx.save();
        ctx.rotate(a);
        ctx.translate(0, -r);
        ctx.fillText(chars[i], 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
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
