---
name: physics-motion
description: Gives measured CSS keyframes for how real things move (rubber ball, spinning coin, soft-close door, Newton's cradle, jelly, balloon, dropped book, metronome, steel spring, ball on a ball). Use when adding or improving a UI animation, or when the user wants something to bounce, wobble, swing, drop, shake, or feel physical, heavy or alive. Covers AI app moments such as thinking, agent hand-off, task finished, refused action, document panel, voice, sources, feedback. Not for plain hovers and fades.
license: MIT
---

# Make UI move like a real thing

**Related skills:** to copy the motion in a video, use **physics-film**. To check or fix motion that already exists, use **physics-audit**.

## Pick a material by what the moment means

| Moment | In an AI app | Material | Fits |
| --- | --- | --- | --- |
| Something drops in | An agent's "finished" notice, a new message | `ball` | card, row, button |
| Something slides in and stays | A document opens beside the chat, a sidebar | `door` | panel, card, row |
| Long work comes to rest | A task that ran for minutes is done | `coin` | badge, button, card |
| Something is passed along a row | One agent hands over to the next | `cradle` | row |
| A group reacts together | A voice bar starts listening, sources arrive | `jelly` | row, list, button |
| A small reward pops off a button | Thumbs-up on an answer | `stack` | like |
| Something hangs | An attached file, a context tag, a tooltip | `balloon` | tag, card, button |
| Something is final | A plan approved, a memory saved, tests pass | `book` | card, row, button |
| Still waiting | The model is thinking | `metro` | wait |
| A quick "no" | An action that is not allowed, a locked button | `spring` | button, card, row |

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

## In an AI app, leave these still

- **Text while it streams.** People are reading it.
- **Each step of a running agent.** There may be forty. Move only the last one, when the work is done.
- **A question that asks for permission.** Show it at once and hold it still, so nobody clicks something that is moving. Use `spring` only after the answer is no.
- **Work nobody watched.** If the page was in the background when the task finished, show the result, do not replay the landing.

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
