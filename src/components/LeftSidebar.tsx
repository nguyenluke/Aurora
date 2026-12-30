import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { WORSHIP_PRESETS } from '../data/presets';
import { SHADER_META } from '../engine/shaders';
import type { Layer, ShaderKind, ShapeKind } from '../types/project';

type LeftTab = 'layers' | 'looks' | 'insert';

interface LeftSidebarProps {
  layers: Layer[];
  selectedLayerId: string | null;
  onSelectLayer: (id: string | null) => void;
  onToggleVisible: (id: string) => void;
  onToggleLock: (id: string) => void;
  onMoveLayer: (id: string, direction: 'up' | 'down') => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onApplyPreset: (presetId: string) => void;
  onAddShader: (shader: ShaderKind) => void;
  onAddShape: (shape: ShapeKind) => void;
  onAddText: () => void;
  onUploadImage: (file: File) => void;
}

const SHAPE_ROWS: { kind: ShapeKind; label: string; tag: string }[] = [
  { kind: 'arch', label: 'Sanctuary Arch', tag: 'VECTOR' },
  { kind: 'cross', label: 'Cross Motif', tag: 'VECTOR' },
  { kind: 'ring', label: 'Halo Ring', tag: 'STROKE' },
  { kind: 'circle', label: 'Glow Orb', tag: 'RADIAL' },
  { kind: 'rounded-rect', label: 'Frame Box', tag: 'STROKE' },
  { kind: 'diamond', label: 'Diamond', tag: 'VECTOR' },
  { kind: 'sunburst', label: 'Radial Lines', tag: 'SPIN' },
  { kind: 'svg-path', label: 'Custom SVG Path', tag: 'PATH' },
];

// Real layer/duration numbers computed directly from preset definitions
const PRESET_SPECS = WORSHIP_PRESETS.map((preset) => {
  const built = preset.build();
  return {
    id: preset.id,
    name: preset.name,
    thumbnailGradient: preset.thumbnailGradient,
    spec: `${built.duration}s · ${built.layers.length}L`,
  };
});

export function LeftSidebar({
  layers,
  selectedLayerId,
  onSelectLayer,
  onToggleVisible,
  onToggleLock,
  onMoveLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onApplyPreset,
  onAddShader,
  onAddShape,
  onAddText,
  onUploadImage,
}: LeftSidebarProps) {
  const [tab, setTab] = useState<LeftTab>('layers');
  const fileRef = useRef<HTMLInputElement>(null);

  const displayLayers = [...layers].reverse();

  return (
    <aside className="sidebar sidebar-left">
      <div className="sidebar-tabs" role="tablist">
        <button
          className={`tab-btn ${tab === 'layers' ? 'active' : ''}`}
          onClick={() => setTab('layers')}
          role="tab"
          aria-selected={tab === 'layers'}
        >
          Layers
        </button>
        <button
          className={`tab-btn ${tab === 'looks' ? 'active' : ''}`}
          onClick={() => setTab('looks')}
          role="tab"
          aria-selected={tab === 'looks'}
        >
          Looks
        </button>
        <button
          className={`tab-btn ${tab === 'insert' ? 'active' : ''}`}
          onClick={() => setTab('insert')}
          role="tab"
          aria-selected={tab === 'insert'}
        >
          Insert
        </button>
      </div>

      {tab === 'layers' && (
        <>
          <div className="sidebar-header-row">
            <span className="section-label">Stack · {String(layers.length).padStart(2, '0')}</span>
            <button
              className="btn btn-ghost"
              onClick={() => onSelectLayer(null)}
              style={{
                height: 20,
                padding: '0 6px',
                fontFamily: 'var(--font-mono)',
                fontSize: 10,
                color: selectedLayerId ? 'var(--ink-2)' : 'var(--signal)',
              }}
              title="Edit scene size, grading, and lyric guides"
            >
              SCENE
            </button>
          </div>

          <div className="sidebar-scroll">
            {displayLayers.length === 0 ? (
              <div style={{ padding: 20, color: 'var(--ink-3)', fontSize: 12 }}>
                Empty stack. Choose a look or insert a layer.
              </div>
            ) : (
              displayLayers.map((layer, revIdx) => {
                const realIdx = layers.length - 1 - revIdx;
                const isSelected = layer.id === selectedLayerId;
                return (
                  <div
                    key={layer.id}
                    className={`layer-item ${isSelected ? 'selected' : ''} ${
                      layer.visible ? '' : 'hidden-layer'
                    }`}
                    onClick={() => onSelectLayer(layer.id)}
                  >
                    <span className="layer-index">
                      {String(realIdx + 1).padStart(2, '0')}
                    </span>

                    <div className="layer-meta">
                      <div className="layer-name">{layer.name}</div>
                      <div className="layer-sub">
                        {layer.blendMode === 'lighter' ? 'ADD' : layer.blendMode} ·{' '}
                        {Math.round(layer.opacity * 100)}%
                      </div>
                    </div>

                    <div className="layer-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        className="btn btn-ghost btn-icon-sm layer-secondary-action"
                        disabled={realIdx === layers.length - 1}
                        onClick={() => onMoveLayer(layer.id, 'up')}
                        title="Bring forward"
                        aria-label="Move layer up"
                      >
                        <ArrowUp size={11} />
                      </button>
                      <button
                        className="btn btn-ghost btn-icon-sm layer-secondary-action"
                        disabled={realIdx === 0}
                        onClick={() => onMoveLayer(layer.id, 'down')}
                        title="Send backward"
                        aria-label="Move layer down"
                      >
                        <ArrowDown size={11} />
                      </button>
                      <button
                        className={`btn btn-ghost btn-icon-sm ${layer.locked ? '' : 'layer-secondary-action'}`}
                        onClick={() => onToggleLock(layer.id)}
                        title={layer.locked ? 'Unlock' : 'Lock'}
                        aria-label="Toggle lock"
                      >
                        {layer.locked ? <Lock size={11} /> : <Unlock size={11} />}
                      </button>
                      <button
                        className="btn btn-ghost btn-icon-sm"
                        onClick={() => onToggleVisible(layer.id)}
                        title={layer.visible ? 'Hide' : 'Show'}
                        aria-label="Toggle visibility"
                      >
                        {layer.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="layer-footer-bar">
            <button
              className="btn"
              style={{ justifyContent: 'flex-start', paddingLeft: 12, fontFamily: 'var(--font-mono)', fontSize: 10.5 }}
              onClick={() => setTab('insert')}
            >
              <Plus size={12} />
              INSERT
            </button>
            <button
              className="btn"
              style={{ width: 38, padding: 0 }}
              disabled={!selectedLayerId}
              onClick={() => selectedLayerId && onDuplicateLayer(selectedLayerId)}
              title="Duplicate layer"
              aria-label="Duplicate layer"
            >
              <Copy size={12} />
            </button>
            <button
              className="btn btn-danger"
              style={{ width: 38, padding: 0, border: 'none' }}
              disabled={!selectedLayerId}
              onClick={() => selectedLayerId && onDeleteLayer(selectedLayerId)}
              title="Delete layer"
              aria-label="Delete layer"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </>
      )}

      {tab === 'looks' && (
        <div className="sidebar-scroll">
          <div className="section-index-head">
            <span className="section-label">Stage Looks</span>
            <span className="section-index-num">{String(PRESET_SPECS.length).padStart(2, '0')}</span>
          </div>
          <div className="preset-grid">
            {PRESET_SPECS.map((preset) => (
              <button
                key={preset.id}
                className="preset-card"
                onClick={() => {
                  onApplyPreset(preset.id);
                  setTab('layers');
                }}
              >
                <div
                  className="preset-thumb"
                  style={{ background: preset.thumbnailGradient }}
                />
                <div className="preset-info">
                  <span className="preset-title">{preset.name}</span>
                  <span className="preset-spec">{preset.spec}</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'insert' && (
        <div className="sidebar-scroll">
          <div className="section-index-head">
            <span className="section-label">Motion Shaders</span>
            <span className="section-index-num">01</span>
          </div>
          <div className="insert-list">
            {(Object.keys(SHADER_META) as ShaderKind[]).map((kind) => (
              <button
                key={kind}
                className="insert-row"
                onClick={() => {
                  onAddShader(kind);
                  setTab('layers');
                }}
                title={SHADER_META[kind].description}
              >
                <span>{SHADER_META[kind].label}</span>
                <span className="insert-row-tag">
                  {SHADER_META[kind].defaultTransparent ? 'ALPHA' : 'GLSL'}
                </span>
              </button>
            ))}
          </div>

          <div className="section-index-head">
            <span className="section-label">Vector Shapes</span>
            <span className="section-index-num">02</span>
          </div>
          <div className="insert-list">
            {SHAPE_ROWS.map((item) => (
              <button
                key={item.kind}
                className="insert-row"
                onClick={() => {
                  onAddShape(item.kind);
                  setTab('layers');
                }}
              >
                <span>{item.label}</span>
                <span className="insert-row-tag">{item.tag}</span>
              </button>
            ))}
          </div>

          <div className="section-index-head">
            <span className="section-label">Type &amp; Media</span>
            <span className="section-index-num">03</span>
          </div>
          <div className="insert-list">
            <button
              className="insert-row"
              onClick={() => {
                onAddText();
                setTab('layers');
              }}
            >
              <span>Title / Wordmark</span>
              <span className="insert-row-tag">TEXT</span>
            </button>
            <button
              className="insert-row"
              onClick={() => fileRef.current?.click()}
            >
              <span>Import Image / Logo</span>
              <span className="insert-row-tag">PNG/SVG</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onUploadImage(file);
                  setTab('layers');
                }
                e.target.value = '';
              }}
            />
          </div>
        </div>
      )}
    </aside>
  );
}
