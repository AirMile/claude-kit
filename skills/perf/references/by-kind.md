# Measuring by kind of software

Pick the block that fits. The tools are examples, not a list to install: use what the project or its
engine already has, and look up the current flags in its docs.

## Game

- **Number**: frame time in ms, not frames per second: the average hides stutter. Middle value plus
  the worst 1%, and the count of frames over the budget (16.7 ms at 60, 8.3 ms at 120). Processor
  and graphics time apart: the larger of the two sets the pace.
- **Workload**: a fixed scene or a recorded replay with a fixed seed, camera path and length, 30
  seconds or more. No replay → a small script that spawns the same things in the same order. Include
  the moment from the complaint: the big fight, the first explosion, the level change.
- **Tools**: the engine's profiler and frame debugger (Unity, Godot, Unreal), in a development build
  on the device for finding the place, a release build for the number. Own engine → a timer per
  system (input, physics, AI, animation, drawing). Browser → `requestAnimationFrame` intervals for
  dropped frames, timers around update and draw for the cost, DevTools performance trace for the
  place. Phone → Xcode Instruments or Android's own tools, on a warm phone too: it slows down.
- **Processor or graphics?** Draw at a quarter of the size: much faster → graphics (pixels, shaders,
  overdraw). The same → not the pixels, but it can still be the graphics chip (vertices, shadows):
  compare its own time with the processor's. Freeze the game logic: faster → logic.
- **Usual causes**: memory made every frame (a hitch at each clean-up), searching or path finding
  every frame, too many draw calls, see-through layers on top of each other, physics against
  everything, things off screen that still update, loading or compiling shaders during play.
- **Beware**: game speed tied to frame rate. A faster build that also plays faster is broken: check
  with the frame rate capped at 30 and uncapped.

## Desktop or phone app, slow code in a web page

- **Number**: time from the action to the finished screen, dropped frames while scrolling, start-up
  time, memory after doing the same thing many times.
- **Workload**: one scripted action (a UI test that already exists is ideal) on a data set as large as
  a real user has. A leak → repeat open and close 20 times; memory that keeps climbing after a forced
  clean-up is the leak.
- **Tools**: Instruments, Android Studio's profiler, DevTools performance and memory, the framework's
  own profiler (React, Flutter).
- **Usual causes**: work on the main thread, redrawing everything for a small change, long lists
  drawn in full, pictures far larger than shown, listeners or timers never removed.

## Service, API or database

- **Number**: the middle and slowest 5% and 1% of response times at a fixed load, plus requests per
  second and errors. Faster with more errors is not faster.
- **Workload**: the same requests at the same rate, on a local or test system with data of realistic
  size. Never load-test production or someone else's service.
- **Tools**: the load tool the project has, the language's profiler, the database's query plan
  (`EXPLAIN`; with `ANALYZE` it really runs the query, so never on a write outside a rollback).
- **Usual causes**: one query per row, a missing index, calls one after the other that could run
  together, fetching more than is used, waiting for a lock or a full connection pool.
- **Beware**: a cache needs an answer to "when is it stale, and whose data is it".

## Script, command line tool, build or job

- **Number**: wall-clock time, processor time next to it (far lower → it is waiting), peak memory.
- **Workload**: the same input in the same state, one small and one real-sized: ten times the input
  taking a hundred times as long points at a loop in a loop. Writes or deletes something → run on a copy.
- **Tools**: the shell's `time` (macOS: `/usr/bin/time -l`, Linux: `/usr/bin/time -v`, Windows:
  `Measure-Command`), `hyperfine` if it is there, the language's profiler (`node --cpu-prof`,
  `python -m cProfile`, `go test -bench`).
- **Usual causes**: reading the same file again and again, starting a process per item, a search
  through a list inside a loop, everything in memory instead of in pieces, no incremental build.
- **Beware**: the first run fills the disk cache. Compare warm with warm.

## Test suite

- **Number**: wall-clock time and processor time (user + system), both: one can halve while the
  other stays. Less processor time in the same wall time is "lighter", never "faster". Then the time
  per test and per file, with start-up, collecting and set-up apart from the tests themselves.
- **Workload**: the exact `Test` command of the project, with its own number of processes. For the
  pairs of one test or file: one process, fixed seed. A `kit queue:` note that the run went beside
  another check → throw that run away.
- **Tools**: the runner's list of slowest tests (`pytest --durations=25`; the
  JSON report of `vitest` holds the time per test), the language's profiler on one slow test.
  Nothing stands out → it is the set-up of every file: run one empty test.
- **Look back first**: `git log` for an earlier speed-up and what it left alone on purpose. Slow
  again since → name the tests that were added; they often share one cause.
- **Usual causes**: a heavier environment than the file needs (a simulated browser for plain
  logic), the same data or result built again for every test, real waiting, a process, network or
  database per test, the whole app imported in every file, more processes than cores, and slow code
  under test: that is a find for the product, not something to hide in the test.
- **Fixes, cheapest first**: the light environment as the default and the heavy one per file; share
  what is only read (once per file or run; what a test changes stays its own); wait for the event or
  a fake clock instead of the time. More processes shorten the wait but not the load, and other work
  runs on the machine too: the user's choice.
- **The user's choice**: fewer repeats in a test of chance (say how often it would then miss a real
  fault and cry wolf), a smaller case, a quick and a full suite apart. Never decided here.
- **Same tests**: the list of test names before and after is the same, and so are the numbers
  passed, failed and skipped. Compare the lists, not the totals.
- **Can still fail**: for every changed test or shared set-up, break what it guards in the code, see
  it red for that reason, put it back. Still green → look for a second guard before calling the test
  empty. Another environment for many files → do this for one test of each kind, and look for tests
  that check nothing without the old one. Something is shared now → also run the file in another order
  and one of its tests alone.
- **Beware**: an old copy in a worktree may load the new code (an editable install, a linked
  `node_modules`) or skip tests because ignored data is missing there: check which files it loads and
  the number skipped. Files under `Protected:` in `AGENTS.md` → ask before changing them.
