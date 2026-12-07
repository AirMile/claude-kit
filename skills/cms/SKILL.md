---
name: cms
description: Set up or check how editors write text in a Payload CMS - headings as one field where the editor picks the line breaks and accent roles, body text with a fixed set of marks, layout limits as validation. Use when a project adds Payload, when a block or global gets text fields, when a heading is split into one field per line or per colour, and with /cms [audit].
argument-hint: "[audit]"
---

# CMS

The editor decides what a text says, where its lines break and which words stand out. The code
decides what that looks like. A schema that bakes the design's line breaks into fields ("Kop,
eerste regel", "Kop, tweede regel", "grijze regel") takes the first away and breaks the moment
the copy changes. These rules apply to every Payload project; the project's own `AGENTS.md`
recipe (often `cms/core/AGENTS.md`, "add a section") decides how to wire a field into it.

## 0. Detect

- No `payload` in `package.json` → this skill does not apply; say so and stop.
- Shared core: a `cms/core/` git subtree (`AirMile/aertx-cms-core`, developed in firepro) with
  `accent-text.ts` and `fields/accent-text.ts`. Present → use its `accentText()` field and
  `lexicalToMarked`; core itself changes only in firepro, then a tagged `subtree pull` (the
  project's `cms/AGENTS.md`). An older core without them → `subtree pull` a tag that has them.
  Absent in a new project → propose adding the core subtree first (one question); never copy
  core files in by hand.
- Find the site's renderer for the marked string (firepro: `components/ui/rich-text.tsx`). None
  → it is part of this work (step 2).

## 1. The text model

| Text                                    | Field                                 | Editor can                      |
| --------------------------------------- | ------------------------------------- | ------------------------------- |
| Heading, title, statement               | one `accentText`                      | line breaks, accent roles       |
| Sentence in a fixed `<p>` or `<li>`     | inline rich text (bold, links if fit) | bold, links                     |
| Running text (article, legal)           | prose editor with a block allowlist   | headings, lists, allowed blocks |
| Button label, eyebrow, label, name, alt | `text` / `textarea`                   | words only                      |

Rules for a heading:

- **One field per heading, never one per line or per colour.** The editor breaks a line with
  Shift+Enter (core's wording; an Enter paragraph also becomes `\n`) and gives words a role by
  selecting them.
- **An accent is a role, not a colour.** The editor picks "Accentkleur" or "Accentletter"; the
  section decides what the role looks like through the renderer's per-section classes (a
  gradient in the hero, grey in a quiet section, the brand colour by default). No colour
  picker or free hex field: a heading then can never fall outside the brand or its contrast.
- **A line's position carries no hidden meaning.** A design where the first line is larger or
  another colour is expressed as a role on those words, not as "line 1 is always big". If the
  component must split on `\n` (a two-size layout), the field description says so in plain
  words, and one line without a break still renders.
- **Limits that protect the layout are validation on that field**, with a message the editor
  understands: a maximum number of lines, a maximum length per line. Never a second field to
  enforce a line count. Core's `accentText()` takes no `validate` yet → propose adding a
  `maxLines`/`maxLineLength` option in core (firepro); until it ships, spread the field and add
  `validate` on `lexicalToMarked(value).split("\n")`.
- The field description tells the editor what a role or break does in this section. A
  `description` option replaces core's default how-to ("Selecteer woorden … Shift+Enter …"):
  keep that sentence in it.

Storage stays one string: the CMS value is converted with `lexicalToMarked` to the marked
notation (`**kleur**`, `*letter*`, `***allebei***`, `\n`), so components take plain strings
and the content defaults, seed and CMS share one format (`markedToLexical` the other way).

## 2. Rendering

- One renderer turns the marked string into JSX for every heading; a component never parses
  `**` itself. A break renders as `<br>`; the heading keeps `text-balance` so a narrow screen
  wraps evenly around it.
- A break that should only apply from a breakpoint on, or a line that must not wrap, is a
  per-section option of that renderer (add the option if it lacks one), named in that field's
  description; never a split field.
- The admin preview of a role (core's `ACCENT_STATES` CSS) only hints; the site's tokens decide.

## 3. Setup (a new block, global or project)

1. Per text field, pick its row in the table above; write the choice into the plan.
2. Build it with the project's helpers (`accentText`, the inline field, `line`/`sentence` or
   their local names), labels in the language of the existing blocks.
3. Wire every layer the project recipe lists (type, CMS → site mapping, renderer, defaults,
   seed). The mapping calls `lexicalToMarked` for each accent field.
4. Checks in step 5.

## 4. Audit (`/cms audit`, or when a split heading turns up during other work)

Find text that was split by the design instead of by meaning:

- Field names next to each other with one stem: `heading`+`headingAccent`, `headingTop`,
  `headingMuted`, `titleLine2`, `*Second`, `*Highlight`.
- Labels: `eerste regel`, `tweede regel`, `grijze regel`, `zwarte regel`, `regel 1`, `accent`
  on a plain `text` field.
- Components that glue two fields into one `<h1>`/`<h2>` with a `block` span each.
- A heading on a plain `text` field where the design has accents.

Report a table: `block/global · fields · rendered in · proposal`. Then, per finding, the
migration as one plan (ask before any database step):

1. Add, don't replace: a migration that adds the `accentText` field next to the old ones
   (read its SQL: it must drop nothing).
2. Data: fill it with `markedToLexical` from the old values, in the published and the draft
   versions. The role goes on the words the old styling marked (the gradient second line in a
   hero, the muted first line in a lead); skip empty parts, never write `****` or `undefined`.
   Never the seed on a page with editor changes. Check every row before step 4.
3. Code: mapping, type, defaults and seed to the single string; the component renders it
   with the renderer and gives the role the class the old styled field had.
4. Only then a second migration that drops the old fields; grep finds their names nowhere.

## 5. Checks

- Mapping test: an accent field with a break and a role maps to the marked string; an empty
  field maps to `""`, never `undefined`.
- Render the block with one line, three lines, no accent, an accent across a break and a
  word twice as long; overflow or a lost word is a finding.
- After an audit migration: the real page renders the same words as before, in the same
  roles (one screenshot before and after).
- The project's "all text from the CMS" check if it has one (AERTX: `scripts/cms-markers.sh`).
- Manual item for the user: in `/studio` (or `/admin`), select a word, give it a role, add a
  break, publish, and see it on the site. Never log in or edit in the admin yourself.

## Report

```
cms      <setup | audit>
fields   <accent n · inline n · prose n · plain n>
split    <found n: list | none>
db       <done | asked | handed off | none>
checks   <command → pass/fail>
```
