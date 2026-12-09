---
name: prospects
description: Build a short, checked list of local businesses whose website gives a reason to contact them, with the points for a letter. Use with /prospects.
disable-model-invocation: true
argument-hint: "[sector, places | nothing to be asked]"
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/scripts/site-facts.js" *)
---

# Prospects

Finds businesses in one sector and area whose own site shows a visitor something broken or
missing, and writes them down with the evidence. It never contacts anyone, never writes the
letter and never records an e-mail address or a person's name: the list is for an
introduction, a letter by post or a visit. It supports outreach; it does not replace asking a
client for an introduction.

## 0. Frame

Settle these before searching, from the argument, then the project, then one AskUserQuestion:

- **Sector and places**: one sector, named places. The places default to the service area the
  project's site config or `docs/product.md` names.
- **Proof**: the delivered client the letter will cite. Read its case (a project page, a
  `docs/pages/` brief) and take the **reasons** from what that project fixed. No case in this
  sector → say so first: without proof this list is for a warm introduction only.
- **Reasons**: 4 to 6 things a visitor can see on the site, starting at the home page.
  Default: reads badly on a phone, no way to ask for a quote, no photos of own work, visibly
  broken, visibly out of date. A contact form anywhere on the site is a way to ask: "no way"
  is no form at all, or a promised form or quote button that leads to none.
- **Fit**: size band, legal form if the project's outreach rules depend on it, and what is
  excluded (chains, groups where head office decides, one-person shops).
- **Budget**: sites to look at, default 20. The run ends there, or earlier when the names run
  out. Never search on to reach a number of prospects.

Say the frame in three lines before going on.

## 1. Find names

1. A business register or a trade association's member list for the sector, per place.
2. Web search for the sector and place. Expect mostly lead-selling portals: skip those.
3. Per name without a site: one lookup of that name and place (web search, or Google Maps in
   the browser as `/scan` does). One business at a time, never a list extract; stop at any
   bot check or CAPTCHA, never solve one.

Gather names until there are 1.5 times the budget or the sources are used up. Drop on sight:
outside the places, a portal, a national chain. Remove duplicates by name plus address; two
sites with one owner are one prospect.

A site counts only when a source shows it for that business or the site itself names the
business and the place. Never guess a domain from a name. No site found → "no site found",
never "has no site". No names at all → stop and report that.

## 2. Measure

`node "${CLAUDE_SKILL_DIR}/scripts/site-facts.js" <url> [url ...]` prints one JSON object per
site. Read the JSON; don't re-fetch by hand. It tells where to look, nothing more.

| Field                                            | Read it as                                                      |
| ------------------------------------------------ | --------------------------------------------------------------- |
| `error: certificate …`                           | Visitors get a browser warning. A reason; never bypass it       |
| `error: http …`, `not html`                      | Blocked or broken for the script. Says nothing yet: look        |
| `error` otherwise                                | Down, or the address is wrong: check the address first          |
| `movedHost: true`                                | Lands on another domain: find out whose before dropping it      |
| `thin: true`                                     | Too little text to count: a script-built or a nearly empty page |
| `quoteLinks: 0` with `forms: 0`                  | Maybe no way to ask for a quote                                 |
| `viewport: null`                                 | Maybe not built for a phone                                     |
| `telLinks`, `images`, `years`, `generator`, `ms` | Background only                                                 |

Background never becomes a reason. A phone makes a number tappable without a `tel:` link, so
"cannot be tapped" is never a reason or a letter point. A footer year says the year was
updated, not that the site is new or old; a CMS version is not something a visitor sees; one
fetch from one machine is not a speed measurement.

## 3. Look

Open every measured site in the browser at phone width (375 px), most hints first, until the
budget is used. Screenshot the first screen, and further down when a reason needs it. Reset
the viewport afterwards. A certificate error is not opened: the browser's refusal is the
evidence. No browser → nothing is seen, so nothing is usable: write the names as "not judged".

Only what is seen here is a reason; a count that looking does not confirm is dropped, and a
fault no count hinted at counts in full. Write down what a customer would notice: a heading
that breaks mid-word, text over an image, a notice covering the page, a quote button that is
there after all, or one that is on the home page only (open the menu and one service page). Check that the site names this business and place. Note what it shows about
size (staff, vans, "since 1992").

## 4. Check fit

For each business with at least two seen reasons: size and legal form, from its own site
first, then a public register or a company page that opens without a login. Each gets
`checked: <value> (<source>)` or `not checked`. Never estimate.

## 5. Sort

- **Usable**: two or more seen reasons, and no checked value outside Fit. A `not checked`
  stays visible in the row and is listed as an open point in the report.
- **One reason**: a single seen reason. A certificate error alone belongs here: striking, but
  fixed in an hour, so not a reason to expect a new site.
- **Dropped**: one line why (site in order, a group, a checked value outside Fit, wrong
  audience). Moved down after looking → what was counted and what was seen.
- **Not judged**: no site found, blocked, or not looked at.

Never call a prospect strong, hot or likely. The number of seen reasons is the only score.

## 6. Write

Where: a kit project whose `AGENTS.md § Backlog` names an Obsidian folder → the note
`Prospects <sector>.md` there (invoking this skill is the request to write it; follow the
`obsidian` skill). Otherwise `prospects-<sector>-<YYYY-MM-DD>.md` in cwd. The note exists →
read it, add new rows under its sections and a dated line under Sources; never change a row
or status that is there.

Layout, in the user's language, from `${CLAUDE_SKILL_DIR}/references/note.md`.

**Letter points**, per usable prospect: one per seen reason, three at most, never padded.

- From the customer's side: what they cannot do or read, not the technique behind it.
- Quoted exactly where it is text on the page.
- Add what to leave out: counts that looking did not confirm, and what the site does well.

## Report

```
PROSPECTS · <sector> · <places>
names      <n> found · <n> with a site
looked     <n> of budget <n>
usable     <n> · one reason <n> · dropped <n> · not judged <n>
fit        size checked <n>/<usable> · legal form checked <n>/<usable>
written    <file>
next       <ask <client> for introductions | /scan <url> from outside the project | other places>
```

Under it, in prose: what counting got wrong and looking corrected, the open fit points, and
what was not covered (places, names without a site). Few usable out of many looked at → say
this run found little here; that is not proof about the whole sector.
