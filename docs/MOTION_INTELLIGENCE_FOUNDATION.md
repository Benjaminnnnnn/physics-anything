# Physics Anything — Motion Intelligence Foundation

> **Status Key:** Every section in this document explicitly distinguishes **Completed Implementation** (built & executed in this repo), **Validated Design** (schema/contract verified against fixtures), **Proposed / Heuristic** (calibrated proposals needing broader corpus validation), and **Known Limitations**.

---

## 1. Evidence-Based Assessment of the Existing Architecture (Phase 1)

### What Works Today and Should Be Retained

| Component | Location | Why Retain |
| --- | --- | --- |
| **Zero-overhead 3-pass capture** | `src/core/cdp.ts`, `src/core/inspector.ts` | Separates zero-screencast rAF/CDP timing (Pass 1) from visual screencast capture (Pass 2) and `prefers-reduced-motion` (Pass 3), preventing Viz readback observer effect on frame deltas. |
| **Browser telemetry bootstrap** | `src/core/telemetry.ts` | Captures `document.getAnimations({ subtree: true })`, `transitionrun`/`animationstart` (`event.animation`), `MutationObserver` JS style updates, `layout-shift`, `longtask`, visibility transitions, and transform/opacity trajectories. |
| **Full-site discovery & studio** | `src/core/site-auditor.ts`, `src/web/server.ts`, `web/` | Delivers zero-selector full-site auditing, Playwright/CDP/HTML/contact-sheet/video artifacts, and side-by-side React Studio UI. |
| **MCP stdio server & tracker** | `src/mcp/server.ts`, `src/core/tracker.ts` | Working `@modelcontextprotocol/sdk` server and `.physics-anything/improvements.json` persistence. |

### Architectural Gaps, Duplication & Unreliable Heuristics Found in Code

1. **Fragmented Data Contracts (Resolved in v1.0 Foundation):** Previously, `InspectionResult` (`src/core/types.ts`), `MotionTokenSpec`, `SiteAuditResult`, and `web/src/types/studio.ts` (`MotionLayer`) were disconnected shapes with no shared portable `MotionSpec`. `InspectionResult` dropped trajectories, `transform-origin`, scroll timelines, and opaque-surface limitations.
2. **Hardcoded, Flat, Unversioned Guidelines (Resolved in v1.0 Foundation):** `src/core/guidelines.ts` stored 8 prose objects with no rule IDs, no semver, no evidence hierarchy (WCAG 2.2 accessibility mixed with subjective curves), and `src/core/detectors.ts` classified `MISSING_REDUCED_MOTION` under `category: 'taste'`.
3. **Unimplemented Interruptibility Detection (Resolved in v1.0 Foundation):** `interruptibility` existed as prose in `src/core/guidelines.ts`, yet zero runtime probing or defect detection existed in `telemetry.ts`, `inspector.ts`, or `detectors.ts`.
4. **Hidden Uncertainty in Spring Extraction (Partially Resolved):** `src/core/extractor.ts` (`extractSpringTokens`) fits damped-oscillator parameters even to non-overshooting CSS curves (falling back to `zeta = 0.92`) without reporting fit RMSE or distinguishing measured vs. inferred fields. `MotionSpec` now explicitly tags `source: 'inferred-curve-fit'` and `confidence`, while full nonlinear least-squares curve fitting remains on the roadmap.
5. **Duplicated Instrumentation Helpers (Roadmap Cleanup):** `discoverInteractiveTriggers` in `src/web/server.ts` duplicates `discoverSiteContext` in `src/core/site-auditor.ts`; `executeActions` in `src/core/inspector.ts` duplicates `runExtractActions` in `src/core/extractor.ts`.
6. **Penalty-Subtraction Scoring vs. Applicability-Aware Scoring (Core Primitive Implemented):** `detectors.ts` subtracts fixed penalties (`100 - perfPenalty`), while `site-auditor.ts` applies a second incompatible formula. A static page with zero animations scores `100/100` even though motion rules never applied. `computeApplicabilityAwareScore` (`src/core/guidance-schema.ts`) now implements applicability-aware scoring; full UI/CLI migration is Phase B of the roadmap.
7. **Simulated vs. Verified Comparison Ambiguity (Fixed in `CanvasWorkspace.tsx`):** In `audit-url` mode, the Studio's "After" panel renders a clip-path CSS simulation over screenshots rather than a verified implementation, yet previously displayed the same `"After"` header as `live-demo`. It now explicitly labels `After (Simulated Preview)` vs. `After (Verified)`.
8. **MCP Security & Untrusted Content Gaps (Resolved in v1.0 Foundation):** `src/mcp/server.ts` previously accepted arbitrary URLs (SSRF/metadata/`file://` risk) and `type: 'evaluate'` JS execution, and returned raw webpage text without untrusted-data delimiters. `src/core/security.ts` now enforces URL policy, blocks `evaluate` in MCP, and wraps telemetry with trust boundaries.

---

## 2. Synthesis of Authoritative Reference Implementations (Phase 2)

| Reference | Principles Adopted | Intentionally Avoided (Scope Guard) |
| --- | --- | --- |
| **GoogleChrome / `modern-web-guidance` & `modern-web-guidance-src`** | Two-step compact retrieval (`search` → `retrieve`) to prevent context bloat; Web Platform **Baseline** compatibility + fallback policies; `expectations` → Playwright **calibrated graders** tested against both broken and golden patches; controlled A/B agent evaluation; explicit agent traceability disclosure. | Build-time macro preprocessor complexity and full general-HTML/CSS/JS catalog outside motion; we keep pure Zod-validated JSON rules focused exclusively on web motion. |
| **Vercel / `is-agentic.com` (`methodology`)** | **Applicability-aware scoring** (exclude N/A rules from denominator; Essential vs. Recommended point pools; non-penalizing advisory signals); concrete itemized evidence prioritized over opaque summary numbers; actionable remediation prompts; machine-readable JSON + MCP access. | Public SaaS crawling infrastructure, hosted report accounts, and site-type marketing dashboards (kept local-first and open-source). |

---

## 3. Evidence Hierarchy & Versioned Guidance Standard (Phases 3–4)

Implemented in [`src/core/guidance-schema.ts`](../src/core/guidance-schema.ts) and [`guidance/rules/`](../guidance/rules/).

### Five-Tier Evidence Hierarchy

1. **`normative-standard`**: W3C WCAG 2.2 (SC 2.2.2, 2.3.1, 2.3.3, 2.4.3, 2.4.7), CSS Transitions/Animations/WAAPI/Scroll-Driven/View Transitions specs, WICG Layout Instability API, W3C Long Tasks API, WebDX Baseline.
2. **`browser-constraint`**: Rendering pipeline (Style → Layout → Paint → Composite), forced synchronous layout mechanics, CDP `Performance.getMetrics`.
3. **`empirical-research`**: Perception & interaction latency research (Card, Robertson & Mackinlay 1991; Miller 1968; NNG response time limits).
4. **`design-system`**: Apple HIG (Motion / Fluid Interfaces), Material Design 3 (Motion & Expressive Springs), IBM Carbon (Productive vs. Expressive scales).
5. **`proposed-heuristic`**: Calibrated numeric rules without a universal standard (e.g., `>550ms` productive control ceiling, `>14` CDP layout passes, `30–50ms` stagger rhythm) — **always tagged with `calibrationNote`**.

### Initial 13 Validated Machine-Readable Guidelines (`guidance/rules/*.json`)

| Rule ID | Version | Category | Classification | Eval Mode | Primary Evidence |
| --- | --- | --- | --- | --- | --- |
| `PERF-001` | `1.0.0` | `performance-reliability` | `requirement` | `deterministic` | web.dev / MDN / Lighthouse compositor pipeline |
| `PERF-002` | `1.0.0` | `performance-reliability` | `requirement` | `deterministic` | WICG Layout Instability API / Core Web Vitals CLS |
| `PERF-003` | `1.0.0` | `performance-reliability` | `requirement` | `deterministic` | W3C Long Tasks / web.dev Layout Thrashing / INP |
| `A11Y-001` | `1.0.0` | `accessibility` | `requirement` | `deterministic` | W3C WCAG 2.2 SC 2.3.3, C39, SCR40; Apple HIG |
| `A11Y-002` | `1.0.0` | `accessibility` | `requirement` | `semi-deterministic` | W3C WCAG 2.2 SC 2.2.2 (Pause, Stop, Hide) |
| `A11Y-003` | `1.0.0` | `accessibility` | `requirement` | `semi-deterministic` | W3C WCAG 2.2 SC 2.3.1 (Three Flashes <= 3 Hz) |
| `INT-003` | `1.0.0` | `interaction-quality` | `recommendation` | `deterministic` | W3C CSS Transitions L1 reversing; WAAPI; Apple HIG |
| `INT-004` | `1.0.0` | `interaction-quality` | `requirement` | `deterministic` | W3C WCAG 2.2 SC 2.4.3 / 2.4.7; WHATWG `inert` |
| `TEMP-001` | `1.0.0` | `temporal-behavior` | `recommendation` | `semi-deterministic` | IBM Carbon, Material 3, NNG response limits (+ heuristic note) |
| `TEMP-002` | `1.0.0` | `temporal-behavior` | `design-judgment` | `semi-deterministic` | Material 3, IBM Carbon, Apple HIG (excludes scroll-driven) |
| `TEMP-003` | `1.0.0` | `temporal-behavior` | `recommendation` | `deterministic` | Material 3 shorter exits; W3C CSS Transitions L2 `allow-discrete` |
| `CHOR-001` | `1.0.0` | `spatial-behavior` | `design-judgment` | `semi-deterministic` | Material 3 & IBM Carbon choreography (+ heuristic note) |
| `IMPL-001` | `1.0.0` | `implementation-guidance` | `recommendation` | `semi-deterministic` | MDN View Transitions / Scroll-Driven / WebDX Baseline |

---

## 4. Canonical `MotionSpec` Schema v1.0.0 (Phase 5)

Implemented and Zod-validated in [`src/core/motion-spec.ts`](../src/core/motion-spec.ts).

- **Shared Contract:** Used across inspection (`buildMotionSpecFromInspection`), extraction (`buildMotionSpecFromExtraction`), MCP (`inspect_motion_spec`), and quantitative fidelity evaluation (`evaluateTrackReconstructionFidelity`).
- **Measured vs. Inferred Honesty:** Every track enumerates `extraction.measuredFields`, `extraction.inferredFields`, `extraction.unknownFields`, `extraction.method`, and `extraction.confidence` (`0..1`).
- **No Fabricated Data:** `extractionSummary` explicitly surfaces `opaqueSurfaces[]` (`canvas-2d`, `webgl`, `webgpu`, `svg-smil`, `video`), `unknownParameters[]`, and human-readable `limitations[]`.
- **Verification State:** Top-level `verificationState` strictly separates `'observed-live'`, `'simulated-preview'`, and `'verified-implementation'`.
- **Provenance & Clean-Room Licensing:** Every spec includes `provenance.authorizedReference` and `provenance.licensingNote` requiring independent implementation with the target project's own components and assets.

---

## 5. Motion Capture & Extraction Capability Matrix (Phase 6)

| Animation System | Capture Signals | Directly Measured | Inferred / Estimated | Current Fidelity & Limitations |
| --- | --- | --- | --- | --- |
| **1. Browser-Native (CSS Transitions, CSS Animations, WAAPI)** | `document.getAnimations()`, `transitionrun`/`animationstart`, `getComputedTiming()`, `getKeyframes()`, `getComputedStyle().transformOrigin` | Properties, duration, delay, iterations, cubic-bezier / `linear()` easing, keyframes, start/end offsets, `transform-origin`, `timelineType` | Semantic `intent` | **High confidence (`0.90–0.98`)**. Validated at `0ms` duration error, `0.000` bezier error, `0.0002` trajectory RMSE in `evals/run-eval.mjs`. |
| **2. JS-Driven & Spring Physics (Framer Motion, GSAP, React Spring, custom rAF)** | `MutationObserver` inline styles + per-frame `rAF` `getComputedStyle().transform` matrix decomposition (`tx, ty, scaleX, scaleY, opacity`) | Observed start/end duration, active properties, raw trajectory samples, peak overshoot % | `stiffness`, `damping`, `mass`, `dampingRatio` via analytical overshoot/settling fit | **Medium confidence (`0.55–0.78`)**. On analytical ground-truth spring (`k=320, d=22, m=1`, overshoot `8.67%`), measured `8.77%` overshoot over 53 samples and estimated `k=424, d=25`. Nonlinear least-squares optimizer planned to cut stiffness error < 5%. |
| **3. Scroll-Driven & Multi-Element Choreography** | `anim.timeline` constructor (`ScrollTimeline`/`ViewTimeline`), parent-grouped sibling timing & delay analysis, scripted scroll actions | Timeline type, sibling delays, uniformity %, total cascade span | Scroll range mapping & coupled choreography graph | **Medium confidence**. `ScrollTimeline`/`ViewTimeline` now excluded from linear-easing false positives; full `animation-range` extraction from CSSOM planned. |
| **4. Opaque Surfaces (Canvas 2D, WebGL, WebGPU, SVG SMIL, Video, Cross-Origin Iframes)** | DOM surface detector (`telemetry.ts` `opaqueSurfaces`), CDP screencast visual frames, rAF frame pacing | Bounding box, surface kind, host page FPS/jank | None fabricated | **Low confidence (`<= 0.20`)**. Explicitly flagged in `extractionSummary.opaqueSurfaces` and `limitations`; never fabricates CSS keyframes. |

---

## 6. Agent Skill, Retrieval Architecture & MCP Contract (Phases 7–8)

### Compact Two-Step Retrieval (`src/core/guidance-registry.ts`, `SKILL.md`)

- **Step 1 — Compact Search:** `search_motion_guidelines` (MCP) / `physics-anything guidelines --search "<query>"` (CLI) returns lightweight `{id, version, title, category, classification, evaluationMode, severity, summary}` matches rather than dumping the entire corpus.
- **Step 2 — Targeted Retrieve:** `get_motion_guideline(id)` / `--rule <ID>` fetches full evidence, applicability, exclusions, false positives, good/bad code, Baseline compatibility, and verification checks for only the needed rule(s).
- **Traceability Chain:** `finding.defectId` → `ruleId@ruleVersion` → `observedEvidence` → `prepare_remediation` (`traceId` + standalone copyable prompt usable without MCP) → local code patch → `verify_motion_fix` (`verified-implementation`).

### Strengthened MCP Tool Surface (`src/mcp/server.ts`)

| Tool | Purpose | Security & Trust Boundary |
| --- | --- | --- |
| `search_motion_guidelines` | Compact search by intent, category, interaction, or defect code | Read-only local registry |
| `get_motion_guideline` | Full versioned guideline lookup by stable rule ID | Read-only local registry; structured `GUIDELINE_NOT_FOUND` error |
| `inspect_motion_spec` | Live capture → validated `MotionSpec` v1.0.0 + `INT-003` + `A11Y-001` | URL validated (`validateInspectionUrl`), `evaluate` blocked (`validateMcpActions`), output wrapped with `trustBoundary: 'untrusted-web-telemetry'` |
| `prepare_remediation` | Traceable remediation plan + copyable standalone prompt | Pure deterministic synthesis from rule registry + evidence |
| `verify_motion_fix` | Re-capture updated local URL and confirm finding resolution | URL & action validated; sets `verificationState: 'verified-implementation'` on pass |
| `audit_site`, `extract_motion`, `inspect_motion`, `compare_motion`, `manage_improvements`, `get_motion_guidelines`, `run_motion_demo` | Preserved existing tools hardened with URL/action validation & untrusted-content sanitization | Loopback permitted for local dev; `file://`, metadata IPs (`169.254.169.254`), private LAN (`10/8`, `172.16/12`, `192.168/16`) blocked by default |

---

## 7. Minimum Motion Comparison UI Requirements (Phase 9)

Existing Studio (`web/`) already provides element highlight boxes, camera focus-zoom, synchronized playhead scrubbing, Bezier/Spring curve graphs, and copyable prompts. Minimum additions required for trustworthy motion intelligence:

1. **Simulated vs. Verified Distinction (Completed):** `CanvasWorkspace.tsx` now explicitly tags `After (Verified)` for live fixed implementations vs. `After (Simulated Preview)` for screenshot-interpolated URL audits.
2. **Rule & Evidence Drawer (Next UI Slice):** Surface `ruleId@version`, `classification` badge (`Requirement` vs `Recommendation` vs `Design Judgment`), evidence tier citation link, and raw `MotionSpec` `measured` vs `inferred` badges per layer.
3. **Interactive Interruptibility Replay (Next UI Slice):** Add a one-click `Interrupt Mid-Flight` transport button in the canvas dock to visually demonstrate `INT-003` reversal side by side.

---

## 8. Reproducible Evaluation Results & Vertical Slice Verification (Phase 10)

Executed live in Chromium via `npm run build && npm run eval` (raw output persisted at `.physics-anything/eval-results.json`):

### Measured Results (`2026-12-21T13:04:51Z`)

| Suite | Status | Real Measured Output |
| --- | --- | --- |
| **1. Foundation & Security** | **PASS** | `13` versioned rules Zod-validated; `INT-003` & `A11Y-001` ranked `#1` on two-step search; applicability-aware scoring verified (`100` with `1` N/A excluded, `1` advisory unpenalized); `5/5` security assertions passed (`file://`, metadata IP, RFC1918 LAN, `evaluate` blocked; localhost allowed). |
| **2. Grader Calibration** | **PASS** | Across 5 fixtures (`known-good-drawer`, `flawed-interruptibility-drawer`, `flawed-reduced-motion`, `flawed-layout-cls`, `opaque-canvas-motion`): **Precision = `1.00`**, **Recall = `1.00`**, **False-Positive Rate = `0.00`** (`TP=5, FP=0, FN=0`). Opaque canvas reported `1` `canvas-2d` surface with `overallConfidence = 0.15` and `0` fabricated tracks. |
| **3. Thin End-to-End Vertical Slice (`INT-003`)** | **PASS** | Captured `flawed-interruptibility-drawer` → detected `NON_INTERRUPTIBLE_TRANSITION` (`INT-003@1.0.0`, `inputIgnoredDuringMotion: true`, `cancelEventsObserved: 0`, stayed `open`) → retrieved `INT-003` via 2-step search → generated traceable remediation → verified fixed implementation (`interruptible: true`, `inputIgnoredDuringMotion: false`, `visualJumpPx: 0.73px`, `cancelEventsObserved: 2`, converged to `closed`, `afterDefectCount: 0`, `verified-implementation`). |
| **4. Authorized Extraction & Clean-Room Recreation** | **PASS** | Extracted `reference-authorized-motion` into `MotionSpec` v1.0.0: native CSS `#ref-sheet` measured `280ms` (ground truth `280ms`), `[0.16, 1, 0.3, 1]` (exact). Independent clean-room recreation `#recreated-card` scored **`100/100`** (`durationErrorMs: 0`, `bezierMaxCoordError: 0`, `normalizedRmse: 0.0002`, `maxNormalizedError: 0.0006` over 26 points). Analytical JS spring (`k=320, d=22, m=1`) measured `53` trajectory samples, `8.77%` overshoot (analytical `8.67%`), tagged `inferred-curve-fit` (`confidence: 0.76`). |

> **A/B/C Agent Benchmark Status:** The controlled multi-trial A/B/C protocol is specified in [`evals/benchmark-protocol.md`](../evals/benchmark-protocol.md). Multi-trial LLM agent runs have **not yet been executed**; no synthetic agent benchmark numbers are reported.

---

## 9. Open-Source Structure & 30-Second Launch Demonstration (Phases 11–12)

### Minimal Open-Source Repository Layout

```text
guidance/rules/*.json     # Independently versioned, Zod-validated motion rules (MIT)
guidance/README.md        # Evidence hierarchy, contributor requirements, attribution policy
src/core/motion-spec.ts   # Canonical MotionSpec v1.0.0 schema, adapters, RMSE fidelity scorer
src/core/guidance-*.ts    # Rule schema, applicability-aware scoring, 2-step retrieval, remediation
src/core/interruptibility.ts # Deterministic INT-003 mid-flight reversal probe
src/core/security.ts      # SSRF/URL policy, action validation, untrusted telemetry wrapping
src/mcp/server.ts         # Hardened composable MCP server (audit, spec, search/get, remediate, verify)
evals/                    # Calibration fixtures, vertical slice, extraction fidelity, A/B/C protocol
SKILL.md                  # Compact agent skill (2-step retrieval + verification loop)
docs/                     # Architecture foundation & roadmap
```

### Highest-Leverage 30-Second Launch Demonstration

**Theme:** *"Your coding agent can see screenshots. Now it can feel, verify, and reproduce motion."*

1. **0–5s (Problem):** Open a real drawer/menu interaction where clicking rapidly mid-flight locks up or snaps (`INT-003`), triggers layout thrashing (`PERF-001`), and ignores `prefers-reduced-motion` (`A11Y-001`).
2. **5–12s (Capture & Evidence):** Run one command/MCP call (`inspect_motion_spec` with `checkInterruptibility: true`) — live HUD shows exact mid-flight interrupt failure (`inputIgnoredDuringMotion: true`, `4,200+ reflows`, `CLS 0.19`).
3. **12–18s (Retrieve & Patch via Agent):** Coding agent pulls `INT-003`, `PERF-001`, and `A11Y-001` via compact MCP retrieval and edits the local component cleanly (CSS transform/opacity + native reversal + reduced-motion).
4. **18–25s (Side-by-Side Comparison):** Studio plays Before vs. After (Verified) synchronized with scrubbable curve inspector and mid-flight interrupt toggle.
5. **25–30s (Proof):** `verify_motion_fix` turns green: `interruptible: true (0.73px jump)`, `60fps`, `CLS 0.00`, `WCAG 2.3.3 Pass` — plus a 5-second kicker showing `extract` → clean-room recreation with `RMSE 0.0002`.

---

## 10. Prioritized Implementation Roadmap

| Phase | Milestone | Key Dependencies | Risks & Mitigations | Acceptance Criteria |
| --- | --- | --- | --- | --- |
| **P0 (Done)** | Canonical `MotionSpec` v1.0, 13 versioned rules, 2-step retrieval, `INT-003` probe, MCP security & vertical slice, calibrated `npm run eval` | Playwright + Chromium, Zod | Headless timing jitter on CI → mitigate with tolerance bands & zero-screencast timing pass | `npm run typecheck && npm run build && npm run eval` exit 0 with `precision=1, recall=1, FPR=0` |
| **P1 (Next — 1 wk)** | Wire applicability-aware scoring (`computeApplicabilityAwareScore`) & `ruleId` badges into `site-auditor.ts`, CLI, and Web Studio; deduplicate `executeActions` & `discoverSiteContext` | P0 `guidance-schema.ts` | Legacy Web UI compatibility → preserve `SiteAuditResult` fields while adding `applicabilityScore` & `ruleId` | Static zero-motion pages report `N/A` instead of `100/100`; zero duplicated action/discovery helpers |
| **P2 (1–2 wks)** | Nonlinear least-squares spring & cubic-bezier trajectory fitter + CSSOM `animation-range` / `@view-transition` extraction | `MotionSpec` trajectory samples | Overfitting noisy 60Hz samples → require `>= 10` samples, report `fitRmse`, downgrade confidence if `RMSE > 0.05` | Spring stiffness/damping estimation error `< 8%` on synthetic spring fixtures |
| **P3 (2 wks)** | Deterministic detectors for `INT-004` (focus/inert trap), `A11Y-002` (>5s autoplay without pause), `A11Y-003` (>3Hz flashing) | `telemetry.ts` + keyboard probe | False positives on loading spinners → explicit `exclusions` + ARIA `role="progressbar"`/`status` filter | Calibration fixtures added for all 3 rules with `FPR < 0.05` |
| **P4 (2–3 wks)** | Execute & publish reproducible **Arm A / B / C** coding-agent benchmark across 10+ tasks (N >= 5 trials) + 30s launch video/GIF asset | P1–P3 + pinned benchmark repo commits | LLM variance & cost → pin model versions, temperature, budgets, publish raw logs | Published verifiable uplift in verified repair success & lower context tokens vs. unguided baseline |
