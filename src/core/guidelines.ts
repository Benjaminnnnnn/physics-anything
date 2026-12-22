import type { DefectCode, MotionComponentPreset, MotionGuideline } from './types.js';

export const MOTION_GUIDELINES: MotionGuideline[] = [
  {
    id: 'compositor-only',
    title: 'GPU Compositor Only',
    shortTag: 'GPU Fix',
    category: 'performance',
    shortRule: 'Animate transform, opacity, or clip-path — never width, height, top, left, or box-shadow.',
    plainExplanation:
      'Moving size or position properties forces the browser to recalculate page layout every single frame, causing visible stutter. Animating transform and opacity runs directly on the GPU at a locked 60fps.',
    directorSpec:
      'Restrict interactive motion to compositor-promoted properties (transform: translate3d/scale, opacity, clip-path). For shadows, animate opacity on a pre-rendered ::after pseudo-element instead of mutating box-shadow.',
    dontExample: 'transition: width 800ms linear, box-shadow 800ms linear;',
    doExample: 'transition: transform 240ms cubic-bezier(0.16, 1, 0.3, 1), opacity 240ms cubic-bezier(0.16, 1, 0.3, 1);',
    preview: {
      beforeBezier: [0, 0, 1, 1],
      afterBezier: [0.16, 1, 0.3, 1],
      beforeDurMs: 780,
      afterDurMs: 240,
      spring: { stiffness: 420, damping: 38, mass: 1 },
      propBefore: 'width, shadow',
      propAfter: 'transform',
    },
    relatedDefects: ['NON_COMPOSITED_ANIMATION', 'FRAME_DROP', 'LAYOUT_THRASHING'],
    standardRef: {
      source: 'web.dev / Chrome DevTools',
      rule: 'Stick to compositor-only properties and manage layer count',
      url: 'https://web.dev/articles/stick-to-compositor-only-properties-and-manage-layer-count',
    },
    aiPrompt:
      'Replace all layout-triggering CSS transitions (width, height, top, left, margin, padding, box-shadow) with GPU-composited transform (translate3d/scale) and opacity. For animated shadows, move box-shadow onto a ::after pseudo-element and animate its opacity.',
  },
  {
    id: 'layout-stability',
    title: 'Zero Layout Shift (CLS = 0)',
    shortTag: 'Zero CLS',
    category: 'performance',
    shortRule: 'Transitions and alerts must never shove surrounding page content.',
    plainExplanation:
      'When a banner, dropdown, or drawer pushes other content down or sideways, users lose their reading spot and misclick buttons. Float overlays cleanly above content or reserve space up front.',
    directorSpec:
      'Keep mid-transition Cumulative Layout Shift at 0.00. Render drawers, toasts, banners, and menus as position: fixed or position: absolute overlays with transform transitions instead of animating inline flow height.',
    dontExample: '#banner { max-height: 0; transition: max-height 600ms ease; }',
    doExample: '#banner { position: fixed; bottom: 20px; left: 20px; transform: translate3d(0, 14px, 0); transition: transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms; }',
    preview: {
      beforeBezier: [0, 0, 1, 1],
      afterBezier: [0.16, 1, 0.3, 1],
      beforeDurMs: 720,
      afterDurMs: 220,
      spring: { stiffness: 460, damping: 40, mass: 1 },
      propBefore: 'height (CLS)',
      propAfter: 'overlay',
    },
    relatedDefects: ['LAYOUT_SHIFT_MID_TRANSITION', 'LAYOUT_THRASHING'],
    standardRef: {
      source: 'web.dev Core Web Vitals',
      rule: 'Cumulative Layout Shift (CLS) < 0.02 during interactions',
      url: 'https://web.dev/articles/cls',
    },
    aiPrompt:
      'Eliminate mid-transition Cumulative Layout Shift (CLS = 0). Convert inline expanding banners/drawers/popovers that push sibling content into position: fixed or absolute overlays animated with transform + opacity, or reserve explicit geometry.',
  },
  {
    id: 'easing-physics',
    title: 'Natural Easing & Springs',
    shortTag: 'Curve Craft',
    category: 'taste',
    shortRule: 'Use fast-start ease-out for entrances, crisp ease-in for exits, and springs for tactile feedback — never linear.',
    plainExplanation:
      'Real physical objects speed up or slow down smoothly; linear motion feels robotic and slow. Strong ease-out curves make interfaces feel instantly responsive because most movement happens right after you click.',
    directorSpec:
      'Entrances: cubic-bezier(0.16, 1, 0.3, 1) (expo-out). Exits: cubic-bezier(0.4, 0, 1, 1). On-screen state morphs: cubic-bezier(0.2, 0, 0, 1). Tactile badges/popovers: underdamped spring (stiffness 420–560, damping 30–38) or cubic-bezier(0.34, 1.35, 0.64, 1). Avoid CSS linear and generic default ease.',
    dontExample: 'transition: all 600ms linear;',
    doExample: 'transition: transform 240ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease-out;',
    preview: {
      beforeBezier: [0, 0, 1, 1],
      afterBezier: [0.34, 1.35, 0.64, 1],
      beforeDurMs: 640,
      afterDurMs: 260,
      spring: { stiffness: 520, damping: 34, mass: 1 },
      propBefore: 'linear',
      propAfter: 'ease-out / spring',
    },
    relatedDefects: ['ROBOTIC_DEFAULT_MOTION', 'EASING_MISMATCH'],
    standardRef: {
      source: 'Material Design 3 / Apple HIG',
      rule: 'Use purposeful deceleration curves and physical springs instead of linear motion',
      url: 'https://m3.material.io/styles/motion/easing-and-duration/tokens-specs',
    },
    aiPrompt:
      'Replace robotic CSS linear and default ease curves with purposeful motion curves: cubic-bezier(0.16, 1, 0.3, 1) for entrances, cubic-bezier(0.4, 0, 1, 1) for exits, and tactile spring physics (stiffness: 480, damping: 36) for floating badges and popovers.',
  },
  {
    id: 'duration-scale',
    title: 'Snappy Duration Scale',
    shortTag: 'Timing',
    category: 'taste',
    shortRule: 'Keep interactive UI motion between 120ms and 320ms — fast enough to feel instant, clear enough to follow.',
    plainExplanation:
      'Animations over 450ms make a fast site feel sluggish, while 0ms instant pops feel jarring and harsh. Match duration to how far the element travels.',
    directorSpec:
      'Standardized duration tokens: micro hover/press 100–140ms; dropdown/tooltip/toast 160–220ms; drawer/modal/sheet 220–300ms; page/hero choreography 320–450ms. Never exceed 500ms for routine UI feedback.',
    dontExample: 'transition-duration: 850ms; /* sluggish */',
    doExample: '--dur-micro: 120ms; --dur-ui: 220ms; --dur-surface: 260ms;',
    preview: {
      beforeBezier: [0.25, 0.1, 0.25, 1],
      afterBezier: [0.16, 1, 0.3, 1],
      beforeDurMs: 840,
      afterDurMs: 240,
      spring: { stiffness: 450, damping: 38, mass: 1 },
      propBefore: '840ms sluggish',
      propAfter: '240ms snappy',
    },
    relatedDefects: ['DURATION_MISMATCH', 'ROBOTIC_DEFAULT_MOTION'],
    standardRef: {
      source: 'Material Design 3 / Apple HIG',
      rule: 'Interactive UI transitions should complete in 150–300ms',
      url: 'https://developer.apple.com/design/human-interface-guidelines/motion',
    },
    aiPrompt:
      'Standardize interactive UI durations to a snappy scale: 120ms for micro controls, 180–220ms for tooltips/toasts/popovers, and 240–300ms for drawers/modals. Replace abrupt 0ms pops and sluggish >450ms transitions.',
  },
  {
    id: 'exit-symmetry',
    title: 'Asymmetric Exit Transitions',
    shortTag: 'Match Exit',
    category: 'taste',
    shortRule: 'Everything that animates in must animate out — slightly faster (~75% of enter duration).',
    plainExplanation:
      'When a drawer or modal slides in smoothly but disappears in a single blink, the interface feels unfinished. Give exits a brisk, clean fade and glide out.',
    directorSpec:
      'Never snap an animated overlay out with instant display: none. Pair every entrance with an exit transition ~20–30% faster using ease-in (cubic-bezier(0.4, 0, 1, 1)), CSS transition-behavior: allow-discrete + @starting-style, or Framer Motion AnimatePresence.',
    dontExample: '.drawer { display: none; } .drawer.open { display: block; transition: transform 240ms; }',
    doExample: '.drawer { transition: transform 180ms cubic-bezier(0.4, 0, 1, 1), opacity 160ms; } .drawer.open { transition: transform 240ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms; }',
    preview: {
      beforeBezier: [0, 1, 0, 1],
      afterBezier: [0.4, 0, 1, 1],
      beforeDurMs: 25,
      afterDurMs: 180,
      spring: { stiffness: 580, damping: 46, mass: 1 },
      propBefore: '0ms vanish',
      propAfter: '180ms ease-in',
    },
    relatedDefects: ['MISSING_EXIT_TRANSITION'],
    standardRef: {
      source: 'Material Design 3 / CSS Transitions L2',
      rule: 'Exits should be animated and faster than entrances',
      url: 'https://drafts.csswg.org/css-transitions-2/#transition-behavior-property',
    },
    aiPrompt:
      'Add asymmetric exit transitions to every overlay/drawer/popover that animates in. Remove abrupt display:none hiding and animate out at ~75% of enter duration (160–190ms) with cubic-bezier(0.4, 0, 1, 1) (or AnimatePresence exit prop).',
  },
  {
    id: 'stagger-choreography',
    title: 'Coordinated Stagger Rhythm',
    shortTag: 'Stagger',
    category: 'taste',
    shortRule: 'Sibling cards and list items must share one curve and step evenly by 30–50ms.',
    plainExplanation:
      'When neighboring cards use random speeds or curves, the screen feels chaotic instead of choreographed. Use one shared curve with a tight 35–45ms rhythm and cap the total cascade.',
    directorSpec:
      'Assign identical duration and easing to sibling items, apply uniform stagger delays (30–50ms per item), and cap the total stagger span at <= 250ms so long lists stay responsive.',
    dontExample: '.card:nth-child(1){transition:190ms ease;} .card:nth-child(2){transition:520ms linear 15ms;}',
    doExample: '.card { transition: transform 240ms cubic-bezier(0.16, 1, 0.3, 1), opacity 240ms; transition-delay: calc(var(--i) * 40ms); }',
    preview: {
      beforeBezier: [0.25, 0.1, 0.25, 1],
      afterBezier: [0.16, 1, 0.3, 1],
      beforeDurMs: 700,
      afterDurMs: 320,
      spring: { stiffness: 500, damping: 42, mass: 1 },
      propBefore: 'mixed curves',
      propAfter: '40ms stagger',
    },
    relatedDefects: ['UNCOORDINATED_STAGGER'],
    standardRef: {
      source: 'Material Design 3 Choreography',
      rule: 'Unified curves with uniform 30–50ms sibling stagger rhythm',
      url: 'https://m3.material.io/styles/motion/transitions/applying-transitions',
    },
    aiPrompt:
      'Unify sibling card/list animations so every item shares the same duration (220–240ms) and easing (cubic-bezier(0.16, 1, 0.3, 1)) with a clean 40ms stagger delay per item (capped at 200ms total delay).',
  },
  {
    id: 'interruptibility',
    title: 'Interruptible Motion',
    shortTag: 'Interruptible',
    category: 'taste',
    shortRule: 'Users should never be locked out while an animation finishes.',
    plainExplanation:
      'If someone clicks to open a menu and immediately clicks to close it, the animation should smoothly reverse mid-flight instead of freezing or snapping.',
    directorSpec:
      'Prefer CSS transitions, Web Animations API state interpolation, or velocity-preserving springs over uninterruptible multi-step @keyframes. Never block pointer-events on trigger controls during transitions.',
    dontExample: '@keyframes slideOpen { from { transform: translateX(100%); } to { transform: translateX(0); } }',
    doExample: '.panel { transform: translate3d(100%, 0, 0); transition: transform 240ms cubic-bezier(0.16, 1, 0.3, 1); } .panel.open { transform: translate3d(0, 0, 0); }',
    preview: {
      beforeBezier: [0, 0, 1, 1],
      afterBezier: [0.2, 0, 0, 1],
      beforeDurMs: 520,
      afterDurMs: 220,
      spring: { stiffness: 460, damping: 36, mass: 1 },
      propBefore: 'rigid keyframe',
      propAfter: 'interruptible',
    },
    relatedDefects: ['DURATION_MISMATCH', 'MISSING_EXIT_TRANSITION'],
    standardRef: {
      source: 'Apple HIG / WWDC Fluid Interfaces',
      rule: 'Fluid interfaces must remain interruptible and redirectable mid-flight',
      url: 'https://developer.apple.com/design/human-interface-guidelines/motion',
    },
    aiPrompt:
      'Make interactive UI transitions interruptible: replace one-way CSS @keyframes with reversible CSS transitions or velocity-preserving springs so toggling mid-flight smoothly reverses without snapping.',
  },
  {
    id: 'reduced-motion',
    title: 'Reduced Motion Accessibility',
    shortTag: 'WCAG 2.3.3',
    category: 'accessibility',
    shortRule: 'Respect prefers-reduced-motion: reduce by swapping spatial travel for a gentle opacity fade.',
    plainExplanation:
      'Large slides, zooms, and parallax effects can trigger motion sickness for vestibular-sensitive users. Honor their OS setting automatically with subtle 80–120ms fades.',
    directorSpec:
      'Wrap spatial transforms (translate, scale, rotate) inside @media (prefers-reduced-motion: no-preference), and provide a crisp opacity-only crossfade (80–120ms) under @media (prefers-reduced-motion: reduce).',
    dontExample: '/* No prefers-reduced-motion media query */',
    doExample: '@media (prefers-reduced-motion: reduce) { * { animation-duration: 0.01ms !important; transition-duration: 90ms !important; } }',
    preview: {
      beforeBezier: [0, 0, 1, 1],
      afterBezier: [0.16, 1, 0.3, 1],
      beforeDurMs: 500,
      afterDurMs: 90,
      spring: { stiffness: 600, damping: 50, mass: 1 },
      propBefore: 'spatial slide',
      propAfter: 'opacity fade',
    },
    relatedDefects: ['MISSING_REDUCED_MOTION'],
    standardRef: {
      source: 'W3C WCAG 2.2 SC 2.3.3',
      rule: 'Animation from Interactions (prefers-reduced-motion)',
      url: 'https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html',
    },
    aiPrompt:
      'Add WCAG 2.2 SC 2.3.3 reduced-motion support: wrap spatial translate/scale animations in @media (prefers-reduced-motion: no-preference) and fall back to an 80–100ms opacity fade under @media (prefers-reduced-motion: reduce).',
  },
];

export const COMPONENT_MOTION_PRESETS: MotionComponentPreset[] = [
  {
    component: 'drawer',
    enterMs: 240,
    exitMs: 180,
    enterEasing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    exitEasing: 'cubic-bezier(0.4, 0, 1, 1)',
    bezier: [0.16, 1, 0.3, 1],
    spring: { stiffness: 420, damping: 38, mass: 1 },
    properties: ['transform', 'opacity'],
    notes: 'Position fixed overlay so opening never shifts page layout (CLS = 0).',
    cssSnippet:
      '.drawer { position: fixed; top: 0; right: 0; bottom: 0; transform: translate3d(100%, 0, 0); opacity: 0; transition: transform 180ms cubic-bezier(0.4, 0, 1, 1), opacity 160ms ease-in; }\n.drawer.open { transform: translate3d(0, 0, 0); opacity: 1; transition: transform 240ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms ease-out; }',
    framerSnippet:
      '<motion.aside initial={{ x: "100%", opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: "100%", opacity: 0 }} transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }} />',
  },
  {
    component: 'modal',
    enterMs: 220,
    exitMs: 160,
    enterEasing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    exitEasing: 'cubic-bezier(0.4, 0, 1, 1)',
    bezier: [0.16, 1, 0.3, 1],
    spring: { stiffness: 460, damping: 36, mass: 1 },
    properties: ['transform', 'opacity'],
    notes: 'Subtle scale(0.96 → 1) + translate3d(0, 8px → 0) feels grounded, not bouncy.',
    cssSnippet:
      '.modal { transform: translate3d(0, 8px, 0) scale(0.96); opacity: 0; transition: transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 180ms ease-out; }\n.modal.open { transform: translate3d(0, 0, 0) scale(1); opacity: 1; }',
    framerSnippet:
      '<motion.div initial={{ opacity: 0, scale: 0.96, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, y: 4 }} transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }} />',
  },
  {
    component: 'dropdown',
    enterMs: 180,
    exitMs: 130,
    enterEasing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    exitEasing: 'cubic-bezier(0.4, 0, 1, 1)',
    bezier: [0.16, 1, 0.3, 1],
    spring: { stiffness: 520, damping: 38, mass: 1 },
    properties: ['transform', 'opacity'],
    notes: 'Anchor transform-origin to the trigger edge (top left / top right) for spatial continuity.',
    cssSnippet:
      '.menu { transform-origin: top left; transform: translate3d(0, -6px, 0) scale(0.97); opacity: 0; transition: transform 180ms cubic-bezier(0.16, 1, 0.3, 1), opacity 150ms ease-out; }',
    framerSnippet:
      '<motion.div style={{ transformOrigin: "top left" }} initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98 }} transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }} />',
  },
  {
    component: 'toast',
    enterMs: 240,
    exitMs: 170,
    enterEasing: 'cubic-bezier(0.34, 1.35, 0.64, 1)',
    exitEasing: 'cubic-bezier(0.4, 0, 1, 1)',
    bezier: [0.34, 1.35, 0.64, 1],
    spring: { stiffness: 500, damping: 32, mass: 1 },
    properties: ['transform', 'opacity'],
    notes: 'Float as fixed overlay with gentle spring settle so page layout never shifts.',
    cssSnippet:
      '.toast { position: fixed; bottom: 20px; right: 20px; transform: translate3d(0, 14px, 0) scale(0.95); opacity: 0; transition: transform 240ms cubic-bezier(0.34, 1.35, 0.64, 1), opacity 180ms ease-out; }',
    framerSnippet:
      '<motion.div initial={{ opacity: 0, y: 14, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.96 }} transition={{ type: "spring", stiffness: 500, damping: 32 }} />',
  },
  {
    component: 'tabs',
    enterMs: 200,
    exitMs: 160,
    enterEasing: 'cubic-bezier(0.2, 0, 0, 1)',
    exitEasing: 'cubic-bezier(0.2, 0, 0, 1)',
    bezier: [0.2, 0, 0, 1],
    spring: { stiffness: 520, damping: 38, mass: 1 },
    properties: ['transform', 'opacity'],
    notes: 'Use symmetric Material Emphasized curve or spring layoutId for active indicator slides.',
    cssSnippet:
      '.tab-indicator { transition: transform 200ms cubic-bezier(0.2, 0, 0, 1); will-change: transform; }',
    framerSnippet:
      '<motion.div layoutId="active-tab-pill" transition={{ type: "spring", stiffness: 520, damping: 38 }} />',
  },
  {
    component: 'scroll-reveal',
    enterMs: 360,
    exitMs: 200,
    enterEasing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    exitEasing: 'cubic-bezier(0.4, 0, 1, 1)',
    bezier: [0.16, 1, 0.3, 1],
    spring: { stiffness: 360, damping: 36, mass: 1 },
    properties: ['transform', 'opacity'],
    notes: 'Keep travel subtle (16–24px) and trigger once via IntersectionObserver; stagger sibling cards by 40ms.',
    cssSnippet:
      '.reveal { opacity: 0; transform: translate3d(0, 18px, 0); transition: transform 360ms cubic-bezier(0.16, 1, 0.3, 1), opacity 320ms ease-out; }\n.reveal.in { opacity: 1; transform: translate3d(0, 0, 0); }',
    framerSnippet:
      '<motion.section initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }} />',
  },
  {
    component: 'button',
    enterMs: 120,
    exitMs: 120,
    enterEasing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    exitEasing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    bezier: [0.16, 1, 0.3, 1],
    spring: { stiffness: 650, damping: 35, mass: 1 },
    properties: ['transform', 'opacity'],
    notes: 'Micro press feedback (scale 0.97) should settle in 100–130ms so taps feel crisp.',
    cssSnippet:
      '.btn { transition: transform 120ms cubic-bezier(0.16, 1, 0.3, 1), background-color 140ms ease; }\n.btn:active { transform: scale(0.97); }',
    framerSnippet:
      '<motion.button whileTap={{ scale: 0.97 }} transition={{ type: "spring", stiffness: 650, damping: 35 }} />',
  },
];

export function mapDefectToGuidelineId(code?: DefectCode): string {
  switch (code) {
    case 'NON_COMPOSITED_ANIMATION':
    case 'FRAME_DROP':
      return 'compositor-only';
    case 'LAYOUT_SHIFT_MID_TRANSITION':
    case 'LAYOUT_THRASHING':
      return 'layout-stability';
    case 'ROBOTIC_DEFAULT_MOTION':
    case 'EASING_MISMATCH':
      return 'easing-physics';
    case 'DURATION_MISMATCH':
      return 'duration-scale';
    case 'MISSING_EXIT_TRANSITION':
      return 'exit-symmetry';
    case 'UNCOORDINATED_STAGGER':
      return 'stagger-choreography';
    case 'MISSING_REDUCED_MOTION':
      return 'reduced-motion';
    default:
      return 'easing-physics';
  }
}

export function getGuidelineById(id: string): MotionGuideline {
  return MOTION_GUIDELINES.find((g) => g.id === id) ?? MOTION_GUIDELINES[0];
}

export function queryMotionGuidelines(filters?: {
  topic?: string;
  defectCode?: DefectCode;
  componentType?: string;
}): {
  guidelines: MotionGuideline[];
  presets: MotionComponentPreset[];
  directorChecklist: string[];
} {
  let guidelines = MOTION_GUIDELINES;
  if (filters?.defectCode) {
    const targetId = mapDefectToGuidelineId(filters.defectCode);
    guidelines = MOTION_GUIDELINES.filter(
      (g) => g.id === targetId || g.relatedDefects.includes(filters.defectCode!)
    );
  } else if (filters?.topic) {
    const q = filters.topic.toLowerCase().trim();
    const matched = MOTION_GUIDELINES.filter(
      (g) =>
        g.id.includes(q) ||
        g.title.toLowerCase().includes(q) ||
        g.category.includes(q) ||
        g.shortRule.toLowerCase().includes(q) ||
        g.directorSpec.toLowerCase().includes(q)
    );
    if (matched.length > 0) guidelines = matched;
  }

  let presets = COMPONENT_MOTION_PRESETS;
  if (filters?.componentType) {
    const q = filters.componentType.toLowerCase().trim();
    const matched = COMPONENT_MOTION_PRESETS.filter((p) => p.component.includes(q));
    if (matched.length > 0) presets = matched;
  }

  return {
    guidelines,
    presets,
    directorChecklist: [
      '1. GPU Only: animate transform, opacity, or clip-path — never width, height, top, left, or box-shadow.',
      '2. Zero CLS: keep mid-transition layout shift at 0.00 using fixed/absolute overlays.',
      '3. Natural Curves: cubic-bezier(0.16, 1, 0.3, 1) for entrances, cubic-bezier(0.4, 0, 1, 1) for exits, springs for tactile badges.',
      '4. Snappy Timing: 120ms micro controls, 180–220ms menus/toasts, 240–300ms drawers/modals.',
      '5. Asymmetric Exits: every animated entrance has a ~25% faster animated exit.',
      '6. Coordinated Staggers: shared curve + uniform 30–50ms step capped under 250ms.',
      '7. Reduced Motion: honor prefers-reduced-motion: reduce (WCAG 2.2 SC 2.3.3) with 90ms opacity fades.',
    ],
  };
}
