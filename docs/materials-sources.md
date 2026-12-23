# Where the materials come from

Each material is a folder in [`src/physics/materials`](../src/physics/materials) with the points measured in every frame, the real frames that are shown, and the code that turns the numbers into motion. `npm run materials` writes this table from those folders, and `npm test` works every number out again from the points.

<!-- materials -->
| Material | Clip | By | License | Measured |
| --- | --- | --- | --- | --- |
| [Spinning coin](../src/physics/materials/coin) | [4K Free Stock Footage: Coin Spinning on a Table, Slow Motion](https://www.youtube.com/watch?v=LCS8kJv02D0&t=98s) | Mário J.R. Matos | CC BY | wobbles left: time left to the power 0.56; same in four spins: 0.53 to 0.61; match to that rule: 99.9%; lean with ten wobbles left: about 8°; real speed: unknown, slow motion |
| [Nudged balloon](../src/physics/materials/balloon) | [The Balloon (bouncing)](https://www.youtube.com/watch?v=hvnT9CFuxvU&t=3s) | Knock On Stuff | CC BY | swings per second: 1.0; swing kept each time: 86%; match to a pure swing: 98% |
| [Newton's cradle](../src/physics/materials/cradle) | [Newton’s cradle slo mo](https://commons.wikimedia.org/wiki/File:Newton%E2%80%99s_cradle_slo_mo.webm) | Nigos | CC BY-SA 3.0 | swing kept per round trip: 92%; time per round trip: the same within 1%; real speed: unknown, slow motion |
| [Metronome](../src/physics/materials/metro) | [Sound Action 094 - Metronome](https://www.youtube.com/watch?v=7k9N7CpLPY4&t=4s) | Alexander Refsum Jensenius | CC BY | swings per second: 1.17; swing lost each time: none; match to a pure swing: 98% |
| [Steel spring](../src/physics/materials/spring) | [Damped Harmonic Oscillator](https://www.youtube.com/watch?v=0lWG2yzqnSs&t=28s) | Forrest Charnock | CC BY | wobbles per second: 10.2; wobble kept each time: 89%; match to a pure spring: 98% |
| [Dropped book](../src/physics/materials/book) | [Dropping book and piece of paper](https://www.youtube.com/watch?v=QwCq9-kImZk&t=41s) | ElyriaHighPhysics | CC BY | bounce: none seen; slide after landing: a third of the drop; real length: 0.7 s |
| [Soft-close door](../src/physics/materials/door) | [CLIP top BLUMOTION in the daily kitchen work](https://www.youtube.com/watch?v=L7vcbtAq1u0&t=10s) | Blum | CC BY | way covered by the rush: about half; speed after that: steady, it does not ease out; match, two doors: 99% or better; the same doors, ordinary ease-out: 95% and 97%; time to shut: a little over 2 s |
| [Slapped jelly](../src/physics/materials/jelly) | [Hypnotic slow mo jelly](https://www.youtube.com/watch?v=OYwbouI8-Fg&t=72s) | Luke Slow Mo | CC BY | time to cross: about 1 wobble; height kept per wobble: about half; match to one travelling wave: 82%; real speed: unknown, slow motion |
| [Rubber ball](../src/physics/materials/ball) | [Physics Ball Falling and Bounce 5 times](https://www.youtube.com/watch?v=HfnXBDOhGE0&t=1s) | lookang AI | CC BY | speed kept, first bounce: 64%; second bounce: 73%; third and fourth: 78% |
| [Ball on a ball](../src/physics/materials/stack) | [Conservation of Momentum - Bounce Experiment [SLOW MOTION]](https://www.youtube.com/watch?v=2W3bq16f1Cw&t=40s) | Oliver Hector | CC BY | speed leaving, against landing: about 1.75 times; height it reaches: about 3 times the drop; real speed: unknown, slow motion |
<!-- /materials -->

## Limits

- Slow-motion clips do not state their frame rate, so the real speed of the jelly and the ball on a ball is unknown.
- The spring clip has 30 frames a second. A buzz faster than 15 a second would look slower than it is, so 10.19 could be an alias.
- The ball-on-ball clip is too short to show the fall curving, so the size of the drop is unknown. The height it reaches is worked out from the two speeds.
- The tops of some jelly waves touch the black bar in the clip, so their height is slightly understated.
- The coin's last three or four wobbles are quicker than the clip's frames, so nobody saw them. The end of the motion carries the measured rule on. The lean comes from the coin's rim, traced through the last 42 frames of the third spin. It starts near 8 degrees and fades as time left to the power 1.07 (match 83%); a rolling coin should give 0.88, and we use 1. The interface version leans 16 degrees, twice as far, so it shows on a small badge.
- The coin clip is slow motion at an unknown rate. We show the last 42 frames of the third spin.
- The frame of the cradle hides its balls in the middle of the swing. We measured the end balls where they come clear of it, so the middle comes from the fitted swing. The page marks only the frames that were measured.
- The doors are measured as the camera sees them, not as an angle. A hand pushes both, so how far the rush goes (a third to 0.6 of the way, depending on where you start counting) is a choice. The steady speed after it is not.
- The frames are real. We cropped them, removed noise, corrected the color and sharpened them with the filters listed in each folder. Nothing was drawn in or generated. The rubber ball, the ball on a ball and the door were filmed small, so they stay softer than the rest.
- Every clip keeps its own license. The cradle's frames are CC BY-SA 3.0, so pictures made from them must be shared under it too.
- Interface versions settle sooner than the real things. The page shows both curves.

## Tried and left out

Sponges and squishies (hands cover them), a ruler (too fast for 25 frames a second), a first spinning coin (8 frames a second), a cat (it lands behind logs), a rainbow ball (leaves the frame), a water drop and three other Newton's cradles (computer made, or looked it).
