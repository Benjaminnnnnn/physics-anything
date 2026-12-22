# Physics Anything — Evaluation Framework & A/B/C Benchmark Protocol

Inspired by `GoogleChrome/modern-web-guidance-src`, this evaluation framework separates **deterministic grader calibration** from **controlled agent A/B/C benchmarking**.

## 1. Deterministic Grader Calibration (`npm run eval`)

Before evaluating coding agents, every rule grader must be calibrated against both known-good and intentionally flawed fixtures (`evals/fixtures.mjs`):

| Fixture | Purpose | Expected Outcome |
| --- | --- | --- |
| `known-good-drawer` | Negative / false-positive control | 0 defects; `INT-003` pass; `A11Y-001` pass |
| `flawed-interruptibility-drawer` | Positive `INT-003` test (locked mid-flight click + one-way keyframe) | `NON_INTERRUPTIBLE_TRANSITION` (`INT-003`) |
| `flawed-reduced-motion` | Positive `A11Y-001` test (missing reduced-motion fallback) | `MISSING_REDUCED_MOTION` (`A11Y-001`) |
| `flawed-layout-cls` | Positive `PERF-001` + `PERF-002` test (`height` animation + delayed CLS) | `NON_COMPOSITED_ANIMATION`, `LAYOUT_SHIFT_MID_TRANSITION` |
| `reference-authorized-motion` | Ground-truth extraction & clean-room recreation benchmark | `280ms`, `[0.16, 1, 0.3, 1]` + spring trajectory fit + clean-room RMSE |
| `opaque-canvas-motion` | Ambiguous / opaque extraction boundary test | 0 fabricated tracks; `canvas-2d` reported in `opaqueSurfaces`; `confidence <= 0.2` |

Run locally:
```bash
npm run build && npm run eval
```
Results are saved to `.physics-anything/eval-results.json`.

## 2. Controlled A / B / C Coding Agent Benchmark Protocol

To measure whether Physics Anything measurably improves real coding-agent outcomes, run each benchmark task across three experimental arms while holding **model, temperature/effort, task prompt, token/tool budget, and initial repository commit constant**, with **N >= 5 repeated trials per arm** to account for stochasticity:

- **Arm A (Baseline / Unguided):** Coding agent receives only the realistic developer task prompt and repository files.
- **Arm B (Guidance Only):** Coding agent receives the same prompt plus the Physics Anything skill (`SKILL.md`) and compact CLI/MCP guideline retrieval (`search_motion_guidelines` + `get_motion_guideline`), without live browser verification tools.
- **Arm C (Guidance + Runtime Evidence + MCP Verification):** Coding agent receives the same prompt plus `SKILL.md` and full MCP access (`inspect_motion_spec`, `prepare_remediation`, `verify_motion_fix`, `extract_motion`).

### Recorded Metrics per Trial

| Metric | Measurement Method |
| --- | --- |
| **Audit Precision & Recall** | Grader findings vs. fixture ground truth (`TP / (TP+FP)`, `TP / (TP+FN)`) |
| **False-Positive Rate** | Spurious findings on `known-good-*` and exclusion fixtures |
| **Guidance Retrieval Relevance** | Precision@3 of retrieved rule IDs vs. task ground-truth rule IDs |
| **Verified Repair Success** | Fraction of trials passing all Playwright + CDP + INT-003 + A11Y-001 regression graders |
| **Regression Rate** | Fraction of trials introducing a new defect (e.g., focus trap, CLS, broken reduced-motion) |
| **Motion Reconstruction Error** | Duration error (ms), bezier max coordinate error, normalized trajectory RMSE |
| **Task Completion Time** | Wall-clock seconds from prompt start to final commit |
| **Agent Context Consumption** | Prompt + tool-response tokens consumed (verifying 2-step compact retrieval efficiency) |
| **Performance & A11y Outcomes** | Post-fix Avg FPS, dropped frames, mid-transition CLS, LayoutCount delta, WCAG 2.3.3 pass |

> **Integrity Policy:** Never publish synthetic or estimated A/B/C agent numbers. Only publish measured multi-trial benchmark runs with pinned model IDs, commit SHAs, and raw JSON logs.
