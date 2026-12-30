export type BlendMode =
  | 'normal'
  | 'screen'
  | 'lighter'
  | 'overlay'
  | 'soft-light'
  | 'multiply'
  | 'color-dodge'
  | 'hard-light'
  | 'difference';

export type ShaderKind =
  | 'aurora'
  | 'liquid'
  | 'rays'
  | 'particles'
  | 'waves'
  | 'nebula'
  | 'caustics';

export type ShapeKind =
  | 'circle'
  | 'ring'
  | 'arch'
  | 'cross'
  | 'rounded-rect'
  | 'diamond'
  | 'sunburst'
  | 'svg-path';

export type MotionPreset =
  | 'none'
  | 'breathe'
  | 'float'
  | 'orbit'
  | 'spin'
  | 'pulse';

export interface BaseLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..1
  blendMode: BlendMode;
}

export interface ShaderLayer extends BaseLayer {
  type: 'shader';
  shader: ShaderKind;
  colors: [string, string, string, string];
  /** Integer number of seamless loop cycles over project duration (1, 2, 3...) */
  cycles: number;
  scale: number; // 0.3..3.0
  intensity: number; // 0.1..2.0
  softness: number; // 0.0..1.0
  angle: number; // degrees -180..180
  originX: number; // 0..1 (normalized)
  originY: number; // 0..1 (normalized)
  density: number; // 0.1..1.0 (particles/rays count)
  seed: number; // 0..100
  transparent: boolean; // if true, shader outputs alpha so it composites over layers beneath
}

export interface ShapeLayer extends BaseLayer {
  type: 'shape';
  shape: ShapeKind;
  /** Normalized center position 0..1 */
  x: number;
  y: number;
  /** Normalized width/height relative to canvas width/height */
  width: number;
  height: number;
  /** Preserve aspect ratio relative to canvas shorter side when rendering symmetric shapes */
  rotation: number; // degrees
  fillType: 'solid' | 'linear' | 'radial' | 'none';
  fillColor: string;
  fillColor2: string;
  fillAngle: number;
  strokeWidth: number; // pixels at 1920 reference width
  strokeColor: string;
  strokeDashed: boolean;
  cornerRadius: number; // 0..100
  glowBlur: number; // pixels at 1920 reference width
  glowColor: string;
  svgPath: string;
  motion: MotionPreset;
  motionAmount: number; // 0..1
  motionCycles: number; // integer 1..4
}

export interface TextLayer extends BaseLayer {
  type: 'text';
  text: string;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  rotation: number; // degrees
  fontFamily: string;
  fontWeight: number;
  fontSize: number; // pixels at 1920 reference width
  letterSpacing: number; // em
  lineHeight: number; // multiplier
  align: 'left' | 'center' | 'right';
  color: string;
  italic: boolean;
  uppercase: boolean;
  shadowBlur: number; // pixels at 1920 reference width
  shadowColor: string;
  motion: MotionPreset;
  motionAmount: number;
  motionCycles: number;
}

export interface ImageLayer extends BaseLayer {
  type: 'image';
  src: string; // data URL or object URL
  fileName: string;
  naturalWidth: number;
  naturalHeight: number;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  scale: number; // relative fit scale 0.05..4
  rotation: number; // degrees
  fit: 'contain' | 'cover';
  blur: number; // px at 1920 ref
  brightness: number; // 0..2
  contrast: number; // 0..2
  saturation: number; // 0..2
  motion: MotionPreset;
  motionAmount: number;
  motionCycles: number;
}

export type Layer = ShaderLayer | ShapeLayer | TextLayer | ImageLayer;

export interface GlobalFX {
  /** Subtle radial darkening around edges (0..1) */
  vignette: number;
  /** Center dimmer to improve worship lyric readability (0..0.85) */
  centerDim: number;
  /** Animated anti-banding film grain (0..0.35) */
  grain: number;
  /** Global color grading */
  brightness: number; // 0.5..1.5
  contrast: number; // 0.5..1.5
  saturation: number; // 0..2
  /** Soft bloom/glow blur feel on top (not destructive) */
  warmth: number; // -1..1 (cool to warm tint)
}

export interface LyricOverlayConfig {
  enabled: boolean;
  sampleId: string;
  text: string;
  subtitle: string;
  fontFamily: string;
  fontSize: number; // px at 1920 ref
  color: string;
  uppercase: boolean;
  shadow: boolean;
  showSafeZones: boolean;
  showGrid: boolean;
  includeInExport: boolean;
}

export interface Project {
  id: string;
  name: string;
  width: number;
  height: number;
  duration: number; // seconds (5, 10, 15, 20, 30)
  fps: 30 | 60;
  backgroundColor: string;
  /** Layers ordered bottom (index 0) to top (last index) */
  layers: Layer[];
  fx: GlobalFX;
  lyricOverlay: LyricOverlayConfig;
  updatedAt: number;
}

export interface ExportOptions {
  format: 'mp4' | 'webm' | 'png' | 'jpg';
  width: number;
  height: number;
  fps: 30 | 60;
  duration: number;
  bitrateMbps: number;
  includeLyricOverlay: boolean;
  jpgQuality: number;
}

export interface ExportProgress {
  phase: 'preparing' | 'rendering' | 'encoding' | 'finalizing' | 'done' | 'error' | 'cancelled';
  currentFrame: number;
  totalFrames: number;
  percent: number;
  etaSeconds: number | null;
  message: string;
  encoderLabel?: string;
}

export interface PresetDefinition {
  id: string;
  name: string;
  mood: string;
  thumbnailGradient: string;
  build: () => Omit<Project, 'id' | 'updatedAt'>;
}
