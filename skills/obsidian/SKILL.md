---
name: obsidian
description: Keep a project's human side in the user's Obsidian vault - notes for the user to read (explanations, handoffs, overviews, manual test notes), a view note on the Todoist backlog, and the docs link that shows the repo's docs/ there. Use when the user asks to put something in their vault or notes, to set up a project's vault folder, when a spec reaches Status manual, or when a session-start note reports a missing vault folder, docs link or view note.
---

# Obsidian

The user reads in Obsidian, not in the IDE. What is written for the user to read lives in or
shows up in the vault; what the model or the mod reads stays in the repo. The backlog stays where
`AGENTS.md § Backlog` says (Todoist): the vault only shows it.

## Where things go

The vault path comes from the user's instructions (`Notes Vault`). None named → ask once.

| What                                        | Lives in                   | Shown in Obsidian by    |
| ------------------------------------------- | -------------------------- | ----------------------- |
| Explanations, handoffs, overviews, canvases | `<vault>/Projects/<Name>/` | the note itself         |
| Backlog                                     | Todoist (`§ Backlog`)      | the view note           |
| `docs/` (product, specs, decisions, seo)    | the repo                   | the docs link           |
| `AGENTS.md`, lessons                        | the repo                   | not shown: model-facing |

Never move `docs/` or `AGENTS.md` into the vault: the mod reads specs for the verify gate,
specs follow branches, and Claude Code and Codex load `AGENTS.md` only from the repo.

`<Name>` is the project name from `docs/product.md`'s title or the repo folder; an existing
`Projects/` folder for the same project wins over a new spelling. `AGENTS.md § Backlog` names
the folder, with `~` for the home folder, so the session-start check can find it:

```markdown
- Notes for the user: the Obsidian folder `~/Documents/Vault/Projects/<Name>` (its `docs`
  links to this repo's `docs/`).
```

That line is missing when you create the docs link or the view note → offer to add it in the
same step; without it the check stays silent for this repo. No `## Backlog` yet → write that
section per the `product` skill first, never a heading that holds only this line.

A `Vault auto:` line in the same section is a standing yes, per kind, for writes into that folder
only; a kind it doesn't name is offered and waits for a yes, as before:

```markdown
- Vault auto: manual, status
```

- `manual`: the manual test note when a spec reaches `Status: manual` (below).
- `status`: a note's `status:` line when its spec reaches `done`.

Offer the line once when you set up the folder, naming both kinds; the user may pick one or
none. Removing a word withdraws it.

## The docs link

`<vault>/Projects/<Name>/docs` links to `<repo>/docs`, so specs and product.md open in Obsidian
while staying in git. Create it only when `<repo>/docs` exists, the link does not, and the user
said yes to it by name:

- macOS/Linux: `ln -s "<repo>/docs" "<vault>/Projects/<Name>/docs"`
- Windows: `cmd /c mklink /J "<vault>\Projects\<Name>\docs" "<repo>\docs"` (a junction needs
  no admin rights)

A real folder named `docs` is already there → stop and ask; never replace it. Remove a link with
`rm` on the link path (Windows: `rmdir`), which leaves the repo's files alone. A worktree has its
own `docs/`: the link points at the main checkout only.

## The Todoist view note

`<vault>/Projects/<Name>/<Name> taken.md` holds only a query block for the todoist-sync plugin,
so the backlog shows in Obsidian (shaped like an existing one):

````markdown
```todoist
name: "<Name>"
filter: "#<Todoist project>"
autorefresh: 300
groupBy: section
sorting:
  - order
```
````

Offer it when the folder has none; write it only on a yes. Its `filter` names the Todoist
project from `§ Backlog`. Never edit tasks through it: backlog changes go through the Todoist
connector, each after the user's confirmation.

## The manual test note

A spec at `Status: manual` has criteria only a human can judge. They go in
`<folder>/test-<date>-<slug>.md` in [this format](references/manual-test.md): written at once
with `manual` in `Vault auto:`, otherwise offered. The spec's Handoff names the note's path, so
`/task-readiness <slug>` finds it and reads the results back as that file says; a criterion is
ticked only on the user's yes.

## Writing notes

- Write a note only when the user asks for it or `Vault auto:` names its kind; the view note and
  the docs link only on a yes. Something the user tells you to keep to read back (the `later`
  skill) is asked for. A session-start note about a missing folder, link or view note is
  a reason to offer, never to write.
- A note with that name already exists → read it, add to it; never overwrite it. The one other
  edit: its `status:` line.
- A note tied to a spec carries frontmatter `spec: <slug>` and `status: open`. The spec reaches
  `done` → set `status: done` (with `status` in `Vault auto:`; otherwise offer). No `status:`
  line means unknown, not open. Never move or delete a note.
- The vault out of reach (Codex's sandbox, a missing folder) → show the note in the chat and say
  it was not written.
- Obsidian conventions: `[[wiki links]]` between notes, YAML frontmatter between `---`, never
  touch `.obsidian/`, `Images/` or `.base` files, and follow the vault's own instructions file.
- A handoff note: `handoff-<date>-<slug>.md`. An explanation: a title the user would search for.
- Report every path written, and the docs link's state (ok, created, or missing and why).
