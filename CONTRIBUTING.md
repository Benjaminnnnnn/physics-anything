# Contributing

The most useful thing you can add is a **material**: something real, filmed and measured. You do not need to know the rest of the code.

## Set up

```bash
git clone https://github.com/Benjaminnnnnn/physics-anything
cd physics-anything
npm install              # also turns on the commit checks for this clone
npm run build && npm test
```

Needs Node 20 or newer. Auditing websites also needs Chromium: `npx playwright install chromium`.

## Add a material

1. **Film it, or find a clip** marked CC BY or CC0. Keep the camera still and the background plain. Fast things need a high frame rate.
2. **Measure it.** Open `materials.html`, choose *Film your own* and click the thing that moves. This part is experimental, so check the reading against the clip.
3. **Copy the closest folder** in `src/physics/materials/` and add it to the list in `index.ts`. `ball` is a good start. It holds:
   - `measured.json`: the clip, its author and license, where to look, one point per frame, and the numbers read from them. `node scripts/measure.mjs your-id` fills in the points.
   - `footage.avif`: the real frames, cut by `node scripts/footage.mjs your-id` (needs ffmpeg). Keep faces and other people out of the crop.
   - `motion.ts`: turns the numbers into motion.
4. **Add a check** to `tests/measured.test.mjs` that works your numbers out from the points. Then add what the chart should draw to `CHARTS` in `site/motion/chart.js`, and run `npm run materials`, which builds the page and the list of sources.
5. **Try it:** `npm run build && node dist/cli.js materials your-id`
6. **Record its picture:** `npm run media -- your-id` (needs ffmpeg).

`facts` holds only what the clip shows. If something could not be measured, say so. That honesty is the point of the project.

Wanted: sponge or foam, a ruler on a table edge (240 frames a second), a cat landing, a water drop.

## Commits and pull requests

- Commits follow [Conventional Commits](https://www.conventionalcommits.org): `feat(physics): add foam material`. A hook checks this, and so does CI.
- `main` is a straight line. Rebase, do not merge: `git fetch origin && git rebase origin/main`.
- Pull requests are squashed, so the PR title becomes the commit on `main`.
- Coding agents are welcome. They follow [AGENTS.md](AGENTS.md).

## Releases

Nobody writes a changelog or picks a version by hand. Each merge to `main` updates one open pull request, "chore(main): release ...", with the next version and what changed. Merge it when you want to ship. That tags the version and publishes the GitHub release. If GitHub says it is blocked, close and reopen it: checks do not start by themselves on a pull request a workflow opened.

- `fix` raises the last number, `feat` the middle one. `docs`, `ci`, `chore` and the like do not cause a release.
- npm: publish the first version by hand (`npm publish --access public`). Then on npmjs.com, add this repo and `release.yml` as a trusted publisher for the package, and run `gh variable set NPM_PUBLISH --body true`. Later releases publish themselves, with no token stored.

## Maintainers: run once after creating the GitHub repo

```bash
R=Benjaminnnnnn/physics-anything
gh api -X PATCH repos/$R -F allow_merge_commit=false -F allow_rebase_merge=false -F delete_branch_on_merge=true \
  -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=PR_BODY
gh api repos/$R/rulesets --input .github/rulesets/main.json
gh api -X POST repos/$R/pages -f build_type=workflow      # the website
gh api -X PUT repos/$R/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true   # lets release.yml open its pull request
gh repo edit $R --homepage https://benjaminnnnnn.github.io/physics-anything/ --add-topic agent-skills,claude-skills,claude-code,mcp,ai-agents,physics,physics-animation,spring-animation,animation,motion-design,css-animation,ui-animation
```
