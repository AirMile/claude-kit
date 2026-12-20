# A website that is heavy to draw

A page that seems to stand still can keep the graphics chip busy all day. This fills in the steps of
`SKILL.md` for that case.

- **Can it be measured** (§ 0): `node "${CLAUDE_SKILL_DIR}/scripts/gpu-cost.js" check`, from the
  project root. Exit 3 → say what is missing and stop before any edit. A frame rate is no substitute.
- **Workload** (§ 1): the page the user names plus one plain page of the same site; none named → the
  home page and the page with the most motion or glass. Formats: the user's screen, the largest one
  (`5k`: cost grows with the number of pixels) and `phone`. Phases: `rest` always, it runs all the
  time; `hover` with `after` when something follows the mouse; `scroll` when the complaint is about
  scrolling. Old and new production build each on their own free port.
- **Baseline** (§ 2): the script measures the first arm twice per round and reports the noise itself.
- **Where** (§ 3): one experiment with the old build and, per suspect, an arm that switches off one
  effect (`css` or `js`): the endless animations, the glass, the blend layer, the canvas, the video.
  Three rounds find the big one, they prove nothing, also not that a page has no problem. Check that
  the effect was gone: the count under `on screen`, for a canvas the screenshot (a blocked canvas is
  still counted). A shared cause is common: every step of an animation makes the browser redo the
  glass, blur or blend that lies over it.
- **Change** (§ 4): endless work first. Stop motion off screen, in a hidden tab, behind something
  opaque or left running after the mouse is gone. Drop a blur over something already soft. A slow
  drift does not need every frame, but not with CSS `steps()` without looking in Safari too: there it
  can move the work to the main thread. A smaller canvas scaled up where the picture is soft anyway.
  Never make an automatic quality brake kick in sooner.
- **Prove** (§ 5): a run with only the original and the final build, six rounds, all formats and
  phases. Only the verdict `lighter` counts; `no difference shown` → at most one more run with twelve
  rounds. `heavier` in any phase or format sends the change back, also when rest won. `unfair`,
  `no samples` or `samples missing` is no answer: solve it and run again, or name that phase as not
  proven. Then `compare` old and new, also with reduced transparency and reduced motion when the site
  has rules for them, and look at the screenshots yourself. Pixels show moments, not smoothness:
  watch the animation in both builds, and after a change of tempo ask the user to look once.
- **Report** (§ 6): GPU ms per second per page and format. Not proven: no real phone, no Safari cost,
  no 120 or 144 Hz screen, unless the user tried it.

## The script

```bash
node "${CLAUDE_SKILL_DIR}/scripts/gpu-cost.js" measure <experiment.json>   # cost
node "${CLAUDE_SKILL_DIR}/scripts/gpu-cost.js" compare <experiment.json>   # same picture?
```

The unit is milliseconds of GPU work per second, of the script's own headless Chrome only: 100
means the chip is busy a tenth of the time. Needs a Mac with Apple Silicon, Google Chrome and
Playwright (the project's, or global). Run it from the project root. Exit 0 done, 1 an arm is
proven heavier than the first, 2 mistake in the experiment, 3 cannot measure here.

## The experiment file

Keep it in a temporary folder, never in the repo; samples and screenshots land next to it.

```json
{
  "arms": {
    "old": { "url": "http://localhost:4101" },
    "new": { "url": "http://localhost:4102" },
    "no-glass": {
      "url": "http://localhost:4101",
      "css": "*,*::before,*::after{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}"
    },
    "no-webgl": {
      "url": "http://localhost:4101",
      "js": "const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl|webgpu/.test(t) ? null : g.call(this, t, ...a) }"
    }
  },
  "pages": {
    "home": { "path": "/" },
    "cards": { "path": "/", "at": "#cards", "ready": "canvas" },
    "solid": {
      "path": "/",
      "media": { "prefers-reduced-transparency": "reduce" }
    }
  },
  "formats": ["5k", "laptop", "phone", [1728, 1117, 2]],
  "phases": ["rest", "hover", "after", "scroll"],
  "rounds": 6,
  "probe": "document.documentElement.dataset.quality"
}
```

- `arms`: the first one is what the rest is held against. `css` is added after loading, `js` runs
  before the page's own scripts. Hiding a canvas with `css` does not stop the script that draws it.
- `pages`: `at` scrolls that element to the middle, `ready` waits for it, `media` sets a preference.
- `formats`: `phone`, `tablet`, `laptop`, `fullhd`, `ultrawide`, `5k`, or `[width, height, pixel
ratio, touch]`.
- `phases`: `rest` nothing happens, `hover` the mouse circles, `after` 6 seconds after it stopped,
  `scroll` down and back up. Touch formats skip the two mouse phases.
- `probe`: for a site that lowers its own quality on slow machines, an expression that returns the
  current step, read at the start and the end of every phase (a drop that recovers within one phase
  stays unseen). More than one step in a phase of one round → `unfair` for that phase, and the
  output lists all steps. Then two things: pin the step in every arm (with `js`) to compare the
  cost, and see in that list whether the new build drops in an earlier phase or further than the
  old one. It does → not a gain, whatever the pinned run says.
- `compare` also reads `moments` (ms, default `[1000, 20000]`: where every endless animation is
  paused) and `takes` (default 3 fresh loads per arm).

One sample takes about 8 seconds at rest and 25 with all phases; samples = rounds × pages ×
formats × (arms + 1). Over 5 minutes → run it in the background, and run nothing else meanwhile:
no build, no test, no other browser test. Start with few pages and formats.

## Reading the cost

- The script runs the first arm twice per round and changes the order every round. `noise` is how
  far those two identical runs lie apart; 20% is normal, because the chip changes its clock speed.
- `lighter` and `heavier` need six rounds, at least 5 of 6 outside both runs of the first arm, and a
  change larger than the noise. Anything else is `no difference shown`: not "a small gain".
- Prove a change in a run with only the old and the new build. On a real site, a run with five arms
  showed 8% (within the noise) for a change that gave 39% in 12 of 12 rounds on its own.
- `not measurable`: under 1 ms per second in the first arm. Not the same as free: a plain layer that
  only moves or changes colour costs nothing in this headless Chrome, while a real screen still has
  to put it together. Say "not measurable here", never "no work".
- `n samples missing`: the GPU counter was reset in those rounds and the rest is too few for a
  verdict. Run again.
- Never compare numbers from two separate runs, only arms inside one run.
- `on screen` counts what was visible at the start: use it to find suspects and to check an arm. Two
  counts with a `|` mean that it was not the same in every round.

## Reading the pictures

- `closest` is the best matching pair of screenshots. `odd one out` is the one without a good match in
  the other arm: a state that only one of the two builds reached. The first arm is also held against
  itself, because pages can settle in more than one state.
- Same picture: both within about 4 of 255.
- Higher → first set `takes` to 8 and run again: each build may have landed in another state by
  chance.
- Still higher → look at both screenshots at the place in `box` and find in the code what decides
  it. `closest` means the two never matched; only `odd one out` means one state is new or gone.
  Not explained → not proven.
- Motion drawn by a script (canvas, WebGL) cannot be paused, so there `odd one out` is also high for
  the first arm itself: judge those by eye.
- Safari draws differently: open the changed page in Playwright's WebKit for the picture. Its cost
  cannot be measured this way.
