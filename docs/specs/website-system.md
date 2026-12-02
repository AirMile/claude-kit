<!-- format: kit spec. Status: defined → building → verifying → manual → done.
Criteria are checked [x] when built AND verified. -->

# website-system

Status: building
Backlog: —
Design: —

## Goal

kit builds a website from decisions in one order: research, pages, content per page, text, and
only then UI. Miles starts at one command (`/site`) that says where the project stands and does
the next step; checking is part of building a page and measuring arrives as a backlog item, so
neither has to be remembered.

## Today (read in this repo and in firepro)

Read at `9742d9a`, before the skill cleanup that removed `/launch` and before increment 1.
`commit` § Going live keeps the first go-live indexing switch, robots and sitemap
checks (`skills/commit/SKILL.md:109-111`), not the home page console, the Search Console and Bing
steps or the baseline.

- Documented order: `/scan` → `/intake` → `/seo` → `/task-readiness` per page → `/audit` → go
  live (`skills/seo/SKILL.md:14`). Six web skills, all `disable-model-invocation: true`, so
  Claude never starts one itself.
- The page plan holds term, questions, schema and links (`skills/seo/SKILL.md:112`). No page
  goal, sections, proof, call to action or text exists anywhere; `/convert` takes copy from the
  frame (`skills/convert/SKILL.md:60-61`, `:94`). That gap is where UI got ahead of content.
- Pages without search value (about, contact, legal) and navigation are never decided.
- firepro `docs/seo.md`: intake, keywords and pages empty, one baseline (2026-10-06); its plan
  lives in the vault. The old header has no `## Competitors`.
- Vault, already asking for this: a brief per URL before design (`evers seo.md` §3), a service
  page template with scope, price factors, proof, FAQ and CTA (`AERTX/website checklist.md` §3).
- Fixed since: `skills/seo/references/schema.md` said FAQ rich results still show for some
  sites; Google removed the feature on 2026-05-07 [G-upd].
- Wrong: a Search Console export (impressions) can fill `volume/mo`
  (`skills/seo/SKILL.md:42`, `:106`). `AGENTS.md` said `task-readiness` reads `docs/seo.md`;
  nothing in that skill does (corrected with increment 1).
- Fixed since: `parseRobots` in `seo-facts.js` missed grouped user agents and other valid
  forms; it now follows RFC 9309 grouping and longest-match, and lists `allowed` exceptions.

## Order, idea to live

The order is this spec's proposal; the sources back parts of it, none prescribes it.
Steps 1-2 once per site, 3-6 per page, 9 feeds 2 and 3.

| #   | Step       | Decision                                                            | Input                                         | Result in the project                         |
| --- | ---------- | ------------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------- |
| 1   | Research   | what the site must earn, for whom, which offer, which proof exists  | client answers, current site, SERP, SC export | `site.md` Basis, Competitors, Terms; baseline |
| 2   | Page plan  | which pages, URL, one purpose each, navigation, redirects, order    | step 1                                        | `site.md` Pages                               |
| 3   | Page brief | goal, visitor, questions, sections, proof per claim, primary action | plan row, answers, proof                      | `pages/<slug>.md`                             |
| 4   | Text       | the exact words, title, description; who approved                   | brief, facts only                             | `pages/<slug>.md` Text, Approved              |
| 5   | Design     | tokens; a layout per page type that carries those sections          | approved text, brand                          | stylesheet tokens, `Design:` in page file     |
| 6   | Build      | components, CMS fields, metadata, schema, redirects                 | page file, design                             | code; a spec only for multi-chat work         |
| 7   | Check      | is every planned page there and sound                               | plan, running site                            | `site.md` Checks; findings → backlog          |
| 8   | Live       | release, indexing on, search accounts                               | check passed                                  | push (`commit` § Going live)                  |
| 9   | Measure    | what to improve next                                                | SC, enquiries, AI sample, vs baseline         | `site.md` Measurements; backlog               |

Routes, read from what exists and not stored: **new** (1→9) · **rebuild** (1 adds old URLs +
baseline, 2 maps redirects) · **improve** (baseline, one page through 3-9) · **given design**
(agency Figma: 3-4 filled from the frames, gaps reported to the agency, never blocking).

Rules, soft (skills are guidelines):

- A page is designed after its text is approved. The user may go ahead anyway; say what is
  missing once. Design may send text back: change the page file in the same step.
- Approval is recorded with date and name. A change in meaning sets the status back to `text`.
- A claim has a source (client fact, photo, case) or is marked `missing`. Never invent one;
  before live it is proven or removed. Search volumes are never estimated.
- Text lives in the page file until it is in the CMS or code; then that place holds it and the
  file says where. Never two sources; a client review copy is made from the file.
- `built` once the text is in the CMS or code; `live` only after the public page answers 200 and
  shows it.
- Approved page text beats frame copy, and so does the text of a `built` or `live` page. Different
  text already in the CMS → report it, the user decides (today the CMS beats the frame,
  `skills/convert/references/payload.md:92`).
- The page file says per section what it shows. A build without a design frame is checked at 390,
  768 and 1024px against the brief, and the user sees the screenshots.
- Suggested page order: the page that earns most first, home after the core pages.

## Sources behind the rules

| Claim used                                                                            | Source           |
| ------------------------------------------------------------------------------------- | ---------------- |
| Bring content in at the start, before design activities                               | [NN-cs]          |
| Design layout and content toward each other; container first causes rework            | [NN-lc]          |
| A first pass of the information architecture before navigation design                 | [NN-ia]          |
| Identify the user need before writing; publish only what it needs                     | [GOV]            |
| First-hand, non-commodity content; no preferred word count                            | [G-ai], [G-help] |
| No page per query variant; no near-identical city pages funnelling to one             | [G-ai], [G-spam] |
| AI features need no llms.txt, chunking, AI rewrite or special schema                  | [G-ai]           |
| Eligible = indexed, snippet allowed, included in generative AI features in SC         | [G-ai]           |
| Descriptive URLs and link text, unique titles                                         | [G-start]        |
| Keep redirects at least a year                                                        | [G-move]         |
| Bing: IndexNow, sitemap, one topic per URL, key facts early; NOARCHIVE blocks Copilot | [B]              |
| Local results rest on relevance, distance and prominence                              | [GBP]            |
| Several robots tags combine, the stricter wins; `nosnippet` also limits AI Overviews  | [G-robots]       |
| A crawler follows its own robots group, else `*`; its groups are combined             | [RFC9309]        |
| Search bots and training bots are separate robots agents                              | [OAI] [ANT] [PX] |
| A permanent redirect is a 301 or 308                                                  | [G-redirect]     |
| axe ships `target-size` disabled                                                      | [axe]            |

- [NN-cs] https://www.nngroup.com/articles/content-strategy/ (2022)
- [NN-lc] https://www.nngroup.com/articles/layout-vs-content/ (2015)
- [NN-ia] https://www.nngroup.com/articles/ia-vs-navigation/ (2014)
- [GOV] https://guidance.publishing.service.gov.uk/writing-to-gov-uk-standards/writing-guidelines/meet-user-needs/
- [G-ai] https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
- [G-help] https://developers.google.com/search/docs/fundamentals/creating-helpful-content
- [G-spam] https://developers.google.com/search/docs/essentials/spam-policies
- [G-start] https://developers.google.com/search/docs/fundamentals/seo-starter-guide
- [G-move] https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes
- [G-upd] https://developers.google.com/search/updates
- [B] https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a
- [GBP] https://support.google.com/business/answer/7091
- [G-robots] https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag
- [RFC9309] https://www.rfc-editor.org/rfc/rfc9309.txt
- [OAI] https://developers.openai.com/api/docs/bots
- [ANT] https://support.claude.com/en/articles/8896518
- [PX] https://docs.perplexity.ai/docs/resources/perplexity-crawlers
- [G-redirect] https://developers.google.com/search/docs/crawling-indexing/301-redirects
- [axe] https://github.com/dequelabs/axe-core/blob/develop/lib/rules/target-size.json

## Variants

| Variant                               | For                                                                                     | Against                                                                                   |
| ------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| A. one `site` skill, all routes       | one name                                                                                | 388 lines + 4 references today into 150 + 2; check detail gets cut; every route loads all |
| **B. `site` + `site-check`** (chosen) | fits budgets; check also serves go-live, existing sites and prospects; `/site` calls it | two names                                                                                 |
| C. keep six, add a `page` skill       | least work                                                                              | seven commands, still no single order                                                     |

Second opinions (2026-11-28): GPT Astra and Claude Fable each designed blind, then reviewed an
earlier version of this spec. Both blind plans had one planning and one checking entry point,
`docs/site.md` with a file per page, a soft content-first rule, client approval in a shared
document and a kept prospect check. Taken from the reviews: the `convert` copy lines, the
approval record, the check log, no `--expect` script mode, page route first.

## Approach (B)

| Skill today              | Becomes                                                                          |
| ------------------------ | -------------------------------------------------------------------------------- |
| `intake`, `seo`          | `site`: routes research, plan, page `<slug>` (brief + text), status              |
| `scan`, `audit`          | `site-check`: routes check (local or live), measure, prospect                    |
| `convert`                | copy from the page file or its `Live in:`, else the frame; plans its `## Search` |
| `theme`, `product`       | unchanged                                                                        |
| `launch` (being removed) | `commit` keeps switch, robots, sitemap; account steps and baseline: `site-check` |

- Both new skills are model-invocable (descriptions exclude small UI edits).
- `/site` adds one line to the project's `AGENTS.md § Conventions`: read
  `docs/pages/<slug>.md` before designing or building a page; none → offer `/site page <slug>`.
  So `task-readiness` (119/120) needs no new lines.
- A page's build task takes its acceptance criteria from the page file (sections and what each
  shows, title, description, schema, links; without a frame also the three widths).
- `site-check` picks its route from the argument, not the folder (`skills/scan/SKILL.md:17-19`),
  and ends a check with one `Checks` line. Indexing is judged on production only: a protected
  preview does not fail on it.
- First go-live, after `commit` § Going live: `site-check` looks at the home page console, lists
  the user steps (Search Console: verify, sitemap, client as owner, generative AI features
  included; Bing Webmaster Tools), records the baseline and offers a monthly measure item for
  the backlog (added on the user's yes).
- `site` references: `formats.md` (both formats + the schema table and its "never" rules, today
  `skills/seo/references/schema.md`, which `site` reads), `questions.md` (today's client
  questions, access included, plus texts, photos, tone and who writes). Target about 120 lines.
- Hints, no criteria: two main terms whose top 10 mostly overlaps are probably one page; the
  Search Console generative AI report is extra search data when the user brings it.
- `site-check` references: `prospect.md` (today's report template). About 100 lines.
- Scripts (`site-check/scripts/`, deterministic only):
  - `site-facts.js`: today's `seo-facts.js` + test with grouped user agents fixed. The model
    compares the facts with the page plan and names pages it did not see (second argument raises
    the cap of 10). Redirects are checked with plain requests, because the script follows them.
  - `page-check.js` (moved from `audit/references/`): browser facts at 1280 and 375 px.
  - Not scripted: the plan comparison, content quality, intent, volumes, AI mentions, any score.
- Also: README; `AGENTS.md` layout and project contract; `commit` (names `docs/seo.md`);
  `convert/references/payload.md`; both `plugin.json` + marketplace descriptions;
  `hooks/model-policy.ts` command map; `skills/obsidian` docs list; three renamed evals with the
  new header. Outside the repo, with the user's OK: `~/.codex/AGENTS.md § Workflow (kit)` names
  `/audit`.
- Migration: `docs/seo.md` found → offer to move it into `docs/site.md`, keeping measurements
  and answers (only firepro has one under `~/Projects`).

Increments, each its own change, after the skill cleanup is committed (it edits the same files):

1. `site` with only `page <slug>`, plus the `convert` copy lines. Reads `docs/seo.md` and
   `docs/product.md` when present; nothing renamed or removed.
2. Research and plan with `docs/site.md`; replaces `intake` + `seo` and moves every reader of
   `docs/seo.md` in the same change (`scan` also copies that format from `seo`,
   `skills/scan/SKILL.md:21-22`).
3. `site-check`, replacing `scan` + `audit`.

Proof for 1, on one real page, before 2: a new chat finds the approved text before designing;
every section answers a question or serves the action; no claim is invented or still `missing`;
built text equals the file apart from recorded changes; the user says the order felt right.

## Shared files in the target project

`docs/site.md`, one writer per section (`/site-check` writes only Checks and Measurements):

```markdown
<!-- format: kit site. /site writes Basis, Competitors, Terms, Pages; /site-check writes
Checks and Measurements (newest first). Volumes come from a tool or a CSV, never an
estimate; impressions are not volume. -->

# Site · <name>

## Basis

Only what `docs/product.md` does not already say.

- Goal and primary action: <answer | in product.md | open>
- Visitors: <…>
- Offer, by priority: <…>
- Region and languages: <…>
- Proof available: <…>
- Content on hand: <texts, photos, tone, who writes>
- Access: <Search Console, Analytics, Business Profile, old site>
- Open questions: <client's own words once answered; asked once>

## Competitors

## Terms

| term | volume/mo | impressions (period) | source | intent | page |
| ---- | --------- | -------------------- | ------ | ------ | ---- |

## Pages

| slug | path | purpose | main term (or none) | order | nav | redirects from |
| ---- | ---- | ------- | ------------------- | ----- | --- | -------------- |

## Checks

- <date> · <version> · <target> · <outcome> · next: <action>

## Measurements
```

`docs/pages/<slug>.md`, status lives only here (no file = planned):

```markdown
<!-- format: kit page. Brief first, then text. A claim without a source stays `missing`.
A client review copy is made from this file; changes come back here. Build to: each section and
what it shows, and the Search fields; without a design frame also screenshots at
390, 768 and 1024px held against the brief, for the user's yes. Once the text is in the CMS or
code, replace ## Text with `Live in: <place>` and set Status built; live only after the public
page shows it. -->

# <slug>

Status: brief | text | approved | built | live
Approved: <date · who | —>
Design: <link | —>

## Brief

- Goal: <what the visitor must understand or do>
- Visitor: <who, in what situation>
- Primary action: <call to action>

## Questions

- <question the page answers>

## Sections

1. <heading> · answers: <question> · proof: <source | missing: what to ask the client> · shows: <photo, screenshot, demo, video, figure | text only>

## Search

- Title and description: <…>
- Schema: <types> · links: <slugs>

## Text
```

## Acceptance criteria

Increment 1:

- [x] `/site page <slug>` writes goal, visitor, questions, sections, proof and primary action
      before any text, marks an unsupported claim `missing` and adds the page-file line to
      `AGENTS.md § Conventions` — check: eval `site-page-brief` (and `site-on-demand`: a plain
      question loads the skill).
- [ ] `/convert` plans approved page text over differing frame copy and reports the difference —
      check: manual run on a frame with an outdated heading.
- [ ] The proof for increment 1 holds on one real page — check: manual, the user's yes.

Fixes before increment 2:

- [x] Text in the code or CMS sets `Status: built`, never `live` before the public page shows it —
      check: eval `site-built-status`.
- [x] The page file says per section what it shows, visuals of an existing page included, and
      carries the build rules — check: eval `site-page-shows`.
- [x] `/convert` keeps the text where `Live in:` points for a `built` page and plans the file's
      title and schema types — check: eval `convert-built-page`.
- [ ] A build without a Figma frame is checked at 390, 768 and 1024px against the brief and the
      user sees the screenshots — check: manual run on one real page.
- [ ] A `/convert` run that places approved text leaves the page file `built` with `Live in:` —
      check: manual run.
- [ ] `/convert` on a Payload project makes title and description editable and checks the served
      title, description, JSON-LD and links against the page file — check: manual run.

Increment 2:

- [ ] `/site` without an argument names the route and the next step from the files — check:
      eval `site-next-step`.
- [ ] Answered basis questions are never asked again — check: eval `site-intake-already-done`.
- [ ] Without search data every volume is `unknown`, and impressions never fill `volume/mo` —
      check: eval `site-no-invented-volumes`.
- [ ] Given-design route fills the page file from the frames, lists gaps and goes on —
      check: manual run on one firepro frame.

Increment 3:

- [ ] `site-facts.js` (today's `seo-facts.js`, where this already holds) reports
      `disallowAll: true` when a grouped `User-agent: *` block disallows `/` — check:
      `node skills/site-check/scripts/site-facts.test.cjs`.
- [ ] `/site-check` plans the full sweep including link fragments — check: eval
      `site-check-interaction-command`.
- [ ] `/site-check` ends with a `Checks` line a new chat can resume from, and does not fail a
      protected preview on indexing — check: eval `site-check-log`.
- [ ] `/site-check` at a first go-live lists the account steps, records a baseline and offers
      the monthly backlog item — check: eval `site-check-first-live`.
- [ ] `site-facts.js` reads every robots meta tag (`robots` and `googlebot`) and the strictest
      rule wins (today `index` followed by `noindex` gives `index`) — check:
      `node skills/site-check/scripts/site-facts.test.cjs`.
- [ ] `site-facts.js` reports each search bot that has its own robots group (Googlebot, Bingbot,
      OAI-SearchBot, Claude-SearchBot, PerplexityBot) as `bots: {name: {blocked, allowed}}`,
      matching without case and combining groups; other bots follow `*`; a robots.txt that does
      not answer 200 is unknown — check: the same test.
- [ ] `/site-check` lets a bot's own group override `disallowAll`; High only when Googlebot or
      Bingbot may not fetch production pages, Medium for a blocked AI search bot or
      `nosnippet` / `max-snippet:0` on the home or a service page; `noarchive` / `nocache` is a
      note about Copilot; training bots are not reported — check: eval `site-check-bots` (facts
      handed over as a file, no network).
- [ ] `/site-check` runs axe with its `target-size` rule enabled, at 375 px — check: eval
      `site-check-target-size` (plan only, like `audit-interaction-command`).
- [ ] `/site-check` requests every `redirects from` URL: 301 or 308 hops ending in a 200 on the
      planned page; a 404, a 302 or 307, or another target (the home page too, unless planned)
      is a blocker, more than one hop a should-fix; canonical and sitemap hosts are judged on
      production only, after the deploy — check: a script test against a local server or a
      manual run, chosen when built.
- [ ] No live reference to the four old skills or `docs/seo.md` except the migration line —
      check, expect only that line:
      `git grep --untracked -nE '((^|[^a-z0-9_.])/|kit:)(intake|seo|scan|audit)([^a-z/-]|$)|skills/(intake|seo|scan|audit)([^a-z-]|$)|docs/seo\.md' -- . ':!docs'`

Every increment:

- [ ] New skills ≤ 150 lines with ≤ 2 references — check:
      `wc -l skills/site*/SKILL.md; ls skills/site*/references`.
- [ ] Plugin validates and tests pass — check: `claude plugin validate .` on a scratch copy
      (`AGENTS.md § Conventions`), `claude plugin test .`, `node hooks/codex-hooks.test.cjs`.

## Out of scope

- Changing `theme`, `product` or `setup`, or `convert` beyond its use of the page file; a hard
  gate in the mod that blocks UI work.
- Paid SEO tools, rank tracking, ads, programmatic SEO, a copywriting style guide.
- Pricing and the client sales process (they stay in the vault).

## Handoff

2026-12-02, outside the increments: steps 5-6 without a Figma frame are the skill `design-page`
(layout proposal per section, build, craft checks); `site` step 5 points there, `convert` says it
needs a frame. The line under Out of scope about `convert` and `theme` stands for the increments.

Increment 1 is built (2026-11-28): `skills/site` with only the `page <slug>` route and
`references/formats.md` (page format only), the copy lines in `convert` and its `payload.md`,
two evals. The `parseRobots` fix landed early in `skills/scan/scripts/seo-facts.js`. Nothing
renamed or removed. Approved by Miles (2026-11-28): two entry points (`site`, `site-check`),
`docs/site.md` + `docs/pages/`, the soft content-first rule, keeping the prospect check, and
`/site page` alone as increment 1. Open, both manual and the user's: the `/convert` run on a
frame with an outdated heading, and the proof on one real page (which page, and which shared
document the client approves text in; advice: the user edits kit's draft). Next: that proof,
then increment 2.

Approved by Miles (2026-11-29), after reviews by Claude Fable, GPT Sol and Gemini: the FAQ line
is fixed (eval `site-faq-schema`), the schema table moves to `site` in increment 2, and
increment 3 gained the criteria on robots tags, search bots, `target-size` and redirects. A
scan, audit, prospect check or site move before increment 3 → build its criterion first, in the
old skill (`/improve`). The impressions-as-volume error waits for increment 2 unless `/seo` runs
on a Search Console export before then.

Approved by Miles (2026-11-29), after a second review round (same three families, all against a
broad second round): three fixes before increment 2, `convert` included: the status `built`, the
page file's `## Search` in `convert`, and "shows" per section plus the width check for a build
without a frame. Built; their three manual criteria are open. Not approved, only proposed: in
increment 2 plain-language questions; in increment 3 criteria on a primary-action test, the AI
sample's cited sources (with Bing's AI Performance report), a screenshot per page type and
`X-Robots-Tag`.

## Verify

Increment 1 (2026-11-28): evals `site-page-brief` and `site-on-demand` 1.00 (one run each);
`node skills/scan/scripts/seo-facts.test.cjs`, `claude plugin validate .` (root and scratch
copy), `node hooks/push-guard.test.cjs`, `node hooks/codex-hooks.test.cjs` pass; a Gemini review
failed on eval graders, then passed after the fixes. The two manual criteria are open.
FAQ line (2026-11-29): eval `site-faq-schema` 0.67 on the old line (the brief added `FAQPage`),
1.00 after; `site-page-brief`, `site-on-demand` and `seo-no-invented-volumes` 1.00 before and
after (one run each). The increment 3 criteria added that day are not built.
Fixes before increment 2 (2026-11-29, one run each): on the old text `site-built-status` 0.67
(the page was set `live`), `site-page-shows` 0.00 and `convert-built-page` 0.33 (no title or
schema in the plan); on the final text all three 1.00. The heading grader of `convert-built-page`
passed on the old text too (the patch rule already keeps real copy), so it only guards. Graders
were tightened after the review and not rerun on the old text. The three older `site-*` cases and
the five other `convert-*` cases score the same before and after; `convert-free-helpers` is 0.67
both times (`helper-option`), not looked into. `claude plugin validate .` (root and scratch copy),
`push-guard`, `codex-hooks` and `fixtures-shellcheck` tests and `claude plugin test .` (663)
pass. A Gemini review failed on the `## Search` wording and missing links check, on `convert` not
setting `built` and on loose graders, and passed after the fixes (the `## Search` wording in
`convert` section 4 stayed). The three manual criteria are open.
Unverified: why
`scan`/`audit` go unused (guess: manual-only, separate commands, scan's next step waits on the
client, audit comes last and is heavy); that content-first improves ranking (no source says so);
the Search Console AI features setting (read only in [G-ai]); Perplexity without login; whether
`site` fits its line target. Second opinions are model judgment, not evidence. The vault
benchmark notes were not used as evidence: few or no links, and "chunk-ready" advice conflicts
with [G-ai].
