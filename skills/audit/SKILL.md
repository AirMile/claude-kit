---
name: audit
description: Audit a whole site before delivery: errors, links, mobile, accessibility, SEO, images. Use with /audit.
disable-model-invocation: true
argument-hint: "[url | nothing for the local app]"
---

# Audit

A sweep over every page of a site, for the moments a feature-level verify doesn't cover:
before delivering to a client, before a launch, or after a big change. Small findings get fixed,
the rest lands on the backlog.

## 0. Target and pages

- **Target**: a URL argument (staging or production), else the local app. Local → prefer a
  production build (`build` + `start` from `AGENTS.md`) over the dev server, since dev mode
  distorts errors and speed. Use only a server this session started (free port when the
  default is taken); stop only what you started. Your own dev server in this folder → stop it
  before `build` (Next.js ≤ 15 shares the output dir: the dev page silently stops hydrating).
- **Pages**: `sitemap.xml` → else follow internal links from the home page (max 30) → else the
  routes on disk (`app/`, `pages/`, `src/routes/`). Dynamic routes: one example each.

Say the page count and target in one line before starting.

## 1. Check every page

Open each page in the browser at 1280px, scroll to the bottom once (scroll-triggered content),
then evaluate `${CLAUDE_SKILL_DIR}/references/page-check.js` in the page (it returns JSON: title,
description, robots meta, h1 count and text, lang, canonical, og:image, JSON-LD types, images
without alt or oversized, inputs without label, icon links, each form's field names, horizontal
overflow, links with their `#fragment`, page ids, same-page anchors without a target). Also
collect console errors (minus extension, HMR and favicon noise) and failed requests (4xx/5xx).
A `test:interactions` script in the project → run it once and add its findings.

Then, per page:

- **Mobile**: resize to 375px, re-run the script, note overflow and text that becomes unreadable;
  screenshot only pages with problems.
- **Accessibility**: inject axe-core
  (`https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js`) and run `axe.run()`;
  keep `critical` and `serious` violations.

Once for the whole site:

- **Links**: `curl -s -o /dev/null -w "%{http_code}"` every unique internal link (fragment
  stripped) → list non-2xx; a `/path#id` whose page has no `id` in its `ids` → missing anchor.
- **Speed** (only if `npx lighthouse` works): performance score + LCP/CLS for the home page and
  the heaviest page.
- **404**: a non-existent route → the app's own 404 page with a link home.
- **Forms**: each distinct form (the script's `forms`) once: fill it with made-up values, leave
  one required field empty or invalid and submit; never send a valid one. The entered values
  are still there, the error stands at its field in words, and focus is on that field or on an
  error summary.
- **Delivery**: `icons` empty and `/favicon.ico` not 2xx → no favicon. A form or an analytics
  script, and no privacy page linked from the footer → finding. A URL target: `curl -sI` the
  home page → `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`, and
  `X-Frame-Options` or a CSP `frame-ancestors`.
- **Code** (only when `AGENTS.md § Commands` has `Quality:` or `Security:`): run them once, no
  pipe; findings → `Nice` (a security finding → `Should fix`), grouped, parked in § 3 rather than fixed.
- **Raw HTML**: `curl` the home + one content page → the h1 text is in the served HTML.
- **Crawl basics**: `robots.txt` reachable. Per page from the script: `robots` noindex (one
  page while the rest is indexable → finding; the whole site → one line "indexing off", which
  is switched on at go-live), `jsonLdTypes` and `jsonLdErrors`. `docs/seo.md` exists → each
  § Pages entry: its main term in title or `h1Text`, the page in the sitemap, its schema types.
- **Dark mode** (only when the browser tool can emulate media): the screenshot equals the light
  one → finding.
- **Reduced motion** (same condition): trigger one animated interaction or scroll reveal → it
  still moves, or its end state (the content) is missing → finding.

## 2. Findings

| Severity   | Examples                                                                                                                                                                                                                                                                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Blocker    | console errors, broken links, missing anchor targets, failed requests, critical axe violations, mobile overflow, noindex on one page of an indexable site                                                                                                                                                                                                                      |
| Should fix | missing title/description, missing alt, unlabeled inputs, serious axe violations, images > 300 KB, no og:image, no own 404, h1 missing from raw HTML, JSON-LD parse error, SEO page without its main term or missing from the sitemap, a form that loses its values or shows no error at the field on a failed submit, no favicon, no privacy page next to a form or analytics |
| Nice       | duplicate titles, h1 count ≠ 1, missing canonical, speed below 80, no robots.txt/JSON-LD, an SEO page without its schema types, dark mode/reduced motion ignored, a missing security header                                                                                                                                                                                    |

Group identical findings across pages (one line, page count), don't list them per page.

## 3. Fix or park

AskUserQuestion (multiSelect): which groups to fix now. Recommend the small, safe ones: alt
texts written from context, meta via the framework's metadata API, labels, image sizes/formats.
Fix them, then re-check only the affected pages.

The rest → one backlog item per group (the place `AGENTS.md § Backlog` names), after one
confirmation: ideas, or near the top for a blocker the user chose not to fix now. No backlog or
unreachable → list them in the report; never create a file for them.

## Report

```
AUDIT · <target> · <n> pages
blocker    <n> (<fixed n>)
should     <n> (<fixed n>)
nice       <n>
parked     <n> items in <backlog | the report>
mobile     <ok | n pages with issues>
speed      <score or —>
code       <n findings | —>
```

Offer to save the report as `docs/audits/YYYY-MM-DD.md` (useful to show a client what was
checked), then `/commit` for the fixes.
