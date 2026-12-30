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
  | 'caustics'
  | 'starfield'
  | 'rings'
  | 'mesh'
  | 'horizon'
  | 'spotlights'
  | 'led-grid'
  | 'strobe-bars'
  | 'warp-tunnel'
  | 'horizon-grad'
  | 'dot-tunnel'
  | 'op-wave'
  | 'gold-parchment'
  | 'molten-silk'
  | 'starfall'
  | 'velvet-curtains'
  | 'candle-bokeh'
  | 'rect-tunnel'
  | 'paint-canvas'
  | 'fluted-glass'
  | 'chromatic-bloom'
  | 'storm-ocean'
  | 'king-star'
  | 'light-streaks'
  | 'solar-orb'
  | 'chrome-fold'
  | 'sky-clouds'
  | 'glitter-warp'
  | 'ember-rain';

export type KineticKind =
  | 'marquee'
  | 'matrix-word'
  | 'editorial-stack'
  | 'radial-ring'
  | 'arch-wall'
  | 'ticker-frame'
  | 'hymnal-sheet';

export type MatrixFillStyle = 'micro-text' | 'dots' | 'bars';

export type ShapeKind =
  | 'circle'
  | 'ring'
  | 'arch'
  | 'double-arch'
  | 'cross'
  | 'neon-cross'
  | 'rounded-rect'
  | 'diamond'
  | 'triangle'
  | 'hexagon'
  | 'faceted-gem'
  | 'sunburst'
  | 'corner-brackets'
  | 'wave-divider'
  | 'crown'
  | 'dove'
  | 'svg-path';

export type MotionPreset =
  | 'none'
  | 'breathe'
  | 'float'
  | 'orbit'
  | 'spin'
  | 'pulse';

export interface ColorStop {
  id: string;
  color: string;
  position: number; // 0..100
}

export type BackgroundMode = 'solid' | 'linear' | 'radial' | 'mesh';

export interface BackgroundConfig {
  mode: BackgroundMode;
  solidColor: string;
  stops: ColorStop[];
  angle: number; // degrees for linear (0..360)
  centerX: number; // 0..1 for radial
  centerY: number; // 0..1 for radial
  radius: number; // 0.2..1.8 for radial
  meshColors: [string, string, string, string];
  meshSoftness: number; // 0.2..1.0
}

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
  /** Integer number of seamless loop cycles over project duration (1..16) */
  cycles: number;
  scale: number; // 0.1..5.0 (typeable beyond)
  intensity: number; // 0.0..5.0
  softness: number; // 0.0..2.0
  angle: number; // degrees -180..180
  originX: number; // normalized (-1.0..2.0, typeable beyond)
  originY: number; // normalized (-1.0..2.0, typeable beyond)
  density: number; // 0.05..2.5
  seed: number; // 0..100
  transparent: boolean; // if true, shader outputs alpha so it composites over layers beneath
  reverse?: boolean; // optional loop direction flip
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

export interface KineticLayer extends BaseLayer {
  type: 'kinetic';
  style: KineticKind;
  /** Main display word or phrase (for marquee, matrix-word, radial-ring, or line 1 of editorial) */
  text: string;
  /** Optional secondary line or micro-text fill pattern string */
  secondaryText: string;
  fontFamily: string;
  fontWeight: number;
  color: string;
  accentColor: string;
  /** Fill style for matrix-word LED mask */
  matrixFill: MatrixFillStyle;
  /** Alternating hollow outlined rows for marquee */
  outlineAlternate: boolean;
  /** Subtle uppercase transform */
  uppercase: boolean;
  /** Italic style */
  italic: boolean;
  /** Row count for marquee (3..12) or ring count for radial-ring (1..3) */
  rows: number;
  /** Scale multiplier (0.4..2.2) */
  scale: number;
  /** Rotation angle in degrees (-45..45 for marquee, -180..180 general) */
  angle: number;
  /** Horizontal/vertical wave warp amount (0..1) */
  warp: number;
  /** Gap spacing between repetitions (0.1..1.5) */
  spacing: number;
  /** Normalized center X/Y (0..1) */
  x: number;
  y: number;
  /** Glow blur at 1920 reference width */
  glowBlur: number;
  /** Integer seamless cycles over loop duration (1..4) */
  cycles: number;
  /** Reverse scroll/rotation direction */
  reverse: boolean;
}

export type Layer = ShaderLayer | ShapeLayer | TextLayer | ImageLayer | KineticLayer;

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
  /** Legacy base hex color (kept synced with background.solidColor) */
  backgroundColor: string;
  /** Full custom background designer config */
  background?: BackgroundConfig;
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
