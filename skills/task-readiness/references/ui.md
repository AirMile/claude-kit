# UI work

For a task that changes what a user sees or does. It adds a reference and checks to the readiness
block and prescribes no style: how it looks is the project's tokens and your call.

## Reference (before the first edit)

Name what the result is compared against, the first that exists: the spec's `Design:`, a
`docs/pages/<slug>.md` brief, a screenshot of the screen as it is now (take it yourself), a sibling
screen in the same app. State what must stay and the difference you want to see: a screenshot of
the current state shows the defect too. Put it in the block's `Goal:` line.

Nothing to compare against → the goal as one observable sentence plus a short sketch. Build
variants (two or three on one route, switched by a URL parameter, deleted after the choice) only
when a real design choice is open and the user has to pick.

## Checks (the smallest that can show the defect)

Every state and behaviour the task touches is a criterion with its own check. The first that fits:

1. The project's component or integration tests → states: empty, very long text, error, loading,
   disabled.
2. The browser tool on the dev URL → at 390, 768 and 1024px (the project's own breakpoints win):
   no horizontal overflow (`scrollWidth <= clientWidth`), no new console error, dark mode when the
   project has one. Touches controls or a form → also a visible focus ring on them (a screenshot
   after Tab; `toBeFocused()` proves no ring) and axe as `audit` runs it: a new `critical` fails,
   `serious` is a note.
3. A kept Playwright test → only where the project already runs Playwright, for a user path that
   must not regress.

- One user path per task, from start to the visible result, with recovery when the task touches
  it: submit an invalid form, fix the field by keyboard, the other input is kept, the
  confirmation shows.
- Seen failing holds for states and behaviour. A layout check on a new route cannot fail first:
  say so instead of faking it.
- Console and axe findings count against the baseline taken before the first edit.
- Start the dev server apart from the check, never with `&` in the check's command: flow ignores
  a backgrounded check. A browser step is evidence for its criterion, not for the flow gate: the
  commands in `AGENTS.md § Commands` still have to pass.
- No test runner and no browser tool → a Tools gap: propose the smallest fix, install nothing.

## Look

After a structural change: screenshot at the widths it ships at, next to the reference, fix what
one look shows in one pass, look again. Still off after three rounds → report what differs.

## Pending human

Taste, feel, a real device, a screen reader: pending, with the screenshots attached. The rest is
yours. A `web-design-guidelines` skill installed → run it on the changed files before review (a
delegated reviewer cannot load it).
