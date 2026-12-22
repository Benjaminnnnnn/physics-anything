import { useEffect, useRef, useState } from 'react';

interface MotionLoaderProps {
  kind: 'audit' | 'extract' | 'compare' | null;
}

const STEPS_BY_KIND: Record<'audit' | 'extract' | 'compare', string[]> = {
  audit: [
    'Launching Chromium',
    'Scanning whole site',
    'Auditing load & scroll',
    'Testing controls at 60fps',
    'Building Director report',
  ],
  extract: [
    'Launching Chromium',
    'Triggering motion',
    'Sampling trajectories',
    'Fitting spring physics',
    'Building token spec',
  ],
  compare: [
    'Launching Chromium',
    'Capturing Before state',
    'Capturing After state',
    'Diffing FPS & CLS',
    'Syncing artboards',
  ],
};

export function MotionLoader({ kind }: MotionLoaderProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [toggled, setToggled] = useState(false);
  const [hoverX, setHoverX] = useState(0);
  const trackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!kind) {
      setStepIndex(0);
      return;
    }
    setStepIndex(0);
    const steps = STEPS_BY_KIND[kind];
    const id = setInterval(() => {
      setStepIndex((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
    }, 1350);
    return () => clearInterval(id);
  }, [kind]);

  if (!kind) return null;

  const steps = STEPS_BY_KIND[kind];

  const handleTrackMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!trackRef.current) return;
    const r = trackRef.current.getBoundingClientRect();
    const norm = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
    setHoverX(norm);
  };

  return (
    <div className="modal-bg loader-backdrop">
      <div className="loader-card">
        {/* Aceternity-inspired Multi-Step vertical animated checklist */}
        <div className="loader-steps-viewport">
          <div
            className="loader-steps-track"
            style={{ transform: `translate3d(0, ${-Math.max(0, stepIndex - 1) * 34 + 6}px, 0)` }}
          >
            {steps.map((label, idx) => {
              const state = idx < stepIndex ? 'done' : idx === stepIndex ? 'active' : 'upcoming';
              const dist = Math.abs(idx - stepIndex);
              const opacity = Math.max(0.18, 1 - dist * 0.36);
              return (
                <div key={label} className={`loader-step ${state}`} style={{ opacity }}>
                  <span className="step-icon">
                    {state === 'done' ? (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="9" fill="rgba(13,153,255,0.12)" stroke="var(--blue)" strokeWidth="1.8" />
                        <path d="M8.5 12.5 11 15l4.8-5.5" />
                      </svg>
                    ) : state === 'active' ? (
                      <span className="step-pulse" />
                    ) : (
                      <span className="step-idle" />
                    )}
                  </span>
                  <span className="step-label">{label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bencho-inspired interactive waiting physics toy (tap or move pointer while waiting) */}
        <div
          ref={trackRef}
          className="loader-toy"
          onClick={() => setToggled((v) => !v)}
          onPointerMove={handleTrackMove}
          onPointerLeave={() => setHoverX(0)}
          data-tip="Tap to feel linear vs. spring while capturing"
        >
          <div className="toy-rail">
            <span
              className={`toy-puck toy-linear ${toggled ? 'right' : ''}`}
              style={{ transform: `translate3d(${(toggled ? 196 : 0) + hoverX * 6}px, 0, 0)` }}
            />
          </div>
          <div className="toy-rail">
            <span
              className={`toy-puck toy-spring ${toggled ? 'right' : ''}`}
              style={{ transform: `translate3d(${(toggled ? 196 : 0) + hoverX * 14}px, 0, 0)` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
