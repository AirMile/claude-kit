---
name: perf
description: Find and cut what makes software slow or heavy while it runs - a game, website, app, service, script or test suite - by measuring one cause at a time and proving that nothing else changed. Use when something stutters, drops frames, lags, responds slowly, takes too long, eats memory, heats the laptop or spins the fan, when tests take too long, and with /perf [target]. Not for a website's load time or Lighthouse score (/audit), a failing test, tidying tests, nor a redesign.
argument-hint: "[scene, page, screen, endpoint or command | tests | nothing: the whole project]"
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/scripts/gpu-cost.js" *)
---

# Perf

Guessing at the cause goes wrong: what looks heavy often is not. So: measure where the work is,
change one thing, measure again, prove nothing else changed. This file is the method for anything
that runs; how to measure depends on the kind:

- **A website that is heavy to draw** (stutter, fan, animation, glass, video, WebGL) →
  [references/web-drawing.md](references/web-drawing.md): its own script, phases and fixes.
- **Everything else** (game, desktop or phone app, service, script, test suite, slow code in a web
  page) → [references/by-kind.md](references/by-kind.md): what to measure, the workload, the usual causes.

Read the one that fits before the first measurement. A browser game: its frame time goes by
`by-kind.md`, what its canvas costs the graphics chip at rest by `web-drawing.md`.

## 0. Can it be measured here

- **One number** that stands for the complaint: frame time, response time, duration, memory, work
  per second. "Slow" without a place or a moment → ask for that one thing, unless the code or the
  running program shows it.
- **A tool**, in this order: the project's own benchmark or profiler (`AGENTS.md § Commands`, its
  scripts), the one that ships with the engine, language or system, a small temporary timer in the
  code (tagged `[PERF:<slug>]`, removed at the end). Install nothing without a yes.
- Not measurable here (no device, no build, no tool) → say what is missing and stop before any edit.
  Never put an estimate in place of the measurement. Reading the code for suspects is still fine,
  named as unmeasured. If the user can run it, hand them the exact steps and read their output.

## 1. The workload

Something that can be repeated exactly: the same scene, input, data and load every time, with fixed
random seeds. Take the case from the complaint plus one plain case as a contrast.

- **The real build**: release or production, without debugger, dev server or hot reload.
- **The real machine**: the slowest one it has to run on. Not here → say so in the report.
- **Warm and cold apart**: drop the warm-up, or measure the first run on its own when that is the
  complaint (start-up, the first shot, an empty cache).
- **Quiet**: nothing else heavy runs meanwhile. Limits that hide the cost (vsync, a frame cap, a
  rate limit) off for measuring, or measure the work inside the limit.
- Keep the unchanged version until the end, outside the working tree (`git worktree add --detach`,
  removed at the end). Uncommitted work is part of what runs → put it in that copy too.

## 2. Baseline and noise

Run the unchanged version at least five times. Write down the middle value, the slow end (the worst
1% or 5% of frames or requests, where stutter lives) and the spread: that spread is the noise. A
profiler slows things down, so use it to find the place and not as the number.

A run that takes over a minute: twice is enough here, § 5 says how to prove the gain.

A goal comes from the user or the platform (60 frames per second is 16.7 ms per frame). Already
within it → say so and stop.

## 3. Where is the work

1. Let the profiler or the timers say where the time or memory goes; take the largest part first.
   Find out what it waits for: processor, graphics chip, memory, disk, network, a lock.
2. Test the suspect: a run where exactly that one thing is off, empty or tiny. Check that it was
   really off. The number barely moves → not the cause, however ugly the code is.
3. Two suspects that each save a lot usually share one cause: add a run with both off. Nothing
   stands out → everything suspect off at once, then split that.
4. Say the cause in one sentence: what is done, how often, and why that is more than needed. Cannot
   say it → measure further, change nothing yet. Still open → report "cause not found" with the
   numbers.

## 4. Change one thing

In this order, stopping as soon as it is enough:

1. Stop work nobody needs: off screen, unchanged, asked for twice, still running after its use.
2. Do it less often: once instead of in every loop, on change instead of every frame, in batches.
3. Do it smarter: a better algorithm or data structure, an index, a cache with a clear end.
4. Do it elsewhere: another moment, another thread, ahead of time.
5. Do less of it: lower detail, fewer pixels, less precision. The user's choice as soon as it can be
   noticed: show both and ask.

One hypothesis per change, measured before the next one against the last version that won, not
against the original: a change that loses would hide behind the gain of the one before. A change
that does not win goes back out. Never win by lowering the quality for everyone, by skipping a
check, a test or a safety limit, or by making the workload easier
(what a test suite may trade is the user's choice: by-kind.md).

After three changes that did not win, stop and report what was ruled out.

## 5. Prove it

On the final version:

- **Faster**: only the original and the final version, in turns (old, new, new, old …) in one
  session, at least six runs each. A gain counts when it is larger than the noise and the new one
  wins in at least five of six pairs; anything else is "no difference shown", not "a small gain".
- **A run over a minute**: do those six pairs on the changed part alone (the changed tests, one
  stage of the job), then the whole once, old and new. Report the whole as one run, not as proof.
  The change touches everything → pair a fixed sample of it instead.
- **Nowhere worse**: the plain case, the slow end, and what the change traded away (memory for
  speed, start-up for smoothness). Worse anywhere → back, or the user's choice with both numbers.
- **Same result**: the same output, or the same picture and motion; in a game the same play (speed,
  physics, input) also at another frame rate. Feel is the user's: ask them to try it once.
- **Still correct**: the checks in `AGENTS.md § Commands`, and no new errors in the output.

## 6. Report

Per case: old → new with the unit, the change next to the noise, the verdict. Then the cause in one
sentence, what changed (`path:line`), what was tried and put back, and what is **not** proven (other
devices, other loads). Never turn one number into another, such as less GPU work into frame rate or
battery life.

Remove the worktree, the timers and the experiment files; stop only what you started. Commit only
when asked. A cause the next developer would walk into again → `lessons`. A benchmark worth keeping
lives in the project, its command in `AGENTS.md § Commands`: propose it, don't add it unasked.
