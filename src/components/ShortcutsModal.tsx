import { X } from 'lucide-react';
import { isMacPlatform, modLabel } from '../utils/platform';

interface ShortcutsModalProps {
  onClose: () => void;
}

export function ShortcutsModal({ onClose }: ShortcutsModalProps) {
  const mod = modLabel();
  const undoMod = isMacPlatform() ? '⌘ / Ctrl' : 'Ctrl';

  const sections: { title: string; index: string; items: { keys: string[]; label: string }[] }[] = [
    {
      title: 'Playback',
      index: '01',
      items: [
        { keys: ['Space'], label: 'Play / Pause loop' },
        { keys: [','], label: 'Step back 1 frame' },
        { keys: ['.'], label: 'Step forward 1 frame' },
        { keys: ['Shift', ', / .'], label: 'Jump 10 frames' },
        { keys: ['0'], label: 'Jump to frame 0' },
      ],
    },
    {
      title: 'Panels & View',
      index: '02',
      items: [
        { keys: ['1'], label: 'Layers tab' },
        { keys: ['2'], label: 'Looks tab' },
        { keys: ['3'], label: 'Insert tab' },
        { keys: ['L'], label: 'Toggle lyric overlay' },
        { keys: ['G'], label: 'Toggle safe-zone guides' },
        { keys: ['F'], label: 'Fullscreen live output' },
        { keys: ['E'], label: 'Open export dialog' },
        { keys: ['?'], label: 'Toggle this shortcut sheet' },
      ],
    },
    {
      title: 'Layer Actions',
      index: '03',
      items: [
        { keys: ['['], label: 'Select layer below' },
        { keys: [']'], label: 'Select layer above' },
        { keys: [mod, '['], label: 'Send layer backward' },
        { keys: [mod, ']'], label: 'Bring layer forward' },
        { keys: ['V'], label: 'Show / Hide selected layer' },
        { keys: [mod, 'L'], label: 'Lock / Unlock layer' },
        { keys: [mod, 'D'], label: 'Duplicate layer' },
        { keys: ['Delete'], label: 'Delete selected layer' },
      ],
    },
    {
      title: 'Transform & Project',
      index: '04',
      items: [
        { keys: ['Arrows'], label: 'Nudge position (Shift: larger)' },
        { keys: ['C'], label: 'Center layer (50% / 50%)' },
        { keys: ['R'], label: 'Reset angle / rotation (0°)' },
        { keys: ['Double-Click'], label: 'Reset any slider to default' },
        { keys: [undoMod, 'Z'], label: 'Undo' },
        { keys: [undoMod, 'Shift', 'Z'], label: 'Redo' },
        { keys: [mod, 'S'], label: 'Save .aurora.json' },
        { keys: ['Esc'], label: 'Close dialog / Deselect' },
      ],
    },
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 640 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="shortcuts-modal-title" className="modal-title">
            Keyboard Shortcuts
          </h2>
          <button
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
          >
            <X size={15} />
          </button>
        </div>

        <div className="shortcuts-grid">
          {sections.map((sec) => (
            <div key={sec.index} className="shortcuts-section">
              <div className="shortcuts-section-head">
                <span className="section-label">{sec.title}</span>
                <span className="section-index-num">{sec.index}</span>
              </div>
              <div className="shortcuts-list">
                {sec.items.map((item) => (
                  <div key={item.label} className="shortcut-row">
                    <span>{item.label}</span>
                    <span className="kbd-group">
                      {item.keys.map((k, i) => (
                        <kbd key={i} className="kbd-chip">
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="modal-footer">
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--ink-3)' }}>
            Double-click any slider track or label to restore its default.
          </span>
          <button className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
