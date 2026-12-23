<div align="center">

<h1>physics-anything</h1>

<p><b>Film it. Measure it. Ship it as UI motion.</b><br>
Real-world physics for your coding agent.</p>

<img src="assets/hero.gif" width="100%" alt="Real footage of a coin spinning to a stop. Its wobble is measured frame by frame, getting quicker as it stops. A "task finished" badge lands with the same wobble.">
<br><sub>Footage: <a href="https://www.youtube.com/watch?v=LCS8kJv02D0">Mário J.R. Matos</a>, CC BY, cropped and color corrected.</sub>

<p>
<a href="https://github.com/Benjaminnnnnn/physics-anything/actions/workflows/ci.yml"><img src="https://github.com/Benjaminnnnnn/physics-anything/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
<a href="https://github.com/Benjaminnnnnn/physics-anything/releases"><img src="https://img.shields.io/github/v/release/Benjaminnnnnn/physics-anything?color=1b1f24" alt="Latest release"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-1f55c4" alt="MIT license"></a>
<a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/add_a-material-c8321f" alt="Add a material"></a>
</p>

<p><a href="https://benjaminnnnnn.github.io/physics-anything/"><b>Try it in your browser</b></a> · <a href="#install">Install</a> · <a href="#materials">Materials</a> · <a href="#use-it">Use it</a> · <a href="#film-your-own">Film your own</a> · <a href="#audit-a-site">Audit a site</a> · <a href="CONTRIBUTING.md">Contribute</a></p>

</div>

Ask an agent for "a nice bounce" and it guesses a curve. physics-anything gives it one measured from a real object on video, as plain CSS. The materials are matched to the moments AI apps are made of: thinking, handing over, finishing, refusing, opening a document.

## Install

**Claude Code**, skills and tools together:

```bash
/plugin install physics-anything --marketplace Benjaminnnnnn/physics-anything
```

**Cursor, Codex or any MCP client:**

```json
{ "mcpServers": { "physics-anything": { "command": "npx", "args": ["-y", "physics-anything", "mcp"] } } }
```

**Only the skills**, for any agent that reads them: `npx skills add Benjaminnnnnn/physics-anything`

**Only the terminal:** `npx physics-anything materials`

### Skills

| Skill | Say something like |
| --- | --- |
| [`physics-motion`](skills/physics-motion/SKILL.md) | "Make the task finished notice land like a rubber ball" |
| [`physics-film`](skills/physics-film/SKILL.md) | "Make the drawer close like the door in door.mov" |
| [`physics-audit`](skills/physics-audit/SKILL.md) | "Find out why this menu stutters, and fix it" |

## Use it

Say what should happen. The agent picks the material and writes the CSS.

<img src="assets/agent.gif" width="100%" alt="A prompt asks for the "task finished" notice to land like a rubber ball. The agent calls get_physics_motion, receives CSS keyframes, and the notice bounces into place.">

Or do it by hand:

```bash
npx physics-anything materials ball --on card
npx physics-anything materials ball --on card --strength full     # subtle, clear or full
npx physics-anything materials ball --on card --as linear         # one easing curve, for a transition
```

**It starts subtle.** Turning it down is not a fudge: the ball falls from lower, so it bounces less and settles sooner, the way a real one does. The share of speed it keeps at each bounce is always the measured one.

You get CSS with no library to install. It animates only `transform` and `opacity` (or `translate` and `rotate` as a curve), and turns off for people who ask for reduced motion.

### Next to the default

<img src="assets/before-after.gif" width="100%" alt="Two notices drop at the same moment. The one using default ease slides to a stop. The rubber ball one bounces and settles.">

### Does an agent need it?

<img src="assets/compare.gif" width="100%" alt="The same request with and without physics-anything. Without it the notice bounces for two and a half seconds and the panel eases out. With it the notice settles in half a second and the panel glides shut.">

Same agent, same request, first run of three. On its own it writes decent physics, but it guesses the numbers and overdoes it: its notice took 2.5 seconds to settle, ours 0.54. It eased the door out every time, while real soft-close doors glide at a steady speed. For a spring, we add little. [Every run and the numbers](evals/compare/README.md)

## Materials

Red is what the camera measured. Beside it, the same motion at work in an AI app.

<table>
<tr>
<td width="50%"><img src="assets/materials/coin.gif" width="100%" alt="Spinning coin beside a wobbling "task finished" badge"><br><b>Spinning coin</b> <code>coin</code><br>Most things slow down as they stop. A coin speeds up.<br><i>For long work that comes to rest: an agent finishing its task.</i></td>
<td width="50%"><img src="assets/materials/door.gif" width="100%" alt="Cupboard door closing beside a document sliding in next to a chat"><br><b>Soft-close door</b> <code>door</code><br>Rushes in, then glides shut at one steady speed. It does not ease out.<br><i>For things that slide in and stay: a document beside the chat.</i></td>
</tr>
<tr>
<td><img src="assets/materials/cradle.gif" width="100%" alt="Newton's cradle beside a row of agents"><br><b>Newton's cradle</b> <code>cradle</code><br>Keeps 92% of its swing each round trip.<br><i>For work passed along: one agent hands over to the next.</i></td>
<td><img src="assets/materials/ball.gif" width="100%" alt="Rubber ball beside a "research finished" notice bouncing in"><br><b>Rubber ball</b> <code>ball</code><br>Keeps 64% of its speed on the first bounce, 73% on the second.<br><i>For things that drop in: a finished task, a new message.</i></td>
</tr>
<tr>
<td><img src="assets/materials/jelly.gif" width="100%" alt="Slapped jelly beside a voice bar passing a wave along"><br><b>Slapped jelly</b> <code>jelly</code><br>The wave takes about one wobble to cross.<br><i>For a group that reacts together: a voice bar, a list of sources.</i></td>
<td><img src="assets/materials/stack.gif" width="100%" alt="A small ball riding a big one, beside a thumbs-up button throwing off a plus one"><br><b>Ball on a ball</b> <code>stack</code><br>The small one leaves about 1.75 times faster than it landed.<br><i>For a little reward: a thumbs-up on an answer.</i></td>
</tr>
<tr>
<td><img src="assets/materials/balloon.gif" width="100%" alt="Nudged balloon beside a swinging attached file"><br><b>Nudged balloon</b> <code>balloon</code><br>Keeps 86% of each swing.<br><i>For things that hang: an attached file, a context tag.</i></td>
<td><img src="assets/materials/book.gif" width="100%" alt="Dropped book beside a saved memory that lands dead"><br><b>Dropped book</b> <code>book</code><br>No bounce. Slides a third of the drop.<br><i>For things that are final: a plan approved, a memory saved.</i></td>
</tr>
<tr>
<td><img src="assets/materials/metro.gif" width="100%" alt="Metronome beside a thinking indicator"><br><b>Metronome</b> <code>metro</code><br>1.17 swings a second, and never settles.<br><i>For waiting: the model is thinking.</i></td>
<td><img src="assets/materials/spring.gif" width="100%" alt="Steel spring beside a refused button that buzzes"><br><b>Steel spring</b> <code>spring</code><br>Buzzes 10 times a second.<br><i>For a quick "no": an action that is not allowed.</i></td>
</tr>
<tr>
<td align="center" colspan="2"><h3>Yours?</h3>Foam, a flicked ruler, a cat landing.<br>A steady phone is enough to start.<br><br><a href="CONTRIBUTING.md#add-a-material"><b>Add a material</b></a></td>
</tr>
</table>

Every material links to its clip, and says what we could not measure: [where the materials come from](docs/materials-sources.md).

## Film your own

**In the browser:** [open the page](https://benjaminnnnnn.github.io/physics-anything/#film), drop in a video and click the thing that moves. No footage? It has a sample. Your video stays on your device.

**Send it to someone:** every motion has a link that replays it, and a button that saves it as a video beside the interface it moves. Both are made in your browser. The link carries the motion, not your video.

**With your agent:** give it a clip and say what should move that way.

> Make the drawer close like the door in door.mov.

It looks at the frames, points at the door, checks what was followed and saves the motion in `motions/`. From then on it works like a built-in material, on any part and at any length. By hand it is:

```bash
npx playwright install chromium
npx physics-anything film door.mov                               # a sheet of frames with rulers
npx physics-anything film door.mov --at 180,95 --name door       # follows it, saves motions/door.json
npx physics-anything materials door --on card --ms 600
```

iPhone videos need ffmpeg here. A reading that may be wrong is not saved, and it tells you why. This part is experimental. It reads clean clips well. On ten real clips it was right about half the time, and it warned us every time it was wrong. We tuned it on those same clips, so yours may do worse. Bounces, drops and slides work best. Jelly, pendulums and springs often fail. [How we score it](evals/film/README.md).

## Audit a site

The same package can open a real page, find motion that stutters, shifts the layout or ignores reduced motion, and give your agent the fix.

<img src="assets/audit.gif" width="100%" alt="The bundled demo app before and after fixing. The score goes from 0 to 100.">

```bash
npx playwright install chromium                          # once
npx physics-anything audit https://your-site.com --prompt
npx physics-anything demo --open                         # the example above
```

That recording is our own demo app, broken on purpose. [Everything the auditor does](docs/auditing.md).

## How it works

```text
clip  ->  follow the object  ->  fit the physics  ->  few keyframes  ->  CSS
```

Each material is a folder in [`src/physics/materials`](src/physics/materials): the points measured in every frame, the real frames, and a short formula that turns the numbers into motion. Curves are reduced to the fewest keyframes that stay within about a third of a pixel.

## Contributing

A material is one small folder, and the best first contribution. [Start here](CONTRIBUTING.md), or pick a [good first issue](https://github.com/Benjaminnnnnn/physics-anything/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22). Agents are welcome too: [AGENTS.md](AGENTS.md).

Questions and ideas go in [Discussions](https://github.com/Benjaminnnnnn/physics-anything/discussions). What changed is in [Releases](https://github.com/Benjaminnnnnn/physics-anything/releases).

## License

[MIT](LICENSE). Clips belong to their authors and are credited in [materials-sources](docs/materials-sources.md).
