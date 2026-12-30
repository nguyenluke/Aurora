import { Pause, Play, Repeat, RotateCcw } from 'lucide-react';
import { DURATION_OPTIONS } from '../data/presets';
import { formatTime } from '../utils/id';

interface TransportBarProps {
  isPlaying: boolean;
  t: number; // 0..1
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
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          className={`btn btn-icon ${isPlaying ? 'btn-active' : ''}`}
          onClick={onTogglePlay}
          title="Play / Pause (Space)"
        >
          {isPlaying ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <button
          className="btn btn-ghost btn-icon"
          onClick={onRestart}
          title="Jump to start"
        >
          <RotateCcw size={14} />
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
          onChange={(e) => onSeek(parseFloat(e.target.value))}
          aria-label="Loop playback position"
        />
        <span className="timecode">{formatTime(duration)}</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="loop-badge" title="Seamless periodic loop — frame N wraps identically to frame 0">
          <Repeat size={11} />
          Seamless
        </span>

        <span style={{ fontSize: 11, color: '#64748b', fontVariantNumeric: 'tabular-nums', minWidth: 66, textAlign: 'right' }}>
          F {String(currentFrame + 1).padStart(3, '0')}/{totalFrames}
        </span>

        <select
          className="studio-select"
          style={{ width: 66, padding: '4px 6px', fontSize: 11.5 }}
          value={duration}
          onChange={(e) => onChangeDuration(Number(e.target.value))}
          title="Seamless loop duration"
        >
          {DURATION_OPTIONS.map((d) => (
            <option key={d} value={d}>
              {d}s
            </option>
          ))}
        </select>

        <select
          className="studio-select"
          style={{ width: 70, padding: '4px 6px', fontSize: 11.5 }}
          value={fps}
          onChange={(e) => onChangeFps(Number(e.target.value) as 30 | 60)}
          title="Frame rate"
        >
          <option value={30}>30 fps</option>
          <option value={60}>60 fps</option>
        </select>
      </div>
    </footer>
  );
}
