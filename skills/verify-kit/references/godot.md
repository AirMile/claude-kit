# Godot 4 recipe

Taken from three games that each built this by hand (Godot 4.7, macOS). Godot's exit code proves
almost nothing: it exits 0 without a scene, after a script error and after zero tests. So
`check-godot.cjs` judges every run on three things: no error line in the output, a text that proves
it got there, and a time limit that kills an endless loop.

Needs Node 18+ and `godot` on the PATH (else `GODOT=/path/to/godot`; on Windows the `.exe` itself,
not a `.cmd` shim). Windows is untested.

## Files

Copy from `${CLAUDE_SKILL_DIR}/scripts/`, into the project's script folder:

- `check-godot.cjs`: the runner, copied as it is. It finds `project.godot` from its own place upwards.
- `check-godot.json`: what is this game's. Write only the parts the project has:

```json
{
  "test": {
    "args": ["-d", "-s", "addons/gut/gut_cmdln.gd", "-gexit"],
    "passed": "Passing Tests +[1-9]",
    "timeout": 300
  },
  "boot": [
    { "ready": "my-game: menu ready" },
    { "ready": "my-game: match ready", "scene": "res://scenes/match.tscn" }
  ],
  "visual": {
    "script": "res://scripts/check_visual.gd",
    "resolution": "1280x720"
  }
}
```

- `check_visual.gd`: only for the step `looks`.

Optional, with their defaults: `boot[].frames` 30, `boot[].timeout` 60, `visual.resolution`
"1280x720", `visual.timeout` 60 seconds per scenario (keep it above `TIME_LIMIT` in
`check_visual.gd`, 30). An unknown key is refused.

Importing makes a `.uid` file next to each new script: they belong in git.

On macOS with Godot 4.5+ `visual` draws without a window: nothing pops up and the keyboard stays
with the user. `SHOW=1` in front opens a window, to watch along. Elsewhere it does open one.

Commands: `node scripts/check-godot.cjs import | test | boot | visual [scenario...]`.
In `AGENTS.md`: `Test:` the test command, `Build:` the boot command, visual under its own name.

## start

The entry scene prints one line at the **end** of its `_ready()`: `print("<game>: <scene> ready")`.
That line is an edit in the game: name it when asking. A scene the player reaches later gets its own
entry with `scene`, or a broken one stays hidden behind the menu. `boot` opens no window.

## rules

- A runner exists → keep it. `args` starts it headless, `passed` is a regex for its summary line
  that only a run with at least one passed test matches (a runner that prints `12 passed, 0 failed`:
  `"^[1-9]\\d* passed"`).
- None → propose GUT (an addon in `addons/gut`; its version must match Godot's minor version: the
  table in its README) and ask before downloading. Config in `.gutconfig.json`.
- Tests that wait for frames: put `"--fixed-fps", "60"` first in `args`. Every frame is then 1/60 s
  and nothing waits for the clock (118 s became under 2 s in one game). Compare the results with and
  without: a watchdog that adds up `delta` then counts game time and fires too early.
- The runner must exit non-zero when a test failed: `passed` alone also matches `2 passed, 1 failed`.
  GUT does; a home-made one calls `quit(1)`. The first row for `test` below proves it.
- A test that calls `push_error` on purpose counts as a failure: test the return value instead.

## looks

1. Copy `check_visual.gd`, write per scenario a `_scenario_<name>()` that sets the moment up in code
   and an `EXPECT` sentence of what must be seen. `TODO` in it fails on purpose.
2. Fill `_state()` with the numbers the picture shows (health, score, positions).
3. Run it, then **look at every PNG** next to its `.txt`. Captured is not approved: the script only
   rejects a missing picture or one of a single colour. Small things: crop and enlarge.
4. Fix the random seed, and let the game not pause on losing focus.
5. `.playtest/` goes in `.gitignore`.

A script of the project's own that opens a window (`--windowed`, or no `--headless`) → on macOS
offer `--embedded -d` there too, with `_fit()` from `check_visual.gd` and `CHECK_SIZE=1280x720` in its environment, or an OpenGL game
(Compatibility) gives pictures of 64 pixels. `--headless` is no way out: it draws nothing.

## speed and play

No files: both are the game's own. Look at what it needs first.

- **speed**: a real window (`-d` slows scripts down, so hidden numbers don't count; it takes the
  screen: ask before running it) with vsync off and `Engine.max_fps = 0`, the heaviest scene the game can
  reach, the first second dropped, then the middle and the worst 1% of frame times against a limit.
  Finding the cause of a slow frame is `/perf`.
- **speed, the first time**: the run above misses the freeze when an effect is drawn for the first time
  ever and its shader still has to be made, because earlier runs left it on disk (one game: 0.2 to
  0.8 s, 0.05 s from then on). In a copy outside the project, give `config/name` a name never used before, so
  that `user://shader_cache` starts empty; start every effect once and print the worst frame of each;
  then run it again, warm. `--embedded -d` is precise enough here. Red: an effect far slower than in
  the warm run and above the freeze the user accepts. macOS keeps shaders outside that folder too, so
  the size differs per run, and a run in which nothing was slower was not cold: it proves nothing.
  Repeat both runs: a stall that moves to another effect or also comes warm is another program on the GPU.
  Remove the copy and its `user://` folder afterwards.
- **play, skilled**: simulated players of a few levels through the same input path as a person, fixed
  seeds, many runs in parallel processes, win or survival rates in a table. It compares versions; it
  says nothing about fun. Wait for each process apart (`wait $pid`), or a crashed one goes unnoticed.
- **play, restless**: once a skilled bot gets to the end. The same bot, while random keys are pressed,
  the game is paused, the player loses at bad moments, scenes are skipped and a second game starts in
  the same process. One seed per process, `--headless --fixed-fps 60`, some cores left free, each
  killed after a set real time: an endless loop never gets to a check of its own. Red on an error
  line, on a run without its last line, and on no progress for a set game time (print the seed and the
  last moments). Also red when the runs together never paused, lost or skipped: then a clean
  result says nothing. It finds what a tidy bot never does, such as a pause that does not close.

## See it fail

| Break (in a copy)                                       | Must give                          |
| ------------------------------------------------------- | ---------------------------------- |
| remove the ready line                                   | `boot`: missing                    |
| a syntax error in a script the scene uses               | `boot` or its import: error line   |
| one assertion turned around                             | `test`: exited 1                   |
| a test with `while true: pass`, `timeout` at 25         | `test`: killed                     |
| no test files found (point the runner at an empty folder) | `test`: missing a passed test    |
| a scenario without its method                           | `visual`: exited 2                 |
| `await _fit()` out, in a Compatibility game on macOS    | `visual`: only 64x…                |
| remove the line that closes the pause                   | `play`, restless: stuck, its seed  |

## Traps

- `import` misses a syntax error in most scripts, and no check sees one in a script that no scene
  and no test loads.
- A new `class_name` is unknown until an import; the runner therefore always imports first.
- `Input.parse_input_event` is buffered: `Input.flush_buffered_events()` after it. Faked input
  outlives a scene: release it. A connected controller cannot be faked headless.
- In a script started with `-s` an autoload has no global name ("Identifier not found"): use
  `root.get_node("Name")`.
- "resources still in use at exit": a sound still played at quit. Stop them all, wait 0.15 s of real time
  and let two frames pass before `quit()`. Under `--fixed-fps` that wait is `OS.delay_msec(150)`: the
  mixer runs in real time, so a timer is far too short.
- A check plays with the real `user://` folder: the player's save and settings show up in the
  picture and can be overwritten. Give the game another save path in the scenario.
