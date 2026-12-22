# Auditing and extracting website motion

The second half of physics-anything: check how a real site moves, fix it, and prove the fix. Needs Chromium (`npx playwright install chromium`). `ffmpeg` is optional, for video export.

## Visual Motion Studio (`web`) + Full-Site Audit (`audit`)

Use **either** the Figma-styled React Web Studio **or** the CLI/MCP server:

```bash
# Launch the interactive React Web Studio (paste any URL -> full-site audit -> Before/After zoom -> 1-click Copy Fix Prompt)
npx physics-anything web --open

# Or audit an entire website straight from the terminal (zero selectors needed!)
npx physics-anything audit https://your-site.com
npx physics-anything audit https://your-site.com --prompt
```

Inside the **React Motion Studio** (`http://127.0.0.1:4190`):
- **Full-Site Audit by Default:** Paste any URL and click **Audit** — automatically tests Page Load, Scroll Reveals, auto-discovered Interactive Controls, and WCAG `prefers-reduced-motion`.
- **Easy Scene & Layer Navigation:** Filter layers (`All` / `Issues` / `Done`), step with `↑`/`↓` keys, mark improvements fixed inline, and click any layer to **focus-zoom both `Before` and `After`** straight onto that exact element with crisp Figma selection handles.
- **Interactive Director Guidelines & Presets:** Click the Guide icon to compare live Before vs. After motion curves for all 8 Director rules (GPU Only, Zero CLS, Easing, Timing, Exits, Staggers, Interruptibility, WCAG 2.3.3) and copy component presets (`drawer`, `modal`, `dropdown`, `toast`, `tabs`, `scroll-reveal`, `button`).
- **One-Click Director Fix Prompts:** Copy a tailored fix block for the **Whole Site**, **Current Scene**, or **Selected Layers** in **AI Prompt**, **CSS**, or **Framer Motion** format.
- **Steal Motion (`Extract`):** Paste any reference URL (`linear.app`, `stripe.com`, `vercel.com`) to capture its easing curves, spring physics, and staggers.

---

## 1. Steal Motion from Any URL (`extract`)

Point your coding agent at any site (`linear.app`, `stripe.com`, `vercel.com`, or your own staging URL) and extract its exact easing curves, durations, spring physics, and stagger rhythms into reusable design tokens:

```bash
npx physics-anything extract https://linear.app --click ".menu"
```

Try it immediately on the bundled workspace showcase:

```bash
npx physics-anything extract --demo
```

Generates ready-to-use files in `.physics-anything/extract/`:
- **`motion-tokens.css`** — `:root` custom properties (`--motion-duration-*`, `--motion-ease-*`, `--motion-spring-*`, `--motion-stagger-*`) + component transition recipes
- **`motion-tokens.ts`** — typed Framer Motion / Motion One / Tailwind v4 spring & stagger configs (`stiffness`, `damping`, `mass`, `staggerChildren`)
- **`tokens.json`** — strict machine-readable Motion Token Spec
- **`extract-report.html`** — interactive replay playground where you can test every stolen curve, spring, and stagger cascade at `1×` or `0.33×` slow-motion

---

## 2. Instant Before vs. After Demo (`demo` & `compare`)

```bash
npx physics-anything demo
```

Or from a local clone:

```bash
npm install
npm run build
npm run demo
```

Spins up a bundled Linear-inspired workspace with deliberate **Performance + Feel & Taste** defects (`?mode=broken`) vs. a 60fps crafted reference (`?mode=fixed`), inspects both, and generates shareable artifacts in `.physics-anything/demo/`:

- **`comparison.mp4` & `comparison.gif`** — X-ready split-screen Before/After loop with live HUD header (**`Score: 0 → 100 | 60fps | CLS 0`**) (exported automatically when `ffmpeg` is installed; skipped cleanly otherwise)
- **`report.html`** — self-contained interactive Before/After auto-looping scrubber, Split Curtain overlay, shared-axis SVG frame-timing chart, animation waterfall with cubic-bezier previews, and 1-click Agent Fix Prompt
- **`contact-sheet.png`** — high-DPI frame-by-frame contact sheet with color-coded `Δt` badges
- **`comparison.json` / `before.json` / `after.json`** — strict machine-readable telemetry + actionable CSS fix hints

---

## Real Telemetry: Broken vs. Fixed Showcase

Captured live in Chromium via `physics-anything demo` (`#open-drawer-btn` + `#close-drawer-btn`, `1280×720`):

| Metric | Broken State (`?mode=broken`) | Fixed State (`?mode=fixed`) | Delta |
| --- | ---: | ---: | ---: |
| **Overall Motion Score** | `0 / 100 (F)` | **`100 / 100 (A+)`** | **+100 pts** |
| **Performance Score** | `0 / 100` | **`100 / 100`** | **+100 pts** |
| **Feel & Taste Score** | `0 / 100` | **`100 / 100`** | **+100 pts** |
| **Average FPS** | `~42 fps` | **`60 fps`** | **+18 fps** |
| **Dropped Frames (>20ms)** | `18–21` | **`0`** | **-20** |
| **Mid-Transition CLS** | `0.14` | **`0`** | **-0.14** |
| **CDP Layout Reflows** | `4,400+` | **`0`** | **-4,400+** |
| **Total Defects** | `20` | **`0`** | **-20** |

---

## Performance + Feel & Taste Engine

Static screenshots are blind to both jank and bad motion craft. Physics Anything scores both axes deterministically:

| Category | Defect Code | Standard Citation | What It Catches |
| --- | --- | --- | --- |
| **Performance** | `NON_COMPOSITED_ANIMATION` | [web.dev Animations](https://web.dev/articles/animations-guide) | Animating layout (`width`, `height`, `top`, `left`, `margin*`, `padding*`) or heavy paint (`box-shadow`, `border-radius`) properties instead of GPU `transform` / `opacity` |
| **Performance** | `FRAME_DROP` | [Chrome DevTools / RAIL](https://developer.chrome.com/docs/devtools/performance) | Frame deltas exceeding the 60fps (`16.67ms`) / 30fps budget during interaction (measured with zero screencast observer effect) |
| **Performance** | `LAYOUT_SHIFT_MID_TRANSITION` | [web.dev CLS](https://web.dev/articles/cls) | Sibling elements displaced mid-transition (`PerformanceObserver('layout-shift')` with exact shifted selectors & `Δx/Δy`) |
| **Performance** | `LAYOUT_THRASHING` | [web.dev Rendering Perf](https://web.dev/articles/avoid-large-complex-layouts-and-layout-thrashing) | Forced synchronous reflows (`LayoutCount` spikes via CDP `Performance.getMetrics`) |
| **Feel & Taste** | `ROBOTIC_DEFAULT_MOTION` | [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/motion) / [Material 3](https://m3.material.io/styles/motion/easing-and-duration/tokens-specs) | Generic browser-default `ease`, constant-velocity `linear` spatial motion, or abrupt `0ms` pop-ins with no entrance transition |
| **Feel & Taste** | `MISSING_EXIT_TRANSITION` | [Material 3](https://m3.material.io/styles/motion/easing-and-duration/applying-easing-and-duration) / CSS L2 | Elements that animate smoothly *in*, then vanish abruptly in `0ms` on close/dismiss (`--close-click`) |
| **Feel & Taste** | `UNCOORDINATED_STAGGER` | [Material 3 Motion](https://m3.material.io/styles/motion/overview) | Sibling items animating together with conflicting durations, mismatched curves, or erratic stagger gaps |
| **Feel & Taste** | `DURATION_MISMATCH` | [Material 3 / Apple HIG](https://m3.material.io/styles/motion/easing-and-duration/tokens-specs) | Sluggish UI transitions (`>550ms`) or deviation from `--expected-duration` |
| **Feel & Taste** | `EASING_MISMATCH` | [Material 3 Tokens](https://m3.material.io/styles/motion/easing-and-duration/tokens-specs) | Deviation from configured `--expected-easing` design tokens |
| **Feel & Taste** | `MISSING_REDUCED_MOTION` | [W3C WCAG 2.2 SC 2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) | Spatial animations still running under `prefers-reduced-motion: reduce` |

---

## MCP Server Setup (Claude Code & Cursor)

The auditing tools (run `tools/list` for all of them):
- `audit_site` — objectively audit an entire website by default (Page Load + Scroll + Auto-Discovered Controls + WCAG Reduced Motion), returning a 5-pillar Director Rubric, navigable scene/layer tree, and ready-to-paste fix prompts
- `get_motion_guidelines` — query authoritative W3C / web.dev / Material 3 / Apple HIG / WCAG 2.2 motion rules, duration/easing/spring scales, and copy-paste component presets
- `manage_improvements` — list, mark (`open`, `in_progress`, `fixed`, `verified`, `wont_fix`), and summarize tracked motion improvements in `.physics-anything/improvements.json`
- `extract_motion` — steal easing curves, durations, spring physics, and stagger cascades from any reference URL
- `inspect_motion` — deep single-interaction Performance + Feel & Taste audit (returns structured JSON defects, fix hints, and inline `contact-sheet.png`)
- `compare_motion` — compare two URLs (or a baseline `report.json` vs. fixed URL) and generate shareable Before/After HUD artifacts
- `run_motion_demo` — run the bundled broken-vs-fixed showcase in one tool call

### Claude Code

```bash
claude mcp add physics-anything -- npx -y physics-anything mcp
```

Or in `.mcp.json`:

```json
{
  "mcpServers": {
    "physics-anything": {
      "command": "npx",
      "args": ["-y", "physics-anything", "mcp"]
    }
  }
}
```

### Cursor

Add to `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "physics-anything": {
      "command": "npx",
      "args": ["-y", "physics-anything", "mcp"]
    }
  }
}
```

> **Local clone usage:** Use `"command": "node"` and `"args": ["/absolute/path/to/dist/cli.js", "mcp"]`.

---

## CLI Reference

```bash
# 1. Steal motion tokens from any site (CSS / Framer Motion TS / JSON / Interactive Replay HTML)
physics-anything extract https://linear.app --click ".menu" --open
physics-anything extract https://vercel.com --hover "nav button" --format ts

# 2. Audit your own app (Performance + Feel & Taste + Exit Transition + Reduced Motion)
physics-anything inspect http://localhost:3000 \
  --click "#open-drawer-btn" \
  --close-click "#close-drawer-btn" \
  --check-reduced-motion \
  --fail-on-defects \
  --json

# 3. Generate a shareable split-screen Before/After HUD video, GIF, and interactive HTML loop
physics-anything compare \
  "http://localhost:3000?variant=before" \
  "http://localhost:3000?variant=after" \
  --click "#open-drawer-btn" \
  --close-click "#close-drawer-btn" \
  --open

# 4. Run the instant bundled demo or explore it manually
physics-anything demo --open
physics-anything serve-demo --port 4173
```
