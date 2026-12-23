---
name: physics-motion
description: Gives measured CSS keyframes for how real things move (rubber ball, spinning coin, soft-close door, Newton's cradle, jelly, balloon, dropped book, metronome, steel spring, ball on a ball). Use when adding or improving a UI animation, or when the user wants something to bounce, wobble, swing, drop, shake, or feel physical, heavy or alive. Not for plain hovers and fades.
license: MIT
---

# Make UI move like a real thing

**Related skills:** to copy the motion in a video, use **physics-film**. To check or fix motion that already exists, use **physics-audit**.

## Pick a material by what the moment means

| Moment | Material | Fits |
| --- | --- | --- |
| Something drops in: a notice, a new card | `ball` | card, row, button |
| A panel, sheet or sidebar slides in | `door` | panel, card, row |
| Something is earned: a badge, a streak | `coin` | badge, button, card |
| Someone or something joins a row | `cradle` | row |
| A group reacts together | `jelly` | row, list, button |
| A small reward pops off a button | `stack` | like |
| Something hangs: a tag, a badge | `balloon` | tag, card, button |
| Something is final: saved, sent, locked | `book` | card, row, button |
| Still waiting | `metro` | wait |
| A quick "no": wrong code, locked button | `spring` | button, card, row |

The project may have its own in `motions/`. `get_physics_motion()` with no arguments lists those too.

## Then pick how hard it lands

Most agent-made motion fails by being too much, not too little. Start at `subtle` and go up only for a reason.

| Strength | For | A card falls |
| --- | --- | --- |
| none | Anything seen many times an hour, typing, keyboard shortcuts, hovers. Do not animate it | |
| `subtle` | Everyday interface. The default | 28 px, 3 small bounces |
| `clear` | A moment that matters: paid, shipped, finished | 55 px, 4 bounces |
| `full` | Play and celebration, as filmed | 110 px, 6 bounces |

A lower drop is really shorter and has fewer bounces, so leave the length out. The share of speed kept at each bounce stays the measured one.

## Get the CSS

- MCP: `get_physics_motion({ material: "ball", component: "card", strength: "subtle" })`
- CLI: `npx physics-anything materials ball --on card --strength subtle`
- One easing curve instead of keyframes: `format: "linear"` or `--as linear`. It works for any distance and fits an existing CSS transition. Only for motions with one moving value; the tool says so when it cannot.

## Put them in the project

1. Change the selector to match the project. Leave the keyframes as they are.
2. Keep `linear` timing. The curve is already in the numbers.
3. For `jelly`, set `--i` (0, 1, 2...) and `--count` on each item.
4. Keep the reduced-motion rule that comes with the CSS.

## Do not

- Use `full` because it looks impressive once. The user will see it a hundred times.
- Put more than one physical moment on a screen. One is memorable, five are noise.
- Use it for plain hovers and fades. The project's normal easing is right there.
- Invent a measurement, or call a made-up curve measured. If nothing fits, say so or ask for a video.
