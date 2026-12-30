import {
  Download,
  FolderOpen,
  Maximize2,
  Redo2,
  Save,
  Subtitles,
  Undo2,
} from 'lucide-react';
import { useRef } from 'react';
import { RESOLUTION_PRESETS } from '../data/presets';
import type { Project } from '../types/project';
import { modLabel } from '../utils/platform';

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
  onSaveJson,
  onLoadJson,
}: HeaderProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const mod = modLabel();

  const currentPresetId =
    RESOLUTION_PRESETS.find((r) => r.width === project.width && r.height === project.height)?.id ??
    'custom';

  return (
    <header className="studio-header">
      <div className="header-group">
        <div className="brand-mark">
          <svg width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="auroraGrad" x1="2" y1="2" x2="26" y2="26" gradientUnits="userSpaceOnUse">
                <stop stopColor="#2dd4bf" />
                <stop offset="0.55" stopColor="#38bdf8" />
                <stop offset="1" stopColor="#c084fc" />
              </linearGradient>
            </defs>
            <rect width="28" height="28" rx="8" fill="#131926" />
            <rect x="0.6" y="0.6" width="26.8" height="26.8" rx="7.4" stroke="url(#auroraGrad)" strokeOpacity="0.45" strokeWidth="1.2" />
            <path d="M7 20C9.5 11 13 7 14 7C15 7 18.5 11 21 20" stroke="url(#auroraGrad)" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M9.5 15.5C12.2 13.8 15.8 13.8 18.5 15.5" stroke="#99f6e4" strokeWidth="1.7" strokeLinecap="round" strokeOpacity="0.9" />
          </svg>
          <span className="brand-name">Aurora</span>
        </div>

        <input
          className="project-title-input"
          value={project.name}
          onChange={(e) => onRename(e.target.value)}
          aria-label="Project name"
          title="Rename project"
        />

        <button
          className="btn btn-ghost btn-icon"
          onClick={onUndo}
          disabled={!canUndo}
          title={`Undo (${mod}+Z)`}
        >
          <Undo2 size={15} />
        </button>
        <button
          className="btn btn-ghost btn-icon"
          onClick={onRedo}
          disabled={!canRedo}
          title={`Redo (${mod}+Shift+Z)`}
        >
          <Redo2 size={15} />
        </button>
      </div>

      <div className="header-group">
        <div className="res-badge-wrap" title="Canvas output resolution">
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
                {r.label} ({r.aspect})
              </option>
            ))}
            {currentPresetId === 'custom' && <option value="custom">Custom LED</option>}
          </select>
          <span className="res-dims">
            {project.width}×{project.height}
          </span>
        </div>
      </div>

      <div className="header-group">
        <button
          className="btn btn-ghost btn-icon"
          onClick={() => fileRef.current?.click()}
          title="Open .aurora.json project"
        >
          <FolderOpen size={15} />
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
          className="btn btn-ghost btn-icon"
          onClick={onSaveJson}
          title={`Save project file (${mod}+S)`}
        >
          <Save size={15} />
        </button>

        <button
          className={`btn ${project.lyricOverlay.enabled ? 'btn-active' : ''}`}
          onClick={onToggleLyricOverlay}
          title="Preview worship lyrics & safe zones over background"
        >
          <Subtitles size={14} />
          <span>Lyrics</span>
        </button>

        <button
          className="btn"
          onClick={onOpenLive}
          title="Open clean fullscreen live output"
        >
          <Maximize2 size={14} />
          <span>Live</span>
        </button>

        <button className="btn btn-primary" onClick={onOpenExport}>
          <Download size={14} />
          <span>Export 4K</span>
        </button>
      </div>
    </header>
  );
}
