<!-- Title: a Conventional Commit, like "feat(physics): add foam material". It becomes the commit on main. -->

## What changes for the user

<!-- One or two sentences. What can someone do now, or what stopped going wrong? -->

Closes #

## See it move

<!-- Changed any motion or UI? Drop in a short recording or GIF, before and after. Otherwise write "No visible change". -->

| Before | After |
| --- | --- |
|  |  |

## How you checked it

<!-- Commands you ran and what they printed. Say what you did not check. -->

```
npm run typecheck && npm run build && npm test
```

- [ ] Those three pass
- [ ] Animates only `transform` and `opacity`, and stops for `prefers-reduced-motion`
- [ ] Docs match the new behaviour
- [ ] Rebased on `main`, one topic, no merge commits

<details>
<summary><b>Adding a material?</b> Fill this in too</summary>

- **Clip:** <!-- link, start time, author -->
- **License:** <!-- CC BY, CC0, or "I filmed it" -->
- **Frame rate:** <!-- and whether it is slow motion -->
- **How it was measured:**
- **How well it fits:** <!-- match %, or measured against drawn -->
- **What we could not tell from the clip:**

- [ ] Every number in `facts` comes from this clip, none are guesses
- [ ] `npm run materials` was run, and the footage shows no faces

</details>

<details>
<summary><b>Written with a coding agent?</b></summary>

Welcome here. Name the agent, and confirm you read the diff and watched the motion yourself.

</details>
