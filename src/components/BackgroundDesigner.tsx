import { ArrowLeftRight, Plus, Shuffle, X } from 'lucide-react';
import {
  BACKGROUND_GRADIENT_SWATCHES,
  generateDarkBackgroundHarmony,
} from '../data/presets';
import type { BackgroundConfig, BackgroundMode, ColorStop } from '../types/project';
import { createId } from '../utils/id';

interface BackgroundDesignerProps {
  background: BackgroundConfig;
  onChange: (next: BackgroundConfig) => void;
}

function previewCss(bg: BackgroundConfig): string {
  if (bg.mode === 'solid') return bg.solidColor;
  const stopsCss = [...bg.stops]
    .sort((a, b) => a.position - b.position)
    .map((s) => `${s.color} ${s.position}%`)
    .join(', ');
  if (bg.mode === 'linear') {
    return `linear-gradient(${bg.angle}deg, ${stopsCss})`;
  }
  if (bg.mode === 'radial') {
    return `radial-gradient(circle at ${bg.centerX * 100}% ${bg.centerY * 100}%, ${stopsCss})`;
  }
  const [c0, c1, c2, c3] = bg.meshColors;
  return `radial-gradient(circle at 18% 22%, ${c1} 0%, transparent 65%), radial-gradient(circle at 82% 28%, ${c2} 0%, transparent 65%), radial-gradient(circle at 52% 86%, ${c3} 0%, transparent 68%), ${c0}`;
}

export function BackgroundDesigner({ background, onChange }: BackgroundDesignerProps) {
  const updateMode = (mode: BackgroundMode) => {
    onChange({ ...background, mode });
  };

  const updateStop = (id: string, patch: Partial<ColorStop>) => {
    onChange({
      ...background,
      stops: background.stops.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const addStop = () => {
    if (background.stops.length >= 5) return;
    const midColor = '#1c3b57';
    onChange({
      ...background,
      stops: [...background.stops, { id: createId('stop'), color: midColor, position: 50 }],
    });
  };

  const removeStop = (id: string) => {
    if (background.stops.length <= 2) return;
    onChange({
      ...background,
      stops: background.stops.filter((s) => s.id !== id),
    });
  };

  const reverseStops = () => {
    onChange({
      ...background,
      stops: background.stops.map((s) => ({ ...s, position: 100 - s.position })),
    });
  };

  const updateMeshColor = (idx: number, hex: string) => {
    const next = [...background.meshColors] as [string, string, string, string];
    next[idx] = hex;
    onChange({ ...background, meshColors: next });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Live swatch preview */}
      <div
        className="bg-designer-preview"
        style={{ background: previewCss(background) }}
        title="Base background preview (underneath all shader/shape layers)"
      >
        <span className="bg-preview-label">{background.mode.toUpperCase()}</span>
        <button
          className="bg-preview-gen-btn"
          onClick={() => onChange(generateDarkBackgroundHarmony(background.mode))}
          title="Generate new dark worship color harmony"
        >
          <Shuffle size={10} />
          <span>Generate</span>
        </button>
      </div>

      {/* Mode segmented switch */}
      <div className="seg-group">
        {(['solid', 'linear', 'radial', 'mesh'] as const).map((m) => (
          <button
            key={m}
            className={`seg-btn ${background.mode === m ? 'active' : ''}`}
            onClick={() => updateMode(m)}
          >
            {m.toUpperCase()}
          </button>
        ))}
      </div>

      {/* Solid Color Mode */}
      {background.mode === 'solid' && (
        <div className="color-hex-row">
          <input
            type="color"
            className="studio-color"
            style={{ width: 34, height: 26, flexShrink: 0 }}
            value={background.solidColor}
            onChange={(e) => onChange({ ...background, solidColor: e.target.value })}
          />
          <input
            type="text"
            className="studio-input mono-input"
            value={background.solidColor.toUpperCase()}
            maxLength={7}
            onChange={(e) => {
              const v = e.target.value;
              if (/^#[0-9a-fA-F]{0,6}$/.test(v)) {
                onChange({ ...background, solidColor: v });
              }
            }}
            aria-label="Solid background hex color"
          />
        </div>
      )}

      {/* Linear / Radial Gradient Mode */}
      {(background.mode === 'linear' || background.mode === 'radial') && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="section-label">Stops ({background.stops.length}/5)</span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                className="btn btn-ghost btn-icon-sm"
                onClick={reverseStops}
                title="Reverse gradient direction"
              >
                <ArrowLeftRight size={11} />
              </button>
              <button
                className="btn btn-ghost btn-icon-sm"
                disabled={background.stops.length >= 5}
                onClick={addStop}
                title="Add color stop"
              >
                <Plus size={12} />
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {background.stops.map((stop) => (
              <div key={stop.id} className="stop-row">
                <input
                  type="color"
                  className="studio-color"
                  style={{ width: 26, height: 22, flexShrink: 0 }}
                  value={stop.color}
                  onChange={(e) => updateStop(stop.id, { color: e.target.value })}
                />
                <input
                  type="text"
                  className="studio-input mono-input"
                  style={{ width: 68, padding: '3px 5px', fontSize: 10.5 }}
                  value={stop.color.toUpperCase()}
                  maxLength={7}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (/^#[0-9a-fA-F]{6}$/.test(v)) {
                      updateStop(stop.id, { color: v });
                    }
                  }}
                />
                <input
                  type="range"
                  className="studio-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={stop.position}
                  title="Double-click to reset stop evenly"
                  onDoubleClick={() => {
                    const idx = background.stops.findIndex((s) => s.id === stop.id);
                    const evenPos = Math.round((idx / Math.max(1, background.stops.length - 1)) * 100);
                    updateStop(stop.id, { position: evenPos });
                  }}
                  onChange={(e) => updateStop(stop.id, { position: Number(e.target.value) })}
                />
                <span className="stop-pos">{stop.position}%</span>
                <button
                  className="btn btn-ghost btn-icon-sm"
                  disabled={background.stops.length <= 2}
                  onClick={() => removeStop(stop.id)}
                  title="Remove stop"
                >
                  <X size={11} />
                </button>
              </div>
            ))}
          </div>

          {background.mode === 'linear' ? (
            <div className="field-row">
              <div
                className="field-label-line"
                onDoubleClick={() => onChange({ ...background, angle: 135 })}
                title="Double-click to reset (135°)"
                style={{ cursor: 'pointer' }}
              >
                <span>Angle</span>
                <span className="field-val">{background.angle}°</span>
              </div>
              <input
                type="range"
                className="studio-slider"
                min={0}
                max={360}
                step={1}
                value={background.angle}
                title="Double-click to reset (135°)"
                onDoubleClick={() => onChange({ ...background, angle: 135 })}
                onChange={(e) => onChange({ ...background, angle: Number(e.target.value) })}
              />
            </div>
          ) : (
            <div className="field-grid-2">
              <div className="field-row">
                <div
                  className="field-label-line"
                  onDoubleClick={() => onChange({ ...background, centerX: 0.5 })}
                  title="Double-click to reset (50%)"
                  style={{ cursor: 'pointer' }}
                >
                  <span>Center X</span>
                  <span className="field-val">{Math.round(background.centerX * 100)}%</span>
                </div>
                <input
                  type="range"
                  className="studio-slider"
                  min={0}
                  max={1}
                  step={0.01}
                  value={background.centerX}
                  title="Double-click to reset (50%)"
                  onDoubleClick={() => onChange({ ...background, centerX: 0.5 })}
                  onChange={(e) => onChange({ ...background, centerX: parseFloat(e.target.value) })}
                />
              </div>
              <div className="field-row">
                <div
                  className="field-label-line"
                  onDoubleClick={() => onChange({ ...background, centerY: 0.42 })}
                  title="Double-click to reset (42%)"
                  style={{ cursor: 'pointer' }}
                >
                  <span>Center Y</span>
                  <span className="field-val">{Math.round(background.centerY * 100)}%</span>
                </div>
                <input
                  type="range"
                  className="studio-slider"
                  min={0}
                  max={1}
                  step={0.01}
                  value={background.centerY}
                  title="Double-click to reset (42%)"
                  onDoubleClick={() => onChange({ ...background, centerY: 0.42 })}
                  onChange={(e) => onChange({ ...background, centerY: parseFloat(e.target.value) })}
                />
              </div>
              <div className="field-row" style={{ gridColumn: '1 / -1' }}>
                <div
                  className="field-label-line"
                  onDoubleClick={() => onChange({ ...background, radius: 0.95 })}
                  title="Double-click to reset (95%)"
                  style={{ cursor: 'pointer' }}
                >
                  <span>Spread</span>
                  <span className="field-val">{Math.round(background.radius * 100)}%</span>
                </div>
                <input
                  type="range"
                  className="studio-slider"
                  min={0.3}
                  max={1.8}
                  step={0.02}
                  value={background.radius}
                  title="Double-click to reset (95%)"
                  onDoubleClick={() => onChange({ ...background, radius: 0.95 })}
                  onChange={(e) => onChange({ ...background, radius: parseFloat(e.target.value) })}
                />
              </div>
            </div>
          )}
        </>
      )}

      {/* 4-Point Mesh Mode */}
      {background.mode === 'mesh' && (
        <>
          <div className="field-grid-2">
            {background.meshColors.map((hex, i) => (
              <div className="color-hex-row" key={i}>
                <input
                  type="color"
                  className="studio-color"
                  style={{ width: 26, height: 22, flexShrink: 0 }}
                  value={hex}
                  onChange={(e) => updateMeshColor(i, e.target.value)}
                />
                <input
                  type="text"
                  className="studio-input mono-input"
                  style={{ padding: '3px 5px', fontSize: 10.5 }}
                  value={hex.toUpperCase()}
                  maxLength={7}
                  onChange={(e) => {
                    if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) {
                      updateMeshColor(i, e.target.value);
                    }
                  }}
                />
              </div>
            ))}
          </div>
          <div className="field-row">
            <div
              className="field-label-line"
              onDoubleClick={() => onChange({ ...background, meshSoftness: 0.72 })}
              title="Double-click to reset (72%)"
              style={{ cursor: 'pointer' }}
            >
              <span>Blend Softness</span>
              <span className="field-val">{Math.round(background.meshSoftness * 100)}%</span>
            </div>
            <input
              type="range"
              className="studio-slider"
              min={0.2}
              max={1}
              step={0.02}
              value={background.meshSoftness}
              title="Double-click to reset (72%)"
              onDoubleClick={() => onChange({ ...background, meshSoftness: 0.72 })}
              onChange={(e) =>
                onChange({ ...background, meshSoftness: parseFloat(e.target.value) })
              }
            />
          </div>
        </>
      )}

      {/* Quick Dark Starting Swatches */}
      <div className="bg-quick-swatches">
        {BACKGROUND_GRADIENT_SWATCHES.map((sw) => {
          const css =
            sw.config.mode === 'mesh' && sw.config.meshColors
              ? `radial-gradient(circle at 20% 25%, ${sw.config.meshColors[1]}, transparent 70%), radial-gradient(circle at 80% 35%, ${sw.config.meshColors[2]}, transparent 70%), ${sw.config.meshColors[0]}`
              : sw.config.mode === 'radial' && sw.config.stops
              ? `radial-gradient(circle, ${sw.config.stops.map((s) => `${s.color} ${s.position}%`).join(', ')})`
              : `linear-gradient(${sw.config.angle ?? 160}deg, ${(sw.config.stops ?? []).map((s) => `${s.color} ${s.position}%`).join(', ')})`;
          return (
            <button
              key={sw.name}
              className="bg-swatch-btn"
              style={{ background: css }}
              title={sw.name}
              onClick={() =>
                onChange({
                  ...background,
                  ...sw.config,
                  stops: sw.config.stops
                    ? sw.config.stops.map((s) => ({ ...s, id: createId('stop') }))
                    : background.stops,
                })
              }
            />
          );
        })}
      </div>
    </div>
  );
}
