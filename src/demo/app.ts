/**
 * Crisp, minimal-text Figma editorial showcase app (?mode=broken vs ?mode=fixed).
 * Zero emojis, zero secondary clutter — pure visual contrast so every motion defect
 * and fix is unmistakable at a glance.
 *
 * Supports postMessage commands from the Motion Studio parent:
 *   { type: 'aml-control', action: 'open' | 'close' | 'reset' | 'highlight' | 'set-curve', ... }
 */

export function renderDemoAppHtml(mode: 'broken' | 'fixed'): string {
  const isBroken = mode === 'broken';

  const thrashNodes = isBroken
    ? Array.from({ length: 64 }, (_, i) => `<div class="issue-row" data-idx="${i}"></div>`).join('')
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Residency — ${mode}</title>
<style>
  :root {
    --bg: #f5f5f7;
    --surface: #ffffff;
    --border: #e5e7eb;
    --text: #111827;
    --muted: #6b7280;
    --sky-card: #d7eeff;
    --figma-blue: #0d99ff;
    --accent: ${isBroken ? '#ef4444' : '#0d99ff'};
    --custom-ease: cubic-bezier(0.16, 1, 0.3, 1);
    --custom-dur: 240ms;
    --callout-ease: cubic-bezier(0.34, 1.35, 0.64, 1);
    --callout-dur: 260ms;
    --exit-ease: cubic-bezier(0.4, 0, 1, 1);
    --exit-dur: 180ms;
    --stagger-step: 40ms;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    height: 100%;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
    -webkit-font-smoothing: antialiased;
    overflow: hidden;
  }
  #aml-camera {
    width: 100vw;
    height: 100vh;
    position: relative;
    transform-origin: 0 0;
    transform: translate3d(0, 0, 0) scale(1);
    transition: transform 340ms cubic-bezier(0.16, 1, 0.3, 1);
    will-change: transform;
  }
  .workspace {
    display: flex;
    height: 100vh;
    width: 100vw;
    position: relative;
    background: var(--bg);
  }
  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .topbar {
    height: 54px;
    flex-shrink: 0;
    background: #ffffff;
    border-bottom: 1px solid var(--border);
    padding: 0 22px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 9px;
    font-weight: 650;
    font-size: 13.5px;
    letter-spacing: -0.02em;
  }
  .brand-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: ${isBroken ? '#ef4444' : '#10b981'};
  }
  .primary-btn {
    appearance: none;
    border: none;
    background: #111827;
    color: #ffffff;
    padding: 8px 15px;
    border-radius: 8px;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .primary-btn:hover { background: #1f2937; }

  .stage-wrap {
    flex: 1;
    padding: 20px 22px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  #issue-board {
    flex: 1;
    min-height: 0;
    background: #ffffff;
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 16px;
    display: grid;
    grid-template-columns: 1.04fr 1fr;
    gap: 16px;
    box-shadow: 0 4px 18px rgba(15, 23, 42, 0.04);
    overflow: hidden;
  }
  .photo-card {
    border-radius: 12px;
    background: linear-gradient(155deg, #1e293b 0%, #334155 44%, #0f172a 100%);
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    padding: 18px;
    color: #ffffff;
  }
  .photo-card svg.sculpture {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0.9;
  }
  .photo-bottom {
    position: relative;
    z-index: 2;
    background: rgba(15, 23, 42, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 10px;
    padding: 12px 14px;
  }
  .photo-bottom h2 { font-size: 16px; font-weight: 700; letter-spacing: -0.02em; }

  .art-card {
    border-radius: 12px;
    background: var(--sky-card);
    padding: 18px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    position: relative;
    overflow: hidden;
  }
  .art-head {
    display: flex;
    justify-content: flex-end;
  }
  .art-kicker {
    font-family: ui-monospace, "SF Mono", monospace;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #0f172a;
    text-align: right;
    line-height: 1.3;
  }
  .art-center {
    display: grid;
    place-items: center;
    flex: 1;
  }
  .art-frame {
    position: relative;
    padding: 16px;
    border: 2px solid #0d99ff;
    background: rgba(255, 255, 255, 0.24);
  }
  .art-handle {
    position: absolute;
    width: 8px;
    height: 8px;
    background: #ffffff;
    border: 2px solid #0d99ff;
  }
  .art-handle.tl { top: -5px; left: -5px; }
  .art-handle.tr { top: -5px; right: -5px; }
  .art-handle.bl { bottom: -5px; left: -5px; }
  .art-handle.br { bottom: -5px; right: -5px; }
  .art-foot {
    display: flex;
    justify-content: flex-end;
  }
  .art-title { font-size: 19px; font-weight: 800; letter-spacing: -0.03em; color: #0f172a; }

  .thrash-pool { position: absolute; width: 1px; height: 1px; overflow: hidden; opacity: 0; pointer-events: none; }
  .issue-row { height: 12px; padding-left: 16px; }

  /* =========================================================
     MODE-SPECIFIC MOTION IMPLEMENTATION (BROKEN vs. FIXED)
     ========================================================= */
  ${
    isBroken
      ? `
  #status-banner {
    height: 0; margin-bottom: 0; padding: 0 16px; overflow: hidden; opacity: 0;
    border-radius: 10px;
    background: #fef2f2;
    border: 0 solid #fca5a5;
    display: flex; align-items: center; justify-content: space-between;
    font-size: 12.5px; font-weight: 600; color: #b91c1c;
    transition: height 760ms linear, margin-bottom 760ms linear, opacity 760ms linear;
  }
  #status-banner.open { height: 56px; margin-bottom: 14px; border-width: 1.5px; opacity: 1; }

  #quick-callout {
    display: none;
    position: fixed; bottom: 18px; left: 22px; z-index: 45;
    padding: 8px 13px; border-radius: 9px;
    background: #ef4444; color: #ffffff;
    font-size: 11.5px; font-weight: 650; font-family: ui-monospace, "SF Mono", monospace;
    box-shadow: 0 8px 20px rgba(239, 68, 68, 0.28);
  }
  #quick-callout.open { display: flex; align-items: center; gap: 6px; }

  #inspector-drawer {
    width: 0px; flex-shrink: 0; overflow: hidden;
    background: #ffffff;
    border-left: 1px solid var(--border);
    padding: 20px 0px;
    box-shadow: 0 0 0 rgba(15, 23, 42, 0);
    transition: width 840ms linear, padding-left 840ms linear, padding-right 840ms linear, box-shadow 840ms linear;
  }
  #inspector-drawer.open {
    width: 344px; padding: 20px 20px;
    box-shadow: -20px 0 50px rgba(15, 23, 42, 0.16);
  }

  #drawer-metrics .meta-cell { opacity: 0; transform: translate3d(0, 18px, 0); }
  #inspector-drawer.open #drawer-metrics .meta-cell { opacity: 1; transform: translate3d(0, 0, 0); }
  #drawer-metrics .meta-cell:nth-child(1) { transition: transform 190ms ease 0ms, opacity 190ms ease 0ms; }
  #drawer-metrics .meta-cell:nth-child(2) { transition: transform 520ms linear 15ms, opacity 520ms linear 15ms; }
  #drawer-metrics .meta-cell:nth-child(3) { transition: transform 310ms ease-in 195ms, opacity 310ms ease-in 195ms; }
  #drawer-metrics .meta-cell:nth-child(4) { transition: transform 640ms ease-out 210ms, opacity 640ms ease-out 210ms; }
  `
      : `
  #status-banner {
    position: fixed; bottom: 18px; left: 22px; z-index: 40;
    padding: 9px 14px; border-radius: 10px;
    background: #111827; color: #f8fafc;
    box-shadow: 0 10px 26px rgba(15, 23, 42, 0.22);
    font-size: 12px; font-weight: 600;
    display: flex; align-items: center; gap: 8px;
    pointer-events: none; opacity: 0;
    transform: translate3d(0, 14px, 0);
    will-change: transform, opacity;
  }
  @media (prefers-reduced-motion: no-preference) {
    #status-banner {
      transition: transform 220ms var(--custom-ease), opacity 220ms var(--custom-ease);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    #status-banner { transform: none; transition: opacity 80ms ease-out; }
  }
  #status-banner.open { opacity: 1; transform: translate3d(0, 0, 0); pointer-events: auto; }

  #quick-callout {
    position: fixed; bottom: 62px; left: 22px; z-index: 42;
    padding: 8px 13px; border-radius: 9px;
    background: #0d99ff; color: #ffffff;
    font-size: 11.5px; font-weight: 650; font-family: ui-monospace, "SF Mono", monospace;
    box-shadow: 0 8px 20px rgba(13, 153, 255, 0.28);
    display: flex; align-items: center; gap: 6px;
    pointer-events: none; opacity: 0;
    transform: translate3d(0, 12px, 0) scale(0.92);
    will-change: transform, opacity;
  }
  @media (prefers-reduced-motion: no-preference) {
    #quick-callout {
      transition: transform var(--callout-dur) var(--callout-ease), opacity 200ms var(--custom-ease);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    #quick-callout { transform: none; transition: opacity 80ms ease-out; }
  }
  #quick-callout.open { opacity: 1; transform: translate3d(0, 0, 0) scale(1); pointer-events: auto; }

  #inspector-drawer {
    position: fixed; top: 0; right: 0; bottom: 0; width: 344px; z-index: 50;
    background: #ffffff; border-left: 1px solid var(--border);
    padding: 20px; opacity: 0;
    transform: translate3d(100%, 0, 0);
    will-change: transform, opacity; pointer-events: none;
  }
  #inspector-drawer::after {
    content: ""; position: absolute; inset: 0; pointer-events: none;
    box-shadow: -20px 0 50px rgba(15, 23, 42, 0.14); opacity: 0; z-index: -1;
  }
  @media (prefers-reduced-motion: no-preference) {
    #inspector-drawer {
      transition: transform var(--exit-dur) var(--exit-ease), opacity var(--exit-dur) var(--exit-ease);
    }
    #inspector-drawer.open {
      transition: transform var(--custom-dur) var(--custom-ease), opacity var(--custom-dur) var(--custom-ease);
    }
    #inspector-drawer::after { transition: opacity var(--exit-dur) var(--exit-ease); }
    #inspector-drawer.open::after { transition: opacity var(--custom-dur) var(--custom-ease); }
  }
  @media (prefers-reduced-motion: reduce) {
    #inspector-drawer { transform: none; transition: opacity 80ms ease-out; }
    #inspector-drawer::after { transition: opacity 80ms ease-out; }
  }
  #inspector-drawer.open { opacity: 1; transform: translate3d(0, 0, 0); pointer-events: auto; }
  #inspector-drawer.open::after { opacity: 1; }

  #drawer-metrics .meta-cell {
    opacity: 0;
    transform: translate3d(0, 12px, 0);
    will-change: transform, opacity;
  }
  @media (prefers-reduced-motion: no-preference) {
    #drawer-metrics .meta-cell {
      transition: transform var(--custom-dur) var(--custom-ease), opacity var(--custom-dur) var(--custom-ease);
    }
    #inspector-drawer.open #drawer-metrics .meta-cell:nth-child(1) { transition-delay: 0ms; }
    #inspector-drawer.open #drawer-metrics .meta-cell:nth-child(2) { transition-delay: calc(var(--stagger-step) * 1); }
    #inspector-drawer.open #drawer-metrics .meta-cell:nth-child(3) { transition-delay: calc(var(--stagger-step) * 2); }
    #inspector-drawer.open #drawer-metrics .meta-cell:nth-child(4) { transition-delay: calc(var(--stagger-step) * 3); }
  }
  @media (prefers-reduced-motion: reduce) {
    #drawer-metrics .meta-cell { transform: none; transition: opacity 80ms ease-out; }
  }
  #inspector-drawer.open #drawer-metrics .meta-cell {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
  `
  }

  .drawer-inner { width: 302px; display: flex; flex-direction: column; gap: 14px; }
  .drawer-top { display: flex; justify-content: space-between; align-items: center; padding-bottom: 12px; border-bottom: 1px solid var(--border); }
  .drawer-title { font-size: 14px; font-weight: 700; letter-spacing: -0.02em; }
  .close-btn {
    width: 28px; height: 28px; background: #f3f4f6; border: 1px solid var(--border);
    color: #111827; border-radius: 7px; cursor: pointer; display: grid; place-items: center;
  }
  .drawer-swatch {
    height: 112px; border-radius: 12px;
    background: ${isBroken ? '#fef2f2' : '#eff6ff'};
    border: 1px solid ${isBroken ? '#fecaca' : '#bfdbfe'};
    display: grid; place-items: center;
  }
  .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .meta-cell {
    background: #f9fafb; border: 1px solid var(--border);
    border-radius: 10px; padding: 12px;
    font-family: ui-monospace, "SF Mono", monospace; font-size: 12px; font-weight: 600; color: #111827;
  }
  .meta-dot {
    width: 7px; height: 7px; border-radius: 999px; display: inline-block; margin-right: 6px;
    background: var(--tile-color, #0d99ff);
  }

  /* Simulated reduced-motion preview toggle driven by Studio UI */
  html.aml-sim-reduce #inspector-drawer,
  html.aml-sim-reduce #inspector-drawer::after,
  html.aml-sim-reduce #status-banner,
  html.aml-sim-reduce #quick-callout,
  html.aml-sim-reduce #drawer-metrics .meta-cell {
    ${isBroken ? '/* Broken mode ignores prefers-reduced-motion (A11Y-001 defect!) */' : 'transform: none !important; transition: opacity 90ms ease-out !important; transition-delay: 0ms !important;'}
  }

  #aml-interrupt-banner {
    position: fixed;
    top: 64px;
    left: 20px;
    z-index: 9998;
    padding: 8px 14px;
    border-radius: 8px;
    font-size: 12.5px;
    font-weight: 650;
    color: #ffffff;
    background: ${isBroken ? '#c92a2a' : '#0a7b50'};
    box-shadow: 0 6px 18px rgba(20, 20, 22, 0.14);
    opacity: 0;
    transform: translate3d(0, -6px, 0);
    transition: opacity 150ms ease, transform 150ms cubic-bezier(0.16, 1, 0.3, 1);
    pointer-events: none;
  }
  #aml-interrupt-banner.show {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }

  #aml-figma-box {
    position: fixed;
    pointer-events: none;
    z-index: 9999;
    border: 2px solid #0d99ff;
    background: rgba(13, 153, 255, 0.07);
    display: none;
  }
  #aml-figma-box .h {
    position: absolute; width: 8px; height: 8px; background: #ffffff; border: 2px solid #0d99ff;
  }
  #aml-figma-box .h1 { top: -5px; left: -5px; }
  #aml-figma-box .h2 { top: -5px; right: -5px; }
  #aml-figma-box .h3 { bottom: -5px; left: -5px; }
  #aml-figma-box .h4 { bottom: -5px; right: -5px; }
  #aml-figma-tag {
    position: absolute; top: -22px; left: -2px;
    background: #0d99ff; color: #ffffff;
    font-family: ui-monospace, "SF Mono", monospace; font-size: 10px; font-weight: 600;
    padding: 2px 6px; border-radius: 4px; white-space: nowrap;
  }
</style>
</head>
<body>
  <div id="aml-camera">
  <div class="workspace">
    <section class="main">
      <header class="topbar">
        <div class="brand">
          <span class="brand-dot"></span>
          <span>Residency</span>
        </div>
        <button id="open-drawer-btn" class="primary-btn" type="button">Inspect</button>
      </header>

      <div class="stage-wrap">
        <div id="status-banner" role="status">
          <span>${isBroken ? 'Layout reflow banner' : 'Overlay synced'}</span>
          <span style="font-family:monospace;font-size:11px;">${isBroken ? 'CLS' : '60fps'}</span>
        </div>

        <div id="issue-board">
          <div class="photo-card">
            <svg class="sculpture" viewBox="0 0 420 420" preserveAspectRatio="xMidYMid slice">
              <defs>
                <radialGradient id="g1" cx="50%" cy="45%" r="55%">
                  <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.45"/>
                  <stop offset="100%" stop-color="#0f172a" stop-opacity="0"/>
                </radialGradient>
              </defs>
              <rect width="420" height="420" fill="url(#g1)"/>
              <g fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="18">
                <ellipse cx="210" cy="195" rx="145" ry="92" transform="rotate(-18 210 195)"/>
                <ellipse cx="210" cy="195" rx="110" ry="66" transform="rotate(14 210 195)" stroke="rgba(186,230,253,0.42)"/>
                <ellipse cx="210" cy="195" rx="74" ry="44" transform="rotate(-8 210 195)" stroke="rgba(255,255,255,0.65)" stroke-width="10"/>
              </g>
            </svg>
            <div class="photo-bottom">
              <h2>Pneumatic Pavilion</h2>
            </div>
          </div>

          <div class="art-card">
            <div class="art-head">
              <div class="art-kicker">ARTIST<br/>RESIDENCY</div>
            </div>
            <div class="art-center">
              <div class="art-frame">
                <span class="art-handle tl"></span><span class="art-handle tr"></span>
                <span class="art-handle bl"></span><span class="art-handle br"></span>
                <svg width="142" height="142" viewBox="0 0 160 160">
                  <g fill="none" stroke="#eaff2a" stroke-width="10" stroke-linecap="round" stroke-linejoin="round">
                    <line x1="80" y1="24" x2="80" y2="136"/>
                    <line x1="24" y1="80" x2="136" y2="80"/>
                    <line x1="40" y1="40" x2="120" y2="120"/>
                    <line x1="120" y1="40" x2="40" y2="120"/>
                    <circle cx="80" cy="24" r="10" fill="#d7eeff"/>
                    <circle cx="80" cy="136" r="10" fill="#d7eeff"/>
                    <circle cx="24" cy="80" r="10" fill="#d7eeff"/>
                    <circle cx="136" cy="80" r="10" fill="#d7eeff"/>
                    <circle cx="40" cy="40" r="9" fill="#d7eeff"/>
                    <circle cx="120" cy="120" r="9" fill="#d7eeff"/>
                    <circle cx="120" cy="40" r="9" fill="#d7eeff"/>
                    <circle cx="40" cy="120" r="9" fill="#d7eeff"/>
                  </g>
                </svg>
              </div>
            </div>
            <div class="art-foot">
              <span class="art-title">Installationist</span>
            </div>
          </div>
        </div>

        <div class="thrash-pool">${thrashNodes}</div>
      </div>
    </section>

    <div id="quick-callout" role="tooltip">
      <span>${isBroken ? '0ms pop' : '260ms spring'}</span>
    </div>

    <aside id="inspector-drawer" aria-label="Artwork Inspector">
      <div class="drawer-inner">
        <div class="drawer-top">
          <span class="drawer-title">Properties</span>
          <button id="close-drawer-btn" class="close-btn" type="button" aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div class="drawer-swatch">
          <svg width="180" height="68" viewBox="0 0 180 68">
            <line x1="12" y1="56" x2="168" y2="12" stroke="rgba(15,23,42,0.14)" stroke-dasharray="4,4"/>
            <path d="${isBroken ? 'M 12 56 L 168 12' : 'M 12 56 C 40 12, 68 12, 168 12'}" fill="none" stroke="${isBroken ? '#ef4444' : '#0d99ff'}" stroke-width="2.5" stroke-linecap="round"/>
          </svg>
        </div>
        <div id="drawer-metrics" class="meta-grid">
          <div class="meta-cell" style="--tile-color:#0d99ff"><span class="meta-dot"></span>${isBroken ? 'width' : 'transform'}</div>
          <div class="meta-cell" style="--tile-color:#8b5cf6"><span class="meta-dot"></span>${isBroken ? 'linear' : 'ease-out'}</div>
          <div class="meta-cell" style="--tile-color:#10b981"><span class="meta-dot"></span>${isBroken ? 'mixed' : '40ms step'}</div>
          <div class="meta-cell" style="--tile-color:#f59e0b"><span class="meta-dot"></span>${isBroken ? '0ms exit' : '180ms exit'}</div>
        </div>
      </div>
    </aside>
  </div>
  </div>

  <div id="aml-interrupt-banner">${isBroken ? 'Click ignored mid-flight (INT-003)' : 'Reversed smoothly from mid-flight'}</div>

  <div id="aml-figma-box">
    <span class="h h1"></span><span class="h h2"></span><span class="h h3"></span><span class="h h4"></span>
    <div id="aml-figma-tag">Selected</div>
  </div>

<script>
(() => {
  const mode = ${JSON.stringify(mode)};
  const openBtn = document.getElementById('open-drawer-btn');
  const closeBtn = document.getElementById('close-drawer-btn');
  const drawer = document.getElementById('inspector-drawer');
  const banner = document.getElementById('status-banner');
  const callout = document.getElementById('quick-callout');
  const rows = Array.from(document.querySelectorAll('.issue-row'));
  const camera = document.getElementById('aml-camera');
  const figmaBox = document.getElementById('aml-figma-box');
  const figmaTag = document.getElementById('aml-figma-tag');
  const interruptBanner = document.getElementById('aml-interrupt-banner');

  let thrashRaf = 0;
  let bannerTimer = 0;
  let interruptTimer = 0;
  let isAnimatingLock = false;
  let lockTimer = 0;
  let highlightSelector = '';
  let focusedSelector = '';

  function applyCameraFocus(selector) {
    focusedSelector = selector || '';
    if (!focusedSelector) {
      camera.style.transform = 'translate3d(0, 0, 0) scale(1)';
      return;
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let cx = vw * 0.5;
    let cy = vh * 0.5;
    let zoom = 1;

    if (focusedSelector === '#inspector-drawer') {
      zoom = 1.24;
      cx = vw * 0.72;
      cy = vh * 0.5;
    } else if (focusedSelector === '#status-banner') {
      if (mode === 'broken') {
        zoom = 1.38;
        cx = vw * 0.28;
        cy = vh * 0.16;
      } else {
        zoom = 1.72;
        cx = 160;
        cy = vh - 60;
      }
    } else if (focusedSelector === '#quick-callout') {
      zoom = 1.95;
      cx = 150;
      cy = vh - 95;
    } else if (focusedSelector === '#drawer-metrics') {
      zoom = 1.82;
      cx = vw - 175;
      cy = 345;
    } else {
      const el = document.querySelector(focusedSelector);
      if (el) {
        // Measure unscaled layout position by temporarily reading relative to camera
        const r = el.getBoundingClientRect();
        if (r.width > 4 && r.height > 4) {
          zoom = Math.max(1.2, Math.min(2.0, Math.min((vw * 0.7) / r.width, (vh * 0.7) / r.height)));
          cx = r.left + r.width / 2;
          cy = r.top + r.height / 2;
        }
      }
    }

    // Clamp translation so camera stays neatly within viewport bounds
    let tx = vw / 2 - cx * zoom;
    let ty = vh / 2 - cy * zoom;
    const minTx = vw - vw * zoom;
    const minTy = vh - vh * zoom;
    tx = Math.min(0, Math.max(minTx, tx));
    ty = Math.min(0, Math.max(minTy, ty));
    camera.style.transform = 'translate3d(' + Math.round(tx) + 'px, ' + Math.round(ty) + 'px, 0) scale(' + zoom.toFixed(3) + ')';
  }

  function updateHighlightBox() {
    if (!highlightSelector) {
      figmaBox.style.display = 'none';
      return;
    }
    const el = document.querySelector(highlightSelector);
    if (!el) {
      figmaBox.style.display = 'none';
      return;
    }
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) {
      figmaBox.style.display = 'none';
      return;
    }
    figmaBox.style.display = 'block';
    figmaBox.style.left = (r.left - 2) + 'px';
    figmaBox.style.top = (r.top - 2) + 'px';
    figmaBox.style.width = (r.width + 4) + 'px';
    figmaBox.style.height = (r.height + 4) + 'px';
    figmaTag.textContent = highlightSelector;
    figmaTag.style.top = r.top < 28 ? (r.height + 8) + 'px' : '-22px';
  }

  function trackHighlightLoop() {
    if (highlightSelector) {
      updateHighlightBox();
      requestAnimationFrame(trackHighlightLoop);
    }
  }

  function runBrokenLayoutThrash(startTs) {
    const elapsed = performance.now() - startTs;
    if (elapsed > 860) return;
    let totalH = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        totalH += row.offsetHeight;
        row.style.paddingLeft = (16 + ((i + pass) % 2 === 0 ? 0.5 : 0)) + 'px';
      }
    }
    const busyStart = performance.now();
    while (performance.now() - busyStart < 20) {
      totalH += drawer.offsetWidth;
    }
    drawer.dataset.layoutSum = String(totalH);
    thrashRaf = requestAnimationFrame(() => runBrokenLayoutThrash(startTs));
  }

  function openDrawer() {
    clearTimeout(bannerTimer);
    clearTimeout(interruptTimer);
    interruptBanner.classList.remove('show');
    drawer.style.display = '';
    drawer.classList.add('open');
    callout.classList.add('open');
    if (mode === 'broken') {
      isAnimatingLock = true;
      clearTimeout(lockTimer);
      lockTimer = setTimeout(() => { isAnimatingLock = false; }, 840);
      bannerTimer = setTimeout(() => banner.classList.add('open'), 180);
      cancelAnimationFrame(thrashRaf);
      thrashRaf = requestAnimationFrame(() => runBrokenLayoutThrash(performance.now()));
    } else {
      banner.classList.add('open');
    }
  }

  function closeDrawer() {
    if (mode === 'broken' && isAnimatingLock) {
      interruptBanner.classList.add('show');
      return;
    }
    clearTimeout(bannerTimer);
    cancelAnimationFrame(thrashRaf);
    if (mode === 'broken') {
      drawer.style.display = 'none';
      drawer.classList.remove('open');
      banner.classList.remove('open');
      callout.classList.remove('open');
    } else {
      drawer.classList.remove('open');
      banner.classList.remove('open');
      callout.classList.remove('open');
    }
  }

  function runInterruptDemo() {
    resetInstant();
    setTimeout(() => {
      openDrawer();
      interruptTimer = setTimeout(() => {
        if (mode === 'broken') {
          interruptBanner.classList.add('show');
        } else {
          interruptBanner.classList.add('show');
          drawer.classList.remove('open');
          banner.classList.remove('open');
          callout.classList.remove('open');
        }
      }, 145);
    }, 50);
  }

  function resetInstant() {
    clearTimeout(bannerTimer);
    clearTimeout(interruptTimer);
    clearTimeout(lockTimer);
    isAnimatingLock = false;
    interruptBanner.classList.remove('show');
    cancelAnimationFrame(thrashRaf);
    drawer.style.transition = 'none';
    banner.style.transition = 'none';
    callout.style.transition = 'none';
    drawer.style.display = '';
    drawer.classList.remove('open');
    banner.classList.remove('open');
    callout.classList.remove('open');
    void drawer.offsetWidth;
    drawer.style.transition = '';
    banner.style.transition = '';
    callout.style.transition = '';
  }

  openBtn.addEventListener('click', openDrawer);
  closeBtn.addEventListener('click', closeDrawer);

  window.addEventListener('message', (ev) => {
    const msg = ev.data;
    if (!msg || msg.type !== 'aml-control') return;
    if (msg.action === 'open') openDrawer();
    else if (msg.action === 'close') closeDrawer();
    else if (msg.action === 'interrupt') runInterruptDemo();
    else if (msg.action === 'reduce-motion') {
      document.documentElement.classList.toggle('aml-sim-reduce', Boolean(msg.enabled));
    }
    else if (msg.action === 'reset') resetInstant();
    else if (msg.action === 'highlight') {
      const wasEmpty = !highlightSelector;
      highlightSelector = msg.selector || '';
      updateHighlightBox();
      if (wasEmpty && highlightSelector) requestAnimationFrame(trackHighlightLoop);
    } else if (msg.action === 'focus') {
      applyCameraFocus(msg.enabled ? msg.selector : '');
    } else if (msg.action === 'set-curve' && mode === 'fixed') {
      const root = document.documentElement;
      if (msg.target === 'callout') {
        if (msg.easing) root.style.setProperty('--callout-ease', msg.easing);
        if (msg.durationMs) root.style.setProperty('--callout-dur', msg.durationMs + 'ms');
      } else if (msg.target === 'exit') {
        if (msg.easing) root.style.setProperty('--exit-ease', msg.easing);
        if (msg.durationMs) root.style.setProperty('--exit-dur', msg.durationMs + 'ms');
      } else {
        if (msg.easing) root.style.setProperty('--custom-ease', msg.easing);
        if (msg.durationMs) root.style.setProperty('--custom-dur', msg.durationMs + 'ms');
      }
    }
  });
})();
</script>
</body>
</html>`;
}
