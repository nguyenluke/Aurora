import type {
  BackgroundConfig,
  BlendMode,
  GlobalFX,
  ImageLayer,
  KineticKind,
  KineticLayer,
  LyricOverlayConfig,
  MotionPreset,
  PresetDefinition,
  Project,
  ShaderKind,
  ShaderLayer,
  ShapeKind,
  ShapeLayer,
  TextLayer,
} from '../types/project';
import { createId } from '../utils/id';

export function createDefaultBackground(solidColor = '#060b16'): BackgroundConfig {
  return {
    mode: 'solid',
    solidColor,
    stops: [
      { id: 'bg_s0', color: solidColor, position: 0 },
      { id: 'bg_s1', color: '#13283d', position: 52 },
      { id: 'bg_s2', color: '#0c1824', position: 100 },
    ],
    angle: 135,
    centerX: 0.5,
    centerY: 0.42,
    radius: 0.95,
    meshColors: ['#060b16', '#0d3b4c', '#18304d', '#09111f'],
    meshSoftness: 0.72,
  };
}

export function resolveBackground(project: Project): BackgroundConfig {
  if (project.background) return project.background;
  return createDefaultBackground(project.backgroundColor || '#060b16');
}

export const BACKGROUND_GRADIENT_SWATCHES: {
  name: string;
  config: Partial<BackgroundConfig>;
}[] = [
  {
    name: 'Midnight Teal',
    config: {
      mode: 'radial',
      centerX: 0.5,
      centerY: 0.2,
      radius: 1.0,
      stops: [
        { id: 'g1', color: '#0f3644', position: 0 },
        { id: 'g2', color: '#081826', position: 55 },
        { id: 'g3', color: '#04080e', position: 100 },
      ],
    },
  },
  {
    name: 'Warm Obsidian',
    config: {
      mode: 'linear',
      angle: 160,
      stops: [
        { id: 'w1', color: '#1c120b', position: 0 },
        { id: 'w2', color: '#0f0c09', position: 55 },
        { id: 'w3', color: '#070605', position: 100 },
      ],
    },
  },
  {
    name: 'Dusk Indigo',
    config: {
      mode: 'mesh',
      meshColors: ['#090814', '#261b47', '#132a47', '#080c18'],
      meshSoftness: 0.78,
    },
  },
  {
    name: 'Ember Horizon',
    config: {
      mode: 'linear',
      angle: 180,
      stops: [
        { id: 'e1', color: '#0c0809', position: 0 },
        { id: 'e2', color: '#2b1210', position: 62 },
        { id: 'e3', color: '#592313', position: 100 },
      ],
    },
  },
  {
    name: 'Graphite Matte',
    config: {
      mode: 'radial',
      centerX: 0.5,
      centerY: 0.45,
      radius: 1.15,
      stops: [
        { id: 'm1', color: '#23262c', position: 0 },
        { id: 'm2', color: '#111317', position: 60 },
        { id: 'm3', color: '#08090b', position: 100 },
      ],
    },
  },
  {
    name: 'Sanctuary Olive',
    config: {
      mode: 'mesh',
      meshColors: ['#070d0a', '#183326', '#102421', '#050807'],
      meshSoftness: 0.74,
    },
  },
];

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const lig = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Generates a dark stage-ready worship background harmony (high white-lyric legibility). */
export function generateDarkBackgroundHarmony(mode: BackgroundConfig['mode']): BackgroundConfig {
  const baseHue = Math.floor(Math.random() * 360);
  const spread = 24 + Math.floor(Math.random() * 55);
  const c0 = hslToHex(baseHue, 0.42, 0.05);
  const c1 = hslToHex(baseHue + spread * 0.6, 0.52, 0.14);
  const c2 = hslToHex(baseHue + spread, 0.55, 0.2);
  const c3 = hslToHex(baseHue - spread * 0.4, 0.4, 0.09);
  return {
    mode,
    solidColor: c1,
    stops: [
      { id: createId('stop'), color: c0, position: 0 },
      { id: createId('stop'), color: c2, position: 55 },
      { id: createId('stop'), color: c3, position: 100 },
    ],
    angle: Math.floor(Math.random() * 360),
    centerX: +(0.25 + Math.random() * 0.5).toFixed(2),
    centerY: +(0.2 + Math.random() * 0.5).toFixed(2),
    radius: +(0.75 + Math.random() * 0.55).toFixed(2),
    meshColors: [c0, c1, c2, c3],
    meshSoftness: 0.72,
  };
}

export const RESOLUTION_PRESETS = [
  { id: 'fhd', label: 'Full HD 1080p', short: '1080p', width: 1920, height: 1080, aspect: '16:9' },
  { id: 'qhd', label: 'QHD 1440p', short: '1440p', width: 2560, height: 1440, aspect: '16:9' },
  { id: 'uhd', label: '4K UHD', short: '4K', width: 3840, height: 2160, aspect: '16:9' },
  { id: 'led-wide', label: 'LED Wide', short: '32:9', width: 3840, height: 1080, aspect: '32:9' },
  { id: 'cinema', label: 'Cinema Wide', short: '21:9', width: 2560, height: 1080, aspect: '21:9' },
  { id: 'vertical', label: 'Vertical Reel', short: '9:16', width: 1080, height: 1920, aspect: '9:16' },
] as const;

export const DURATION_OPTIONS = [5, 10, 15, 20, 30] as const;

export const BLEND_MODES: { value: BlendMode; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'screen', label: 'Screen' },
  { value: 'lighter', label: 'Add (Lighter)' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'soft-light', label: 'Soft Light' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'color-dodge', label: 'Color Dodge' },
  { value: 'hard-light', label: 'Hard Light' },
  { value: 'difference', label: 'Difference' },
];

export const MOTION_PRESETS: { value: MotionPreset; label: string }[] = [
  { value: 'none', label: 'None (Static)' },
  { value: 'breathe', label: 'Breathe (Scale)' },
  { value: 'float', label: 'Gentle Float' },
  { value: 'orbit', label: 'Slow Orbit' },
  { value: 'spin', label: 'Slow Spin' },
  { value: 'pulse', label: 'Opacity Pulse' },
];

export const BUNDLED_FONTS = [
  { label: 'Plus Jakarta Sans', value: "'Plus Jakarta Sans', sans-serif" },
  { label: 'Space Grotesk', value: "'Space Grotesk', sans-serif" },
  { label: 'Oswald (LED Condensed)', value: "'Oswald', sans-serif" },
  { label: 'Archivo Black (Heavy)', value: "'Archivo Black', sans-serif" },
  { label: 'Inter', value: "'Inter', sans-serif" },
  { label: 'Cormorant Garamond', value: "'Cormorant Garamond', serif" },
  { label: 'Playfair Display', value: "'Playfair Display', serif" },
  { label: 'Cinzel', value: "'Cinzel', serif" },
] as const;

export const WORSHIP_PALETTES: {
  name: string;
  colors: [string, string, string, string];
}[] = [
  { name: 'Aurora Borealis', colors: ['#060b16', '#0d4f6c', '#18b89f', '#89e8ff'] },
  { name: 'Sanctuary Gold', colors: ['#120c08', '#5e3818', '#c88435', '#ffe1a1'] },
  { name: 'Grace Violet', colors: ['#0c0918', '#3c1e70', '#8d48b5', '#f2b5e6'] },
  { name: 'Still Waters', colors: ['#060f1c', '#113a5d', '#2b78a8', '#a3dcff'] },
  { name: 'Pentecost Ember', colors: ['#110707', '#691b14', '#d95322', '#ffbf69'] },
  { name: 'Easter Dawn', colors: ['#16182a', '#4d608e', '#c99b7d', '#fff0cf'] },
  { name: 'Obsidian Silver', colors: ['#07080a', '#1e222b', '#4f5a70', '#d2dcf0'] },
  { name: 'Olive Peace', colors: ['#0a120d', '#224532', '#4c8c62', '#cfe8b8'] },
];

export const LYRIC_SAMPLES: { id: string; label: string; text: string; subtitle: string }[] = [
  {
    id: 'chorus',
    label: 'Worship Chorus',
    text: 'Great is Your faithfulness\nMorning by morning\nNew mercies I see',
    subtitle: 'Chorus • Key of D',
  },
  {
    id: 'psalm',
    label: 'Scripture (Psalm 23)',
    text: 'He makes me lie down in green pastures,\nHe leads me beside quiet waters,\nHe refreshes my soul.',
    subtitle: 'Psalm 23:2–3',
  },
  {
    id: 'sermon',
    label: 'Sermon Title',
    text: 'Light in the Quiet',
    subtitle: 'Sunday Series • Week 03',
  },
  {
    id: 'welcome',
    label: 'Welcome Slide',
    text: 'Welcome Home\nService Begins Shortly',
    subtitle: 'We are glad you are here',
  },
];

export const DEFAULT_FX: GlobalFX = {
  vignette: 0.38,
  centerDim: 0.16,
  grain: 0.06,
  brightness: 1,
  contrast: 1.03,
  saturation: 1.05,
  warmth: 0,
};

export const DEFAULT_LYRIC_OVERLAY: LyricOverlayConfig = {
  enabled: false,
  sampleId: 'chorus',
  text: LYRIC_SAMPLES[0].text,
  subtitle: LYRIC_SAMPLES[0].subtitle,
  fontFamily: "'Plus Jakarta Sans', sans-serif",
  fontSize: 82,
  color: '#ffffff',
  uppercase: false,
  shadow: true,
  showSafeZones: true,
  showGrid: false,
  includeInExport: false,
};

export function createShaderLayer(
  shader: ShaderKind,
  overrides: Partial<ShaderLayer> = {}
): ShaderLayer {
  const defaultMeta: Record<ShaderKind, Partial<ShaderLayer>> = {
    aurora: {
      name: 'Aurora Ribbons',
      colors: ['#060b16', '#0d4f6c', '#18b89f', '#89e8ff'],
      originX: 0.5,
      originY: 0.45,
      softness: 0.58,
      intensity: 1.15,
      scale: 1.05,
      transparent: false,
      blendMode: 'normal',
    },
    liquid: {
      name: 'Liquid Silk',
      colors: ['#0c0918', '#3c1e70', '#8d48b5', '#f2b5e6'],
      originX: 0.5,
      originY: 0.5,
      softness: 0.65,
      intensity: 1.1,
      scale: 1.1,
      transparent: false,
      blendMode: 'normal',
    },
    rays: {
      name: 'Sanctuary Light Rays',
      colors: ['#080605', '#9e692c', '#e6a656', '#fff2cc'],
      originX: 0.5,
      originY: 0.08,
      softness: 0.52,
      intensity: 1.0,
      scale: 1.35,
      density: 0.55,
      transparent: true,
      blendMode: 'screen',
      opacity: 0.65,
    },
    particles: {
      name: 'Floating Bokeh',
      colors: ['#000000', '#38bdf8', '#f8fafc', '#fde68a'],
      softness: 0.72,
      intensity: 0.95,
      scale: 1.0,
      density: 0.52,
      transparent: true,
      blendMode: 'screen',
      opacity: 0.75,
    },
    waves: {
      name: 'Still Water Waves',
      colors: ['#060f1c', '#113a5d', '#2b78a8', '#a3dcff'],
      originX: 0.5,
      originY: 0.52,
      softness: 0.58,
      intensity: 1.05,
      scale: 1.0,
      density: 0.7,
      transparent: false,
      blendMode: 'normal',
    },
    nebula: {
      name: 'Atmospheric Mist',
      colors: ['#0c0a14', '#2e2249', '#6e3f78', '#f0a6ca'],
      originX: 0.5,
      originY: 0.5,
      softness: 0.62,
      intensity: 1.05,
      scale: 1.15,
      transparent: false,
      blendMode: 'normal',
    },
    caustics: {
      name: 'Glass Caustics',
      colors: ['#050b16', '#0ea5e9', '#38bdf8', '#f0f9ff'],
      originX: 0.5,
      originY: 0.5,
      softness: 0.55,
      intensity: 0.85,
      scale: 1.0,
      density: 0.55,
      transparent: true,
      blendMode: 'screen',
      opacity: 0.5,
    },
    starfield: {
      name: 'Deep Starfield',
      colors: ['#03050a', '#93c5fd', '#f8fafc', '#fef3c7'],
      originX: 0.5,
      originY: 0.5,
      softness: 0.65,
      intensity: 1.05,
      scale: 1.0,
      density: 0.58,
      transparent: true,
      blendMode: 'screen',
      opacity: 0.82,
    },
    rings: {
      name: 'Ripple Rings',
      colors: ['#060912', '#1d4ed8', '#38bdf8', '#e0f2fe'],
      originX: 0.5,
      originY: 0.5,
      softness: 0.48,
      intensity: 0.9,
      scale: 1.15,
      density: 0.5,
      transparent: true,
      blendMode: 'screen',
      opacity: 0.6,
    },
    mesh: {
      name: 'Prism Mesh',
      colors: ['#070709', '#1e3a5f', '#d97736', '#fde68a'],
      originX: 0.5,
      originY: 0.5,
      softness: 0.62,
      intensity: 0.95,
      scale: 1.1,
      density: 0.55,
      angle: 12,
      transparent: false,
      blendMode: 'normal',
    },
    horizon: {
      name: 'Horizon Bloom',
      colors: ['#070b14', '#1d3b5c', '#c88435', '#ffe8b5'],
      originX: 0.5,
      originY: 0.56,
      softness: 0.58,
      intensity: 1.0,
      scale: 1.0,
      density: 0.55,
      transparent: false,
      blendMode: 'normal',
    },
    spotlights: {
      name: 'Stage Spotlights',
      colors: ['#000000', '#38bdf8', '#f87171', '#ffffff'],
      originX: 0.5,
      originY: 0.02,
      softness: 0.45,
      intensity: 1.05,
      scale: 1.0,
      density: 0.55,
      transparent: true,
      blendMode: 'screen',
      opacity: 0.78,
    },
    'led-grid': {
      name: 'LED Pixel Grid',
      colors: ['#000000', '#94a3b8', '#f8fafc', '#ffffff'],
      originX: 0.5,
      originY: 0.5,
      softness: 0.55,
      intensity: 0.85,
      scale: 1.0,
      density: 0.65,
      transparent: true,
      blendMode: 'screen',
      opacity: 0.34,
    },
    'strobe-bars': {
      name: 'Kinetic Light Bars',
      colors: ['#000000', '#38bdf8', '#ece9e2', '#ffffff'],
      originX: 0.5,
      originY: 0.5,
      softness: 0.36,
      intensity: 0.95,
      scale: 1.0,
      density: 0.55,
      angle: -8,
      transparent: true,
      blendMode: 'screen',
      opacity: 0.55,
    },
  };

  const preset = defaultMeta[shader];
  return {
    id: createId('shader'),
    type: 'shader',
    name: preset.name ?? shader,
    visible: true,
    locked: false,
    opacity: preset.opacity ?? 1,
    blendMode: preset.blendMode ?? 'normal',
    shader,
    colors: (preset.colors as [string, string, string, string]) ?? [
      '#060b16',
      '#1e3a5f',
      '#2dd4bf',
      '#a5f3fc',
    ],
    cycles: 1,
    scale: preset.scale ?? 1,
    intensity: preset.intensity ?? 1,
    softness: preset.softness ?? 0.55,
    angle: 0,
    originX: preset.originX ?? 0.5,
    originY: preset.originY ?? 0.5,
    density: preset.density ?? 0.6,
    seed: Math.round(Math.random() * 60),
    transparent: preset.transparent ?? false,
    ...overrides,
  };
}

export function createShapeLayer(
  shape: ShapeKind,
  overrides: Partial<ShapeLayer> = {}
): ShapeLayer {
  const names: Record<ShapeKind, string> = {
    circle: 'Glow Orb',
    ring: 'Halo Ring',
    arch: 'Sanctuary Arch',
    'double-arch': 'Twin Arches',
    cross: 'Cross Motif',
    'rounded-rect': 'Frame Box',
    diamond: 'Diamond',
    triangle: 'Sacred Triangle',
    hexagon: 'Hexagon Frame',
    sunburst: 'Radial Lines',
    'corner-brackets': 'Corner Brackets',
    'wave-divider': 'Horizon Wave',
    crown: 'Crown Motif',
    dove: 'Geometric Dove',
    'svg-path': 'Custom SVG Path',
  };

  const isStrokeDefault =
    shape === 'ring' ||
    shape === 'arch' ||
    shape === 'double-arch' ||
    shape === 'rounded-rect' ||
    shape === 'hexagon' ||
    shape === 'triangle' ||
    shape === 'corner-brackets' ||
    shape === 'crown';

  return {
    id: createId('shape'),
    type: 'shape',
    name: names[shape],
    visible: true,
    locked: false,
    opacity:
      shape === 'ring' || shape === 'arch' || shape === 'double-arch' || shape === 'corner-brackets'
        ? 0.52
        : shape === 'cross' || shape === 'dove'
        ? 0.45
        : 0.36,
    blendMode: shape === 'circle' || shape === 'sunburst' ? 'screen' : 'normal',
    shape,
    x: 0.5,
    y: shape === 'wave-divider' ? 0.82 : 0.5,
    width:
      shape === 'arch'
        ? 0.24
        : shape === 'double-arch'
        ? 0.42
        : shape === 'cross'
        ? 0.14
        : shape === 'corner-brackets'
        ? 0.78
        : shape === 'wave-divider'
        ? 1.04
        : shape === 'dove'
        ? 0.22
        : shape === 'crown'
        ? 0.22
        : 0.28,
    height:
      shape === 'arch' || shape === 'double-arch'
        ? 0.68
        : shape === 'cross'
        ? 0.38
        : shape === 'corner-brackets'
        ? 0.76
        : shape === 'wave-divider'
        ? 0.28
        : shape === 'crown'
        ? 0.22
        : shape === 'dove'
        ? 0.28
        : 0.5,
    rotation: 0,
    fillType: isStrokeDefault ? 'none' : shape === 'dove' || shape === 'wave-divider' ? 'linear' : 'radial',
    fillColor: '#ffffff',
    fillColor2: shape === 'wave-divider' ? '#0e1726' : '#7dd3fc',
    fillAngle: 135,
    strokeWidth: isStrokeDefault ? 2.5 : 0,
    strokeColor: '#ece9e2',
    strokeDashed: false,
    cornerRadius: 24,
    glowBlur: shape === 'circle' ? 90 : shape === 'cross' || shape === 'dove' ? 28 : 10,
    glowColor: '#e6b87a',
    svgPath: 'M50 8 L90 50 L50 92 L10 50 Z',
    motion: shape === 'sunburst' ? 'spin' : shape === 'dove' || shape === 'wave-divider' ? 'float' : 'breathe',
    motionAmount: shape === 'sunburst' ? 1 : 0.26,
    motionCycles: 1,
    ...overrides,
  };
}

export function createScriptureLayer(): TextLayer {
  return createTextLayer({
    name: 'Scripture Quote',
    text: '“The Lord is my shepherd,\nI lack nothing.”\n— PSALM 23:1',
    fontFamily: "'Cormorant Garamond', serif",
    fontWeight: 500,
    fontSize: 64,
    letterSpacing: 0.02,
    lineHeight: 1.35,
    italic: true,
    uppercase: false,
    opacity: 0.9,
  });
}

export function createLowerThirdLayer(): TextLayer {
  return createTextLayer({
    name: 'Event Lower Third',
    text: 'SUNDAY GATHERING · 10:00 AM',
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    fontWeight: 600,
    fontSize: 34,
    letterSpacing: 0.18,
    lineHeight: 1.2,
    align: 'left',
    x: 0.26,
    y: 0.86,
    uppercase: true,
    opacity: 0.88,
  });
}

export function createTextLayer(overrides: Partial<TextLayer> = {}): TextLayer {
  return {
    id: createId('text'),
    type: 'text',
    name: 'Title / Wordmark',
    visible: true,
    locked: false,
    opacity: 0.92,
    blendMode: 'normal',
    text: 'GRACE & PEACE',
    x: 0.5,
    y: 0.5,
    rotation: 0,
    fontFamily: "'Cinzel', serif",
    fontWeight: 600,
    fontSize: 96,
    letterSpacing: 0.16,
    lineHeight: 1.15,
    align: 'center',
    color: '#ffffff',
    italic: false,
    uppercase: true,
    shadowBlur: 28,
    shadowColor: 'rgba(0,0,0,0.45)',
    motion: 'none',
    motionAmount: 0.2,
    motionCycles: 1,
    ...overrides,
  };
}

export function createImageLayer(
  src: string,
  fileName: string,
  naturalWidth: number,
  naturalHeight: number,
  overrides: Partial<ImageLayer> = {}
): ImageLayer {
  return {
    id: createId('img'),
    type: 'image',
    name: fileName.replace(/\.[^.]+$/, '') || 'Image Layer',
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'normal',
    src,
    fileName,
    naturalWidth,
    naturalHeight,
    x: 0.5,
    y: 0.5,
    scale: 0.5,
    rotation: 0,
    fit: 'contain',
    blur: 0,
    brightness: 1,
    contrast: 1,
    saturation: 1,
    motion: 'none',
    motionAmount: 0.2,
    motionCycles: 1,
    ...overrides,
  };
}

export function createCountdownLayer(): TextLayer {
  return createTextLayer({
    name: 'Countdown Timer',
    text: '05:00\nSERVICE BEGINS SHORTLY',
    fontFamily: "'Space Grotesk', sans-serif",
    fontWeight: 700,
    fontSize: 132,
    letterSpacing: 0.08,
    lineHeight: 1.15,
    align: 'center',
    x: 0.5,
    y: 0.5,
    uppercase: true,
    opacity: 0.94,
  });
}

export function createKineticLayer(
  style: KineticKind,
  overrides: Partial<KineticLayer> = {}
): KineticLayer {
  const defaults: Record<KineticKind, Partial<KineticLayer>> = {
    marquee: {
      name: 'Kinetic Marquee Wall',
      text: 'SANTO',
      secondaryText: '',
      fontFamily: "'Archivo Black', sans-serif",
      fontWeight: 700,
      color: '#ece9e2',
      accentColor: '#cbd5e1',
      outlineAlternate: false,
      italic: true,
      rows: 7,
      scale: 1.0,
      angle: -8,
      warp: 0.25,
      spacing: 0.45,
      glowBlur: 18,
      cycles: 1,
      opacity: 0.9,
    },
    'matrix-word': {
      name: 'LED Matrix Word',
      text: 'JESUS',
      secondaryText: '',
      fontFamily: "'Archivo Black', sans-serif",
      fontWeight: 700,
      color: '#ece9e2',
      accentColor: '#94a3b8',
      matrixFill: 'micro-text',
      italic: false,
      rows: 1,
      scale: 1.05,
      angle: 0,
      warp: 0,
      spacing: 0.45,
      glowBlur: 24,
      cycles: 1,
      opacity: 0.95,
    },
    'editorial-stack': {
      name: 'Editorial Worship Stack',
      text: 'BACKGROUND',
      secondaryText: 'WORSHIP',
      fontFamily: "'Cormorant Garamond', serif",
      fontWeight: 700,
      color: '#ece9e2',
      accentColor: '#ffffff',
      italic: false,
      rows: 2,
      scale: 1.0,
      angle: 0,
      warp: 0.2,
      spacing: 0.35,
      glowBlur: 26,
      cycles: 1,
      opacity: 0.96,
    },
    'radial-ring': {
      name: 'Orbit Text Ring',
      text: 'GLORY · HONOR · PRAISE',
      secondaryText: '',
      fontFamily: "'Space Grotesk', sans-serif",
      fontWeight: 600,
      color: '#ece9e2',
      accentColor: '#f5b963',
      italic: false,
      rows: 2,
      scale: 1.0,
      angle: 0,
      warp: 0,
      spacing: 0.4,
      glowBlur: 14,
      cycles: 1,
      opacity: 0.86,
    },
  };

  const d = defaults[style];
  return {
    id: createId('kinetic'),
    type: 'kinetic',
    name: d.name ?? style,
    visible: true,
    locked: false,
    opacity: d.opacity ?? 0.9,
    blendMode: 'normal',
    style,
    text: d.text ?? 'WORSHIP',
    secondaryText: d.secondaryText ?? '',
    fontFamily: d.fontFamily ?? "'Archivo Black', sans-serif",
    fontWeight: d.fontWeight ?? 700,
    color: d.color ?? '#ece9e2',
    accentColor: d.accentColor ?? '#ffffff',
    matrixFill: d.matrixFill ?? 'micro-text',
    outlineAlternate: d.outlineAlternate ?? false,
    uppercase: true,
    italic: d.italic ?? false,
    rows: d.rows ?? 6,
    scale: d.scale ?? 1,
    angle: d.angle ?? 0,
    warp: d.warp ?? 0,
    spacing: d.spacing ?? 0.45,
    x: 0.5,
    y: 0.5,
    glowBlur: d.glowBlur ?? 18,
    cycles: d.cycles ?? 1,
    reverse: false,
    ...overrides,
  };
}

export const WORSHIP_PRESETS: PresetDefinition[] = [
  {
    id: 'clean-text-only',
    name: 'Text Only — Clean',
    mood: 'Text Only',
    thumbnailGradient: 'linear-gradient(135deg, #070706 0%, #141412 52%, #070706 100%)',
    build: () => ({
      name: 'Text Only',
      width: 1920,
      height: 1080,
      duration: 15,
      fps: 30,
      backgroundColor: '#070706',
      background: createDefaultBackground('#070706'),
      layers: [
        createTextLayer({
          name: 'Custom Text',
          text: 'YOUR TEXT HERE',
          fontFamily: "'Plus Jakarta Sans', sans-serif",
          fontWeight: 700,
          fontSize: 112,
          letterSpacing: 0.06,
          lineHeight: 1.2,
          uppercase: true,
          shadowBlur: 0,
          opacity: 1,
        }),
      ],
      fx: {
        vignette: 0,
        centerDim: 0,
        grain: 0.03,
        brightness: 1,
        contrast: 1,
        saturation: 1,
        warmth: 0,
      },
      lyricOverlay: { ...DEFAULT_LYRIC_OVERLAY },
    }),
  },
  {
    id: 'text-only-marquee',
    name: 'Text Only — Kinetic Wall',
    mood: 'Text Only',
    thumbnailGradient: 'repeating-linear-gradient(-8deg, #080807 0px, #080807 10px, #242420 10px, #242420 16px)',
    build: () => ({
      name: 'Text Wall',
      width: 1920,
      height: 1080,
      duration: 15,
      fps: 30,
      backgroundColor: '#060606',
      background: createDefaultBackground('#060606'),
      layers: [
        createKineticLayer('marquee', {
          name: 'Custom Marquee',
          text: 'YOUR WORD',
          rows: 7,
          angle: -8,
          warp: 0.2,
          scale: 1.0,
          glowBlur: 12,
          opacity: 0.94,
        }),
      ],
      fx: {
        vignette: 0.24,
        centerDim: 0,
        grain: 0.04,
        brightness: 1,
        contrast: 1.05,
        saturation: 1,
        warmth: 0,
      },
      lyricOverlay: { ...DEFAULT_LYRIC_OVERLAY },
    }),
  },
  {
    id: 'text-only-matrix',
    name: 'Text Only — Matrix Word',
    mood: 'Text Only',
    thumbnailGradient: 'radial-gradient(circle at 50% 50%, #2a2a26 0%, #090908 68%)',
    build: () => ({
      name: 'Matrix Word',
      width: 1920,
      height: 1080,
      duration: 15,
      fps: 30,
      backgroundColor: '#060606',
      background: createDefaultBackground('#060606'),
      layers: [
        createKineticLayer('matrix-word', {
          name: 'Custom Matrix Word',
          text: 'YOUR WORD',
          secondaryText: '',
          matrixFill: 'micro-text',
          scale: 1.02,
          spacing: 0.38,
          glowBlur: 20,
          opacity: 0.96,
        }),
      ],
      fx: {
        vignette: 0.2,
        centerDim: 0,
        grain: 0.04,
        brightness: 1,
        contrast: 1.06,
        saturation: 1,
        warmth: 0,
      },
      lyricOverlay: { ...DEFAULT_LYRIC_OVERLAY },
    }),
  },
  {
    id: 'selah-aurora',
    name: 'Selah Aurora',
    mood: 'Calm • Reverent',
    thumbnailGradient: 'linear-gradient(135deg, #060b16 0%, #0d4f6c 42%, #18b89f 78%, #0a1428 100%)',
    build: () => ({
      name: 'Selah Aurora',
      width: 1920,
      height: 1080,
      duration: 15,
      fps: 30,
      backgroundColor: '#060b16',
      layers: [
        createShaderLayer('aurora', {
          name: 'Aurora Curtains',
          colors: ['#040812', '#093a54', '#118e80', '#79d8f2'],
          scale: 1.08,
          softness: 0.62,
          intensity: 0.72,
          angle: -8,
          originX: 0.5,
          originY: 0.32,
          density: 0.55,
          seed: 12,
          cycles: 1,
        }),
        createShaderLayer('rays', {
          name: 'Top Horizon Glow',
          colors: ['#000000', '#0c4a6e', '#14b8a6', '#bae6fd'],
          originX: 0.5,
          originY: -0.1,
          scale: 1.45,
          softness: 0.7,
          intensity: 0.42,
          density: 0.42,
          opacity: 0.34,
          blendMode: 'screen',
          transparent: true,
          seed: 28,
        }),
        createShaderLayer('particles', {
          name: 'Ambient Dust Motes',
          colors: ['#000000', '#38bdf8', '#99f6e4', '#ffffff'],
          density: 0.46,
          softness: 0.78,
          intensity: 0.75,
          scale: 1.1,
          opacity: 0.56,
          blendMode: 'screen',
          transparent: true,
          seed: 7,
        }),
      ],
      fx: {
        vignette: 0.48,
        centerDim: 0.48,
        grain: 0.06,
        brightness: 0.94,
        contrast: 1.06,
        saturation: 1.1,
        warmth: 0,
      },
      lyricOverlay: { ...DEFAULT_LYRIC_OVERLAY },
    }),
  },
  {
    id: 'sanctuary-dawn',
    name: 'Sanctuary Dawn',
    mood: 'Warm • Hopeful',
    thumbnailGradient: 'linear-gradient(155deg, #120c08 0%, #5e3818 45%, #c88435 76%, #ffe1a1 100%)',
    build: () => ({
      name: 'Sanctuary Dawn',
      width: 1920,
      height: 1080,
      duration: 15,
      fps: 30,
      backgroundColor: '#120c08',
      layers: [
        createShaderLayer('nebula', {
          name: 'Warm Atmosphere',
          colors: ['#120c08', '#4d2b12', '#9e6224', '#f7c873'],
          scale: 1.2,
          softness: 0.7,
          intensity: 1.05,
          originX: 0.5,
          originY: 0.15,
          seed: 31,
        }),
        createShaderLayer('rays', {
          name: 'Cathedral Light Rays',
          colors: ['#000000', '#8c5319', '#dfa148', '#fff4cf'],
          originX: 0.5,
          originY: 0.02,
          scale: 1.6,
          softness: 0.55,
          intensity: 1.05,
          density: 0.58,
          opacity: 0.72,
          blendMode: 'screen',
          transparent: true,
          seed: 14,
        }),
        createShapeLayer('arch', {
          name: 'Subtle Arch Frame',
          width: 0.24,
          height: 0.72,
          strokeWidth: 2,
          strokeColor: '#fde68a',
          glowBlur: 24,
          glowColor: '#f59e0b',
          opacity: 0.22,
          blendMode: 'screen',
          motion: 'breathe',
          motionAmount: 0.18,
        }),
        createShaderLayer('particles', {
          name: 'Golden Embers',
          colors: ['#000000', '#d97706', '#fcd34d', '#fffbeb'],
          density: 0.54,
          softness: 0.7,
          intensity: 1.0,
          opacity: 0.68,
          blendMode: 'screen',
          transparent: true,
          seed: 44,
        }),
      ],
      fx: {
        vignette: 0.48,
        centerDim: 0.22,
        grain: 0.07,
        brightness: 1.0,
        contrast: 1.06,
        saturation: 1.08,
        warmth: 0.1,
      },
      lyricOverlay: { ...DEFAULT_LYRIC_OVERLAY },
    }),
  },
  {
    id: 'grace-silk',
    name: 'Grace Liquid Silk',
    mood: 'Modern • Ethereal',
    thumbnailGradient: 'linear-gradient(135deg, #0c0918 0%, #3c1e70 42%, #8d48b5 75%, #f2b5e6 100%)',
    build: () => ({
      name: 'Grace Liquid Silk',
      width: 1920,
      height: 1080,
      duration: 10,
      fps: 30,
      backgroundColor: '#0c0918',
      layers: [
        createShaderLayer('liquid', {
          name: 'Silk Gradient Mesh',
          colors: ['#0c0918', '#3c1e70', '#8d48b5', '#f2b5e6'],
          scale: 1.12,
          softness: 0.72,
          intensity: 1.12,
          angle: 14,
          seed: 22,
        }),
        createShapeLayer('ring', {
          name: 'Soft Glass Halo',
          width: 0.34,
          height: 0.6,
          strokeWidth: 1.8,
          strokeColor: '#f5d0fe',
          glowBlur: 30,
          glowColor: '#c084fc',
          opacity: 0.24,
          blendMode: 'screen',
          motion: 'breathe',
          motionAmount: 0.26,
        }),
        createShaderLayer('particles', {
          name: 'Soft Bokeh',
          colors: ['#000000', '#a855f7', '#f0abfc', '#ffffff'],
          density: 0.38,
          softness: 0.88,
          intensity: 0.75,
          scale: 0.85,
          opacity: 0.45,
          blendMode: 'screen',
          transparent: true,
          seed: 9,
        }),
      ],
      fx: {
        vignette: 0.36,
        centerDim: 0.2,
        grain: 0.055,
        brightness: 0.98,
        contrast: 1.04,
        saturation: 1.06,
        warmth: 0,
      },
      lyricOverlay: { ...DEFAULT_LYRIC_OVERLAY },
    }),
  },
  {
    id: 'still-waters',
    name: 'Still Waters',
    mood: 'Peaceful • Contemplative',
    thumbnailGradient: 'linear-gradient(180deg, #060f1c 0%, #113a5d 48%, #2b78a8 82%, #a3dcff 100%)',
    build: () => ({
      name: 'Still Waters',
      width: 1920,
      height: 1080,
      duration: 20,
      fps: 30,
      backgroundColor: '#060f1c',
      layers: [
        createShaderLayer('waves', {
          name: 'Horizon Waves',
          colors: ['#060f1c', '#113a5d', '#2b78a8', '#a3dcff'],
          originY: 0.56,
          scale: 1.08,
          softness: 0.68,
          intensity: 1.08,
          density: 0.75,
          seed: 19,
        }),
        createShaderLayer('caustics', {
          name: 'Water Caustics',
          colors: ['#000000', '#0284c7', '#38bdf8', '#e0f2fe'],
          scale: 1.15,
          softness: 0.65,
          intensity: 0.62,
          density: 0.5,
          opacity: 0.32,
          blendMode: 'screen',
          transparent: true,
          seed: 35,
        }),
        createShaderLayer('particles', {
          name: 'Mist Particles',
          colors: ['#000000', '#38bdf8', '#bae6fd', '#ffffff'],
          density: 0.36,
          softness: 0.85,
          opacity: 0.48,
          blendMode: 'screen',
          transparent: true,
          seed: 5,
        }),
      ],
      fx: {
        vignette: 0.42,
        centerDim: 0.16,
        grain: 0.05,
        brightness: 0.98,
        contrast: 1.04,
        saturation: 1.04,
        warmth: -0.05,
      },
      lyricOverlay: { ...DEFAULT_LYRIC_OVERLAY },
    }),
  },
  {
    id: 'pentecost-ember',
    name: 'Pentecost Ember',
    mood: 'Passionate • Bold',
    thumbnailGradient: 'linear-gradient(155deg, #110707 0%, #691b14 45%, #d95322 78%, #ffbf69 100%)',
    build: () => ({
      name: 'Pentecost Ember',
      width: 1920,
      height: 1080,
      duration: 10,
      fps: 30,
      backgroundColor: '#110707',
      layers: [
        createShaderLayer('nebula', {
          name: 'Crimson Smoke',
          colors: ['#0d0505', '#5a1610', '#c43d18', '#ffad54'],
          scale: 1.05,
          softness: 0.58,
          intensity: 1.15,
          originY: 0.72,
          seed: 48,
        }),
        createShaderLayer('particles', {
          name: 'Rising Sparks',
          colors: ['#000000', '#ea580c', '#fb923c', '#fef08a'],
          density: 0.72,
          softness: 0.48,
          intensity: 1.35,
          scale: 1.2,
          opacity: 0.88,
          blendMode: 'lighter',
          transparent: true,
          cycles: 1,
          seed: 61,
        }),
        createShaderLayer('rays', {
          name: 'Upward Heat Glow',
          colors: ['#000000', '#7c2d12', '#f97316', '#fde047'],
          originX: 0.5,
          originY: 1.12,
          scale: 1.4,
          softness: 0.75,
          intensity: 0.65,
          opacity: 0.45,
          blendMode: 'screen',
          transparent: true,
          seed: 3,
        }),
      ],
      fx: {
        vignette: 0.5,
        centerDim: 0.24,
        grain: 0.08,
        brightness: 0.96,
        contrast: 1.08,
        saturation: 1.12,
        warmth: 0.08,
      },
      lyricOverlay: { ...DEFAULT_LYRIC_OVERLAY },
    }),
  },
  {
    id: 'minimal-sermon',
    name: 'Minimalist Sermon',
    mood: 'Clean • Editorial',
    thumbnailGradient: 'linear-gradient(135deg, #0b0e14 0%, #1c2433 52%, #2c3a52 100%)',
    build: () => ({
      name: 'Minimalist Sermon',
      width: 1920,
      height: 1080,
      duration: 20,
      fps: 30,
      backgroundColor: '#0b0e14',
      layers: [
        createShaderLayer('liquid', {
          name: 'Soft Slate Silk',
          colors: ['#0a0d13', '#151d2b', '#222e44', '#425573'],
          scale: 1.45,
          softness: 0.85,
          intensity: 0.92,
          angle: -18,
          seed: 8,
        }),
        createShapeLayer('ring', {
          name: 'Outer Compass Ring',
          width: 0.44,
          height: 0.78,
          strokeWidth: 1.25,
          strokeColor: '#e2e8f0',
          strokeDashed: true,
          glowBlur: 0,
          opacity: 0.14,
          motion: 'spin',
          motionAmount: 0.25,
        }),
        createShapeLayer('cross', {
          name: 'Subtle Cross Watermark',
          width: 0.08,
          height: 0.22,
          fillType: 'solid',
          fillColor: '#f8fafc',
          glowBlur: 18,
          glowColor: '#94a3b8',
          opacity: 0.1,
          motion: 'none',
        }),
      ],
      fx: {
        vignette: 0.44,
        centerDim: 0.1,
        grain: 0.085,
        brightness: 0.98,
        contrast: 1.05,
        saturation: 0.9,
        warmth: 0,
      },
      lyricOverlay: { ...DEFAULT_LYRIC_OVERLAY },
    }),
  },
  {
    id: 'easter-morning',
    name: 'Easter Morning',
    mood: 'Radiant • Joyful',
    thumbnailGradient: 'linear-gradient(160deg, #16182a 0%, #4d608e 42%, #c99b7d 76%, #fff0cf 100%)',
    build: () => ({
      name: 'Easter Morning',
      width: 1920,
      height: 1080,
      duration: 15,
      fps: 30,
      backgroundColor: '#16182a',
      layers: [
        createShaderLayer('liquid', {
          name: 'Morning Sky Gradient',
          colors: ['#16182a', '#3d5487', '#c78c6d', '#fff0cf'],
          scale: 1.18,
          softness: 0.76,
          intensity: 1.08,
          originY: 0.25,
          angle: 12,
          seed: 51,
        }),
        createShaderLayer('rays', {
          name: 'Dawn Beams',
          colors: ['#000000', '#967668', '#f0c694', '#fff9e6'],
          originX: 0.5,
          originY: 0.05,
          scale: 1.5,
          softness: 0.65,
          intensity: 0.85,
          opacity: 0.55,
          blendMode: 'screen',
          transparent: true,
          seed: 25,
        }),
        createShaderLayer('particles', {
          name: 'Sunlight Orbs',
          colors: ['#000000', '#fde68a', '#fed7aa', '#ffffff'],
          density: 0.42,
          softness: 0.85,
          opacity: 0.58,
          blendMode: 'screen',
          transparent: true,
          seed: 17,
        }),
      ],
      fx: {
        vignette: 0.3,
        centerDim: 0.26,
        grain: 0.05,
        brightness: 0.96,
        contrast: 1.04,
        saturation: 1.04,
        warmth: 0.08,
      },
      lyricOverlay: { ...DEFAULT_LYRIC_OVERLAY },
    }),
  },
  {
    id: 'night-of-worship',
    name: 'Night of Worship',
    mood: 'Moody • Cinematic',
    thumbnailGradient: 'linear-gradient(155deg, #06070a 0%, #191d27 48%, #47536b 82%, #cbd5e1 100%)',
    build: () => ({
      name: 'Night of Worship',
      width: 1920,
      height: 1080,
      duration: 15,
      fps: 30,
      backgroundColor: '#06070a',
      layers: [
        createShaderLayer('aurora', {
          name: 'Silver Smoke Veil',
          colors: ['#050609', '#141822', '#384359', '#b8c4d9'],
          scale: 1.18,
          softness: 0.72,
          intensity: 0.62,
          angle: 18,
          originY: 0.34,
          seed: 39,
        }),
        createShaderLayer('rays', {
          name: 'Stage Beams',
          colors: ['#000000', '#2b3648', '#7888a0', '#e2e8f0'],
          originX: 0.5,
          originY: -0.08,
          scale: 1.55,
          softness: 0.48,
          intensity: 0.72,
          density: 0.5,
          opacity: 0.5,
          blendMode: 'screen',
          transparent: true,
          seed: 4,
        }),
        createShaderLayer('particles', {
          name: 'Stage Haze Dust',
          colors: ['#000000', '#94a3b8', '#cbd5e1', '#ffffff'],
          density: 0.52,
          softness: 0.65,
          opacity: 0.52,
          blendMode: 'screen',
          transparent: true,
          seed: 33,
        }),
      ],
      fx: {
        vignette: 0.56,
        centerDim: 0.44,
        grain: 0.085,
        brightness: 0.94,
        contrast: 1.12,
        saturation: 0.6,
        warmth: -0.03,
      },
      lyricOverlay: { ...DEFAULT_LYRIC_OVERLAY },
    }),
  },
  {
    id: 'santo-marquee',
    name: 'Santo Marquee Wall',
    mood: 'LED • Kinetic',
    thumbnailGradient: 'linear-gradient(155deg, #06090e 0%, #172330 45%, #3d5266 78%, #dce7f2 100%)',
    build: () => ({
      name: 'Santo Marquee Wall',
      width: 1920,
      height: 1080,
      duration: 15,
      fps: 30,
      backgroundColor: '#050608',
      layers: [
        createKineticLayer('marquee', {
          name: 'SANTO Kinetic Wall',
          text: 'SANTO',
          rows: 7,
          angle: -8,
          warp: 0.32,
          scale: 1.0,
          outlineAlternate: false,
          opacity: 0.88,
          cycles: 1,
        }),
        createShaderLayer('spotlights', {
          name: 'Concert Truss Beams',
          colors: ['#000000', '#38bdf8', '#e0f2fe', '#ffffff'],
          intensity: 0.92,
          density: 0.58,
          softness: 0.48,
          opacity: 0.72,
          blendMode: 'screen',
          transparent: true,
          seed: 16,
        }),
        createShaderLayer('led-grid', {
          name: 'LED Matrix Texture',
          colors: ['#000000', '#94a3b8', '#f8fafc', '#ffffff'],
          density: 0.7,
          opacity: 0.24,
          blendMode: 'screen',
          transparent: true,
          seed: 4,
        }),
      ],
      fx: {
        vignette: 0.54,
        centerDim: 0.22,
        grain: 0.06,
        brightness: 0.96,
        contrast: 1.12,
        saturation: 0.85,
        warmth: -0.04,
      },
      lyricOverlay: { ...DEFAULT_LYRIC_OVERLAY },
    }),
  },
  {
    id: 'jesus-matrix',
    name: 'Jesus Matrix Wall',
    mood: 'Stage • Bold',
    thumbnailGradient: 'linear-gradient(155deg, #0b0708 0%, #2b1d20 42%, #78889c 75%, #f1f5f9 100%)',
    build: () => ({
      name: 'Jesus Matrix Wall',
      width: 1920,
      height: 1080,
      duration: 15,
      fps: 30,
      backgroundColor: '#070607',
      layers: [
        createKineticLayer('matrix-word', {
          name: 'JESUS LED Matrix',
          text: 'JESUS',
          secondaryText: 'JESUS · HOLY · WORTHY · LAMB · ',
          matrixFill: 'micro-text',
          scale: 1.04,
          spacing: 0.36,
          color: '#f5f2eb',
          accentColor: '#cbd5e1',
          glowBlur: 28,
          opacity: 0.96,
        }),
        createShaderLayer('spotlights', {
          name: 'Dual Rig Beams',
          colors: ['#000000', '#e05a5a', '#4fa8f5', '#ffffff'],
          intensity: 1.28,
          density: 0.58,
          softness: 0.52,
          opacity: 0.88,
          blendMode: 'screen',
          transparent: true,
          seed: 29,
        }),
        createShaderLayer('particles', {
          name: 'Concert Haze Dust',
          colors: ['#000000', '#cbd5e1', '#f8fafc', '#fed7aa'],
          density: 0.42,
          softness: 0.72,
          opacity: 0.42,
          blendMode: 'screen',
          transparent: true,
          seed: 11,
        }),
      ],
      fx: {
        vignette: 0.56,
        centerDim: 0.14,
        grain: 0.075,
        brightness: 0.98,
        contrast: 1.14,
        saturation: 0.78,
        warmth: 0.02,
      },
      lyricOverlay: { ...DEFAULT_LYRIC_OVERLAY },
    }),
  },
  {
    id: 'editorial-worship',
    name: 'Editorial Worship',
    mood: 'Serif • Stage',
    thumbnailGradient: 'linear-gradient(160deg, #060606 0%, #171717 50%, #3d3b37 82%, #ece9e2 100%)',
    build: () => ({
      name: 'Editorial Worship',
      width: 1920,
      height: 1080,
      duration: 15,
      fps: 30,
      backgroundColor: '#060606',
      layers: [
        createKineticLayer('marquee', {
          name: 'Dimmed Backdrop Type',
          text: 'SANTO',
          rows: 6,
          angle: -6,
          warp: 0.2,
          opacity: 0.2,
          glowBlur: 0,
        }),
        createShaderLayer('spotlights', {
          name: 'Overhead Spots',
          colors: ['#000000', '#64748b', '#e2e8f0', '#ffffff'],
          intensity: 0.65,
          opacity: 0.48,
          blendMode: 'screen',
          transparent: true,
          seed: 7,
        }),
        createKineticLayer('editorial-stack', {
          name: 'Worship Display',
          text: 'BACKGROUND',
          secondaryText: 'WORSHIP',
          fontFamily: "'Cormorant Garamond', serif",
          fontWeight: 700,
          scale: 0.96,
          glowBlur: 28,
          opacity: 0.96,
        }),
      ],
      fx: {
        vignette: 0.62,
        centerDim: 0.16,
        grain: 0.08,
        brightness: 0.96,
        contrast: 1.15,
        saturation: 0.4,
        warmth: 0,
      },
      lyricOverlay: { ...DEFAULT_LYRIC_OVERLAY },
    }),
  },
];

export function createDefaultProject(): Project {
  const hero = WORSHIP_PRESETS.find((p) => p.id === 'selah-aurora') ?? WORSHIP_PRESETS[0];
  return {
    id: createId('proj'),
    updatedAt: Date.now(),
    ...hero.build(),
  };
}

export function buildProjectFromPreset(presetId: string, keepDimensionsFrom?: Project): Project {
  const found = WORSHIP_PRESETS.find((p) => p.id === presetId) ?? WORSHIP_PRESETS[0];
  const base = found.build();
  return {
    id: createId('proj'),
    updatedAt: Date.now(),
    ...base,
    width: keepDimensionsFrom ? keepDimensionsFrom.width : base.width,
    height: keepDimensionsFrom ? keepDimensionsFrom.height : base.height,
    lyricOverlay: keepDimensionsFrom ? keepDimensionsFrom.lyricOverlay : base.lyricOverlay,
  };
}
