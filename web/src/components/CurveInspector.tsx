import { useRef, useState } from 'react';
import type { CopyFormat, InspectorTab, MotionLayer } from '../types/studio';
import { EASING_PRESETS } from '../data/demoLayers';
import { buildFixOutput, evalCubicBezier, sampleSpringCurve } from '../lib/motionMath';
import { CopyIcon } from './Icons';

interface CurveInspectorProps {
  layer: MotionLayer;
  tab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  copyFormat: CopyFormat;
  onCopyFormatChange: (fmt: CopyFormat) => void;
  progress: number;
  onBezierChange: (next: [number, number, number, number], commit?: boolean) => void;
  onSpringChange: (stiffness: number, damping: number, commit?: boolean) => void;
  onDurationChange: (durMs: number) => void;
  onCopyLayerFix: () => Promise<void>;
  onOpenModal: () => void;
  onOpenGuideline?: (guidelineId?: string) => void;
}

const PAD = { l: 22, r: 22, t: 22, b: 22 };
const W = 280;
const H = 148;
const GW = W - PAD.l - PAD.r;
const GH = H - PAD.t - PAD.b;
const gx = (x: number) => PAD.l + x * GW;
const gy = (y: number) => PAD.t + GH - y * GH;
const clampY = (v: number) => Math.max(-0.15, Math.min(1.25, v));

export function CurveInspector({
  layer,
  tab,
  onTabChange,
  copyFormat,
  onCopyFormatChange,
  progress,
  onBezierChange,
  onSpringChange,
  onDurationChange,
  onCopyLayerFix,
  onOpenModal,
  onOpenGuideline,
}: CurveInspectorProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<1 | 2 | null>(null);
  const [copied, setCopied] = useState(false);

  const presetKey = layer.afterBezier.join(',');
  const matchingPreset = EASING_PRESETS.find((p) => p.value === presetKey)?.value ?? 'custom';

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingHandle || !svgRef.current) return;
    const r = svgRef.current.getBoundingClientRect();
    const x =
      Math.round(
        Math.max(0, Math.min(1, (((e.clientX - r.left) / r.width) * W - PAD.l) / GW)) * 100
      ) / 100;
    const y =
      Math.round(clampY((PAD.t + GH - ((e.clientY - r.top) / r.height) * H) / GH) * 100) / 100;
    const next: [number, number, number, number] = [...layer.afterBezier];
    if (draggingHandle === 1) {
      next[0] = x;
      next[1] = y;
    } else {
      next[2] = x;
      next[3] = y;
    }
    onBezierChange(next, false);
  };

  const handleSvgPointerUp = () => {
    if (draggingHandle) {
      setDraggingHandle(null);
      onBezierChange(layer.afterBezier, true);
    }
  };

  const handleCopy = async () => {
    await onCopyLayerFix();
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const [bx1, by1, bx2, by2] = layer.beforeBezier;
  const [ax1, ay1, ax2, ay2] = layer.afterBezier;
  const p = Math.max(0, Math.min(1, progress));
  const dotX = gx(evalCubicBezier(p, ax1, ax2));
  const dotY = gy(clampY(evalCubicBezier(p, ay1, ay2)));
  const badDotX = gx(evalCubicBezier(p, bx1, bx2));
  const badDotY = gy(clampY(evalCubicBezier(p, by1, by2)));

  const springPts =
    tab === 'spring'
      ? sampleSpringCurve(layer.spring.stiffness, layer.spring.damping, layer.spring.mass)
          .map(([u, y]) => `${gx(u).toFixed(1)},${gy(y).toFixed(1)}`)
          .join(' ')
      : '';

  const previewText = buildFixOutput([layer], copyFormat, tab);

  return (
    <aside className="inspector-col" aria-label="Motion curve and remediation inspector">
      <div className="inspector-head">
        <h2 className="inspector-title">Motion Curve</h2>
        <button
          type="button"
          className="provenance-chip"
          style={{ cursor: 'pointer' }}
          onClick={() => onOpenGuideline?.(layer.ruleId ?? layer.guidelineId)}
          data-tip="Click to view full versioned rule specification"
        >
          {layer.provenance || 'Measured · WAAPI'}
        </button>
      </div>

      <div className="seg seg-grid-2" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'curve'}
          className={`seg-btn ${tab === 'curve' ? 'active' : ''}`}
          onClick={() => onTabChange('curve')}
        >
          Cubic Bezier
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'spring'}
          className={`seg-btn ${tab === 'spring' ? 'active' : ''}`}
          onClick={() => onTabChange('spring')}
        >
          Spring
        </button>
      </div>

      <div className="field-group">
        <label className="field-label" htmlFor="preset-select">
          <span>Curve Preset</span>
          <span style={{ fontWeight: 500, color: 'var(--dim)' }}>Drag blue handles</span>
        </label>
        <select
          id="preset-select"
          className="preset-select"
          value={matchingPreset}
          onChange={(e) => {
            const found = EASING_PRESETS.find((pr) => pr.value === e.target.value);
            if (found) onBezierChange([...found.bezier], true);
          }}
        >
          {EASING_PRESETS.map((pr) => (
            <option key={pr.value} value={pr.value}>
              {pr.label}
            </option>
          ))}
          <option value="custom">Custom Bezier</option>
        </select>
      </div>

      <div className="curve-box">
        <svg
          id="curve-svg"
          ref={svgRef}
          className="curve-svg"
          viewBox={`0 0 ${W} ${H}`}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
        >
          <line x1={PAD.l} y1={gy(1)} x2={W - PAD.r} y2={gy(1)} stroke="#d8d8d0" strokeWidth="1.5" />
          <line x1={PAD.l} y1={gy(0)} x2={W - PAD.r} y2={gy(0)} stroke="#d8d8d0" strokeWidth="1.5" />

          {tab === 'spring' ? (
            <>
              <line
                x1={gx(0)}
                y1={gy(0)}
                x2={gx(1)}
                y2={gy(1)}
                stroke="#c92a2a"
                strokeWidth="1.8"
                strokeDasharray="5,5"
                opacity="0.55"
              />
              <polyline
                points={springPts}
                fill="none"
                stroke="#141416"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx={gx(0)} cy={gy(0)} r="4.5" fill="#fff" stroke="#0a66ff" strokeWidth="2.2" />
              <circle cx={gx(1)} cy={gy(1)} r="4.5" fill="#fff" stroke="#0a66ff" strokeWidth="2.2" />
            </>
          ) : (
            <>
              <path
                d={`M ${gx(0)} ${gy(0)} C ${gx(bx1)} ${gy(clampY(by1))}, ${gx(bx2)} ${gy(clampY(by2))}, ${gx(1)} ${gy(1)}`}
                fill="none"
                stroke="#c92a2a"
                strokeWidth="1.8"
                strokeDasharray="5,5"
                opacity="0.55"
              />
              <line x1={gx(0)} y1={gy(0)} x2={gx(ax1)} y2={gy(clampY(ay1))} stroke="#0a66ff" strokeWidth="2" />
              <line x1={gx(1)} y1={gy(1)} x2={gx(ax2)} y2={gy(clampY(ay2))} stroke="#0a66ff" strokeWidth="2" />
              <path
                d={`M ${gx(0)} ${gy(0)} C ${gx(ax1)} ${gy(clampY(ay1))}, ${gx(ax2)} ${gy(clampY(ay2))}, ${gx(1)} ${gy(1)}`}
                fill="none"
                stroke="#141416"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <circle
                className="handle-hit"
                cx={gx(ax1)}
                cy={gy(clampY(ay1))}
                r="7.5"
                fill="#fff"
                stroke="#0a66ff"
                strokeWidth="2.4"
                onPointerDown={(e) => {
                  setDraggingHandle(1);
                  svgRef.current?.setPointerCapture(e.pointerId);
                }}
              />
              <circle
                className="handle-hit"
                cx={gx(ax2)}
                cy={gy(clampY(ay2))}
                r="7.5"
                fill="#fff"
                stroke="#0a66ff"
                strokeWidth="2.4"
                onPointerDown={(e) => {
                  setDraggingHandle(2);
                  svgRef.current?.setPointerCapture(e.pointerId);
                }}
              />
              {p > 0.01 && p < 0.99 && (
                <>
                  <circle cx={badDotX} cy={badDotY} r="4.5" fill="#c92a2a" />
                  <circle cx={dotX} cy={dotY} r="5" fill="#0a66ff" />
                </>
              )}
            </>
          )}
        </svg>
        <div className="curve-legend">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--red)' }} />
            Before
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--text)' }} />
            Improved
          </span>
        </div>
      </div>

      {tab === 'spring' && (
        <div className="spring-controls">
          <div className="slider-row">
            <span>Stiffness</span>
            <input
              type="range"
              min={120}
              max={900}
              step={10}
              value={layer.spring.stiffness}
              onChange={(e) => onSpringChange(Number(e.target.value), layer.spring.damping, false)}
              onPointerUp={() => onSpringChange(layer.spring.stiffness, layer.spring.damping, true)}
            />
            <span>{layer.spring.stiffness}</span>
          </div>
          <div className="slider-row">
            <span>Damping</span>
            <input
              type="range"
              min={10}
              max={70}
              step={1}
              value={layer.spring.damping}
              onChange={(e) => onSpringChange(layer.spring.stiffness, Number(e.target.value), false)}
              onPointerUp={() => onSpringChange(layer.spring.stiffness, layer.spring.damping, true)}
            />
            <span>{layer.spring.damping}</span>
          </div>
        </div>
      )}

      <div className="value-row">
        <div className="field-group">
          <span className="field-label">Parameters</span>
          <div className="mono-pill" id="coords-out">
            {tab === 'spring'
              ? `k:${layer.spring.stiffness} d:${layer.spring.damping} m:${layer.spring.mass}`
              : `${ax1}, ${ay1}, ${ax2}, ${ay2}`}
          </div>
        </div>
        <div className="field-group">
          <label className="field-label" htmlFor="dur-input">
            Duration
          </label>
          <input
            id="dur-input"
            className="dur-input"
            type="number"
            min={60}
            max={1500}
            step={20}
            value={layer.afterDur}
            onChange={(e) =>
              onDurationChange(Math.max(60, Math.min(1500, Number(e.target.value) || 240)))
            }
          />
        </div>
      </div>

      <div className="divider" />

      <div className="field-group">
        <div className="field-label">
          <span>Remediation Output</span>
          {copied && <span style={{ color: 'var(--green)' }}>Copied</span>}
        </div>
        <div className="seg seg-grid-3" role="tablist">
          <button
            type="button"
            className={`seg-btn ${copyFormat === 'prompt' ? 'active' : ''}`}
            onClick={() => onCopyFormatChange('prompt')}
          >
            AI Prompt
          </button>
          <button
            type="button"
            className={`seg-btn ${copyFormat === 'css' ? 'active' : ''}`}
            onClick={() => onCopyFormatChange('css')}
          >
            CSS
          </button>
          <button
            type="button"
            className={`seg-btn ${copyFormat === 'framer' ? 'active' : ''}`}
            onClick={() => onCopyFormatChange('framer')}
          >
            Motion
          </button>
        </div>

        <pre className="code-preview">{previewText}</pre>

        <div className="copy-row">
          <button id="card-copy-btn" type="button" className="btn btn-primary" onClick={() => void handleCopy()}>
            <CopyIcon />
            <span>{copied ? 'Copied Fix' : 'Copy Fix'}</span>
          </button>
          <button id="open-modal-btn" type="button" className="btn" onClick={onOpenModal}>
            All & Rubric
          </button>
        </div>
      </div>
    </aside>
  );
}
