import { useRef, useState } from 'react';
import type { MotionLayer } from '../types/studio';
import { FrameBoxIcon, LoopIcon, PlayIcon } from './Icons';

interface TimelineDockProps {
  layers: MotionLayer[];
  selectedId: string;
  onSelect: (layer: MotionLayer) => void;
  currentMs: number;
  totalMs: number;
  speed: number;
  onSpeedChange: (speed: number) => void;
  isLooping: boolean;
  onToggleLoop: () => void;
  onPlay: () => void;
  onScrub: (ms: number) => void;
}

export function TimelineDock({
  layers,
  selectedId,
  onSelect,
  currentMs,
  totalMs,
  speed,
  onSpeedChange,
  isLooping,
  onToggleLoop,
  onPlay,
  onScrub,
}: TimelineDockProps) {
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const [scrubbing, setScrubbing] = useState(false);

  const scrubFromClientX = (clientX: number) => {
    if (!rulerRef.current) return;
    const r = rulerRef.current.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - r.left - 16) / Math.max(1, r.width - 32)));
    onScrub(frac * totalMs);
  };

  const progress = Math.max(0, Math.min(1, currentMs / Math.max(1, totalMs)));

  return (
    <footer className="timeline">
      <div className="tl-head">
        <div className="tl-left">
          <button id="tl-play-btn" className="icon-btn active" onClick={onPlay} data-tip="Play">
            <PlayIcon size={12} />
          </button>
          <button
            id="tl-loop-btn"
            className={`icon-btn ${isLooping ? 'active' : ''}`}
            onClick={onToggleLoop}
            data-tip="Auto loop"
          >
            <LoopIcon />
          </button>
          <span className="ms-readout">
            <b>{String(Math.round(currentMs)).padStart(4, '0')}</b> {totalMs} ms
          </span>
        </div>

        <div
          className="tl-ruler"
          ref={rulerRef}
          data-tip="Drag to scrub timeline"
          onPointerDown={(e) => {
            setScrubbing(true);
            rulerRef.current?.setPointerCapture(e.pointerId);
            scrubFromClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (scrubbing) scrubFromClientX(e.clientX);
          }}
          onPointerUp={() => setScrubbing(false)}
        >
          <span>0</span>
          <span>0.2</span>
          <span>0.4</span>
          <span>0.6</span>
          <span>0.8</span>
          <span>1.0</span>
          <span>1.2</span>
          <div
            className="playhead"
            style={{ left: `calc(16px + ${progress * 100}% - ${progress * 32}px)` }}
          >
            <div className="playhead-cap" />
          </div>
        </div>

        <div className="tl-speed" data-tip="Playback speed">
          <span>{speed}×</span>
          <input
            type="range"
            min={0.25}
            max={1}
            step={0.25}
            value={speed}
            onChange={(e) => onSpeedChange(Number(e.target.value))}
          />
        </div>
      </div>

      <div className="tl-body">
        {layers.map((layer) => {
          const bL = Math.min(95, (layer.beforeStart / totalMs) * 100);
          const bW = Math.max(2, Math.min(100 - bL, (layer.beforeDur / totalMs) * 100));
          const aL = Math.min(95, (layer.afterStart / totalMs) * 100);
          const aW = Math.max(2, Math.min(100 - aL, (layer.afterDur / totalMs) * 100));

          return (
            <div
              key={layer.id}
              className={`tl-row ${layer.id === selectedId ? 'active' : ''}`}
              data-tip={layer.tip}
              onClick={() => onSelect(layer)}
            >
              <div className="tl-name">
                <FrameBoxIcon />
                <span>{layer.name}</span>
              </div>
              <div className="tl-lane">
                <div className="clip-bad" style={{ left: `${bL.toFixed(1)}%`, width: `${bW.toFixed(1)}%` }} />
                <div className="clip-good" style={{ left: `${aL.toFixed(1)}%`, width: `${aW.toFixed(1)}%` }} />
              </div>
              <div className="tl-dur">
                {layer.beforeDur}→{layer.afterDur}ms
              </div>
            </div>
          );
        })}
      </div>
    </footer>
  );
}
