# Scoring "Film your own"

Does the page read motion correctly, and does it say so when it might be wrong? These clips are rendered in Blender, so the true motion is known in every frame. The scorer runs `src/reader`, the same code the page and the CLI use.

```bash
# 1. Render the clips once (about 12 minutes in one go; pass case ids to split the work). They go in .motion-lab, which git ignores.
blender -b --factory-startup -P evals/film/render.py -- "$PWD/.motion-lab/film-clips"
# 2. Score. -v lists every reading and its warning.
node evals/film/score.mjs
node evals/film/score.mjs --hidden
node evals/film/score.mjs --real      # needs footage in .motion-lab/film-real, see real.json
# Watch the clips in Blender
blender --factory-startup -P evals/film/view.py -- "$PWD/.motion-lab/film-clips"
```

`cases.json` lists the clips. Look at the `tune` set as much as you like while changing the reader. Only score the `hidden` set, and add new hidden clips if you ever tune on it.

A reading counts as wrong if it drifts from the object by more than 10% of the travel, names the wrong kind of motion, gives a number more than 10% out, or loses more than a fifth of the clip.

## Results, 2026-12-22

Three clicks on each clip. The ten real clips are nine reusable ones from YouTube and one handheld iPhone clip, marked by eye (see `real.json`). "Before" is the same day, without following the colour or timing the floor hits.

| | Hidden rendered, before | Hidden rendered, now | Real, before | Real, now |
|---|---|---|---|---|
| Suggestion right | 21 of 27 | 24 of 27 | 7 of 30 | 16 of 30 |
| Suggested the right reading when there was one | 21 of 26 | 26 of 26 | 7 of 14 | 16 of 20 |
| Wrong suggestion shown without a warning | 0 of 18 | 1 of 12 | 0 of 23 | 0 of 14 |
| Right suggestion that got a warning anyway | 5 of 21 | 2 of 27 | 6 of 7 | 5 of 16 |

It still fails on real jelly, a steel spring, a pendulum and a hanging spring. The one silent mistake is `h-bad-fast`, a shake too fast for the frame rate. It was left alone, because fixing it would mean tuning on a hidden clip.

## What this does not show

- The real clips were used to improve the reader, so their score is not a fair test any more. It needs fresh footage nobody tuned on.
- Three clicks on one clip are not three independent tests. 12 wrong hidden suggestions is too few to say how often a mistake slips through.
- The same author wrote the hidden clips and the reader, so they are fairer than the tuning set but not independent.
- The real set is small, has one phone clip, and its marks are only good to about 2 px. One more clip (a wide pendulum) was dropped because the weight could not be seen well enough to mark.
