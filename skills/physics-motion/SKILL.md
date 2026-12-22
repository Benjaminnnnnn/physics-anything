---
name: physics-motion
description: Gives measured CSS keyframes for how real things move (rubber ball, jelly, balloon, dropped book, metronome, steel spring, ball on a ball). Use when adding or improving a UI animation, or when the user wants something to bounce, wobble, swing, drop, shake, or feel physical, heavy or alive. Not for plain hovers and fades.
license: MIT
---

# Make UI move like a real thing

**Related skills:** to copy the motion in a video, use **physics-film**. To check or fix motion that already exists, use **physics-audit**.

## Pick a material by what the moment means

| Moment | Material | Fits |
| --- | --- | --- |
| Something drops in: a notice, a new card | `ball` | card, row, button |
| A group reacts together | `jelly` | row, list, button |
| A small reward pops off a button | `stack` | like |
| Something hangs: a tag, a badge | `balloon` | tag, card, button |
| Something is final: saved, sent, locked | `book` | card, row, button |
| Still waiting | `metro` | wait |
| A quick "no": wrong code, locked button | `spring` | button, card, row |

The project may have its own in `motions/`. `get_physics_motion()` with no arguments lists those too.

## Get the keyframes

- MCP: `get_physics_motion({ material: "ball", component: "card", durationMs: 900 })`
- CLI: `npx physics-anything materials ball --on card --ms 900`

## Put them in the project

1. Change the selector to match the project. Leave the keyframes as they are.
2. Keep `linear` timing. The curve is already in the numbers.
3. For `jelly`, set `--i` (0, 1, 2...) and `--count` on each item.
4. Keep the reduced-motion rule that comes with the CSS.

## Do not

- Put more than one physical moment on a screen. One is memorable, five are noise.
- Use it for plain hovers and fades. The project's normal easing is right there.
- Invent a measurement, or call a made-up curve measured. If nothing fits, say so or ask for a video.
