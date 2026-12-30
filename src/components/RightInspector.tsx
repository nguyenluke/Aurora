import { RefreshCw, SlidersHorizontal, Subtitles, Upload } from 'lucide-react';
import { useRef } from 'react';
import {
  BLEND_MODES,
  BUNDLED_FONTS,
  LYRIC_SAMPLES,
  MOTION_PRESETS,
  WORSHIP_PALETTES,
} from '../data/presets';
import { SHADER_META } from '../engine/shaders';
import type {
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

interface RightInspectorProps {
  project: Project;
  selectedLayer: Layer | null;
  onUpdateLayer: (id: string, patch: Partial<Layer>) => void;
  onUpdateProject: (patch: Partial<Project>) => void;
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
  onUpdateProject,
  onUpdateFX,
  onUpdateLyric,
  onReplaceImage,
}: RightInspectorProps) {
  const replaceImgRef = useRef<HTMLInputElement>(null);

  return (
    <aside className="sidebar sidebar-right">
      <div className="sidebar-header-row" style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <SlidersHorizontal size={13} color="#2dd4bf" />
          <span className="section-label" style={{ color: '#e2e8f0' }}>
            {selectedLayer ? 'Layer Inspector' : 'Scene & Global FX'}
          </span>
        </div>
        {selectedLayer && (
          <span style={{ fontSize: 10.5, color: '#64748b', textTransform: 'uppercase' }}>
            {selectedLayer.type}
          </span>
        )}
      </div>

      <div className="sidebar-scroll" style={{ padding: 0, gap: 0 }}>
        {selectedLayer ? (
          <>
            {/* Common Photoshop-style Layer Controls */}
            <div className="inspector-section">
              <div className="field-row">
                <span className="field-label-line">Name</span>
                <input
                  type="text"
                  className="studio-input"
                  value={selectedLayer.name}
                  onChange={(e) => onUpdateLayer(selectedLayer.id, { name: e.target.value })}
                />
              </div>

              <div className="field-grid-2">
                <div className="field-row">
                  <span className="field-label-line">Blend Mode</span>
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

            {/* Shader-specific controls */}
            {selectedLayer.type === 'shader' && (
              <ShaderInspector
                layer={selectedLayer}
                onChange={(patch) => onUpdateLayer(selectedLayer.id, patch)}
              />
            )}

            {/* Shape-specific controls */}
            {selectedLayer.type === 'shape' && (
              <ShapeInspector
                layer={selectedLayer}
                onChange={(patch) => onUpdateLayer(selectedLayer.id, patch)}
              />
            )}

            {/* Text-specific controls */}
            {selectedLayer.type === 'text' && (
              <TextInspector
                layer={selectedLayer}
                onChange={(patch) => onUpdateLayer(selectedLayer.id, patch)}
              />
            )}

            {/* Image-specific controls */}
            {selectedLayer.type === 'image' && (
              <div className="inspector-section">
                <span className="section-label">Image Controls</span>
                <button
                  className="btn"
                  style={{ width: '100%' }}
                  onClick={() => replaceImgRef.current?.click()}
                >
                  <Upload size={13} />
                  <span>Replace Image ({selectedLayer.fileName})</span>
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
                      {fit === 'contain' ? 'Fit (Contain)' : 'Fill (Cover)'}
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
            {/* Canvas Dimensions */}
            <div className="inspector-section">
              <span className="section-label">Canvas & LED Wall Size</span>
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
              <div className="field-row">
                <span className="field-label-line">Base Background</span>
                <input
                  type="color"
                  className="studio-color"
                  value={project.backgroundColor}
                  onChange={(e) => onUpdateProject({ backgroundColor: e.target.value })}
                />
              </div>
            </div>

            {/* Global Look & Anti-Banding FX */}
            <div className="inspector-section">
              <span className="section-label">Atmosphere & Color Grade</span>
              <SliderField
                label="Center Dim (Lyric Contrast)"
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
                label="Anti-Banding Film Grain"
                value={project.fx.grain}
                min={0}
                max={0.3}
                display={`${Math.round(project.fx.grain * 100)}%`}
                onChange={(v) => onUpdateFX({ grain: v })}
              />
              <SliderField
                label="Warmth (Cool ↔ Warm)"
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

            {/* Lyric Readability Preview Controls */}
            <div className="inspector-section">
              <div className="inspector-title-row">
                <span className="section-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Subtitles size={12} color="#2dd4bf" />
                  Lyric Readability Overlay
                </span>
              </div>
              <ToggleRow
                label="Show preview lyrics"
                checked={project.lyricOverlay.enabled}
                onChange={(v) => onUpdateLyric({ enabled: v })}
              />
              <div className="field-row">
                <span className="field-label-line">Sample Template</span>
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
              <div className="field-row">
                <span className="field-label-line">Test Lyrics / Scripture</span>
                <textarea
                  className="studio-textarea"
                  value={project.lyricOverlay.text}
                  onChange={(e) => onUpdateLyric({ text: e.target.value })}
                />
              </div>
              <div className="field-grid-2">
                <div className="field-row">
                  <span className="field-label-line">Font</span>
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
                  <span className="field-label-line">Text Color</span>
                  <input
                    type="color"
                    className="studio-color"
                    value={project.lyricOverlay.color}
                    onChange={(e) => onUpdateLyric({ color: e.target.value })}
                  />
                </div>
              </div>
              <SliderField
                label="Font Size"
                value={project.lyricOverlay.fontSize}
                min={36}
                max={160}
                step={2}
                display={`${project.lyricOverlay.fontSize}px`}
                onChange={(v) => onUpdateLyric({ fontSize: v })}
              />
              <ToggleRow
                label="Show title/action safe zones"
                checked={project.lyricOverlay.showSafeZones}
                onChange={(v) => onUpdateLyric({ showSafeZones: v })}
              />
              <ToggleRow
                label="Show rule-of-thirds grid"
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
        <span className="section-label">Shader Engine</span>
        <select
          className="studio-select"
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
          label="Transparent overlay mode"
          checked={layer.transparent}
          onChange={(v) => onChange({ transparent: v })}
        />
      </div>

      <div className="inspector-section">
        <span className="section-label">Color Palette</span>
        <div className="color-row">
          {layer.colors.map((hex, idx) => (
            <div className="color-swatch-box" key={idx}>
              <input
                type="color"
                className="studio-color"
                value={hex}
                onChange={(e) => updateColor(idx, e.target.value)}
                aria-label={`Color stop ${idx + 1}`}
              />
              <span style={{ fontSize: 9.5, color: '#64748b' }}>
                {idx === 0 ? 'Base' : idx === 3 ? 'Peak' : `Mid ${idx}`}
              </span>
            </div>
          ))}
        </div>

        <div className="palette-chip-list">
          {WORSHIP_PALETTES.map((pal) => (
            <button
              key={pal.name}
              className="palette-chip"
              title={`Apply palette: ${pal.name}`}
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
          <span className="section-label">Motion & Optics</span>
          <button
            className="btn btn-ghost btn-icon-sm"
            style={{ width: 'auto', padding: '0 6px', fontSize: 10.5 }}
            onClick={() => onChange({ seed: Math.round(Math.random() * 100) })}
            title="Randomize organic seed"
          >
            <RefreshCw size={11} />
            Seed {layer.seed}
          </button>
        </div>

        <div className="field-row">
          <div className="field-label-line">
            <span>Seamless Loop Cycles</span>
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

        <SliderField
          label="Scale / Zoom"
          value={layer.scale}
          min={0.4}
          max={2.4}
          onChange={(v) => onChange({ scale: v })}
        />
        <SliderField
          label="Intensity / Glow"
          value={layer.intensity}
          min={0.2}
          max={2}
          onChange={(v) => onChange({ intensity: v })}
        />
        <SliderField
          label="Softness"
          value={layer.softness}
          min={0.05}
          max={1}
          onChange={(v) => onChange({ softness: v })}
        />
        <SliderField
          label="Density / Detail"
          value={layer.density}
          min={0.1}
          max={1}
          onChange={(v) => onChange({ density: v })}
        />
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
        <span className="section-label">Vector Shape</span>
        <select
          className="studio-select"
          value={layer.shape}
          onChange={(e) => onChange({ shape: e.target.value as ShapeKind })}
        >
          <option value="arch">Sanctuary Arch</option>
          <option value="cross">Cross Motif</option>
          <option value="ring">Halo Ring</option>
          <option value="circle">Glow Orb / Circle</option>
          <option value="rounded-rect">Rounded Frame</option>
          <option value="diamond">Diamond</option>
          <option value="sunburst">Geometric Rays</option>
          <option value="svg-path">Custom SVG Path</option>
        </select>

        {layer.shape === 'svg-path' && (
          <div className="field-row">
            <span className="field-label-line">SVG Path (0–100 viewBox)</span>
            <textarea
              className="studio-textarea"
              value={layer.svgPath}
              onChange={(e) => onChange({ svgPath: e.target.value })}
            />
          </div>
        )}

        <div className="field-grid-2">
          <SliderField
            label="Pos X"
            value={layer.x}
            min={0}
            max={1}
            display={`${Math.round(layer.x * 100)}%`}
            onChange={(v) => onChange({ x: v })}
          />
          <SliderField
            label="Pos Y"
            value={layer.y}
            min={0}
            max={1}
            display={`${Math.round(layer.y * 100)}%`}
            onChange={(v) => onChange({ y: v })}
          />
        </div>
        <div className="field-grid-2">
          <SliderField
            label="Width"
            value={layer.width}
            min={0.04}
            max={1.2}
            display={`${Math.round(layer.width * 100)}%`}
            onChange={(v) => onChange({ width: v })}
          />
          <SliderField
            label="Height"
            value={layer.height}
            min={0.04}
            max={1.2}
            display={`${Math.round(layer.height * 100)}%`}
            onChange={(v) => onChange({ height: v })}
          />
        </div>
        <SliderField
          label="Rotation"
          value={layer.rotation}
          min={-180}
          max={180}
          step={1}
          display={`${layer.rotation}°`}
          onChange={(v) => onChange({ rotation: v })}
        />
      </div>

      <div className="inspector-section">
        <span className="section-label">Fill, Stroke & Glow</span>
        <div className="seg-group">
          {(['none', 'solid', 'linear', 'radial'] as const).map((ft) => (
            <button
              key={ft}
              className={`seg-btn ${layer.fillType === ft ? 'active' : ''}`}
              onClick={() => onChange({ fillType: ft })}
            >
              {ft.charAt(0).toUpperCase() + ft.slice(1)}
            </button>
          ))}
        </div>

        {layer.fillType !== 'none' && (
          <div className="field-grid-2">
            <div className="field-row">
              <span className="field-label-line">Fill Color 1</span>
              <input
                type="color"
                className="studio-color"
                value={layer.fillColor}
                onChange={(e) => onChange({ fillColor: e.target.value })}
              />
            </div>
            {(layer.fillType === 'linear' || layer.fillType === 'radial') && (
              <div className="field-row">
                <span className="field-label-line">Fill Color 2</span>
                <input
                  type="color"
                  className="studio-color"
                  value={layer.fillColor2}
                  onChange={(e) => onChange({ fillColor2: e.target.value })}
                />
              </div>
            )}
          </div>
        )}

        <div className="field-grid-2">
          <SliderField
            label="Stroke Width"
            value={layer.strokeWidth}
            min={0}
            max={24}
            step={0.5}
            display={`${layer.strokeWidth}px`}
            onChange={(v) => onChange({ strokeWidth: v })}
          />
          <div className="field-row">
            <span className="field-label-line">Stroke Color</span>
            <input
              type="color"
              className="studio-color"
              value={layer.strokeColor}
              onChange={(e) => onChange({ strokeColor: e.target.value })}
            />
          </div>
        </div>
        <ToggleRow
          label="Dashed stroke"
          checked={layer.strokeDashed}
          onChange={(v) => onChange({ strokeDashed: v })}
        />

        {layer.shape === 'rounded-rect' && (
          <SliderField
            label="Corner Radius"
            value={layer.cornerRadius}
            min={0}
            max={100}
            step={1}
            display={`${layer.cornerRadius}%`}
            onChange={(v) => onChange({ cornerRadius: v })}
          />
        )}

        <div className="field-grid-2">
          <SliderField
            label="Glow Blur"
            value={layer.glowBlur}
            min={0}
            max={160}
            step={2}
            display={`${layer.glowBlur}px`}
            onChange={(v) => onChange({ glowBlur: v })}
          />
          <div className="field-row">
            <span className="field-label-line">Glow Color</span>
            <input
              type="color"
              className="studio-color"
              value={layer.glowColor}
              onChange={(e) => onChange({ glowColor: e.target.value })}
            />
          </div>
        </div>

        <MotionControls
          motion={layer.motion}
          amount={layer.motionAmount}
          cycles={layer.motionCycles}
          onChange={(m, a, c) =>
            onChange({ motion: m, motionAmount: a, motionCycles: c })
          }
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
    <>
      <div className="inspector-section">
        <span className="section-label">Typography</span>
        <textarea
          className="studio-textarea"
          value={layer.text}
          onChange={(e) => onChange({ text: e.target.value })}
        />
        <div className="field-grid-2">
          <div className="field-row">
            <span className="field-label-line">Font Family</span>
            <select
              className="studio-select"
              value={layer.fontFamily}
              onChange={(e) => onChange({ fontFamily: e.target.value })}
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
              value={layer.color}
              onChange={(e) => onChange({ color: e.target.value })}
            />
          </div>
        </div>

        <div className="seg-group">
          {(['left', 'center', 'right'] as const).map((a) => (
            <button
              key={a}
              className={`seg-btn ${layer.align === a ? 'active' : ''}`}
              onClick={() => onChange({ align: a })}
            >
              {a.charAt(0).toUpperCase() + a.slice(1)}
            </button>
          ))}
        </div>

        <SliderField
          label="Font Size"
          value={layer.fontSize}
          min={20}
          max={320}
          step={2}
          display={`${layer.fontSize}px`}
          onChange={(v) => onChange({ fontSize: v })}
        />
        <SliderField
          label="Letter Spacing"
          value={layer.letterSpacing}
          min={-0.05}
          max={0.6}
          step={0.01}
          display={`${layer.letterSpacing.toFixed(2)}em`}
          onChange={(v) => onChange({ letterSpacing: v })}
        />
        <SliderField
          label="Line Height"
          value={layer.lineHeight}
          min={0.85}
          max={2}
          step={0.05}
          onChange={(v) => onChange({ lineHeight: v })}
        />
        <div className="field-grid-2">
          <div className="field-row">
            <span className="field-label-line">Weight</span>
            <select
              className="studio-select"
              value={layer.fontWeight}
              onChange={(e) => onChange({ fontWeight: Number(e.target.value) })}
            >
              {[400, 500, 600, 700, 800].map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>
          <SliderField
            label="Rotation"
            value={layer.rotation}
            min={-180}
            max={180}
            step={1}
            display={`${layer.rotation}°`}
            onChange={(v) => onChange({ rotation: v })}
          />
        </div>
        <ToggleRow
          label="Uppercase"
          checked={layer.uppercase}
          onChange={(v) => onChange({ uppercase: v })}
        />
        <ToggleRow
          label="Italic"
          checked={layer.italic}
          onChange={(v) => onChange({ italic: v })}
        />
        <SliderField
          label="Drop Shadow / Glow"
          value={layer.shadowBlur}
          min={0}
          max={80}
          step={1}
          display={`${layer.shadowBlur}px`}
          onChange={(v) => onChange({ shadowBlur: v })}
        />
        <MotionControls
          motion={layer.motion}
          amount={layer.motionAmount}
          cycles={layer.motionCycles}
          onChange={(m, a, c) =>
            onChange({ motion: m, motionAmount: a, motionCycles: c })
          }
        />
      </div>
    </>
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, paddingTop: 6, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
      <span className="section-label">Seamless Layer Motion</span>
      <select
        className="studio-select"
        value={motion}
        onChange={(e) => onChange(e.target.value as MotionPreset, amount, cycles)}
      >
        {MOTION_PRESETS.map((m) => (
          <option key={m.value} value={m.value}>
            {m.label}
          </option>
        ))}
      </select>
      {motion !== 'none' && (
        <>
          <SliderField
            label="Motion Amount"
            value={amount}
            min={0.05}
            max={1}
            display={`${Math.round(amount * 100)}%`}
            onChange={(v) => onChange(motion, v, cycles)}
          />
          <div className="field-row">
            <div className="field-label-line">
              <span>Cycles / Loop</span>
              <span className="field-val">{cycles}×</span>
            </div>
            <div className="seg-group">
              {[1, 2, 3, 4].map((c) => (
                <button
                  key={c}
                  className={`seg-btn ${cycles === c ? 'active' : ''}`}
                  onClick={() => onChange(motion, amount, c)}
                >
                  {c}×
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
