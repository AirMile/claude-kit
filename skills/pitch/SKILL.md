---
name: pitch
description: Write the first message to one named business from the project's pitch template - an opening that shows who they are, two improvement points seen on their own site, the sender's offer and one ask. Use with /pitch.
disable-model-invocation: true
argument-hint: "<url or business> [| what you noticed] [; next business …]"
---

# Pitch

Turns one business into one message that could only have been written to that business: the
template fixes the shape, this skill supplies a short opening that shows the sender knows who
they are and two improvement points their customer would feel. It never sends, never changes
a status and never writes a claim it did not see. `/outreach` decides who is next.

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

The argument names the businesses, five a run at most. A note after `|` is a hint about where
to look, never a point by itself. No site named → the prospect note's, else ask; never guess.

## 1. Know the business

Read their own site: home, the about page, the contact page, and a project or news page when
there is one. Collect facts with the page each stands on:

- since when, where, which trade, what they specialise in and who they work for
- what they say sets them apart, in their own words (quote it)
- something dated: an anniversary, a move, a new branch, a vacancy, a recent project

Choose the opening by `${CLAUDE_SKILL_DIR}/references/points.md § Opening`: one thought in
at most two short sentences and one year, never facts in a row. It must fail the swap test:
put a competitor's name in the sentence; if it still reads true, it is not specific. Rules:

- Only facts their own site states: no reviews, registers or social media, nothing personal.
- An anniversary only from a founding year the site states, counted against today's date.
- Never praise the site that the next paragraph improves. Praise the business.
- No fact that passes the swap test → no draft: say what was missing.

**Salutation**: the name the user gave, else the owner or contact person their own site
names (two owners → both first names); otherwise leave `[voornaam]`. Never looked up
anywhere else, and written only in the draft's salutation.

## 2. Find the two points

First name how this site earns itself back: which visitor must do what (`references/points.md
§ Value`, from step 1's facts). Open the site in the browser at phone width (375 px), then at
desktop width, and walk that visitor's route from every page they decide on (home, a service
page, a project page, the menu): not whether a form exists, but whether they reach it from
there. A screenshot is only to see a fault; keep none. Reset the viewport afterwards. Letter
points in a note and the user's hint are where to look first; each is seen again or dropped.

Rank what was seen by `references/points.md § Points`: point one from the value route, point
two the highest from another group, the same group only when no other has one. A point must change what their customer can do, see or decide: a
blemish only the owner notices (a spelling mistake, a footer year) is never a point. Each
point is what is missing, named so that they can find it (the page, the quoted text), plus
what the visitor or the business gains once it is there, tied to step 1 where it fits.

Rules:

- Worded as a chance, from the customer's side. Never a verdict ("verouderd", "slecht"),
  never technique (CMS, scores, code, SEO rank), never taste, and never a judgment the reader
  cannot check ("te weinig gestuurd naar de offerte"): name the pages and what they lack.
- Only what was seen today. A stopped certificate or a bot check is not bypassed.
- What only a real phone decides (whether a number can be tapped: it can, also without a
  `tel:` link) is never a point, also when a note or a hint says "on a phone".
- A third strong point is noted under the draft as spare. Fewer than two seen points, or
  only "looks abandoned" → no draft: report which.

**Evidence sentence** (the "45% meer boekingen" line): only a figure the plan or the project's
template lists with its source, belonging to one of the two chosen points; what the plan
forbids wins over the template. None → left out. Never a figure from memory, never a promise
of more requests, revenue or ranking, a client's name only with the plan's permission.

No browser → nothing can be seen today. Work only from a prospect note's letter points and
row: mark the draft `not rechecked` on top and list the points as `From the note, not seen
today` in place of the `Seen` line. No note for this business → no draft.

## 3. Write

Fill the project's template, in the user's language. The sender paragraph and the sign-off
are copied as they stand, but for a colon or semicolon. Then check the draft against this list and fix it before writing:

- 120 to 220 words between salutation and sign-off; four paragraphs; no bullet list.
  Paragraph 1: the opening, nothing about the sender's offer. Paragraph 2: two points.
- One ask. The proposal sentence ("uitgewerkt in een concreet voorstel") only when the user
  said a proposal for this business exists; otherwise the template's variant without it.
- Voice (`ik`, `we`) and address (`jullie`, `u`) as the template has them. Subject (post:
  `Betreft:`) always "De website van <bedrijf>". No colon or semicolon after that label.
- No placeholder left but `[voornaam]`. Open `{…}` or sourceless fixed figure → no draft: ask.

**Channel** comes from the plan, never from this skill. A channel the plan's latest dated
entry says the sender chooses decides, with the rule it sets aside named on the Channel line. Else: the plan forbids or has not verified e-mail to this business → the first direct channel
it does allow, usually post: `Channel: post · e-mail: <the plan's rule>`, repeated
in the report. The template stays the text, also when the plan holds a letter of its own:
name that letter in the report. No direct channel at all (introductions only) → no draft.

**Fresh reader**, before the file is written: one subagent (Agent tool) gets only the drafts
with the lines under them and judges each as the recipient. Faults: the opening reads as
looked-up data in a row; their customer gains nothing from a point; a claim is not in the
lines under the draft. A fault → fix it once by the rules above, which still decide (no
source → out, under two points → no draft), and ask again; one left → `Reader: <its words>`
above the draft. No Agent tool or a failed call → judge it yourself: `reader: self`.

Write to `Outreach drafts.md` (cwd: `outreach-drafts.md`), a dated section on top, per draft.
Never change a prospect row, a status or the outreach log: `/outreach` settles what went out.

```markdown
### <Business> (<place>)

Channel: <channel, or the rule that stops it>

<a fenced `text` block, never a quote: the subject line, a blank line, the message>

- Sources: <fact> (<page URL>) · <evidence figure, if used> (<its source>)
- Seen <date>: <point> (<page>, <width>) · <point> (<page>, <width>)
- Spare: <third point, or "none">
- Left out: <hints and letter points not confirmed; what the site does well>
- Before sending: recheck both points on a phone that day · check the name
```

## Report

```
PITCH · <date>
businesses  <n> named · <n> drafted · <n> no draft
<business>  opening: <the fact> · points: <group> + <group> · <words> words
<business>  no draft: <one point | site in order | no specific fact | no site | no channel>
channel     <channel> · <the plan's rule that stops e-mail, if any>
evidence    <figure and source | left out: none listed>
reader      <n> passed · <n> rewritten · <n> flagged | self
written     <file>
next        read each draft aloud, recheck on a phone, send by <channel> · /outreach <what went out>
```

Under it, in prose: hints not confirmed, a letter the plan holds, what the user must supply (a
name, a source for a figure, whether a proposal exists), per draft the sentence to check first.
