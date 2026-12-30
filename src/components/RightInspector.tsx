import { RefreshCw, Trash2, Upload } from 'lucide-react';
import { useRef } from 'react';
import {
  BLEND_MODES,
  BUNDLED_FONTS,
  LYRIC_SAMPLES,
  MOTION_PRESETS,
  resolveBackground,
  WORSHIP_PALETTES,
} from '../data/presets';
import { SHADER_META } from '../engine/shaders';
import type {
  BackgroundConfig,
  GlobalFX,
  ImageLayer,
  Layer,
  LyricOverlayConfig,
  MotionPreset,
  Project,
  ShaderKind,
  ShaderLayer,
  ShapeKind,
  ShapeLayer,
  TextLayer,
} from '../types/project';
import { BackgroundDesigner } from './BackgroundDesigner';

interface RightInspectorProps {
  project: Project;
  selectedLayer: Layer | null;
  onUpdateLayer: (id: string, patch: Partial<Layer>) => void;
  onDeleteLayer: (id: string) => void;
  onUpdateProject: (patch: Partial<Project>) => void;
  onUpdateBackground: (bg: BackgroundConfig) => void;
  onUpdateFX: (patch: Partial<GlobalFX>) => void;
  onUpdateLyric: (patch: Partial<LyricOverlayConfig>) => void;
  onReplaceImage: (layerId: string, file: File) => void;
}

function SliderField({
  label,
  value,
  min,
  max,
  step = 0.01,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display?: string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="field-row">
      <div className="field-label-line">
        <span>{label}</span>
        <span className="field-val">{display ?? value.toFixed(2)}</span>
      </div>
      <input
        type="range"
        className="studio-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="toggle-row" onClick={() => onChange(!checked)} role="switch" aria-checked={checked}>
      <span>{label}</span>
      <div className={`toggle-switch ${checked ? 'on' : ''}`}>
        <div className="toggle-knob" />
      </div>
    </div>
  );
}

export function RightInspector({
  project,
  selectedLayer,
  onUpdateLayer,
  onDeleteLayer,
  onUpdateProject,
  onUpdateBackground,
  onUpdateFX,
  onUpdateLyric,
  onReplaceImage,
}: RightInspectorProps) {
  const replaceImgRef = useRef<HTMLInputElement>(null);

  return (
    <aside className="sidebar sidebar-right">
      <div className="sidebar-header-row" style={{ height: 36 }}>
        <span
          className="section-label"
          style={{
            color: 'var(--ink)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {selectedLayer ? selectedLayer.name : 'Scene'}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--signal)', textTransform: 'uppercase' }}>
            {selectedLayer ? selectedLayer.type : `${project.width}×${project.height}`}
          </span>
          {selectedLayer && (
            <button
              className="btn btn-ghost btn-icon-sm layer-delete-btn"
              onClick={() => onDeleteLayer(selectedLayer.id)}
              title="Delete layer"
              aria-label="Delete selected layer"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

      <div className="sidebar-scroll">
        {selectedLayer ? (
          <>
            <div className="inspector-section">
              <div className="field-row">
                <span className="field-label-line">Layer Name</span>
                <input
                  type="text"
                  className="studio-input"
                  value={selectedLayer.name}
                  onChange={(e) => onUpdateLayer(selectedLayer.id, { name: e.target.value })}
                />
              </div>

              <div className="field-grid-2">
                <div className="field-row">
                  <span className="field-label-line">Blend</span>
                  <select
                    className="studio-select"
                    value={selectedLayer.blendMode}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, {
                        blendMode: e.target.value as Layer['blendMode'],
                      })
                    }
                  >
                    {BLEND_MODES.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <SliderField
                  label="Opacity"
                  value={selectedLayer.opacity}
                  min={0}
                  max={1}
                  display={`${Math.round(selectedLayer.opacity * 100)}%`}
                  onChange={(v) => onUpdateLayer(selectedLayer.id, { opacity: v })}
                />
              </div>
            </div>

            {selectedLayer.type === 'shader' && (
              <ShaderInspector
                layer={selectedLayer}
                onChange={(patch) => onUpdateLayer(selectedLayer.id, patch)}
              />
            )}

            {selectedLayer.type === 'shape' && (
              <ShapeInspector
                layer={selectedLayer}
                onChange={(patch) => onUpdateLayer(selectedLayer.id, patch)}
              />
            )}

            {selectedLayer.type === 'text' && (
              <TextInspector
                layer={selectedLayer}
                onChange={(patch) => onUpdateLayer(selectedLayer.id, patch)}
              />
            )}

            {selectedLayer.type === 'image' && (
              <div className="inspector-section">
                <span className="section-label">Image</span>
                <button
                  className="btn"
                  style={{ width: '100%' }}
                  onClick={() => replaceImgRef.current?.click()}
                >
                  <Upload size={12} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {selectedLayer.fileName}
                  </span>
                </button>
                <input
                  ref={replaceImgRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onReplaceImage(selectedLayer.id, f);
                    e.target.value = '';
                  }}
                />
                <div className="seg-group">
                  {(['contain', 'cover'] as const).map((fit) => (
                    <button
                      key={fit}
                      className={`seg-btn ${selectedLayer.fit === fit ? 'active' : ''}`}
                      onClick={() => onUpdateLayer(selectedLayer.id, { fit } as Partial<ImageLayer>)}
                    >
                      {fit.toUpperCase()}
                    </button>
                  ))}
                </div>
                <SliderField
                  label="Scale"
                  value={selectedLayer.scale}
                  min={0.08}
                  max={3}
                  display={`${Math.round(selectedLayer.scale * 100)}%`}
                  onChange={(v) => onUpdateLayer(selectedLayer.id, { scale: v } as Partial<ImageLayer>)}
                />
                <SliderField
                  label="Rotation"
                  value={selectedLayer.rotation}
                  min={-180}
                  max={180}
                  step={1}
                  display={`${selectedLayer.rotation}°`}
                  onChange={(v) => onUpdateLayer(selectedLayer.id, { rotation: v } as Partial<ImageLayer>)}
                />
                <SliderField
                  label="Blur"
                  value={selectedLayer.blur}
                  min={0}
                  max={48}
                  step={1}
                  display={`${selectedLayer.blur}px`}
                  onChange={(v) => onUpdateLayer(selectedLayer.id, { blur: v } as Partial<ImageLayer>)}
                />
                <SliderField
                  label="Brightness"
                  value={selectedLayer.brightness}
                  min={0.2}
                  max={2}
                  onChange={(v) =>
                    onUpdateLayer(selectedLayer.id, { brightness: v } as Partial<ImageLayer>)
                  }
                />
                <SliderField
                  label="Contrast"
                  value={selectedLayer.contrast}
                  min={0.2}
                  max={2}
                  onChange={(v) =>
                    onUpdateLayer(selectedLayer.id, { contrast: v } as Partial<ImageLayer>)
                  }
                />
                <SliderField
                  label="Saturation"
                  value={selectedLayer.saturation}
                  min={0}
                  max={2}
                  onChange={(v) =>
                    onUpdateLayer(selectedLayer.id, { saturation: v } as Partial<ImageLayer>)
                  }
                />
                <MotionControls
                  motion={selectedLayer.motion}
                  amount={selectedLayer.motionAmount}
                  cycles={selectedLayer.motionCycles}
                  onChange={(m, a, c) =>
                    onUpdateLayer(selectedLayer.id, {
                      motion: m,
                      motionAmount: a,
                      motionCycles: c,
                    } as Partial<ImageLayer>)
                  }
                />
              </div>
            )}
          </>
        ) : (
          <>
            <div className="section-index-head">
              <span className="section-label">Background &amp; Canvas</span>
              <span className="section-index-num">01</span>
            </div>
            <div className="inspector-section">
              <div className="field-grid-2">
                <div className="field-row">
                  <span className="field-label-line">Width (px)</span>
                  <input
                    type="number"
                    className="studio-input"
                    min={320}
                    max={4096}
                    step={2}
                    value={project.width}
                    onChange={(e) => {
                      const val = Math.max(320, Math.min(4096, Number(e.target.value) || 1920));
                      onUpdateProject({ width: val });
                    }}
                  />
                </div>
                <div className="field-row">
                  <span className="field-label-line">Height (px)</span>
                  <input
                    type="number"
                    className="studio-input"
                    min={320}
                    max={4096}
                    step={2}
                    value={project.height}
                    onChange={(e) => {
                      const val = Math.max(320, Math.min(4096, Number(e.target.value) || 1080));
                      onUpdateProject({ height: val });
                    }}
                  />
                </div>
              </div>

              <BackgroundDesigner
                background={resolveBackground(project)}
                onChange={onUpdateBackground}
              />
            </div>

            <div className="section-index-head">
              <span className="section-label">Grade &amp; Grain</span>
              <span className="section-index-num">02</span>
            </div>
            <div className="inspector-section">
              <SliderField
                label="Center Dim"
                value={project.fx.centerDim}
                min={0}
                max={0.8}
                display={`${Math.round(project.fx.centerDim * 100)}%`}
                onChange={(v) => onUpdateFX({ centerDim: v })}
              />
              <SliderField
                label="Vignette"
                value={project.fx.vignette}
                min={0}
                max={1}
                display={`${Math.round(project.fx.vignette * 100)}%`}
                onChange={(v) => onUpdateFX({ vignette: v })}
              />
              <SliderField
                label="Film Grain"
                value={project.fx.grain}
                min={0}
                max={0.3}
                display={`${Math.round(project.fx.grain * 100)}%`}
                onChange={(v) => onUpdateFX({ grain: v })}
              />
              <SliderField
                label="Temperature"
                value={project.fx.warmth}
                min={-0.6}
                max={0.6}
                display={project.fx.warmth >= 0 ? `+${project.fx.warmth.toFixed(2)}` : project.fx.warmth.toFixed(2)}
                onChange={(v) => onUpdateFX({ warmth: v })}
              />
              <SliderField
                label="Brightness"
                value={project.fx.brightness}
                min={0.6}
                max={1.4}
                onChange={(v) => onUpdateFX({ brightness: v })}
              />
              <SliderField
                label="Contrast"
                value={project.fx.contrast}
                min={0.7}
                max={1.5}
                onChange={(v) => onUpdateFX({ contrast: v })}
              />
              <SliderField
                label="Saturation"
                value={project.fx.saturation}
                min={0}
                max={1.8}
                onChange={(v) => onUpdateFX({ saturation: v })}
              />
            </div>

            <div className="section-index-head">
              <span className="section-label">Lyric Guide</span>
              <span className="section-index-num">03</span>
            </div>
            <div className="inspector-section">
              <ToggleRow
                label="Show overlay"
                checked={project.lyricOverlay.enabled}
                onChange={(v) => onUpdateLyric({ enabled: v })}
              />
              <div className="field-row">
                <span className="field-label-line">Sample</span>
                <select
                  className="studio-select"
                  value={project.lyricOverlay.sampleId}
                  onChange={(e) => {
                    const s = LYRIC_SAMPLES.find((x) => x.id === e.target.value);
                    if (s) onUpdateLyric({ sampleId: s.id, text: s.text, subtitle: s.subtitle });
                  }}
                >
                  {LYRIC_SAMPLES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                className="studio-textarea"
                aria-label="Test lyric text"
                value={project.lyricOverlay.text}
                onChange={(e) => onUpdateLyric({ text: e.target.value })}
              />
              <div className="field-grid-2">
                <div className="field-row">
                  <span className="field-label-line">Typeface</span>
                  <select
                    className="studio-select"
                    value={project.lyricOverlay.fontFamily}
                    onChange={(e) => onUpdateLyric({ fontFamily: e.target.value })}
                  >
                    {BUNDLED_FONTS.map((f) => (
                      <option key={f.label} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field-row">
                  <span className="field-label-line">Color</span>
                  <input
                    type="color"
                    className="studio-color"
                    value={project.lyricOverlay.color}
                    onChange={(e) => onUpdateLyric({ color: e.target.value })}
                  />
                </div>
              </div>
              <SliderField
                label="Size"
                value={project.lyricOverlay.fontSize}
                min={36}
                max={160}
                step={2}
                display={`${project.lyricOverlay.fontSize}px`}
                onChange={(v) => onUpdateLyric({ fontSize: v })}
              />
              <ToggleRow
                label="Safe area guides"
                checked={project.lyricOverlay.showSafeZones}
                onChange={(v) => onUpdateLyric({ showSafeZones: v })}
              />
              <ToggleRow
                label="Rule of thirds"
                checked={project.lyricOverlay.showGrid}
                onChange={(v) => onUpdateLyric({ showGrid: v })}
              />
            </div>
          </>
        )}
      </div>
    </aside>
  );
}

function ShaderInspector({
  layer,
  onChange,
}: {
  layer: ShaderLayer;
  onChange: (patch: Partial<ShaderLayer>) => void;
}) {
  const updateColor = (index: number, hex: string) => {
    const next = [...layer.colors] as [string, string, string, string];
    next[index] = hex;
    onChange({ colors: next });
  };

  return (
    <>
      <div className="inspector-section">
        <select
          className="studio-select"
          aria-label="Shader type"
          value={layer.shader}
          onChange={(e) => {
            const next = e.target.value as ShaderKind;
            onChange({
              shader: next,
              transparent: SHADER_META[next].defaultTransparent,
            });
          }}
        >
          {(Object.keys(SHADER_META) as ShaderKind[]).map((k) => (
            <option key={k} value={k}>
              {SHADER_META[k].label}
            </option>
          ))}
        </select>

        <ToggleRow
          label="Alpha overlay"
          checked={layer.transparent}
          onChange={(v) => onChange({ transparent: v })}
        />
      </div>

      <div className="inspector-section">
        <span className="section-label">Palette (Custom Hex)</span>
        <div className="field-grid-2">
          {layer.colors.map((hex, idx) => (
            <div className="color-hex-row" key={idx}>
              <input
                type="color"
                className="studio-color"
                style={{ width: 26, height: 22, flexShrink: 0 }}
                value={hex}
                onChange={(e) => updateColor(idx, e.target.value)}
                aria-label={`Color stop ${idx + 1}`}
              />
              <input
                type="text"
                className="studio-input mono-input"
                style={{ padding: '3px 5px', fontSize: 10.5 }}
                value={hex.toUpperCase()}
                maxLength={7}
                onChange={(e) => {
                  if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) {
                    updateColor(idx, e.target.value);
                  }
                }}
                aria-label={`Color stop ${idx + 1} hex`}
              />
            </div>
          ))}
        </div>

        <div className="palette-chip-list">
          {WORSHIP_PALETTES.map((pal) => (
            <button
              key={pal.name}
              className="palette-chip"
              title={pal.name}
              onClick={() => onChange({ colors: [...pal.colors] as [string, string, string, string] })}
            >
              {pal.colors.map((c, i) => (
                <span key={i} style={{ background: c }} />
              ))}
            </button>
          ))}
        </div>
      </div>

      <div className="inspector-section">
        <div className="inspector-title-row">
          <span className="section-label">Parameters</span>
          <button
            className="btn btn-ghost"
            style={{ height: 22, padding: '0 6px', fontFamily: 'var(--font-mono)', fontSize: 10 }}
            onClick={() => onChange({ seed: Math.round(Math.random() * 100) })}
          >
            <RefreshCw size={10} />
            SEED {layer.seed}
          </button>
        </div>

        <div className="field-row">
          <div className="field-label-line">
            <span>Cycles / Loop</span>
            <span className="field-val">{layer.cycles}×</span>
          </div>
          <div className="seg-group">
            {[1, 2, 3, 4].map((c) => (
              <button
                key={c}
                className={`seg-btn ${layer.cycles === c ? 'active' : ''}`}
                onClick={() => onChange({ cycles: c })}
              >
                {c}×
              </button>
            ))}
          </div>
        </div>

        <SliderField label="Scale" value={layer.scale} min={0.4} max={2.4} onChange={(v) => onChange({ scale: v })} />
        <SliderField label="Intensity" value={layer.intensity} min={0.2} max={2} onChange={(v) => onChange({ intensity: v })} />
        <SliderField label="Softness" value={layer.softness} min={0.05} max={1} onChange={(v) => onChange({ softness: v })} />
        <SliderField label="Density" value={layer.density} min={0.1} max={1} onChange={(v) => onChange({ density: v })} />
        <SliderField
          label="Angle"
          value={layer.angle}
          min={-180}
          max={180}
          step={1}
          display={`${layer.angle}°`}
          onChange={(v) => onChange({ angle: v })}
        />
        <div className="field-grid-2">
          <SliderField
            label="Origin X"
            value={layer.originX}
            min={0}
            max={1}
            display={`${Math.round(layer.originX * 100)}%`}
            onChange={(v) => onChange({ originX: v })}
          />
          <SliderField
            label="Origin Y"
            value={layer.originY}
            min={-0.15}
            max={1.15}
            display={`${Math.round(layer.originY * 100)}%`}
            onChange={(v) => onChange({ originY: v })}
          />
        </div>
      </div>
    </>
  );
}

function ShapeInspector({
  layer,
  onChange,
}: {
  layer: ShapeLayer;
  onChange: (patch: Partial<ShapeLayer>) => void;
}) {
  return (
    <>
      <div className="inspector-section">
        <select
          className="studio-select"
          aria-label="Shape geometry"
          value={layer.shape}
          onChange={(e) => onChange({ shape: e.target.value as ShapeKind })}
        >
          <option value="arch">Sanctuary Arch</option>
          <option value="double-arch">Twin Arches</option>
          <option value="cross">Cross Motif</option>
          <option value="dove">Geometric Dove</option>
          <option value="crown">Crown Motif</option>
          <option value="ring">Halo Ring</option>
          <option value="circle">Glow Orb</option>
          <option value="rounded-rect">Frame Box</option>
          <option value="corner-brackets">Corner Brackets</option>
          <option value="hexagon">Hexagon Frame</option>
          <option value="triangle">Sacred Triangle</option>
          <option value="diamond">Diamond</option>
          <option value="sunburst">Radial Lines</option>
          <option value="wave-divider">Horizon Wave</option>
          <option value="svg-path">Custom SVG Path</option>
        </select>

        {layer.shape === 'svg-path' && (
          <textarea
            className="studio-textarea"
            aria-label="SVG path data"
            value={layer.svgPath}
            onChange={(e) => onChange({ svgPath: e.target.value })}
          />
        )}

        <div className="field-grid-2">
          <SliderField label="X" value={layer.x} min={0} max={1} display={`${Math.round(layer.x * 100)}%`} onChange={(v) => onChange({ x: v })} />
          <SliderField label="Y" value={layer.y} min={0} max={1} display={`${Math.round(layer.y * 100)}%`} onChange={(v) => onChange({ y: v })} />
        </div>
        <div className="field-grid-2">
          <SliderField label="W" value={layer.width} min={0.04} max={1.2} display={`${Math.round(layer.width * 100)}%`} onChange={(v) => onChange({ width: v })} />
          <SliderField label="H" value={layer.height} min={0.04} max={1.2} display={`${Math.round(layer.height * 100)}%`} onChange={(v) => onChange({ height: v })} />
        </div>
        <SliderField label="Rotation" value={layer.rotation} min={-180} max={180} step={1} display={`${layer.rotation}°`} onChange={(v) => onChange({ rotation: v })} />
      </div>

      <div className="inspector-section">
        <span className="section-label">Fill &amp; Stroke</span>
        <div className="seg-group">
          {(['none', 'solid', 'linear', 'radial'] as const).map((ft) => (
            <button key={ft} className={`seg-btn ${layer.fillType === ft ? 'active' : ''}`} onClick={() => onChange({ fillType: ft })}>
              {ft.toUpperCase()}
            </button>
          ))}
        </div>

        {layer.fillType !== 'none' && (
          <div className="field-grid-2">
            <input type="color" className="studio-color" value={layer.fillColor} onChange={(e) => onChange({ fillColor: e.target.value })} />
            {(layer.fillType === 'linear' || layer.fillType === 'radial') && (
              <input type="color" className="studio-color" value={layer.fillColor2} onChange={(e) => onChange({ fillColor2: e.target.value })} />
            )}
          </div>
        )}

        <div className="field-grid-2">
          <SliderField label="Stroke" value={layer.strokeWidth} min={0} max={24} step={0.5} display={`${layer.strokeWidth}px`} onChange={(v) => onChange({ strokeWidth: v })} />
          <div className="field-row">
            <span className="field-label-line">Color</span>
            <input type="color" className="studio-color" value={layer.strokeColor} onChange={(e) => onChange({ strokeColor: e.target.value })} />
          </div>
        </div>
        <ToggleRow label="Dashed" checked={layer.strokeDashed} onChange={(v) => onChange({ strokeDashed: v })} />

        {layer.shape === 'rounded-rect' && (
          <SliderField label="Radius" value={layer.cornerRadius} min={0} max={100} step={1} display={`${layer.cornerRadius}%`} onChange={(v) => onChange({ cornerRadius: v })} />
        )}

        <div className="field-grid-2">
          <SliderField label="Glow" value={layer.glowBlur} min={0} max={160} step={2} display={`${layer.glowBlur}px`} onChange={(v) => onChange({ glowBlur: v })} />
          <div className="field-row">
            <span className="field-label-line">Color</span>
            <input type="color" className="studio-color" value={layer.glowColor} onChange={(e) => onChange({ glowColor: e.target.value })} />
          </div>
        </div>

        <MotionControls
          motion={layer.motion}
          amount={layer.motionAmount}
          cycles={layer.motionCycles}
          onChange={(m, a, c) => onChange({ motion: m, motionAmount: a, motionCycles: c })}
        />
      </div>
    </>
  );
}

function TextInspector({
  layer,
  onChange,
}: {
  layer: TextLayer;
  onChange: (patch: Partial<TextLayer>) => void;
}) {
  return (
    <div className="inspector-section">
      <textarea className="studio-textarea" aria-label="Text content" value={layer.text} onChange={(e) => onChange({ text: e.target.value })} />
      <div className="field-grid-2">
        <select className="studio-select" value={layer.fontFamily} onChange={(e) => onChange({ fontFamily: e.target.value })}>
          {BUNDLED_FONTS.map((f) => (
            <option key={f.label} value={f.value}>{f.label}</option>
          ))}
        </select>
        <input type="color" className="studio-color" value={layer.color} onChange={(e) => onChange({ color: e.target.value })} />
      </div>
      <div className="seg-group">
        {(['left', 'center', 'right'] as const).map((a) => (
          <button key={a} className={`seg-btn ${layer.align === a ? 'active' : ''}`} onClick={() => onChange({ align: a })}>
            {a.toUpperCase()}
          </button>
        ))}
      </div>
      <SliderField label="Size" value={layer.fontSize} min={20} max={320} step={2} display={`${layer.fontSize}px`} onChange={(v) => onChange({ fontSize: v })} />
      <SliderField label="Tracking" value={layer.letterSpacing} min={-0.05} max={0.6} step={0.01} display={`${layer.letterSpacing.toFixed(2)}em`} onChange={(v) => onChange({ letterSpacing: v })} />
      <SliderField label="Leading" value={layer.lineHeight} min={0.85} max={2} step={0.05} onChange={(v) => onChange({ lineHeight: v })} />
      <div className="field-grid-2">
        <select className="studio-select" value={layer.fontWeight} onChange={(e) => onChange({ fontWeight: Number(e.target.value) })}>
          {[400, 500, 600, 700, 800].map((w) => (
            <option key={w} value={w}>{w}</option>
          ))}
        </select>
        <SliderField label="Rotate" value={layer.rotation} min={-180} max={180} step={1} display={`${layer.rotation}°`} onChange={(v) => onChange({ rotation: v })} />
      </div>
      <ToggleRow label="Uppercase" checked={layer.uppercase} onChange={(v) => onChange({ uppercase: v })} />
      <ToggleRow label="Italic" checked={layer.italic} onChange={(v) => onChange({ italic: v })} />
      <SliderField label="Shadow" value={layer.shadowBlur} min={0} max={80} step={1} display={`${layer.shadowBlur}px`} onChange={(v) => onChange({ shadowBlur: v })} />
      <MotionControls
        motion={layer.motion}
        amount={layer.motionAmount}
        cycles={layer.motionCycles}
        onChange={(m, a, c) => onChange({ motion: m, motionAmount: a, motionCycles: c })}
      />
    </div>
  );
}

function MotionControls({
  motion,
  amount,
  cycles,
  onChange,
}: {
  motion: MotionPreset;
  amount: number;
  cycles: number;
  onChange: (motion: MotionPreset, amount: number, cycles: number) => void;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: '1px solid var(--rule)' }}>
      <span className="section-label">Loop Motion</span>
      <select className="studio-select" value={motion} onChange={(e) => onChange(e.target.value as MotionPreset, amount, cycles)}>
        {MOTION_PRESETS.map((m) => (
          <option key={m.value} value={m.value}>{m.label}</option>
        ))}
      </select>
      {motion !== 'none' && (
        <>
          <SliderField label="Amount" value={amount} min={0.05} max={1} display={`${Math.round(amount * 100)}%`} onChange={(v) => onChange(motion, v, cycles)} />
          <div className="seg-group">
            {[1, 2, 3, 4].map((c) => (
              <button key={c} className={`seg-btn ${cycles === c ? 'active' : ''}`} onClick={() => onChange(motion, amount, c)}>
                {c}×
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
