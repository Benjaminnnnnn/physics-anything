---
name: physics-film
description: Turns a video of a real thing into a reusable UI motion saved in the project. Use when the user gives a video or clip as a motion reference, or says "make it move like this", "copy this movement" or "close like the door in door.mov". Works best on bounces, drops and slides.
license: MIT
---

# Make a motion from a video

**Related skills:** if no video is needed, **physics-motion** has seven motions ready to use.

Needs Chromium once: `npx playwright install chromium`. iPhone videos also need ffmpeg. Only use footage the user made or may use.

## Steps

1. **Look for one that exists.** `get_physics_motion()` lists what is saved in `motions/`.
2. **Get the sheet of frames.** `film_motion({ clip: "door.mov" })`. If the motion starts late, add `start` in seconds.
3. **Point at the thing.** Pick a frame where it is sharp and read its position off the rulers: `film_motion({ clip: "door.mov", at: [180, 95], frame: 7, name: "door" })`. For something soft, point right on its edge.
4. **Check the second sheet.** The red circle must be on the thing in every frame. If it slips off, point again on a sharper frame, or set `follow`:

   | `follow` | For |
   | --- | --- |
   | `colour` | one bright thing |
   | `patch` | a solid thing |
   | `mover` | something small and fast |
   | `edge` | something soft |

5. **Use it like any material.** `get_physics_motion({ material: "door", component: "card", durationMs: 600 })`. It works on a card, a row or a button, at any length.
6. **Compare it with the clip** and tell the user what differs. Start, rest and rhythm should match. Size and length will not, because interface motion is smaller and shorter.

Commit `motions/` so the next person can use it.

Without MCP:

```bash
npx physics-anything film door.mov                                       # prints where the sheet is
npx physics-anything film door.mov --at 180,95 --frame 7 --name door     # saves motions/door.json
npx physics-anything materials door --on card --ms 600
```

## When it says `unsure`

It was not saved, because the reading may be wrong. Tell the user why, and what to film instead: phone standing still, one object, plain background, slow motion for anything quick.

Use `force` only if the circle holds in every frame, and then say the numbers are rough. Jelly, pendulums and springs often fail.
