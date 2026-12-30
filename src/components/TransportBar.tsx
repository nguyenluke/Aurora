import { Pause, Play, RotateCcw } from 'lucide-react';
import { DURATION_OPTIONS } from '../data/presets';
import { formatTime } from '../utils/id';

interface TransportBarProps {
  isPlaying: boolean;
  t: number;
  duration: number;
  fps: 30 | 60;
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeek: (t: number) => void;
  onChangeDuration: (duration: number) => void;
  onChangeFps: (fps: 30 | 60) => void;
}

export function TransportBar({
  isPlaying,
  t,
  duration,
  fps,
  onTogglePlay,
  onRestart,
  onSeek,
  onChangeDuration,
  onChangeFps,
}: TransportBarProps) {
  const totalFrames = duration * fps;
  const currentFrame = Math.min(totalFrames - 1, Math.floor(t * totalFrames));

  return (
    <footer className="transport-bar">
      <div className="transport-cell">
        <button
          className={`transport-btn ${isPlaying ? 'playing' : ''}`}
          onClick={onTogglePlay}
          title="Play / Pause (Space)"
        >
          {isPlaying ? <Pause size={12} /> : <Play size={12} />}
          <span>{isPlaying ? 'Pause' : 'Play'}</span>
        </button>
      </div>

      <div className="transport-cell">
        <button
          className="transport-btn"
          onClick={onRestart}
          title="Jump to frame 0"
          aria-label="Restart loop"
          style={{ padding: '0 10px' }}
        >
          <RotateCcw size={12} />
        </button>
      </div>

      <div className="scrubber-wrap">
        <span className="timecode">{formatTime(t * duration)}</span>
        <input
          type="range"
          className="studio-slider"
          min={0}
          max={1}
          step={0.001}
          value={t}
          title="Double-click to jump to frame 0"
          onDoubleClick={onRestart}
          onChange={(e) => onSeek(parseFloat(e.target.value))}
          aria-label="Loop playback position"
        />
        <span className="timecode" style={{ textAlign: 'right' }}>
          {formatTime(duration)}
        </span>
      </div>

      <div className="transport-meta">
        <span title="Periodic wrap — frame N matches frame 0">LOOP</span>
        <span style={{ color: 'var(--ink-2)' }}>
          {String(currentFrame + 1).padStart(3, '0')}/{totalFrames}
        </span>
      </div>

      <div className="transport-select-cell">
        <select
          className="transport-select"
          value={duration}
          onChange={(e) => onChangeDuration(Number(e.target.value))}
          title="Loop duration"
        >
          {DURATION_OPTIONS.map((d) => (
            <option key={d} value={d}>
              {d}s
            </option>
          ))}
        </select>
      </div>

      <div className="transport-select-cell">
        <select
          className="transport-select"
          value={fps}
          onChange={(e) => onChangeFps(Number(e.target.value) as 30 | 60)}
          title="Frame rate"
        >
          <option value={30}>30 FPS</option>
          <option value={60}>60 FPS</option>
        </select>
      </div>
    </footer>
  );
}
