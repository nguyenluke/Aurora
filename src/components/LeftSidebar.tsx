import {
  ArrowDown,
  ArrowUp,
  Circle,
  Copy,
  Diamond,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Lock,
  Plus,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Type,
  Unlock,
  Upload,
  Wand2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { WORSHIP_PRESETS } from '../data/presets';
import { SHADER_META } from '../engine/shaders';
import type { Layer, ShaderKind, ShapeKind } from '../types/project';

type LeftTab = 'layers' | 'presets' | 'add';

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

const SHAPE_TILES: { kind: ShapeKind; label: string; sub: string }[] = [
  { kind: 'arch', label: 'Sanctuary Arch', sub: 'Cathedral window frame' },
  { kind: 'cross', label: 'Cross Motif', sub: 'Minimalist worship icon' },
  { kind: 'ring', label: 'Halo Ring', sub: 'Crisp vector outline' },
  { kind: 'circle', label: 'Glow Orb', sub: 'Soft radial light source' },
  { kind: 'rounded-rect', label: 'Glass Frame', sub: 'Rounded card / border' },
  { kind: 'diamond', label: 'Diamond', sub: 'Geometric focal accent' },
  { kind: 'sunburst', label: 'Geometric Rays', sub: 'Spinning line sunburst' },
  { kind: 'svg-path', label: 'SVG Path', sub: 'Custom vector path' },
];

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

  // Display layers top-to-bottom like Photoshop (top index = highest z-order)
  const displayLayers = [...layers].reverse();

  const renderTypeIcon = (layer: Layer) => {
    if (layer.type === 'shader') return <Sparkles size={14} />;
    if (layer.type === 'shape') {
      if (layer.shape === 'circle' || layer.shape === 'ring') return <Circle size={14} />;
      if (layer.shape === 'diamond') return <Diamond size={14} />;
      if (layer.shape === 'sunburst') return <Sun size={14} />;
      return <Square size={14} />;
    }
    if (layer.type === 'text') return <Type size={14} />;
    return <ImageIcon size={14} />;
  };

  return (
    <aside className="sidebar sidebar-left">
      <div className="sidebar-tabs" role="tablist">
        <button
          className={`tab-btn ${tab === 'layers' ? 'active' : ''}`}
          onClick={() => setTab('layers')}
          role="tab"
          aria-selected={tab === 'layers'}
        >
          <Layers size={13} />
          <span>Layers</span>
        </button>
        <button
          className={`tab-btn ${tab === 'presets' ? 'active' : ''}`}
          onClick={() => setTab('presets')}
          role="tab"
          aria-selected={tab === 'presets'}
        >
          <Wand2 size={13} />
          <span>Presets</span>
        </button>
        <button
          className={`tab-btn ${tab === 'add' ? 'active' : ''}`}
          onClick={() => setTab('add')}
          role="tab"
          aria-selected={tab === 'add'}
        >
          <Plus size={13} />
          <span>Add</span>
        </button>
      </div>

      {tab === 'layers' && (
        <>
          <div className="sidebar-header-row">
            <span className="section-label">Layer Stack ({layers.length})</span>
            <button
              className="btn btn-ghost btn-icon-sm"
              onClick={() => onSelectLayer(null)}
              title="Deselect to edit Canvas & Global FX"
              style={{ fontSize: 10.5, width: 'auto', padding: '0 6px' }}
            >
              Scene FX
            </button>
          </div>

          <div className="sidebar-scroll" style={{ paddingTop: 2 }}>
            {displayLayers.length === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', color: '#64748b', fontSize: 12 }}>
                No layers yet. Open the <strong>Add</strong> tab or pick a <strong>Preset</strong>.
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
                    <div className={`layer-icon-box type-${layer.type}`}>
                      {renderTypeIcon(layer)}
                    </div>

                    <div className="layer-meta">
                      <div className="layer-name">{layer.name}</div>
                      <div className="layer-sub">
                        <span style={{ textTransform: 'capitalize' }}>
                          {layer.blendMode === 'lighter' ? 'Add' : layer.blendMode}
                        </span>
                        <span>•</span>
                        <span>{Math.round(layer.opacity * 100)}%</span>
                      </div>
                    </div>

                    <div className="layer-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        className="btn btn-ghost btn-icon-sm"
                        disabled={realIdx === layers.length - 1}
                        onClick={() => onMoveLayer(layer.id, 'up')}
                        title="Bring forward"
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        className="btn btn-ghost btn-icon-sm"
                        disabled={realIdx === 0}
                        onClick={() => onMoveLayer(layer.id, 'down')}
                        title="Send backward"
                      >
                        <ArrowDown size={12} />
                      </button>
                      <button
                        className="btn btn-ghost btn-icon-sm"
                        onClick={() => onToggleLock(layer.id)}
                        title={layer.locked ? 'Unlock layer' : 'Lock layer'}
                      >
                        {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
                      </button>
                      <button
                        className="btn btn-ghost btn-icon-sm"
                        onClick={() => onToggleVisible(layer.id)}
                        title={layer.visible ? 'Hide layer' : 'Show layer'}
                      >
                        {layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}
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
              style={{ flex: 1, height: 28, fontSize: 11.5 }}
              onClick={() => setTab('add')}
            >
              <Plus size={13} />
              Add Layer
            </button>
            <button
              className="btn btn-icon"
              style={{ height: 28, width: 28 }}
              disabled={!selectedLayerId}
              onClick={() => selectedLayerId && onDuplicateLayer(selectedLayerId)}
              title="Duplicate selected layer"
            >
              <Copy size={13} />
            </button>
            <button
              className="btn btn-danger btn-icon"
              style={{ height: 28, width: 28 }}
              disabled={!selectedLayerId}
              onClick={() => selectedLayerId && onDeleteLayer(selectedLayerId)}
              title="Delete selected layer"
            >
              <Trash2 size={13} />
            </button>
          </div>
        </>
      )}

      {tab === 'presets' && (
        <div className="sidebar-scroll">
          <span className="section-label" style={{ padding: '2px 2px 4px' }}>
            Worship Moods (One-Click)
          </span>
          <div className="preset-grid">
            {WORSHIP_PRESETS.map((preset) => (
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
                  <span className="preset-mood">{preset.mood}</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'add' && (
        <div className="sidebar-scroll">
          <span className="section-label">Motion Shaders (Seamless GPU)</span>
          <div className="add-grid">
            {(Object.keys(SHADER_META) as ShaderKind[]).map((kind) => (
              <button
                key={kind}
                className="add-tile"
                onClick={() => {
                  onAddShader(kind);
                  setTab('layers');
                }}
              >
                <Sparkles size={13} color="#2dd4bf" />
                <span className="add-tile-title">{SHADER_META[kind].label}</span>
                <span className="add-tile-sub">{SHADER_META[kind].description}</span>
              </button>
            ))}
          </div>

          <span className="section-label">Vector Shapes (Illustrator)</span>
          <div className="add-grid">
            {SHAPE_TILES.map((item) => (
              <button
                key={item.kind}
                className="add-tile"
                onClick={() => {
                  onAddShape(item.kind);
                  setTab('layers');
                }}
              >
                <Square size={13} color="#f5b963" />
                <span className="add-tile-title">{item.label}</span>
                <span className="add-tile-sub">{item.sub}</span>
              </button>
            ))}
          </div>

          <span className="section-label">Typography & Media</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <button
              className="btn"
              style={{ width: '100%', justifyContent: 'flex-start', height: 36 }}
              onClick={() => {
                onAddText();
                setTab('layers');
              }}
            >
              <Type size={14} color="#c4b5fd" />
              <span>Add Title / Text Layer</span>
            </button>

            <button
              className="btn add-upload-btn"
              onClick={() => fileRef.current?.click()}
            >
              <Upload size={14} />
              <span>Import Image / Church Logo</span>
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
