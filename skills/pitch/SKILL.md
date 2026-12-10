---
name: pitch
description: Write the first message to one named business from the project's pitch template - an opening that shows who they are, two improvement points seen on their own site, the sender's offer and one ask. Use with /pitch.
disable-model-invocation: true
argument-hint: "<url or business> [| what you noticed] [; next business …]"
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/scripts/page-facts.js" *)
---

# Pitch

One business, one message that could only have been written to it: the template fixes the
shape, this skill supplies an opening that shows who they are and two points their customer
feels. It never sends, changes a status or writes a claim it did not see; `/outreach` does.

## 0. Read

Folder: the Obsidian folder `AGENTS.md § Backlog` names (invoking this skill is the request to
write there; follow the `obsidian` skill), otherwise cwd. Read:

- **Plan**: the note the user names, else the one the prospect notes link to, else
  `docs/product.md`: sender, offer, allowed channels, what may be promised, proof figures.
- **Template**: `Pitch template.md` (cwd: `pitch-template.md`). Missing → create it from
  `${CLAUDE_SKILL_DIR}/references/template.md`, with the sender paragraph, sign-off and
  sender's name from the plan; not in the plan → one AskUserQuestion. From then on the
  project's copy rules: the user edits it, this skill follows it. Its `## Style` wins over
  `references/points.md` on how to say something, never on what may be claimed.
- **Prospect notes** (`Prospects *.md`, cwd: `prospects-*.md`): the row and letter points of
  each named business, when it has them.
- **Drafts**: `Outreach drafts.md` (cwd: `outreach-drafts.md`). Has a draft there → ask first.

The argument names the businesses, five a run at most. A note after `|` is a hint about where
to look, never a point by itself. No site named → the prospect note's, else ask; never guess.

## 1. Know the business

First `node "${CLAUDE_SKILL_DIR}/scripts/page-facts.js" <home> <about> <contact>`, then for
a history, team or project page its `links` show (labels that look alike are two pages). It
prints every year with its words and `round` (the count, were that year the beginning) and
each role passage: a timeline far down the page is where the start year and the owner stand. An
`error`, `cut`, an `…Omitted` count or `textChars` under 400 → that page in the browser.
Then read the pages and collect, each with its URL: since when and where, the trade and who
they work for, what sets them apart in their own words (quote it), and anything dated.

Choose the opening by `${CLAUDE_SKILL_DIR}/references/points.md § Opening`: one thought, at
most two short sentences and one year, that no longer reads true with a competitor's name
in it (the swap test). Rules:

- Only facts their own site states: no reviews, registers or social media, nothing personal.
- A year as the site words it: "ons verhaal begint in 1967" is their story, counted as that,
  never "opgericht in 1967". A copyright year is no beginning.
- Praise the business, never the site the next paragraph improves. No such fact → no draft.
- "No year" or "names no person" under a draft is a claim too: only when the script's
  `years` and `roles` for home and about show none.

**Name**: in full in the subject and at first mention, after that without its trade word
(`Aannemingsbedrijf A. van der Lugt` → `A. van der Lugt`): initials kept, never shorter.
**Salutation**: the template's greeting with the name the user gave, else the owner or
directors their site names, a timeline entry too (two → both first names, more → who joined
last), else `[voornaam]`. A person's name comes from nowhere else, only into the salutation.

## 2. Find the two points

First name how this site earns itself back: which visitor must do what (`references/points.md
§ Value`, from step 1's facts). Open the site in the browser at phone width (375 px), then at
desktop width, and walk that visitor's route from every page they decide on (home, a service
page, a project page, the menu): not whether a form exists, but whether they reach it from
there. Keep no screenshot; reset the viewport afterwards. Letter points in a note and the
user's hint are where to look first; each is seen again or dropped.

Rank what was seen by `references/points.md § Points`: point one from the value route, point
two the highest from another group (the same only when no other has one). In the message a
point is one plain sentence of what is missing and one of what the visitor gains. The pages,
quotes and widths that prove it go in the `Seen` line, each with its link; the message
carries at most one such detail, where it helps them find it. Rules:

- Worded as a chance, from the customer's side. Never a verdict ("verouderd", "slecht"),
  never technique (CMS, scores, code, SEO rank), never taste, and never a point whose `Seen`
  line the sender cannot open and check.
- Only what was seen today, no certificate stop or bot check bypassed. What only a real
  phone decides (a number that can be tapped) is never a point.
- A third strong point → `Spare`. Under two seen, or only "looks abandoned" → no draft.

**Evidence sentence** (the "45% meer boekingen" line): only a figure the plan or the project's
template lists with its source, for one of the two points; what the plan forbids wins. Never
a figure from memory, a promise of more requests or revenue, or a client's name unpermitted.

No browser → work only from a prospect note's row and letter points: `not rechecked` on
top, `From the note, not seen today` in place of the `Seen` line. No note → no draft.

## 3. Write

Fill the project's template, in the user's language. The sender paragraph and the sign-off
are copied as they stand, but for a colon or semicolon. Check the draft and fix it:

- 120 to 220 words between salutation and sign-off; four paragraphs; no bullet list.
  Paragraph 1: the opening, nothing about the sender's offer. Paragraph 2: two points.
- One ask. The proposal sentence ("uitgewerkt in een concreet voorstel") only when the user
  said a proposal for this business exists; otherwise the template's variant without it.
- Voice (`ik`, `we`) and address (`jullie`, `u`) as the template has them. Subject (post:
  `Betreft:`) always "De website van <bedrijf>". No colon or semicolon after that label.
- No placeholder left but `[voornaam]`. Open `{…}` or sourceless fixed figure → no draft: ask.

**Channel** comes from the plan. One its latest dated entry says the sender chooses decides,
with the rule it sets aside on the Channel line. Else: e-mail forbidden or not verified → the
first direct channel it allows, usually post: `Channel: post · e-mail: <the plan's rule>`.
The plan holds a letter of its own → name it in the report. Introductions only → no draft.

**Check**, before the file is written (a `not rechecked` draft: only the recipient reading).
First the script again, `--check <url> "<quote>" …`, for every quoted text under the drafts:
`MISSING` or `ERROR` → find it in the browser, else drop the claim; `found` prints the link
for the line. Then one subagent (Agent tool) gets only the drafts, the lines under them and
the template, and opens the linked pages itself. It reports what the site contradicts (a
quote on another page, a form that is there, a person or year the lines call absent, a
year that began something else, a name cut short), then reads each message as the recipient: an
opening that reads as data in a row, a point their customer gains nothing from. A fault →
fix it once by the rules above (no source → out, under two points → no draft) and ask again;
one left → `Check: <its words>` above the draft. No Agent tool or a failed call → do its
part yourself: `check: self`.

Write to `Outreach drafts.md` (cwd: `outreach-drafts.md`), a dated section on top, per draft:

```markdown
### <Business> (<place>)

Channel: <channel, or the rule that stops it>

<a fenced `text` block, never a quote: the subject line, a blank line, the message>

- Sources: <fact> (<link>) · <evidence figure, if used> (<its source>)
- Seen <date>: <point> (<link>, <width>) · <point> (<link>, <width>)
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
check       <n> quotes found · <n> passed · <n> rewritten · <n> flagged | self
written     <file>
next        open each link, recheck on a phone, send by <channel> · /outreach <what went out>
```

Under it: hints not confirmed, what the user must supply, per draft the sentence to check.
