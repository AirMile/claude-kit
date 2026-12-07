---
name: pitch
description: Write the first message to one named business from the project's pitch template - an opening that shows who they are, two improvement points seen on their own site, the sender's offer and one ask. Use with /pitch.
disable-model-invocation: true
argument-hint: "<url or business> [| what you noticed] [; next business …]"
---

# Pitch

Turns one business into one message that could only have been written to that business. The
template fixes the shape; this skill supplies what wins or loses the reader: an opening that
proves the sender knows who they are, and two improvement points their customer would feel.
It never sends, never changes a status and never writes a claim it did not see. `/prospects`
finds businesses, `/outreach` decides who is next; this writes the message for a named one.

## 0. Read

Folder: the Obsidian folder `AGENTS.md § Backlog` names (invoking this skill is the request to
write there; follow the `obsidian` skill), otherwise cwd. Read:

- **Plan**: the note the user names, else the one the prospect notes link to, else
  `docs/product.md`: the sender, the offer, the allowed channels, what may be promised, and
  any proof figure with its source.
- **Template**: `Pitch template.md` (cwd: `pitch-template.md`). Missing → create it from
  `${CLAUDE_SKILL_DIR}/references/template.md`, with the sender paragraph, sign-off and
  sender's name from the plan; not in the plan → one AskUserQuestion. From then on the
  project's copy rules: the user edits it, this skill follows it.
- **Prospect notes** (`Prospects *.md`, cwd: `prospects-*.md`): the row and letter points of
  each named business, when it has them.
- **Drafts**: `Outreach drafts.md` (cwd: `outreach-drafts.md`). A business that already has a
  draft there → say so and ask before writing a second.

The argument names the businesses, five a run at most. A note after `|` ("geen klikbaar
telefoonnummer") is a hint about where to look, never a point by itself. A business named
without a site → the prospect note's site, else ask; never guess a domain.

## 1. Know the business

Read their own site: home, the about page, the contact page, and a project or news page when
there is one. Collect facts with the page each stands on:

- since when, where, which trade and what they specialise in
- what they say sets them apart, in their own words (quote it)
- something dated: an anniversary, a move, a new branch, a vacancy, a recent project
- who they work for (homeowners, housing associations, businesses) and what size they show

Choose the opening by `${CLAUDE_SKILL_DIR}/references/points.md § Opening`. It needs two
facts, and at least one must fail the swap test: put a competitor's name in the sentence; if
it still reads true, it is not specific. Rules:

- Only facts their own site states. Nothing from reviews, registers or social media, and
  nothing personal about a person.
- Arithmetic is checked, not assumed: an anniversary only from a founding year the site
  states, counted against today's date ("since 1986" is forty years in 2026, not before).
- Never praise the site that the next paragraph improves. Praise the business.
- Fewer than two facts, or none that passes the swap test → no draft: say what was missing.

**Salutation**: the name the user gave, else the owner or contact person their own site
names (two owners → both first names); otherwise leave `[voornaam]`. Never looked up
anywhere else, and written only in the draft's salutation.

## 2. Find the two points

Open the site in the browser at phone width (375 px), then at desktop width, and walk the
route of their customer: arrive, understand what they do, see proof of work, ask for a quote
or call. A screenshot is only to see a fault; keep none. Reset the viewport afterwards. Letter
points in a note and the user's hint are where to look first; each is seen again or dropped.

Rank what was seen by `references/points.md § Points`: what a customer cannot do weighs more
than what they cannot judge, then what they cannot read, then what looks abandoned. Take the
two highest, from different groups when two groups have one. Each point is written as:

- what is missing or goes wrong, concrete enough that they can find it (quoted where it is
  text on the page), and
- what the visitor or the business gains once it is there, tied to something from step 1
  where it fits ("foto's van afgeronde projecten, terwijl die juist jullie vakwerk laten zien").

Rules:

- Worded as a chance, from the customer's side. Never a verdict ("verouderd", "slecht",
  "onprofessioneel"), never technique (CMS, scores, code, SEO rank), never taste.
- Only what was seen today. A stopped certificate or a bot check is not bypassed.
- A third strong point is noted under the draft as spare, not added to the message.
- Fewer than two seen points, or only "looks abandoned" → no draft: report which.

**Evidence sentence** (the "45% meer boekingen" line): only a figure the plan or the project's
template lists with its source, belonging to one of the two chosen points; what the plan
forbids wins over the template. None → left out. Never a figure from memory, never a promise
of more requests, revenue or ranking, a client's name only with the plan's permission.

No browser → nothing can be seen today. Work only from a prospect note's letter points and
row: mark the draft `not rechecked` on top and list the points as `From the note, not seen
today` in place of the `Seen` line. No note for this business → no draft.

## 3. Write

Fill the project's template, in the user's language. The sender paragraph and the sign-off
are copied as they stand. Then check the draft against this list and fix it before writing:

- 120 to 200 words between salutation and sign-off; four paragraphs; no bullet list.
- Paragraph 1: the two facts, nothing about the sender's offer. Paragraph 2: two points.
- One ask. The proposal sentence ("uitgewerkt in een concreet voorstel") only when the user
  said a proposal for this business exists; otherwise the template's variant without it.
- Voice (`ik`, `we`) and form of address (`jullie`, `u`) as the template has them.
- Subject line, for post a `Betreft:` line: the business name and what point one gains,
  eight words at most, no exclamation mark, nothing that reads as a reply (`Re:`).
- No placeholder left but `[voornaam]`. Open `{…}` or sourceless figure in fixed text → no draft: ask.

**Channel** comes from the plan, never from this skill. The plan forbids or has not verified
e-mail to this business (no consent) → the draft is for the first direct channel the plan
does allow, usually a letter by post: `Channel: post · e-mail: <the plan's rule>`, repeated
in the report. The template stays the text, also when the plan holds a letter of its own:
name that letter in the report. The plan allows no direct channel at all (introductions
only) → no draft: say so; asking for the introduction is `/outreach`'s step.

Write to `Outreach drafts.md` (cwd: `outreach-drafts.md`), a dated section on top, per business:

```markdown
### <Business> (<place>)

Channel: <channel, or the rule that stops it>

<a fenced `text` block, never a quote: the subject line, a blank line, the message>

- Sources: <fact> (<page URL>) · <fact> (<page URL>)
- Seen <date>: <point> (<page>, <width>) · <point> (<page>, <width>)
- Spare: <third point, or "none">
- Left out: <hints and letter points not confirmed; what the site does well>
- Before sending: recheck both points on a phone that day · check the name
```

Never change a prospect row, a status or the outreach log: `/outreach` settles what went out.

## Report

```
PITCH · <date>
businesses  <n> named · <n> drafted · <n> no draft
<business>  opening: <the two facts> · points: <group> + <group> · <words> words
<business>  no draft: <one point | site in order | no specific fact | no site | no channel>
channel     <channel> · <the plan's rule that stops e-mail, if any>
evidence    <figure and source | left out: none listed>
written     <file>
next        read each draft aloud, recheck on a phone, send by <channel> · /outreach <what went out>
```

Under it, in prose: hints not confirmed, a letter the plan holds, what the user must supply (a
name, a source for a figure, whether a proposal exists), per draft the sentence to check first.
