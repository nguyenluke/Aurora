import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { WORSHIP_PRESETS } from '../data/presets';
import { SHADER_META } from '../engine/shaders';
import type {
  BackgroundConfig,
  KineticKind,
  Layer,
  ShaderKind,
  ShapeKind,
} from '../types/project';
import { ElementPreviewPopover, type PreviewTarget } from './ElementPreviewPopover';

export type LeftTab = 'layers' | 'looks' | 'insert';

interface LeftSidebarProps {
  activeTab: LeftTab;
  onTabChange: (tab: LeftTab) => void;
  layers: Layer[];
  background: BackgroundConfig;
  selectedLayerId: string | null;
  onSelectLayer: (id: string | null) => void;
  onToggleVisible: (id: string) => void;
  onToggleLock: (id: string) => void;
  onMoveLayer: (id: string, direction: 'up' | 'down') => void;
  onReorderLayer: (id: string, toIndex: number) => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onClearLayers: () => void;
  onApplyPreset: (presetId: string) => void;
  onAddShader: (shader: ShaderKind) => void;
  onAddShape: (shape: ShapeKind) => void;
  onAddKinetic: (style: KineticKind) => void;
  onAddText: (variant?: 'title' | 'scripture' | 'lower-third' | 'countdown') => void;
  onUploadImage: (file: File) => void;
}

const SHAPE_ROWS: { kind: ShapeKind; label: string; tag: string; desc: string }[] = [
  { kind: 'arch', label: 'Sanctuary Arch', tag: 'STROKE', desc: 'Single rounded cathedral window frame' },
  { kind: 'double-arch', label: 'Twin Arches', tag: 'STROKE', desc: 'Paired symmetrical architectural arches' },
  { kind: 'cross', label: 'Cross Motif', tag: 'VECTOR', desc: 'Minimalist glowing sanctuary cross' },
  { kind: 'neon-cross', label: 'Neon Tube Cross', tag: 'GLOW', desc: 'Layered glowing white neon tube cross' },
  { kind: 'dove', label: 'Geometric Dove', tag: 'VECTOR', desc: 'Stylized peace dove silhouette' },
  { kind: 'crown', label: 'Crown Motif', tag: 'STROKE', desc: 'Sharp three-peak crown accent' },
  { kind: 'faceted-gem', label: 'Faceted Ornament', tag: 'POLY', desc: 'Shaded low-poly geometric ornament' },
  { kind: 'ring', label: 'Halo Ring', tag: 'STROKE', desc: 'Clean circular / elliptical ring' },
  { kind: 'circle', label: 'Glow Orb', tag: 'RADIAL', desc: 'Soft ambient radial light sphere' },
  { kind: 'rounded-rect', label: 'Frame Box', tag: 'STROKE', desc: 'Rounded border card or outline' },
  { kind: 'corner-brackets', label: 'Corner Brackets', tag: 'STROKE', desc: 'Editorial 4-corner framing marks' },
  { kind: 'hexagon', label: 'Hexagon Frame', tag: 'STROKE', desc: 'Modern geometric stage border' },
  { kind: 'triangle', label: 'Sacred Triangle', tag: 'STROKE', desc: 'Balanced pyramid / prism outline' },
  { kind: 'diamond', label: 'Diamond', tag: 'VECTOR', desc: 'Centered geometric focal accent' },
  { kind: 'sunburst', label: 'Radial Lines', tag: 'SPIN', desc: 'Rotating geometric sunburst lines' },
  { kind: 'wave-divider', label: 'Horizon Wave', tag: 'VECTOR', desc: 'Soft lower curved stage divider' },
  { kind: 'svg-path', label: 'Custom SVG Path', tag: 'PATH', desc: 'Paste any custom 0–100 SVG path' },
];

const KINETIC_ROWS: { kind: KineticKind; label: string; tag: string; desc: string }[] = [
  { kind: 'marquee', label: 'Kinetic Marquee Wall', tag: 'LOOP', desc: 'Alternating tilted scrolling word wall (SANTO style)' },
  { kind: 'matrix-word', label: 'LED Matrix Word', tag: 'MASK', desc: 'Giant word carved from scrolling micro-text, dots, or bars' },
  { kind: 'arch-wall', label: 'Concentric Arch Wall', tag: 'ARCH', desc: 'Repeating scripture tracing concentric sanctuary arches' },
  { kind: 'ticker-frame', label: 'Stage Ticker Frame', tag: 'TICKER', desc: 'Rounded LED screen border with scrolling marquee text' },
  { kind: 'hymnal-sheet', label: 'Vintage Hymnal', tag: 'MUSIC', desc: 'Scrolling golden sheet-music staves & notes' },
  { kind: 'editorial-stack', label: 'Editorial Stack', tag: 'SERIF', desc: 'Stacked high-contrast display serif stage title' },
  { kind: 'radial-ring', label: 'Orbit Text Ring', tag: 'SPIN', desc: 'Counter-rotating concentric halo typography' },
];

const TEXT_ROWS: {
  id: 'title' | 'scripture' | 'lower-third' | 'countdown';
  label: string;
  tag: string;
  desc: string;
}[] = [
  { id: 'title', label: 'Title / Wordmark', tag: 'SERIF', desc: 'Centered tracked Cinzel display title' },
  { id: 'scripture', label: 'Scripture Quote', tag: 'ITALIC', desc: 'Multi-line italic Cormorant verse block' },
  { id: 'countdown', label: 'Countdown Slide', tag: '05:00', desc: 'Bold service countdown title layout' },
  { id: 'lower-third', label: 'Event Lower Third', tag: 'BAR', desc: 'Compact bottom-left gathering label' },
];

const PRESET_SPECS = WORSHIP_PRESETS.map((preset) => {
  const built = preset.build();
  return {
    id: preset.id,
    name: preset.name,
    mood: preset.mood,
    thumbnailGradient: preset.thumbnailGradient,
    spec: `${built.duration}s · ${built.layers.length}L`,
  };
});

export function LeftSidebar({
  activeTab: tab,
  onTabChange: setTab,
  layers,
  background,
  selectedLayerId,
  onSelectLayer,
  onToggleVisible,
  onToggleLock,
  onMoveLayer,
  onReorderLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onClearLayers,
  onApplyPreset,
  onAddShader,
  onAddShape,
  onAddKinetic,
  onAddText,
  onUploadImage,
}: LeftSidebarProps) {
  const [hoveredTarget, setHoveredTarget] = useState<PreviewTarget | null>(null);
  const [dragState, setDragState] = useState<{
    dragId: string;
    fromRevIdx: number;
    insertRevIdx: number;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dragMetaRef = useRef<{
    dragId: string;
    fromRevIdx: number;
    startY: number;
    active: boolean;
    insertRevIdx: number;
  } | null>(null);

  const displayLayers = [...layers].reverse();

  const clearHover = () => setHoveredTarget(null);

  const layersLenRef = useRef(layers.length);
  layersLenRef.current = layers.length;
  const reorderRef = useRef(onReorderLayer);
  reorderRef.current = onReorderLayer;

  useEffect(() => {
    const computeInsertIdx = (clientY: number): number => {
      const container = listRef.current;
      if (!container) return 0;
      const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-layer-rev]'));
      for (let i = 0; i < rows.length; i++) {
        const rect = rows[i].getBoundingClientRect();
        if (clientY < rect.top + rect.height / 2) {
          return i;
        }
      }
      return rows.length;
    };

    const finishDrag = (commit: boolean) => {
      const meta = dragMetaRef.current;
      if (!meta) return;
      dragMetaRef.current = null;
      document.body.classList.remove('layer-reordering');
      setDragState(null);
      if (commit && meta.active) {
        const adjRevIdx =
          meta.fromRevIdx < meta.insertRevIdx ? meta.insertRevIdx - 1 : meta.insertRevIdx;
        if (adjRevIdx !== meta.fromRevIdx) {
          const targetRealIdx = layersLenRef.current - 1 - adjRevIdx;
          reorderRef.current(meta.dragId, targetRealIdx);
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (!meta) return;
      if (!meta.active) {
        if (Math.abs(e.clientY - meta.startY) < 4) return;
        meta.active = true;
        document.body.classList.add('layer-reordering');
      }
      const nextInsert = computeInsertIdx(e.clientY);
      meta.insertRevIdx = nextInsert;
      setDragState({ dragId: meta.dragId, fromRevIdx: meta.fromRevIdx, insertRevIdx: nextInsert });
    };

    const onPointerUp = () => finishDrag(true);
    const onPointerCancel = () => finishDrag(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragMetaRef.current) {
        e.stopPropagation();
        finishDrag(false);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.body.classList.remove('layer-reordering');
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  const handleLayerPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    layerId: string,
    revIdx: number
  ) => {
    if (e.button !== 0 || layers.length < 2) return;
    if ((e.target as HTMLElement).closest('button')) return;
    dragMetaRef.current = {
      dragId: layerId,
      fromRevIdx: revIdx,
      startY: e.clientY,
      active: false,
      insertRevIdx: revIdx,
    };
  };

  return (
    <aside
      className="sidebar sidebar-left"
      onMouseLeave={clearHover}
    >
      <div className="sidebar-tabs" role="tablist">
        <button
          className={`tab-btn ${tab === 'layers' ? 'active' : ''}`}
          onClick={() => {
            setTab('layers');
            clearHover();
          }}
          role="tab"
          aria-selected={tab === 'layers'}
        >
          Layers
        </button>
        <button
          className={`tab-btn ${tab === 'looks' ? 'active' : ''}`}
          onClick={() => {
            setTab('looks');
            clearHover();
          }}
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {layers.length > 0 && (
                <button
                  className="btn btn-ghost"
                  onClick={onClearLayers}
                  style={{
                    height: 20,
                    padding: '0 6px',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 10,
                    color: 'var(--ink-3)',
                  }}
                  title="Remove all layers for a clean blank background"
                >
                  CLEAR
                </button>
              )}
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
                title="Edit background color, gradient, mesh, grade, and lyric guides"
              >
                SCENE
              </button>
            </div>
          </div>

          <div className="sidebar-scroll" ref={listRef}>
            {displayLayers.length === 0 ? (
              <div style={{ padding: 20, color: 'var(--ink-3)', fontSize: 12 }}>
                Empty stack. Choose a look or insert a layer.
              </div>
            ) : (
              displayLayers.map((layer, revIdx) => {
                const realIdx = layers.length - 1 - revIdx;
                const isSelected = layer.id === selectedLayerId;
                const isDragging = dragState?.dragId === layer.id;
                const effectiveNoOp =
                  dragState &&
                  (dragState.insertRevIdx === dragState.fromRevIdx ||
                    dragState.insertRevIdx === dragState.fromRevIdx + 1);
                const dropBefore =
                  dragState && !effectiveNoOp && dragState.insertRevIdx === revIdx;
                const dropAfter =
                  dragState &&
                  !effectiveNoOp &&
                  revIdx === displayLayers.length - 1 &&
                  dragState.insertRevIdx === displayLayers.length;
                return (
                  <div
                    key={layer.id}
                    data-layer-rev={revIdx}
                    className={`layer-item ${isSelected ? 'selected' : ''} ${
                      layer.visible ? '' : 'hidden-layer'
                    } ${layers.length > 1 ? 'draggable' : ''} ${isDragging ? 'dragging' : ''} ${
                      dropBefore ? 'drop-before' : ''
                    } ${dropAfter ? 'drop-after' : ''}`}
                    onPointerDown={(e) => handleLayerPointerDown(e, layer.id, revIdx)}
                    onClick={() => onSelectLayer(layer.id)}
                  >
                    <span
                      className="layer-index-slot"
                      title={layers.length > 1 ? 'Drag to reorder layer' : undefined}
                    >
                      <span className="layer-index">
                        {String(realIdx + 1).padStart(2, '0')}
                      </span>
                      <GripVertical size={12} className="layer-grip" aria-hidden="true" />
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
                        className="btn btn-ghost btn-icon-sm layer-delete-btn"
                        onClick={() => onDeleteLayer(layer.id)}
                        title={`Delete ${layer.name}`}
                        aria-label={`Delete ${layer.name}`}
                      >
                        <Trash2 size={11} />
                      </button>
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
                        className="btn btn-ghost btn-icon-sm layer-eye-btn"
                        onClick={() => onToggleVisible(layer.id)}
                        title={layer.visible ? 'Hide layer' : 'Show layer'}
                        aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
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
              title="Duplicate selected layer"
              aria-label="Duplicate selected layer"
            >
              <Copy size={12} />
            </button>
            <button
              className="btn btn-danger"
              style={{ width: 38, padding: 0, border: 'none' }}
              disabled={!selectedLayerId}
              onClick={() => selectedLayerId && onDeleteLayer(selectedLayerId)}
              title="Delete selected layer"
              aria-label="Delete selected layer"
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
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setHoveredTarget({
                    kind: 'preset',
                    id: preset.id,
                    title: preset.name,
                    subtitle: preset.mood,
                    tag: preset.spec,
                    top: rect.top + rect.height / 2,
                  });
                }}
                onClick={() => {
                  onApplyPreset(preset.id);
                  clearHover();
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
            <span className="section-label">Motion Shaders ({Object.keys(SHADER_META).length})</span>
            <span className="section-index-num">01</span>
          </div>
          <div className="insert-list">
            {(Object.keys(SHADER_META) as ShaderKind[]).map((kind) => {
              const meta = SHADER_META[kind];
              const tag = meta.defaultTransparent ? 'ALPHA' : 'GLSL';
              return (
                <button
                  key={kind}
                  className="insert-row"
                  onMouseEnter={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setHoveredTarget({
                      kind: 'shader',
                      id: kind,
                      title: meta.label,
                      subtitle: meta.description,
                      tag,
                      top: rect.top + rect.height / 2,
                    });
                  }}
                  onClick={() => {
                    onAddShader(kind);
                    clearHover();
                    setTab('layers');
                  }}
                >
                  <span>{meta.label}</span>
                  <span className="insert-row-tag">{tag}</span>
                </button>
              );
            })}
          </div>

          <div className="section-index-head">
            <span className="section-label">Vector Shapes ({SHAPE_ROWS.length})</span>
            <span className="section-index-num">02</span>
          </div>
          <div className="insert-list">
            {SHAPE_ROWS.map((item) => (
              <button
                key={item.kind}
                className="insert-row"
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setHoveredTarget({
                    kind: 'shape',
                    id: item.kind,
                    title: item.label,
                    subtitle: item.desc,
                    tag: item.tag,
                    top: rect.top + rect.height / 2,
                  });
                }}
                onClick={() => {
                  onAddShape(item.kind);
                  clearHover();
                  setTab('layers');
                }}
              >
                <span>{item.label}</span>
                <span className="insert-row-tag">{item.tag}</span>
              </button>
            ))}
          </div>

          <div className="section-index-head">
            <span className="section-label">Kinetic LED Type ({KINETIC_ROWS.length})</span>
            <span className="section-index-num">03</span>
          </div>
          <div className="insert-list">
            {KINETIC_ROWS.map((item) => (
              <button
                key={item.kind}
                className="insert-row"
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setHoveredTarget({
                    kind: 'kinetic',
                    id: item.kind,
                    title: item.label,
                    subtitle: item.desc,
                    tag: item.tag,
                    top: rect.top + rect.height / 2,
                  });
                }}
                onClick={() => {
                  onAddKinetic(item.kind);
                  clearHover();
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
            <span className="section-index-num">04</span>
          </div>
          <div className="insert-list">
            {TEXT_ROWS.map((row) => (
              <button
                key={row.id}
                className="insert-row"
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setHoveredTarget({
                    kind: 'text',
                    id: row.id,
                    title: row.label,
                    subtitle: row.desc,
                    tag: row.tag,
                    top: rect.top + rect.height / 2,
                  });
                }}
                onClick={() => {
                  onAddText(row.id);
                  clearHover();
                  setTab('layers');
                }}
              >
                <span>{row.label}</span>
                <span className="insert-row-tag">{row.tag}</span>
              </button>
            ))}
            <button
              className="insert-row"
              onMouseEnter={clearHover}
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
                  clearHover();
                  setTab('layers');
                }
                e.target.value = '';
              }}
            />
          </div>
        </div>
      )}

      {(tab === 'insert' || tab === 'looks') && (
        <ElementPreviewPopover target={hoveredTarget} background={background} />
      )}
    </aside>
  );
}
