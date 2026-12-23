# With and without physics-anything

The same page and the same request, given to the same agent (Claude Sonnet 5.6 in Claude Code), three times each way. The request names the real thing, such as "bounce to rest like a real rubber ball", and never mentions this project. Every run is in `runs/`, good or bad.

```bash
npm run build:server
node evals/compare/score.mjs      # measure the runs kept here
node evals/compare/run.mjs 3      # make missing runs. Uses your Claude plan or API credit
```

## Results, 2026-12-23

| | Without | With | In the footage |
| --- | --- | --- | --- |
| Ball: speed kept, bounce 1 then 2 | 70%, 70% in all three | 64%, 73% | 64%, 73% |
| Ball: time to settle | 2.5 to 2.8 s | 0.54 s | |
| Door: speed near the end, against the middle | 9 to 12%, it eases out | 102%, it glides | steady |
| Door: length | 0.9 to 1.0 s | 0.45 s | a little over 2 s |
| Coin: gets quicker as it stops | yes, over 2.2 to 2.4 s | yes, over 0.72 s | yes |
| Spring: wobbles a second | 11 to 12 | 10.9 | 10.2 |
| Spring: kept each wobble | 43 to 47% | 25% | 89% |
| Moves despite reduced motion | 2 of 12 | 0 of 12 | |

With the skill installed, the agent found it and chose the right material in all 12 runs.

## What this does and does not show

- **The agent alone is good at physics.** Asked for a real ball, it wrote gravity and bounces by itself. Its coin tips in 3D, which ours does not.
- **It does not know the measurements.** It gave the door the usual ease-out every time. Real soft-close doors glide at a steady speed.
- **It overdoes it.** Its notice took about five times longer to settle.
- **For the spring we add little.** Both fade out sooner than the real one, ours even more.
- The numbers with the skill match the footage because the skill hands them over. That is the point of it, but it is not independent proof.
- Four requests, three runs, one model. Whether people prefer the result was not tested.
