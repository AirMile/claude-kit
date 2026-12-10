---
name: outreach
description: Run one round of client acquisition from what was already tried - settle what came back, work the open prospects first, pick an approach the log does not hold yet, draft the messages and log the round. Use with /outreach.
disable-model-invocation: true
argument-hint: "[what happened since the last round | nothing]"
---

# Outreach

Keeps acquisition going round after round without repeating itself. Each round reads what was
tried, settles what came back, chooses one next step and drafts for it. It never sends, posts,
calls or submits: the user does, and tells the next round what happened. `/prospects` finds
businesses, `/pitch` writes a first message by the template; this skill decides who and how.

## 0. Read

Folder: the Obsidian folder `AGENTS.md § Backlog` names (invoking this skill is the request to
write there; follow the `obsidian` skill), otherwise cwd. Read, in this order:

- **Plan**: the note the user names, else the one the prospect notes link to, else
  `docs/product.md`. Take from it the proof (delivered clients and what was measured there),
  the offer, what may and may not be promised, the allowed channels, the capacity and when to
  decide. Nothing found for proof, offer or channels → one AskUserQuestion, then go on.
- **Prospect notes**: every `Prospects *.md` (cwd: `prospects-*.md`): rows, dates, letter
  points, the dated lines under Sources, and statuses (`new` = the first of the note's list).
- **Log**: `Outreach log.md` (cwd: `outreach-log.md`), format in
  `${CLAUDE_SKILL_DIR}/references/log.md`. Missing → this is round one: create it at the end,
  and fill "Tried" first from what the prospect notes already show (searches under Sources,
  rows with a status other than `new`).
- **Drafts**: `Outreach drafts.md` (cwd: `outreach-drafts.md`), when it exists. A draft with
  a `Sources` line is `/pitch`'s: the first message to that business, never rewritten here.

**Channels** come from the plan, never from this skill. A channel the plan forbids or leaves
unverified is not drafted for, whatever worked elsewhere: say which rule stops it. No rules in
the plan → only an introduction through someone the user knows, a letter by post and a visit
count as allowed; anything electronic or by phone is "not verified" until the user names the
source that allows it.

## 1. Settle

Ask once what happened since the log's last date (round one: since the prospect notes' dates),
unless the argument already says: what was sent, who answered, which talks took place. Then,
on the user's word only:

- Update the status and date of the prospect rows they name, with a value from that note's own
  status list; never another row, never a note text. A follow-up or a visit changes no status:
  the log holds the touches. A draft never changes a status.
- Fill the Result of the log rows it belongs to; a sent `/pitch` draft with no row gets it here.
- Silence is a result only when the user gave a send date and the wait has passed (the plan's,
  default 10 days). A log row the user never confirmed as sent keeps Result `drafted`: it was
  not tried, and it does not count when varying.

## 2. Open work first

List what is waiting, in this order:

1. Answers and agreed introductions without a next step
2. Follow-ups that are due (sent, the wait has passed, no answer, fewer than two touches)
3. Drafts written in an earlier round and not sent
4. Usable prospects still on `new`

The capacity is the plan's (hours a week, projects at once), default five open prospects; all
four kinds count. At or over it → no new search this round, however short the list looks: say
so in one line. A plan step that must come first and is not ticked (an agreement, a
permission to cite a client) → that is the next step, before any message.

## 3. Choose one step

The first that applies: a reply to answer; a follow-up; unsent drafts (the step is "send
these": no new draft, no row for a draft the log holds); a first approach of usable `new`
prospects, by the plan's order of channels (warm before cold), for as many as the capacity
leaves beside the prospects already in contact; a new search. One step a round. Nothing
applies (all sent is still inside the wait) → the step is `wait until <date>`: skip 4 and 5.

An approach is a **combination**: sector, places, source of the names or introducer, channel
and angle. The angle is what the message opens with:

- `site`: what their customer cannot do or read on the site (the letter points)
- `question`: a question about their own work that the offer answers
- `proof`: what changed at the proof client, with measured figures only
- `nearby`: the proof client is in their trade or their street
- `occasion`: something dated their own site shows (a move, an anniversary, a vacancy)

Rules for varying:

- Never propose a combination the log holds with a result. Same business, next touch → a
  different angle than every earlier touch; two touches without an answer → no third: fill
  the log Result `stopped: two touches` and propose the note's `dropped` status to the user.
- Change one thing at a time against the last round without result, in this order:
  introducer or source, angle, channel, places, sector. Two things at once teaches nothing.
- A combination that got an answer is repeated on new businesses before anything new is tried.
- Three rounds on one sector with no talk → say that the selection may be wrong, propose
  the plan's fallback, and ask before changing sector.
- Every combination within the plan is used up → say so and stop. Never invent a channel.

New search → do not search here. Give the frame for `/prospects <sector>, <places>` with the
source to use and what earlier searches already covered; log it as `search proposed` with
Result `proposed`, and skip step 4. A first letter or mail (not an introduction request) in a
project with a pitch template (`Pitch template.md`, cwd: `pitch-template.md`) → not drafted
here either: give `/pitch <businesses>`, which looks at each site that day, and log `pitch
proposed` the same way. The user says `/pitch` gave no draft → draft it here, another angle.

## 4. Draft

Write to `Outreach drafts.md` (cwd: `outreach-drafts.md`), a dated section on top, one draft
per business, in the user's language. Per draft: the business, channel, angle, and the text
in a fenced `text` block, never a quote (it must copy clean into a mail).

- Order: what was observed, what it costs their customer, the proof, one ask.
- One ask that costs little: twenty minutes, a visit, a yes to an introduction. Never two.
- A site point comes from the prospect note's letter points or the `Seen` line of the
  business's `/pitch` draft, nothing added to it. Neither → the angle `site` is not available;
  never make one up. A point about what only a real phone shows (a number to tap) is skipped.
- No colon and no semicolon in a message: two sentences, or a comma.
- Proof: only figures and names the plan gives, and a client name only when the plan says
  permission was given; none → the angles `proof` and `nearby` are not available. Never a
  promise of more requests, revenue or ranking.
- Their customer's side, never the technique, never a verdict ("outdated", "bad").
- Introduction request: written to the introducer, as a question they can pass on, and the
  prospect says yes before any contact.
- Follow-up: three sentences at most, the new angle, no reference to being ignored.
- A person's name, an e-mail address or a phone number is never looked up: the salutation of
  the business's `/pitch` draft or the user's word, else `[first name]`. One page for a
  letter; price only when the plan says to name it.
- Add under each draft: recheck the site points on a phone on the day it goes out.

## 5. Log

Add one row per step to "Tried" with Result `drafted` (also for a `/pitch` draft that has no
such row yet: Kind `letter`, angle `site`), and a dated line under "Lessons" only
when a result this round showed something (what to repeat, what to stop). "Rules": the plan's
channels as read this round. "Used up": a line when a search's sources ran out of names. Never
change or remove an earlier row except to fill its Result in step 1.

## Report

```
OUTREACH · round <n> · <date>
settled    <n> results from the user · <n> silent after <n> days
open       <n> answers · <n> follow-ups due · <n> unsent drafts · <n> new
step       <kind> · <sector> · <channel> · angle <angle>
changed    <the one thing that differs from the last round, or "first round">
drafts     <n> in <file>
log        <file>
next       <send the drafts, report back | /pitch <businesses> | /prospects <frame> | finish <plan step>>
```

Under it, in prose: why this step and not a new search, what the plan forbids that was left
out, and what only the user can do before the next round. No result yet → say that nothing
can be concluded; a round without answers is not proof that the approach fails.
