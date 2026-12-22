# Physics Anything — Motion Guidance Standard (v1.0.0)

Every motion guideline in `guidance/rules/*.json` is an **independently versioned, machine-readable, testable unit** validated against [`src/core/guidance-schema.ts`](../src/core/guidance-schema.ts).

## Evidence Hierarchy

Physics Anything strictly separates five categories of evidence so engineering teams and AI agents never mistake subjective taste for a normative standard:

| Tier | Identifier | Examples | Enforcement Default |
| --- | --- | --- | --- |
| **1. Normative Standard** | `normative-standard` | W3C WCAG 2.2 (SC 2.2.2, 2.3.1, 2.3.3, 2.4.3), CSS Transitions/Animations/WAAPI specs, Layout Instability API, WebDX Baseline | `requirement` (scored in Essential 70pt pool) |
| **2. Browser Constraint** | `browser-constraint` | Chromium/WebKit/Gecko compositor vs. Layout/Paint pipeline, forced synchronous layout mechanics, CDP metrics | `requirement` (scored in Essential 70pt pool) |
| **3. Empirical Research** | `empirical-research` | Peer-reviewed perception & responsiveness research (Card et al., Miller, Nielsen Norman Group latency bounds) | `recommendation` (scored in Recommended 30pt pool) |
| **4. Design System** | `design-system` | Apple HIG (Motion / Fluid Interfaces), Material Design 3 (Motion & Expressive Springs), IBM Carbon (Productive vs. Expressive) | `recommendation` or `design-judgment` |
| **5. Proposed Heuristic** | `proposed-heuristic` | Calibrated numeric rules with no universal standard (e.g., >550ms productive UI duration cap, >14 CDP reflows, 30–50ms stagger) | Always labeled with `calibrationNote`; overrideable via thresholds |

## Deterministic vs. Contextual Separation

- **`deterministic`**: Verified reliably via DOM/WAAPI/CDP/rAF runtime assertions (`PERF-001`, `PERF-002`, `PERF-003`, `A11Y-001`, `INT-003`, `INT-004`, `TEMP-003`).
- **`semi-deterministic`**: Deterministic runtime measurement paired with applicability/exclusion filters (`A11Y-002`, `A11Y-003`, `TEMP-001`, `TEMP-002`, `CHOR-001`, `IMPL-001`).
- **`contextual-multimodal`**: Brand character, narrative pacing, or visual harmony requiring human or multimodal review (never hard-failed deterministically).

## Contributor Requirements

To add or modify a guideline in `guidance/rules/<ID>.json`:

1. **Assign a stable ID & semver** (`<CATEGORY_PREFIX>-<NNN>`, e.g., `INT-005`, starting at `1.0.0`). Bump major version on breaking detection/applicability changes.
2. **Cite primary sources** in `evidence[]` with accurate `tier` classification. Never invent universal numerical thresholds without a `calibrationNote`.
3. **Define explicit boundaries**: populate `applicability`, `exclusions`, and `knownFalsePositives`.
4. **Provide runnable examples**: `examples.bad` and `examples.good` plus `browserCompatibility` (`Baseline` status + fallback strategy).
5. **Prove it improves the product**:
   - Add at least one positive (flawed) and one negative (known-good / exclusion) fixture under `evals/fixtures/`.
   - Run `npm run eval` and confirm schema validation passes, recall improves, and false-positive rate does not regress.

## Source Attribution & Licensing

- All Physics Anything guidance files, schemas, and evaluation fixtures are licensed under the **MIT License** (see repository root [`LICENSE`](../LICENSE)).
- External standards (W3C/WCAG, MDN, Chrome/web.dev, Apple HIG, Material Design 3, IBM Carbon) are referenced via original factual synthesis and direct canonical URLs — do **not** copy verbatim copyrighted text or proprietary design-system assets into rule files.
- When extracting motion parameters from any website via `extract_motion`, only observable timing/kinematic parameters are recorded for independent clean-room implementation. Never copy protected media assets, proprietary source code, or full layouts.
