---
name: perf
description: Find and cut what makes a website heavy to draw (GPU work at rest, on hover and while scrolling, from animation, glass, video or WebGL) by measuring one effect at a time, with the look proven unchanged. Use when a site stutters, heats the laptop, spins the fan or is slow on a large screen, and with /perf [page]. Not for load time or Lighthouse (/audit), nor for a redesign.
argument-hint: "[page or component | nothing for the whole site]"
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/scripts/gpu-cost.js" *)
---

# Perf

A page that seems to stand still can keep the graphics chip busy all day. Guessing at the cause
goes wrong: the effect that looks heavy often is not. So: measure where the work is, change one
thing, measure again, prove nothing looks different. Read
[references/measurement.md](references/measurement.md) before the first experiment.

## 0. Can it be measured here

`node "${CLAUDE_SKILL_DIR}/scripts/gpu-cost.js" check`, from the project root. Exit 3 → say what
is missing and stop before any edit: install nothing without a yes, and never put a frame rate or
an estimate in place of the measurement. Reading the code for suspects is still fine, named as
unmeasured.

## 1. Target

- **Pages**: the one the user names, plus one plain page of the same site as a contrast. None
  named → the home page and the page with the most motion or glass.
- **Formats**: the user's screen, the largest one (`5k`: cost grows with the number of pixels) and
  `phone`.
- **Phases**: `rest` always, it runs all the time. `hover` when something follows the mouse (with
  `after`: does it stop?), `scroll` when the complaint is about scrolling.
- **Builds**: production builds only. Keep the unchanged one until the end, built outside the
  working tree (`git worktree add --detach`, removed at the end), on its own free port. Stop only
  servers you started.

## 2. Where is the work

1. One experiment with the old build and, per suspect, an arm that switches off exactly one effect
   (`css` or `js`): the endless animations, the glass, the blend layer, the canvas, the video. Three
   rounds are enough to find the big one, not to prove it.
2. Check that the effect was really gone in its arm: the count under `on screen`, and for a canvas
   the screenshot (a blocked canvas is still counted). Still there → the arm proves nothing.
3. Two arms that each save a lot usually share one cause: every step of an animation makes the
   browser redo the glass, blur or blend that lies over it. Add an arm with both off.
4. Find the cause in the code and say it in one sentence: what changes, how often, and what has to
   be drawn again because of it. Cannot say it → measure further, change nothing yet.

No arm stands out → add one with every suspect off at once, in a run with only the old build. That
one saves a lot → a combination: split it. It does not → the cause is open: another effect, or one
this measurement does not see. Still open → report "cause not found" with the numbers and change
nothing. Three rounds never prove that a page has no problem.

## 3. Change one thing

Endless work first; a moment of hover matters less than hours at rest. In this order, stopping as
soon as it is enough:

1. Stop what nobody sees: motion off screen, in a hidden tab, behind something opaque, or left
   running after the mouse is gone.
2. Drop what makes no visible difference: a blur over something already soft, a second filter.
3. Make the tempo fit the motion: a slow drift does not need every frame. Not with CSS `steps()`
   without looking in Safari too: there it can move the work to the main thread.
4. Draw fewer pixels: a smaller canvas scaled up, where the picture is soft anyway.

One hypothesis per change. Measure it before the next one, against the last build that won (keep a
copy of that build) and not against the original: a change that loses would hide behind the gain of
the one before. A change that does not win goes back out. A change that can be seen is the user's
choice: show both pictures and ask. Never win by lowering the quality for everyone, and never by
making an automatic quality brake kick in sooner.

## 4. Prove it

All of these, on the final build:

- **Lighter**: a run with only the original and the final build, six rounds, all formats and phases
  of § 1. Only the verdict `lighter` counts. `no difference shown` → at most one more run with
  twelve rounds, then it stays that.
- **Nowhere heavier**: a `heavier` in any phase or format sends the change back, also when rest won.
  `unfair`, `no samples` or `samples missing` is no answer: solve it and run again, or name that
  phase as not proven.
- **Same picture**: `compare` old and new, also with reduced transparency and reduced motion when
  the site has rules for them. Look at the screenshots yourself, not only at the numbers.
- **Same motion**: pixels show moments, not smoothness. Less work because frames are dropped is no
  gain: watch the animation in both builds, and after a change of tempo ask the user to look once.
- **Still correct**: the checks in `AGENTS.md § Commands`, and no new page errors in the output.

After three changes that did not win, stop and report what was ruled out.

## 5. Report

Per page and format: old → new in GPU ms per second, the change in percent next to the noise, and
the verdict. Then the cause in one sentence, what changed (`path:line`), what was tried and put
back, and what is **not** proven: no real phone, no Safari cost, no 120 or 144 Hz screen, unless
the user tried it. Never turn the percentage into battery life, temperature or frame rate.

Remove the worktree and the experiment files, stop your servers. Commit only when asked. A cause
the next developer would walk into again (glass over a moving layer) → `lessons`.
