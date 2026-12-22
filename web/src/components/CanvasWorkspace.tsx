import { useEffect, useRef, useState, type RefObject } from 'react';
import type {
  DiscoveredTrigger,
  ElementRect,
  InspectorTab,
  InterruptibilityEvidence,
  MotionLayer,
  SiteAuditScene,
  StudioMode,
} from '../types/studio';
import { evalMotionProgress } from '../lib/motionMath';
import { PlayIcon } from './Icons';

interface CanvasWorkspaceProps {
  mode: StudioMode;
  beforeMetric: string;
  beforeMetricTip: string;
  afterMetric: string;
  afterMetricTip: string;
  iframeBeforeRef: RefObject<HTMLIFrameElement | null>;
  iframeAfterRef: RefObject<HTMLIFrameElement | null>;
  onIframeLoad: () => void;
  capturedInitialSrc: string | null;
  capturedBeforeSrc: string | null;
  capturedAfterSrc: string | null;
  capturedViewport: { width: number; height: number };
  selectedLayer: MotionLayer;
  inspectorTab: InspectorTab;
  currentMs: number;
  totalMs: number;
  speed: number;
  isLooping: boolean;
  selectedRect?: ElementRect;
  showSelectionBox: boolean;
  onToggleSelectionBox: () => void;
  focusZoom: boolean;
  onToggleFocusZoom: () => void;
  reduceMotionPreview: boolean;
  onToggleReduceMotion: () => void;
  interruptTesting: boolean;
  interruptEvidence: InterruptibilityEvidence | null;
  onTestInterrupt: () => void;
  afterPreviewNonce: number;
  afterPreviewEasing: string;
  afterPreviewDurationMs: number;
  onPlayOpen: () => void;
  onPlayExit: () => void;
  onReset: () => void;
  onScrub: (ms: number) => void;
  onSpeedChange: (speed: number) => void;
  onToggleLoop: () => void;
  discoveredTriggers: DiscoveredTrigger[];
  usedSelector: string | null;
  onPickTrigger: (selector: string) => void;
  auditScenes?: SiteAuditScene[];
  activeSceneId?: string | null;
  onPickScene?: (sceneId: string) => void;
  onOpenGuideline?: (id?: string) => void;
}

function CapturedArtboard({
  src,
  backdropSrc,
  viewport,
  rect,
  showBox,
  focusZoom,
  animateAfter,
  selectedLayer,
  inspectorTab,
  currentMs,
  previewNonce,
  previewEasing,
  previewDurationMs,
}: {
  src: string;
  backdropSrc?: string | null;
  viewport: { width: number; height: number };
  rect?: ElementRect;
  showBox: boolean;
  focusZoom: boolean;
  animateAfter?: boolean;
  selectedLayer: MotionLayer;
  inspectorTab: InspectorTab;
  currentMs: number;
  previewNonce: number;
  previewEasing: string;
  previewDurationMs: number;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [afterPlaying, setAfterPlaying] = useState<boolean>(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!animateAfter || previewNonce === 0 || rect) return;
    setAfterPlaying(true);
    const t = requestAnimationFrame(() => {
      requestAnimationFrame(() => setAfterPlaying(false));
    });
    return () => cancelAnimationFrame(t);
  }, [animateAfter, previewNonce, rect]);

  const sc = size.w > 10 && size.h > 10 ? Math.min(size.w / viewport.width, size.h / viewport.height) : 1;
  const imgW = viewport.width * sc;
  const imgH = viewport.height * sc;
  const ox = (size.w - imgW) / 2;
  const oy = (size.h - imgH) / 2;

  let camTransform = 'translate3d(0, 0, 0) scale(1)';
  if (focusZoom && rect && size.w > 10 && size.h > 10 && rect.width > 4 && rect.height > 4) {
    const elW = rect.width * sc;
    const elH = rect.height * sc;
    const targetZoom = Math.max(1.25, Math.min(2.25, Math.min((size.w * 0.68) / elW, (size.h * 0.68) / elH)));
    const cx = ox + (rect.x + rect.width / 2) * sc;
    const cy = oy + (rect.y + rect.height / 2) * sc;
    let tx = size.w / 2 - cx * targetZoom;
    let ty = size.h / 2 - cy * targetZoom;
    tx = Math.min(0, Math.max(size.w - size.w * targetZoom, tx));
    ty = Math.min(0, Math.max(size.h - size.h * targetZoom, ty));
    camTransform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0) scale(${targetZoom.toFixed(3)})`;
  }

  let elemDx = 0;
  let elemDy = 0;
  let elemOpacity = 1;
  const useExactElementMotion = Boolean(
    animateAfter && backdropSrc && rect && rect.width > 4 && rect.height > 4
  );

  if (useExactElementMotion && rect) {
    const p = evalMotionProgress(selectedLayer, inspectorTab, currentMs);
    const inv = 1 - p;
    const rightEdgeDist = viewport.width - (rect.x + rect.width);
    if (rightEdgeDist < 48 && rect.height > viewport.height * 0.35) {
      elemDx = Math.min(rect.width * sc, 96) * inv;
    } else if (rect.x < 48 && rect.height > viewport.height * 0.35) {
      elemDx = -Math.min(rect.width * sc, 96) * inv;
    } else if (rect.y < viewport.height * 0.28) {
      elemDy = -26 * inv;
    } else {
      elemDy = 22 * inv;
    }
    elemOpacity = Math.max(0, Math.min(1, p * 1.15));
  }

  let clipPathValue: string | undefined;
  if (useExactElementMotion && rect && size.w > 10 && size.h > 10) {
    const leftPct = Math.max(0, (rect.x / viewport.width) * 100);
    const topPct = Math.max(0, (rect.y / viewport.height) * 100);
    const rightPct = Math.max(0, 100 - ((rect.x + rect.width) / viewport.width) * 100);
    const bottomPct = Math.max(0, 100 - ((rect.y + rect.height) / viewport.height) * 100);
    clipPathValue = `inset(${topPct.toFixed(2)}% ${rightPct.toFixed(2)}% ${bottomPct.toFixed(2)}% ${leftPct.toFixed(2)}%)`;
  }

  return (
    <div className="capture-stage" ref={wrapRef}>
      <div className="capture-camera" style={{ transform: camTransform }}>
        {useExactElementMotion && backdropSrc ? (
          <>
            <img src={backdropSrc} alt="After backdrop" style={{ position: 'absolute', inset: 0 }} />
            <img
              src={src}
              alt="After element"
              style={{
                position: 'absolute',
                inset: 0,
                clipPath: clipPathValue,
                transform: `translate3d(${elemDx.toFixed(1)}px, ${elemDy.toFixed(1)}px, 0)`,
                opacity: elemOpacity,
                willChange: 'transform, opacity',
              }}
            />
          </>
        ) : (
          <img
            src={src}
            alt={animateAfter ? 'After' : 'Before'}
            style={
              animateAfter
                ? {
                    transform: afterPlaying
                      ? 'translate3d(18px, 0, 0) scale(0.985)'
                      : 'translate3d(0, 0, 0) scale(1)',
                    opacity: afterPlaying ? 0.25 : 1,
                    transition: afterPlaying
                      ? 'none'
                      : `transform ${previewDurationMs}ms ${previewEasing}, opacity ${previewDurationMs}ms ${previewEasing}`,
                  }
                : undefined
            }
          />
        )}
        {showBox && rect && size.w > 10 && (
          <div
            className="figma-box"
            style={{
              left: ox + rect.x * sc + elemDx,
              top: oy + rect.y * sc + elemDy,
              width: Math.max(16, rect.width * sc),
              height: Math.max(16, rect.height * sc),
            }}
          >
            <span className="h h1" />
            <span className="h h2" />
            <span className="h h3" />
            <span className="h h4" />
          </div>
        )}
      </div>
    </div>
  );
}

export function CanvasWorkspace({
  mode,
  beforeMetric,
  beforeMetricTip,
  afterMetric,
  afterMetricTip,
  iframeBeforeRef,
  iframeAfterRef,
  onIframeLoad,
  capturedInitialSrc,
  capturedBeforeSrc,
  capturedAfterSrc,
  capturedViewport,
  selectedLayer,
  inspectorTab,
  currentMs,
  totalMs,
  speed,
  isLooping,
  selectedRect,
  showSelectionBox,
  onToggleSelectionBox,
  focusZoom,
  onToggleFocusZoom,
  reduceMotionPreview,
  onToggleReduceMotion,
  interruptTesting,
  interruptEvidence,
  onTestInterrupt,
  afterPreviewNonce,
  afterPreviewEasing,
  afterPreviewDurationMs,
  onPlayOpen,
  onPlayExit,
  onReset,
  onScrub,
  onSpeedChange,
  onToggleLoop,
  discoveredTriggers,
  usedSelector,
  onPickTrigger,
  auditScenes,
  activeSceneId,
  onPickScene,
  onOpenGuideline,
}: CanvasWorkspaceProps) {
  const scalerBeforeRef = useRef<HTMLDivElement | null>(null);
  const scalerAfterRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const fit = () => {
      const pairs: Array<[HTMLDivElement | null, HTMLIFrameElement | null]> = [
        [scalerBeforeRef.current, iframeBeforeRef.current],
        [scalerAfterRef.current, iframeAfterRef.current],
      ];
      for (const [scaler, iframe] of pairs) {
        if (!scaler || !iframe) continue;
        const w = scaler.clientWidth;
        const h = scaler.clientHeight;
        if (w < 10 || h < 10) continue;
        const logicalW = 940;
        const scale = w / logicalW;
        const logicalH = Math.ceil(h / scale);
        iframe.style.width = `${logicalW}px`;
        iframe.style.height = `${logicalH}px`;
        iframe.style.transform = `scale(${scale})`;
      }
    };

    const ro = new ResizeObserver(fit);
    if (scalerBeforeRef.current) ro.observe(scalerBeforeRef.current);
    if (scalerAfterRef.current) ro.observe(scalerAfterRef.current);
    window.addEventListener('resize', fit);
    const timer = setTimeout(fit, 40);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', fit);
      clearTimeout(timer);
    };
  }, [mode, iframeBeforeRef, iframeAfterRef]);

  const isLiveDemo = mode === 'live-demo';
  const afterTitle =
    mode === 'live-demo'
      ? 'After · Verified'
      : mode === 'steal-url'
        ? 'After · Extracted'
        : 'After · Simulated';
  const afterBadgeClass = mode === 'live-demo' ? 'good' : 'sim';

  const classLabel =
    selectedLayer.classification === 'requirement'
      ? 'Requirement'
      : selectedLayer.classification === 'recommendation'
        ? 'Recommendation'
        : selectedLayer.classification === 'design-judgment'
          ? 'Design Judgment'
          : 'Guideline';

  return (
    <main className="canvas">
      {/* FOCAL FINDING SUMMARY BANNER */}
      <section className="finding-summary-bar" aria-live="polite">
        <div className="summary-top">
          <div className="summary-title-line">
            <h2 className="summary-title">{selectedLayer.name}</h2>
            {selectedLayer.ruleId && (
              <button
                type="button"
                className="rule-chip"
                style={{ border: 'none', cursor: 'pointer' }}
                onClick={() => onOpenGuideline?.(selectedLayer.ruleId)}
                data-tip="Inspect full versioned guideline"
              >
                {selectedLayer.ruleId} v{selectedLayer.ruleVersion || '1.0.0'}
              </button>
            )}
            <span className={`class-badge ${selectedLayer.classification || 'recommendation'}`}>
              {classLabel}
            </span>
          </div>

          <div className="summary-actions">
            <button
              id="test-interrupt-btn"
              type="button"
              className="btn btn-sm"
              disabled={interruptTesting}
              onClick={onTestInterrupt}
              data-tip="Simulate clicking close mid-flight (INT-003)"
            >
              <span>{interruptTesting ? 'Probing INT-003…' : 'Test Interrupt'}</span>
            </button>
            <button
              id="toggle-reduce-btn"
              type="button"
              className={`btn btn-sm ${reduceMotionPreview ? 'btn-blue' : ''}`}
              aria-pressed={reduceMotionPreview}
              onClick={onToggleReduceMotion}
              data-tip="Preview WCAG 2.2 SC 2.3.3 prefers-reduced-motion: reduce"
            >
              <span>Reduce Motion: {reduceMotionPreview ? 'On' : 'Off'}</span>
            </button>
            <button
              id="focus-zoom-btn"
              type="button"
              className={`btn btn-sm ${focusZoom ? 'btn-blue' : ''}`}
              aria-pressed={focusZoom}
              onClick={onToggleFocusZoom}
            >
              <span>{focusZoom ? 'Zoom: Element' : 'Zoom: Full'}</span>
            </button>
            <button
              id="box-toggle-btn"
              type="button"
              className={`btn btn-sm ${showSelectionBox ? '' : 'btn-ghost'}`}
              onClick={onToggleSelectionBox}
            >
              <span>{showSelectionBox ? 'Frame: On' : 'Frame: Off'}</span>
            </button>
          </div>
        </div>

        <p className="summary-plain">
          {selectedLayer.plainWhy || selectedLayer.tip}
        </p>

        {interruptEvidence && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className={`interrupt-result-pill ${interruptEvidence.interruptible ? 'pass' : 'fail'}`}>
              INT-003: {interruptEvidence.interruptible ? 'Interruptible' : 'Not Interruptible'} · jump{' '}
              {interruptEvidence.visualJumpPx ?? 0}px · {interruptEvidence.cancelEventsObserved} cancel(s)
            </span>
            {interruptEvidence.notes && (
              <span style={{ fontSize: 'var(--text-xs)', color: 'var(--muted)' }}>
                {interruptEvidence.notes}
              </span>
            )}
          </div>
        )}

        {!isLiveDemo && auditScenes && auditScenes.length > 0 && onPickScene ? (
          <div className="trigger-chips">
            {auditScenes.map((sc) => (
              <button
                key={sc.id}
                type="button"
                className={`trigger-chip ${sc.id === activeSceneId ? 'active' : ''}`}
                onClick={() => onPickScene(sc.id)}
              >
                {sc.label} ({sc.defectCount})
              </button>
            ))}
          </div>
        ) : !isLiveDemo && discoveredTriggers.length > 0 ? (
          <div className="trigger-chips">
            {discoveredTriggers.map((t) => (
              <button
                key={t.selector}
                type="button"
                className={`trigger-chip ${t.selector === usedSelector ? 'active' : ''}`}
                onClick={() => onPickTrigger(t.selector)}
              >
                {t.label}
              </button>
            ))}
          </div>
        ) : null}
      </section>

      {/* SYNCHRONIZED BEFORE VS. AFTER ARTBOARDS */}
      <div className="artboards">
        <div className="artboard">
          <div className="artboard-head">
            <span className="artboard-title">
              <span className="status-dot" style={{ background: 'var(--red)' }} />
              <span>Before</span>
            </span>
            <span className="fps-tag bad" data-tip={beforeMetricTip}>
              {beforeMetric}
            </span>
          </div>
          <div className="artboard-frame">
            <div
              className="iframe-scaler"
              ref={scalerBeforeRef}
              style={{ display: isLiveDemo ? 'block' : 'none' }}
            >
              <iframe
                ref={iframeBeforeRef}
                src="/demo?mode=broken"
                title="Before"
                onLoad={onIframeLoad}
              />
            </div>
            {!isLiveDemo && capturedBeforeSrc && (
              <CapturedArtboard
                src={capturedBeforeSrc}
                viewport={capturedViewport}
                rect={selectedRect}
                showBox={showSelectionBox}
                focusZoom={focusZoom}
                selectedLayer={selectedLayer}
                inspectorTab={inspectorTab}
                currentMs={currentMs}
                previewNonce={afterPreviewNonce}
                previewEasing={afterPreviewEasing}
                previewDurationMs={afterPreviewDurationMs}
              />
            )}
          </div>
        </div>

        <div className="artboard">
          <div className="artboard-head">
            <span className="artboard-title">
              <span
                className="status-dot"
                style={{ background: isLiveDemo ? 'var(--green)' : '#d97706' }}
              />
              <span>{afterTitle}</span>
            </span>
            <span
              className={`fps-tag ${afterBadgeClass}`}
              data-tip={
                isLiveDemo
                  ? afterMetricTip
                  : `${afterMetricTip} · Simulated preview (not yet verified in target repo)`
              }
            >
              {afterMetric}
            </span>
          </div>
          <div className="artboard-frame after">
            <div
              className="iframe-scaler"
              ref={scalerAfterRef}
              style={{ display: isLiveDemo ? 'block' : 'none' }}
            >
              <iframe
                ref={iframeAfterRef}
                src="/demo?mode=fixed"
                title="After"
                onLoad={onIframeLoad}
              />
            </div>
            {!isLiveDemo && capturedAfterSrc && (
              <CapturedArtboard
                src={capturedAfterSrc}
                backdropSrc={capturedInitialSrc}
                viewport={capturedViewport}
                rect={selectedRect}
                showBox={showSelectionBox}
                focusZoom={focusZoom}
                animateAfter
                selectedLayer={selectedLayer}
                inspectorTab={inspectorTab}
                currentMs={currentMs}
                previewNonce={afterPreviewNonce}
                previewEasing={afterPreviewEasing}
                previewDurationMs={afterPreviewDurationMs}
              />
            )}
          </div>
        </div>
      </div>

      {/* UNIFIED PLAYBACK & TIMELINE SCRUBBER DOCK */}
      <footer className="playback-dock" aria-label="Playback controls">
        <div className="playback-buttons">
          <button id="play-open-btn" type="button" className="btn btn-blue btn-sm" onClick={onPlayOpen}>
            <PlayIcon size={13} />
            <span>Play</span>
          </button>
          <button id="play-exit-btn" type="button" className="btn btn-sm" onClick={onPlayExit}>
            Play Exit
          </button>
          <button id="reset-btn" type="button" className="btn btn-ghost btn-sm" onClick={onReset}>
            Reset
          </button>
          <button
            id="tl-loop-btn"
            type="button"
            className={`btn btn-sm ${isLooping ? 'btn-blue' : 'btn-ghost'}`}
            onClick={onToggleLoop}
          >
            {isLooping ? 'Loop: On' : 'Loop'}
          </button>
        </div>

        <div className="scrubber-area">
          <div className="scrubber-meta">
            <span>Timeline</span>
            <span>
              {String(Math.round(currentMs)).padStart(3, '0')} / {totalMs} ms
            </span>
          </div>
          <input
            type="range"
            className="scrubber-range"
            min={0}
            max={totalMs}
            value={Math.round(currentMs)}
            onChange={(e) => onScrub(Number(e.target.value))}
            aria-label="Scrub animation timeline in milliseconds"
          />
        </div>

        <div className="speed-group" role="group" aria-label="Playback speed">
          {[0.25, 0.5, 1].map((sp) => (
            <button
              key={sp}
              type="button"
              className={`speed-btn ${speed === sp ? 'active' : ''}`}
              onClick={() => onSpeedChange(sp)}
            >
              {sp}×
            </button>
          ))}
        </div>
      </footer>
    </main>
  );
}
