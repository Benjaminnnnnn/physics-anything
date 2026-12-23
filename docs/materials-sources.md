# Where the materials come from

Every material in `materials.html` was measured from one of these clips on 2026-12-22 or 23. All are marked Creative Commons Attribution (reuse allowed) on YouTube. The footage is not in this repo, only the measured points.

| Material | Clip | From | How it was read | Result |
|---|---|---|---|---|
| Spinning coin | [Coin Spinning on a Table, Slow Motion](https://www.youtube.com/watch?v=LCS8kJv02D0), Mário J.R. Matos (CC BY 4.0) | four spins, resting at 32, 67, 117 and 146 s | turns timed from the coin's outline after subtracting the empty table, lean from its rim | wobbles left go with time left to the power 0.56, 0.61, 0.54, 0.54; match 99.97% or better |
| Newton's cradle | [Newton's Cradle (~1000 FPS)](https://www.youtube.com/watch?v=Fmtktph0Eqw), Self-Inquiring Universe | 0 s, seven swings | when the far ball's edge crosses fixed lines | 621 to 624 frames a round trip, keeps 97% of its speed; match to a pure swing 99.7% |
| Soft-close door | [CLIP top BLUMOTION in the daily kitchen work](https://www.youtube.com/watch?v=L7vcbtAq1u0), Blum | 10 s and 15.5 s, two doors | front edge of the door along one row of pixels | a rush, then a steady speed; match 99.8% and 99.8%, against 92% and 96% for a plain ease-out |
| Rubber ball | [Physics Ball Falling and Bounce 5 times](https://www.youtube.com/watch?v=HfnXBDOhGE0), lookang AI | 1.2 s, 3.3 s long | what moves | keeps 64%, 73%, then about 78% of its speed |
| Slapped jelly | [Hypnotic slow mo jelly](https://www.youtube.com/watch?v=OYwbouI8-Fg), Luke Slow Mo | 71.8 s, 16 s long | edge, at 7 points | wave crosses in 107 frames, one wobble is 101 to 106; pure wobble match 83% |
| Ball on a ball | [Conservation of Momentum](https://www.youtube.com/watch?v=2W3bq16f1Cw), Oliver Hector | 40.8 s, 6.6 s long | spot | leaves at 1.8 times its landing speed |
| Nudged balloon | [The Balloon (bouncing)](https://www.youtube.com/watch?v=hvnT9CFuxvU), Knock On Stuff | 3.4 s, 6.9 s long | spot | 1.007 swings a second, damping 0.0244, match 98.5% |
| Dropped book | [Dropping book and piece of paper](https://www.youtube.com/watch?v=QwCq9-kImZk), ElyriaHighPhysics | 41 s, 2 s long | spot | no bounce, slides 13% of the drop |
| Metronome | [Sound Action 094](https://www.youtube.com/watch?v=7k9N7CpLPY4), Alexander Refsum Jensenius | 4.6 s, 4 s long | what moves | 1.163 swings a second, no damping, match 96% |
| Steel spring | [Damped Harmonic Oscillator](https://www.youtube.com/watch?v=0lWG2yzqnSs), Forrest Charnock | 28.2 s, 5 s long | edge | 10.19 wobbles a second, damping 0.0164, match 98% |

## Limits

- Slow-motion clips do not state their frame rate, so the real speed of the jelly and the ball on a ball is unknown.
- The spring clip has 30 frames a second. A buzz faster than 15 a second would look slower than it is, so 10.19 could be an alias.
- The tops of some jelly waves touch the black bar in the clip, so their height is slightly understated.
- The coin's last three or four wobbles are quicker than the clip's frames, so nobody saw them. The end of the motion carries the measured rule on. The lean comes from the coin's rim, traced through the last 42 frames of the third spin. It starts near 8 degrees and fades as time left to the power 1.07 (match 83%); a rolling coin should give 0.88, and we use 1. The interface version leans 16 degrees, twice as far, so it shows on a small badge.
- The coin clip is slow motion at an unknown rate. Its last 42 frames of the third spin are inside `materials.html` and the README picture, cropped and brightened, under CC BY 4.0.
- The cradle's far ball leaves the picture at the top of its swing. That part, and the near ball, are drawn from the fitted swing. The page marks only the frames that were measured.
- The doors are measured as the camera sees them, not as an angle. A hand pushes both, so how far the rush goes (a third to 0.6 of the way, depending on where you start counting) is a choice. The steady speed after it is not.
- Interface versions settle sooner than the real things. The page shows both curves.

## Tried and left out

Sponges and squishies (hands cover them), a ruler (too fast for 25 frames a second), a first spinning coin (8 frames a second), a cat (it lands behind logs), a rainbow ball (leaves the frame), a water drop and three other Newton's cradles (computer made, or looked it).
