import { FolderOpen, Keyboard, Maximize2, Redo2, Save, Undo2 } from 'lucide-react';
import { useRef } from 'react';
import { RESOLUTION_PRESETS } from '../data/presets';
import type { Project } from '../types/project';
import { isMacPlatform, modLabel } from '../utils/platform';

interface HeaderProps {
  project: Project;
  canUndo: boolean;
  canRedo: boolean;
  onRename: (name: string) => void;
  onResize: (width: number, height: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleLyricOverlay: () => void;
  onOpenExport: () => void;
  onOpenLive: () => void;
  onOpenShortcuts: () => void;
  onSaveJson: () => void;
  onLoadJson: (file: File) => void;
}

export function Header({
  project,
  canUndo,
  canRedo,
  onRename,
  onResize,
  onUndo,
  onRedo,
  onToggleLyricOverlay,
  onOpenExport,
  onOpenLive,
  onOpenShortcuts,
  onSaveJson,
  onLoadJson,
}: HeaderProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const mod = modLabel();
  const isMac = isMacPlatform();

  const currentPresetId =
    RESOLUTION_PRESETS.find((r) => r.width === project.width && r.height === project.height)?.id ??
    'custom';

  return (
    <header className="studio-header">
      <div className="header-group header-group-left">
        <div className="brand-mark">
          <span className="tally-dot live" aria-hidden="true" />
          <span className="brand-name">Aurora</span>
          <span className="brand-rev">1.0</span>
        </div>

        <input
          className="project-title-input"
          value={project.name}
          onChange={(e) => onRename(e.target.value)}
          aria-label="Project name"
          title="Rename project"
        />

        <button
          className="header-cell-btn left-divider-none"
          onClick={onUndo}
          disabled={!canUndo}
          title={isMac ? 'Undo (⌘+Z / Ctrl+Z)' : 'Undo (Ctrl+Z)'}
          aria-label="Undo"
        >
          <Undo2 size={14} />
        </button>
        <button
          className="header-cell-btn left-divider-none"
          onClick={onRedo}
          disabled={!canRedo}
          title={isMac ? 'Redo (⌘+Shift+Z / Ctrl+Y)' : 'Redo (Ctrl+Shift+Z / Ctrl+Y)'}
          aria-label="Redo"
        >
          <Redo2 size={14} />
        </button>
      </div>

      <div className="header-group header-group-center">
        <div className="res-badge-wrap" title="Output resolution">
          <select
            className="res-select"
            value={currentPresetId}
            onChange={(e) => {
              const found = RESOLUTION_PRESETS.find((r) => r.id === e.target.value);
              if (found) onResize(found.width, found.height);
            }}
          >
            {RESOLUTION_PRESETS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label} · {r.aspect}
              </option>
            ))}
            {currentPresetId === 'custom' && <option value="custom">Custom LED</option>}
          </select>
          <span className="res-dims">
            {project.width}×{project.height}
          </span>
        </div>
      </div>

      <div className="header-group header-group-right">
        <button
          className="header-cell-btn"
          onClick={() => fileRef.current?.click()}
          title="Open .aurora.json"
          aria-label="Open project"
        >
          <FolderOpen size={14} />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,.aurora.json"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onLoadJson(file);
            e.target.value = '';
          }}
        />
        <button
          className="header-cell-btn"
          onClick={onSaveJson}
          title={`Save .aurora.json (${mod}+S)`}
          aria-label="Save project"
        >
          <Save size={14} />
        </button>

        <button
          className="header-cell-btn"
          onClick={onOpenShortcuts}
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
        >
          <Keyboard size={14} />
        </button>

        <button
          className={`header-cell-btn ${project.lyricOverlay.enabled ? 'active' : ''}`}
          onClick={onToggleLyricOverlay}
          title="Toggle lyric readability guide"
        >
          Lyrics
        </button>

        <button
          className="header-cell-btn"
          onClick={onOpenLive}
          title="Fullscreen live output"
        >
          <Maximize2 size={13} />
          <span>Live</span>
        </button>

        <button className="header-export-btn" onClick={onOpenExport}>
          Export
        </button>
      </div>
    </header>
  );
}
