import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CapturedFrame,
  CopyFormat,
  DirectorRubricPillar,
  DiscoveredTrigger,
  InspectorTab,
  InterruptibilityEvidence,
  MotionLayer,
  SiteAuditScene,
  StudioMode,
} from './types/studio';
import { createDemoLayers } from './data/demoLayers';
import {
  apiAuditSite,
  apiCompareDemo,
  apiExtractUrl,
  apiMarkImprovement,
  apiTestInterrupt,
} from './lib/api';
import { buildFixOutput, getActiveEasingCss, humanizeLayerName } from './lib/motionMath';
import { TopBar } from './components/TopBar';
import { LayersSidebar } from './components/LayersSidebar';
import { CanvasWorkspace } from './components/CanvasWorkspace';
import { CurveInspector } from './components/CurveInspector';
import { FixPromptModal } from './components/FixPromptModal';
import { GuidelinesModal } from './components/GuidelinesModal';
import { MotionLoader } from './components/MotionLoader';
import { TooltipLayer } from './components/TooltipLayer';

export function App() {
  const [mode, setMode] = useState<StudioMode>('live-demo');
  const [layers, setLayers] = useState<MotionLayer[]>(() => createDemoLayers());
  const [selectedId, setSelectedId] = useState<string>('drawer');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('curve');
  const [copyFormat, setCopyFormat] = useState<CopyFormat>('prompt');
  const [showSelectionBox, setShowSelectionBox] = useState<boolean>(true);
  const [focusZoom, setFocusZoom] = useState<boolean>(false);
  const [reduceMotionPreview, setReduceMotionPreview] = useState<boolean>(false);
  const [interruptTesting, setInterruptTesting] = useState<boolean>(false);
  const [interruptEvidence, setInterruptEvidence] = useState<InterruptibilityEvidence | null>(null);
  const [isLooping, setIsLooping] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(1);
  const [currentMs, setCurrentMs] = useState<number>(0);
  const [totalMs, setTotalMs] = useState<number>(1000);
  const [loadingKind, setLoadingKind] = useState<'audit' | 'extract' | 'compare' | null>(null);
  const [promptModalOpen, setPromptModalOpen] = useState<boolean>(false);
  const [guidelinesOpen, setGuidelinesOpen] = useState<boolean>(false);
  const [activeGuidelineId, setActiveGuidelineId] = useState<string | null>(null);
  const [afterPreviewNonce, setAfterPreviewNonce] = useState<number>(0);

  // Full-site Director state
  const [urlInput, setUrlInput] = useState<string>('');
  const [selectorInput, setSelectorInput] = useState<string>('');
  const [discoveredTriggers, setDiscoveredTriggers] = useState<DiscoveredTrigger[]>([]);
  const [usedSelector, setUsedSelector] = useState<string | null>(null);
  const [auditScenes, setAuditScenes] = useState<SiteAuditScene[]>([]);
  const [activeSceneId, setActiveSceneId] = useState<string | null>(null);
  const [rubric, setRubric] = useState<DirectorRubricPillar[]>([]);
  const [masterPrompts, setMasterPrompts] = useState<{
    fullSite: string;
    cssTokens: string;
    framerMotion: string;
  } | null>(null);

  // Metric labels
  const [scoreLabel, setScoreLabel] = useState<string>('0 → 100');
  const [scoreTip, setScoreTip] = useState<string>(
    'Performance 0→100 · Taste 0→100 · CLS 0.19→0 · Reflows 4,232→0'
  );
  const [beforeMetric, setBeforeMetric] = useState<string>('44 fps · CLS 0.19');
  const [beforeMetricTip, setBeforeMetricTip] = useState<string>(
    'Original: 43.8 fps · 20 drops · CLS 0.19 · 4,232 reflows'
  );
  const [afterMetric, setAfterMetric] = useState<string>('60 fps · CLS 0.00');
  const [afterMetricTip, setAfterMetricTip] = useState<string>(
    'Verified Fixed: 60 fps · 0 drops · CLS 0.00 · 0 reflows'
  );

  // Captured frames state (for Audit / Extract URLs)
  const [capturedFrames, setCapturedFrames] = useState<CapturedFrame[]>([]);
  const [capturedInitialSrc, setCapturedInitialSrc] = useState<string | null>(null);
  const [capturedBeforeSrc, setCapturedBeforeSrc] = useState<string | null>(null);
  const [capturedAfterSrc, setCapturedAfterSrc] = useState<string | null>(null);
  const [capturedViewport, setCapturedViewport] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 720,
  });

  const iframeBeforeRef = useRef<HTMLIFrameElement | null>(null);
  const iframeAfterRef = useRef<HTMLIFrameElement | null>(null);
  const iframesLoadedRef = useRef<number>(0);
  const playRafRef = useRef<number>(0);

  const selectedLayer = useMemo(
    () => layers.find((l) => l.id === selectedId) ?? layers[0],
    [layers, selectedId]
  );

  const activeScene = useMemo(
    () => auditScenes.find((s) => s.id === activeSceneId) ?? auditScenes[0] ?? null,
    [auditScenes, activeSceneId]
  );

  const activeEasingCss = useMemo(
    () => getActiveEasingCss(selectedLayer, inspectorTab),
    [selectedLayer, inspectorTab]
  );

  const postToBothIframes = useCallback((msg: Record<string, unknown>) => {
    try {
      iframeBeforeRef.current?.contentWindow?.postMessage({ type: 'aml-control', ...msg }, '*');
    } catch {
      // Ignore cross-origin
    }
    try {
      iframeAfterRef.current?.contentWindow?.postMessage({ type: 'aml-control', ...msg }, '*');
    } catch {
      // Ignore cross-origin
    }
  }, []);

  useEffect(() => {
    if (mode !== 'live-demo' || !selectedLayer) return;
    postToBothIframes({
      action: 'highlight',
      selector: showSelectionBox ? selectedLayer.selector : '',
    });
    postToBothIframes({ action: 'focus', selector: selectedLayer.selector, enabled: focusZoom });
  }, [mode, selectedLayer, showSelectionBox, focusZoom, postToBothIframes]);

  const updateCapturedFrameForMs = useCallback(
    (ms: number, framesOverride?: CapturedFrame[]) => {
      const list = framesOverride ?? capturedFrames;
      if (!list.length) return;
      let best = list[0];
      let bestDist = Math.abs(best.timestampMs - ms);
      for (const f of list) {
        const d = Math.abs(f.timestampMs - ms);
        if (d < bestDist) {
          best = f;
          bestDist = d;
        }
      }
      setCapturedBeforeSrc(`data:${best.mimeType};base64,${best.base64}`);
    },
    [capturedFrames]
  );

  const animatePlayhead = useCallback(
    (duration: number, framesOverride?: CapturedFrame[]) => {
      cancelAnimationFrame(playRafRef.current);
      const t0 = performance.now();
      const tick = (now: number) => {
        const elapsed = (now - t0) * speed;
        const clamped = Math.min(duration, elapsed);
        setCurrentMs(clamped);
        updateCapturedFrameForMs(clamped, framesOverride);
        if (elapsed < duration) {
          playRafRef.current = requestAnimationFrame(tick);
        } else {
          setCurrentMs(duration);
          updateCapturedFrameForMs(duration, framesOverride);
        }
      };
      playRafRef.current = requestAnimationFrame(tick);
    },
    [speed, updateCapturedFrameForMs]
  );

  const activateAuditScene = useCallback((scene: SiteAuditScene) => {
    setActiveSceneId(scene.id);
    setCapturedFrames(scene.frames);
    setCapturedViewport(scene.viewport ?? { width: 1280, height: 720 });
    setTotalMs(scene.durationMs);
    if (scene.frames[0]) {
      const init = `data:${scene.frames[0].mimeType};base64,${scene.frames[0].base64}`;
      setCapturedInitialSrc(init);
      setCapturedBeforeSrc(init);
    }
    if (scene.frames[scene.frames.length - 1]) {
      const last = scene.frames[scene.frames.length - 1];
      setCapturedAfterSrc(`data:${last.mimeType};base64,${last.base64}`);
    }
    setBeforeMetric(`${Math.round(scene.avgFps)} fps · CLS ${scene.clsMidTransition}`);
    setBeforeMetricTip(
      `${scene.label}: ${scene.avgFps} fps · ${scene.droppedFrames} drops · CLS ${scene.clsMidTransition}`
    );
    setAfterMetric(`${scene.defectCount} issue(s)`);
    setAfterMetricTip(
      `Scene score ${scene.score}/100 (${scene.grade}) · ${scene.layoutCountDelta} reflows`
    );
  }, []);

  const playOpen = useCallback(
    (overrideSelector?: string) => {
      if (mode === 'live-demo') {
        const activeSel =
          typeof overrideSelector === 'string' ? overrideSelector : selectedLayer?.selector ?? '';
        postToBothIframes({ action: 'reset' });
        setTimeout(() => {
          postToBothIframes({ action: 'open' });
          if (activeSel) {
            postToBothIframes({ action: 'highlight', selector: showSelectionBox ? activeSel : '' });
          }
          animatePlayhead(totalMs);
        }, 60);
      } else {
        setAfterPreviewNonce((n) => n + 1);
        animatePlayhead(totalMs);
      }
    },
    [mode, postToBothIframes, selectedLayer, showSelectionBox, animatePlayhead, totalMs]
  );

  const playExit = useCallback(() => {
    if (mode === 'live-demo') {
      postToBothIframes({ action: 'open' });
      setTimeout(() => {
        postToBothIframes({ action: 'close' });
        animatePlayhead(400);
      }, 360);
    }
  }, [mode, postToBothIframes, animatePlayhead]);

  const resetStage = useCallback(() => {
    cancelAnimationFrame(playRafRef.current);
    setCurrentMs(0);
    updateCapturedFrameForMs(0);
    if (mode === 'live-demo') {
      postToBothIframes({ action: 'reset' });
    }
  }, [mode, postToBothIframes, updateCapturedFrameForMs]);

  const handleToggleReduceMotion = useCallback(() => {
    setReduceMotionPreview((prev) => {
      const next = !prev;
      if (mode === 'live-demo') {
        postToBothIframes({ action: 'reduce-motion', enabled: next });
        setTimeout(() => playOpen(), 40);
      }
      return next;
    });
  }, [mode, postToBothIframes, playOpen]);

  const handleTestInterrupt = useCallback(async () => {
    if (mode === 'live-demo') {
      postToBothIframes({ action: 'interrupt' });
      animatePlayhead(900);
      setInterruptEvidence(null);
      return;
    }
    const targetUrl = urlInput.trim();
    if (!targetUrl) return;
    setInterruptTesting(true);
    try {
      const trig = usedSelector || activeScene?.selector || selectorInput.trim() || 'button';
      const { evidence } = await apiTestInterrupt({
        url: targetUrl,
        triggerSelector: trig,
        reverseSelector: trig,
        targetSelector: selectedLayer.selector || trig,
        expectedDurationMs: selectedLayer.beforeDur || 300,
      });
      setInterruptEvidence(evidence);
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    } finally {
      setInterruptTesting(false);
    }
  }, [
    mode,
    postToBothIframes,
    animatePlayhead,
    urlInput,
    usedSelector,
    activeScene,
    selectorInput,
    selectedLayer,
  ]);

  useEffect(() => {
    if (!isLooping) return;
    playOpen();
    const id = setInterval(() => playOpen(), 2100);
    return () => clearInterval(id);
  }, [isLooping, playOpen]);

  const handleIframeLoad = useCallback(() => {
    iframesLoadedRef.current += 1;
    if (iframesLoadedRef.current >= 2) {
      setTimeout(() => {
        postToBothIframes({
          action: 'highlight',
          selector: showSelectionBox ? selectedLayer.selector : '',
        });
        playOpen();
      }, 220);
    }
  }, [selectedLayer, showSelectionBox, postToBothIframes, playOpen]);

  const handleSelectLayer = useCallback(
    (layer: MotionLayer) => {
      setSelectedId(layer.id);
      setInterruptEvidence(null);
      if (mode === 'live-demo') {
        const shouldZoom = layer.selector.startsWith('#');
        setFocusZoom(shouldZoom);
        postToBothIframes({ action: 'focus', selector: layer.selector, enabled: shouldZoom });
        postToBothIframes({
          action: 'highlight',
          selector: showSelectionBox && shouldZoom ? layer.selector : '',
        });
        if (layer.action === 'interrupt') {
          setReduceMotionPreview(false);
          postToBothIframes({ action: 'reduce-motion', enabled: false });
          postToBothIframes({ action: 'interrupt' });
          animatePlayhead(900);
        } else if (layer.action === 'reduce') {
          setReduceMotionPreview(true);
          postToBothIframes({ action: 'reduce-motion', enabled: true });
          playOpen(layer.selector);
        } else if (layer.action === 'exit') {
          setReduceMotionPreview(false);
          postToBothIframes({ action: 'reduce-motion', enabled: false });
          playExit();
        } else {
          setReduceMotionPreview(false);
          postToBothIframes({ action: 'reduce-motion', enabled: false });
          playOpen(layer.selector);
        }
      } else {
        setFocusZoom(Boolean(layer.rect));
        let sceneFrames = capturedFrames;
        let sceneDur = totalMs;
        if (layer.sceneId && layer.sceneId !== activeSceneId) {
          const targetScene = auditScenes.find((s) => s.id === layer.sceneId);
          if (targetScene) {
            activateAuditScene(targetScene);
            sceneFrames = targetScene.frames;
            sceneDur = targetScene.durationMs;
          }
        }
        setAfterPreviewNonce((n) => n + 1);
        animatePlayhead(sceneDur, sceneFrames);
      }
    },
    [
      mode,
      postToBothIframes,
      showSelectionBox,
      playExit,
      playOpen,
      capturedFrames,
      totalMs,
      activeSceneId,
      auditScenes,
      activateAuditScene,
      animatePlayhead,
    ]
  );

  // Keyboard navigation (ArrowUp / ArrowDown / Space)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (promptModalOpen || guidelinesOpen || loadingKind) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === ' ') {
        e.preventDefault();
        playOpen();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      if (layers.length < 2) return;
      e.preventDefault();
      const idx = layers.findIndex((l) => l.id === selectedId);
      const nextIdx =
        e.key === 'ArrowDown'
          ? (idx + 1) % layers.length
          : (idx - 1 + layers.length) % layers.length;
      handleSelectLayer(layers[nextIdx]);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [layers, selectedId, handleSelectLayer, playOpen, promptModalOpen, guidelinesOpen, loadingKind]);

  const handleToggleFixed = useCallback(async (layer: MotionLayer) => {
    const isCurrentlyDone = layer.status === 'fixed' || layer.status === 'verified';
    const nextStatus = isCurrentlyDone ? 'open' : 'fixed';
    setLayers((prev) => prev.map((l) => (l.id === layer.id ? { ...l, status: nextStatus } : l)));
    const trackKey = layer.improvementId || layer.selector;
    try {
      await apiMarkImprovement({ id: trackKey, status: nextStatus });
    } catch {
      // Non-fatal if demo layer isn't persisted on disk
    }
  }, []);

  const pushLiveCurve = useCallback(
    (updated: MotionLayer, tab: InspectorTab) => {
      if (mode !== 'live-demo') return;
      postToBothIframes({
        action: 'set-curve',
        target: updated.targetKey ?? 'drawer',
        easing: getActiveEasingCss(updated, tab),
        durationMs: updated.afterDur,
      });
    },
    [mode, postToBothIframes]
  );

  const handleBezierChange = useCallback(
    (next: [number, number, number, number], commit = false) => {
      setLayers((prev) =>
        prev.map((l) => {
          if (l.id !== selectedId) return l;
          const updated = { ...l, afterBezier: next };
          pushLiveCurve(updated, inspectorTab);
          return updated;
        })
      );
      if (commit) {
        if (mode === 'live-demo') playOpen();
        else {
          setAfterPreviewNonce((n) => n + 1);
          animatePlayhead(totalMs);
        }
      }
    },
    [selectedId, inspectorTab, pushLiveCurve, mode, playOpen, animatePlayhead, totalMs]
  );

  const handleSpringChange = useCallback(
    (stiffness: number, damping: number, commit = false) => {
      setLayers((prev) =>
        prev.map((l) => {
          if (l.id !== selectedId) return l;
          const updated = { ...l, spring: { ...l.spring, stiffness, damping } };
          pushLiveCurve(updated, 'spring');
          return updated;
        })
      );
      if (commit) {
        if (mode === 'live-demo') playOpen();
        else {
          setAfterPreviewNonce((n) => n + 1);
          animatePlayhead(totalMs);
        }
      }
    },
    [selectedId, pushLiveCurve, mode, playOpen, animatePlayhead, totalMs]
  );

  const handleDurationChange = useCallback(
    (durMs: number) => {
      setLayers((prev) =>
        prev.map((l) => {
          if (l.id !== selectedId) return l;
          const updated = { ...l, afterDur: durMs };
          pushLiveCurve(updated, inspectorTab);
          return updated;
        })
      );
      if (mode === 'live-demo') playOpen();
      else {
        setAfterPreviewNonce((n) => n + 1);
        animatePlayhead(totalMs);
      }
    },
    [selectedId, inspectorTab, pushLiveCurve, mode, playOpen, animatePlayhead, totalMs]
  );

  const handleModeChange = useCallback(
    (next: StudioMode) => {
      setMode(next);
      setInterruptEvidence(null);
      if (next === 'live-demo') {
        const fresh = createDemoLayers();
        setLayers(fresh);
        setSelectedId(fresh[0].id);
        setFocusZoom(false);
        setReduceMotionPreview(false);
        setAuditScenes([]);
        setActiveSceneId(null);
        setRubric([]);
        setMasterPrompts(null);
        setCapturedFrames([]);
        setCapturedInitialSrc(null);
        setCapturedBeforeSrc(null);
        setCapturedAfterSrc(null);
        setDiscoveredTriggers([]);
        setUsedSelector(null);
        setTotalMs(1000);
        setBeforeMetric('44 fps · CLS 0.19');
        setAfterMetric('60 fps · CLS 0.00');
        setScoreLabel('0 → 100');
        setTimeout(() => {
          postToBothIframes({ action: 'reduce-motion', enabled: false });
          postToBothIframes({ action: 'focus', selector: '', enabled: false });
          playOpen();
        }, 80);
      }
    },
    [playOpen, postToBothIframes]
  );

  const handleVerifyCdp = useCallback(async () => {
    setLoadingKind('compare');
    try {
      const data = await apiCompareDemo();
      const b = data.comparison.before.summary;
      const a = data.comparison.after.summary;
      setBeforeMetric(`${Math.round(b.avgFps)} fps · CLS ${b.clsMidTransition}`);
      setBeforeMetricTip(
        `${b.avgFps} fps · ${b.droppedFrames} drops · CLS ${b.clsMidTransition} · ${b.layoutCountDelta} reflows`
      );
      setAfterMetric(`${Math.round(a.avgFps)} fps · CLS ${a.clsMidTransition}`);
      setAfterMetricTip(
        `${a.avgFps} fps · ${a.droppedFrames} drops · CLS ${a.clsMidTransition} · ${a.layoutCountDelta} reflows`
      );
      setScoreLabel(`${b.score} → ${a.score}`);
      setScoreTip(
        `Perf ${b.performanceScore}→${a.performanceScore} · Taste ${b.tasteScore}→${a.tasteScore} · ${b.defectCount}→${a.defectCount} defects`
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingKind(null);
    }
  }, []);

  const runUrlAnalysis = useCallback(
    async (overrideSelector?: string) => {
      const targetUrl = urlInput.trim();
      if (!targetUrl) {
        document.getElementById('url-input')?.focus();
        return;
      }
      const focusSel = overrideSelector !== undefined ? overrideSelector : selectorInput.trim();
      const isExtract = mode === 'steal-url';
      if (!isExtract) setMode('audit-url');

      setInterruptEvidence(null);
      setLoadingKind(isExtract ? 'extract' : 'audit');
      try {
        if (isExtract) {
          const data = await apiExtractUrl({ url: targetUrl, click: focusSel || undefined });
          setAuditScenes([]);
          setActiveSceneId(null);
          setRubric([]);
          setMasterPrompts(null);
          setDiscoveredTriggers(data.discoveredTriggers ?? []);
          setUsedSelector(data.usedSelector);
          setCapturedFrames([]);
          const initSrc = `data:image/jpeg;base64,${data.visuals.beforeBase64}`;
          setCapturedInitialSrc(initSrc);
          setCapturedBeforeSrc(initSrc);
          setCapturedAfterSrc(`data:image/jpeg;base64,${data.visuals.afterBase64}`);
          setBeforeMetric(`${data.spec.summary.animationsCaptured} anims`);
          setBeforeMetricTip(`Captured ${data.spec.summary.animationsCaptured} animations`);
          setAfterMetric(`${data.spec.summary.uniqueEasings} curves`);
          setAfterMetricTip(data.spec.summary.dominantFeel);
          setScoreLabel(`${data.spec.summary.compositorRatioPct}% GPU`);
          setScoreTip(data.spec.summary.dominantFeel);
          setTotalMs(data.spec.source.durationMs);
          setFocusZoom(false);

          const extractedLayers: MotionLayer[] = (data.spec.recipes ?? []).slice(0, 8).map((r, i) => ({
            id: `ext-${i}`,
            name: humanizeLayerName(r.selector),
            selector: r.selector,
            severity: 'clean',
            guidelineId: 'easing-physics',
            ruleId: 'TEMP-002',
            ruleVersion: '1.0.0',
            classification: 'design-judgment',
            provenance: 'Measured · WAAPI',
            shortDesc: `${r.durationMs}ms ${r.easing}`,
            plainWhy: `Extracted ${r.properties.join(', ')} transition (${r.durationMs}ms, ${r.easing}) from ${data.spec.source.url}.`,
            propBefore: 'reference',
            propAfter: r.properties[0] || 'transform',
            beforeBezier: [0, 0, 1, 1],
            afterBezier: data.spec.tokens.easings[0]?.cubicBezier ?? [0.16, 1, 0.3, 1],
            spring: data.spec.tokens.springs[0]
              ? {
                  stiffness: data.spec.tokens.springs[0].stiffness,
                  damping: data.spec.tokens.springs[0].damping,
                  mass: data.spec.tokens.springs[0].mass,
                }
              : { stiffness: 450, damping: 38, mass: 1 },
            beforeStart: r.delayMs,
            beforeDur: r.durationMs,
            afterStart: r.delayMs,
            afterDur: r.durationMs,
            tip: `${r.selector} · ${r.durationMs}ms ${r.easing}`,
            standard: `Extracted from ${data.spec.source.url}`,
          }));

          const nextLayers = extractedLayers.length
            ? extractedLayers
            : [
                {
                  id: 'static-0',
                  name: 'No Active Motion',
                  selector: 'document',
                  severity: 'clean' as const,
                  provenance: 'Observed · Static',
                  shortDesc: 'Pick another trigger or interaction',
                  plainWhy: 'No DOM/WAAPI animations fired during the capture window.',
                  propBefore: 'none',
                  propAfter: 'transform',
                  beforeBezier: [0, 0, 1, 1] as [number, number, number, number],
                  afterBezier: [0.16, 1, 0.3, 1] as [number, number, number, number],
                  spring: { stiffness: 420, damping: 38, mass: 1 },
                  beforeStart: 0,
                  beforeDur: 240,
                  afterStart: 0,
                  afterDur: 240,
                  tip: 'Pick another interactive trigger to extract motion',
                  standard: data.spec.source.url,
                },
              ];
          setLayers(nextLayers);
          setSelectedId(nextLayers[0].id);
          setAfterPreviewNonce((n) => n + 1);
        } else {
          const { audit, improvements } = await apiAuditSite({
            url: targetUrl,
            focusSelector: focusSel || undefined,
            maxInteractions: 3,
            includeScroll: true,
            checkReducedMotion: true,
          });

          setAuditScenes(audit.scenes);
          setRubric(audit.rubric);
          setMasterPrompts(audit.prompts);
          setDiscoveredTriggers(audit.discoveredTriggers ?? []);
          setUsedSelector(audit.scenes[0]?.selector ?? null);

          const impBySel = new Map(
            (improvements?.items ?? []).map((it) => [`${it.sceneLabel}::${it.selector}`, it])
          );

          const mappedLayers: MotionLayer[] = audit.layers.map((l) => {
            const matchedImp = impBySel.get(`${l.sceneLabel}::${l.selector}`);
            return {
              id: l.id,
              sceneId: l.sceneId,
              sceneLabel: l.sceneLabel,
              name: l.name,
              selector: l.selector,
              rect: l.rect,
              severity: l.severity,
              defectCode: l.defectCode,
              guidelineId: l.guidelineId,
              ruleId: l.ruleId,
              ruleVersion: l.ruleVersion,
              classification: l.classification,
              provenance: l.provenance || 'Measured · WAAPI',
              shortDesc: `${l.propBefore} → ${l.propAfter}`,
              plainWhy: l.plainWhy,
              status: matchedImp?.status ?? (l.severity === 'clean' ? 'verified' : 'open'),
              improvementId: matchedImp?.id,
              propBefore: l.propBefore,
              propAfter: l.propAfter,
              beforeBezier: l.beforeBezier,
              afterBezier: l.afterBezier,
              spring: l.spring,
              beforeStart: l.beforeStart,
              beforeDur: l.beforeDur,
              afterStart: l.afterStart,
              afterDur: l.afterDur,
              tip: `${l.sceneLabel} · ${l.selector} (${l.standard})`,
              standard: l.standard,
              fixHint: l.fixHint,
            };
          });

          const nextLayers = mappedLayers.length
            ? mappedLayers
            : [
                {
                  id: 'ok-0',
                  sceneId: audit.scenes[0]?.id,
                  sceneLabel: audit.scenes[0]?.label ?? 'Site',
                  name: 'All Clear',
                  selector: 'document',
                  severity: 'clean' as const,
                  guidelineId: 'compositor-only',
                  ruleId: 'PERF-001',
                  ruleVersion: '1.0.0',
                  classification: 'requirement' as const,
                  provenance: 'Verified · Live',
                  shortDesc: '0 motion defects found across audited scenes',
                  plainWhy: audit.summary.directorVerdict,
                  propBefore: 'none',
                  propAfter: '60fps',
                  beforeBezier: [0.16, 1, 0.3, 1] as [number, number, number, number],
                  afterBezier: [0.16, 1, 0.3, 1] as [number, number, number, number],
                  spring: { stiffness: 420, damping: 38, mass: 1 },
                  beforeStart: 0,
                  beforeDur: 240,
                  afterStart: 0,
                  afterDur: 240,
                  tip: `${audit.summary.score}/100 (${audit.summary.grade}) · 0 issues`,
                  standard: 'All motion checks passed',
                },
              ];

          setScoreLabel(`${audit.summary.score} / 100`);
          setScoreTip(
            `${audit.summary.directorVerdict} · ${audit.summary.scenesAudited} scene(s) · Perf ${audit.summary.performanceScore} · Taste ${audit.summary.tasteScore} · WCAG ${audit.summary.accessibilityScore}`
          );
          setLayers(nextLayers);
          setSelectedId(nextLayers[0].id);

          const firstScene = audit.scenes[0];
          if (firstScene) {
            activateAuditScene(firstScene);
            setFocusZoom(Boolean(nextLayers[0].rect));
            setAfterPreviewNonce((n) => n + 1);
            setTimeout(() => animatePlayhead(firstScene.durationMs, firstScene.frames), 80);
          }
        }
      } catch (err) {
        alert(err instanceof Error ? err.message : String(err));
      } finally {
        setLoadingKind(null);
      }
    },
    [urlInput, selectorInput, mode, activateAuditScene, animatePlayhead]
  );

  const handlePickScene = useCallback(
    (sceneId: string) => {
      const target = auditScenes.find((s) => s.id === sceneId);
      if (!target) return;
      activateAuditScene(target);
      const firstLayer = layers.find((l) => l.sceneId === sceneId);
      if (firstLayer) {
        setSelectedId(firstLayer.id);
        setFocusZoom(Boolean(firstLayer.rect));
      } else {
        setFocusZoom(false);
      }
      setAfterPreviewNonce((n) => n + 1);
      animatePlayhead(target.durationMs, target.frames);
    },
    [auditScenes, activateAuditScene, layers, animatePlayhead]
  );

  const handlePickTrigger = useCallback(
    (sel: string) => {
      setSelectorInput(sel);
      void runUrlAnalysis(sel);
    },
    [runUrlAnalysis]
  );

  const handleScrub = useCallback(
    (ms: number) => {
      cancelAnimationFrame(playRafRef.current);
      setCurrentMs(ms);
      updateCapturedFrameForMs(ms);
    },
    [updateCapturedFrameForMs]
  );

  const handleCopyAll = useCallback(async () => {
    const text =
      masterPrompts && copyFormat === 'prompt'
        ? masterPrompts.fullSite
        : masterPrompts && copyFormat === 'css'
          ? masterPrompts.cssTokens
          : masterPrompts && copyFormat === 'framer'
            ? masterPrompts.framerMotion
            : buildFixOutput(layers, copyFormat, inspectorTab);
    await navigator.clipboard.writeText(text);
  }, [masterPrompts, copyFormat, layers, inspectorTab]);

  return (
    <div className="studio">
      <TopBar
        mode={mode}
        onModeChange={handleModeChange}
        url={urlInput}
        onUrlChange={setUrlInput}
        selector={selectorInput}
        onSelectorChange={setSelectorInput}
        onRunUrl={() => void runUrlAnalysis()}
        onOpenGuidelines={() => {
          setActiveGuidelineId(selectedLayer.ruleId ?? selectedLayer.guidelineId ?? 'PERF-001');
          setGuidelinesOpen(true);
        }}
        onCopyAll={handleCopyAll}
      />

      <div className="middle">
        <LayersSidebar
          layers={layers}
          selectedId={selectedLayer.id}
          scoreLabel={scoreLabel}
          scoreTip={scoreTip}
          onOpenScoreModal={() => setPromptModalOpen(true)}
          onSelect={handleSelectLayer}
          onToggleFixed={mode === 'audit-url' ? (l) => void handleToggleFixed(l) : undefined}
          onVerifyCdp={() => void handleVerifyCdp()}
        />

        <CanvasWorkspace
          mode={mode}
          beforeMetric={beforeMetric}
          beforeMetricTip={beforeMetricTip}
          afterMetric={afterMetric}
          afterMetricTip={afterMetricTip}
          iframeBeforeRef={iframeBeforeRef}
          iframeAfterRef={iframeAfterRef}
          onIframeLoad={handleIframeLoad}
          capturedInitialSrc={capturedInitialSrc}
          capturedBeforeSrc={capturedBeforeSrc}
          capturedAfterSrc={capturedAfterSrc}
          capturedViewport={capturedViewport}
          selectedLayer={selectedLayer}
          inspectorTab={inspectorTab}
          currentMs={currentMs}
          totalMs={totalMs}
          speed={speed}
          isLooping={isLooping}
          selectedRect={selectedLayer.rect}
          showSelectionBox={showSelectionBox}
          onToggleSelectionBox={() => setShowSelectionBox((v) => !v)}
          focusZoom={focusZoom}
          onToggleFocusZoom={() => setFocusZoom((v) => !v)}
          reduceMotionPreview={reduceMotionPreview}
          onToggleReduceMotion={handleToggleReduceMotion}
          interruptTesting={interruptTesting}
          interruptEvidence={interruptEvidence}
          onTestInterrupt={() => void handleTestInterrupt()}
          afterPreviewNonce={afterPreviewNonce}
          afterPreviewEasing={activeEasingCss}
          afterPreviewDurationMs={selectedLayer.afterDur}
          onPlayOpen={() => playOpen()}
          onPlayExit={playExit}
          onReset={resetStage}
          onScrub={handleScrub}
          onSpeedChange={setSpeed}
          onToggleLoop={() => setIsLooping((v) => !v)}
          discoveredTriggers={discoveredTriggers}
          usedSelector={usedSelector}
          onPickTrigger={handlePickTrigger}
          auditScenes={auditScenes}
          activeSceneId={activeSceneId}
          onPickScene={handlePickScene}
          onOpenGuideline={(gid) => {
            setActiveGuidelineId(gid ?? 'PERF-001');
            setGuidelinesOpen(true);
          }}
        />

        <CurveInspector
          layer={selectedLayer}
          tab={inspectorTab}
          onTabChange={(nextTab) => {
            setInspectorTab(nextTab);
            pushLiveCurve(selectedLayer, nextTab);
          }}
          copyFormat={copyFormat}
          onCopyFormatChange={setCopyFormat}
          progress={currentMs / Math.max(1, totalMs)}
          onBezierChange={handleBezierChange}
          onSpringChange={handleSpringChange}
          onDurationChange={handleDurationChange}
          onCopyLayerFix={() =>
            navigator.clipboard.writeText(buildFixOutput([selectedLayer], copyFormat, inspectorTab))
          }
          onOpenModal={() => setPromptModalOpen(true)}
          onOpenGuideline={(gid) => {
            setActiveGuidelineId(gid ?? 'PERF-001');
            setGuidelinesOpen(true);
          }}
        />
      </div>

      <FixPromptModal
        open={promptModalOpen}
        onClose={() => setPromptModalOpen(false)}
        layers={layers}
        activeSceneLabel={activeScene?.label ?? null}
        masterPrompts={masterPrompts}
        rubric={rubric}
        copyFormat={copyFormat}
        onCopyFormatChange={setCopyFormat}
        inspectorTab={inspectorTab}
      />

      <GuidelinesModal
        open={guidelinesOpen}
        initialGuidelineId={activeGuidelineId}
        onClose={() => setGuidelinesOpen(false)}
      />

      <MotionLoader kind={loadingKind} />
      <TooltipLayer />
    </div>
  );
}
