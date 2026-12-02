---
name: convert
description: Turn a Figma frame into working UI code, wired to the project's Payload CMS when it has one. Only with a frame; a page without one is /design-page. Use with /convert.
disable-model-invocation: true
argument-hint: "[figma url | exported frame png] [target page/component]"
---

# Convert

Figma frame → code in the project's stack and tokens, verified against the frame in the browser.
A page that has no frame → `/design-page`. Follow the task’s verification and commit instructions.

## 1. Input

The source is a Figma URL with a `node-id` (ask once if none was given). Read it with the Figma MCP:

- `get_metadata` on the frame → the section split and each section's node id.
- Per section: `get_design_context` + `get_variable_defs` + `get_screenshot`. Never one call for a
  multi-section frame. The returned code is a reference to adapt, not code to paste.
- `get_code_connect_map` → sections already mapped to a component: reuse that component.
- `get_motion_context` (recursive) when the frame has prototype interactions or animated variants.
- Other frames of the same page (names on its Figma page; a large `get_metadata` result is saved
  to a file → regex top-level frames) → read them: a mobile frame decides the collapse (step 5),
  a state frame (other tab, year, step) gives content. Content-only state frames → one read-only
  `use_figma` dump of text + fills across all (load `/figma-use` first), not `get_design_context`
  each; map by position, not text (copies keep stale names and copy); report copy mismatches.

Figma MCP missing → AskUserQuestion: Reconnect via `/mcp` (Recommended) / an exported frame PNG
(`Read` it; every value from it is `estimated` in the report).

Then the target: which page/route or component file. Existing file → this is a **patch**: keep
everything the frame does not show (data fetching, props, handlers, copy that's real). A page
that renders already → screenshot its route first; the plan lists only what the frame changes. A
component shared by several pages → name those pages in the plan; they change too.
A frame that only adds content to a converted section (another tab, state or item) → content
patch: fill the existing props/CMS defaults, skip steps 2, 3 and 5; verify that section only.

## 2. Fidelity and motion

- **1:1**: match the frame's values; map each to the nearest existing token, and only use an
  arbitrary value when no token matches. A site-wide layout token (container max, gutter,
  breakpoint) beats a conflicting frame value: keep the token, note the gap in the mapping table.
- **Motion**: only what Figma defines (variants, prototype interactions, motion context). One row
  per effect: element · trigger (hover, press, focus, scroll-into-view) · effect · timing, with the
  computed value to expect. Always honour `prefers-reduced-motion`. Motion the frame doesn't define
  is a separate `/task-readiness` item. Cursor and static hover/focus feedback are baseline usability:
  reuse site patterns even when Figma omits states; do not invent new motion.

## 3. Tokens

Find the project's design tokens: CSS variables in the global stylesheet (`:root` / `@theme`),
the Tailwind config, or a theme file. None exist → recommend running `/theme` with this frame
first (AskUserQuestion: Run /theme first (Recommended) / Derive a minimal set here). Minimal set
= colors, font families, a spacing scale, radii: CSS variables in the global stylesheet; say so.

## 4. CMS

`payload` in `package.json` → read `${CLAUDE_SKILL_DIR}/references/payload.md` now and apply it in
the plan, build and verify steps below. No Payload → components take their content as props.
Copy: `docs/pages/<slug>.md` for this page is `approved` → its text beats the frame's; `built` or
`live` → the text where its `Live in:` points does. The plan lists each difference. No file, `brief`
or `text` → the frame, else `docs/product.md`. From `approved` on, plan and build its `## Search`.

## 5. Plan

When a spec already holds the sections and CMS table, write the mapping, motion, responsive and asset tables below in the chat, then build.
Standalone: write a short plan in the chat:

- **Sections**: the page split top to bottom, with the component per section (reuse existing
  components first; grep before creating).
- **Mapping table** per category: `figma value → token` (one row per section for spacing; per
  color segment of a heading also weight/italic; one line-count row per heading; overlaps exact;
  fixed heights and aspect ratios exact at desktop widths). An accent font on one word of a
  heading is usually emphasis → reuse the codebase's accent pattern before adding a font.
- **Motion table** from step 2 (or "none").
- **Assets**: which images/icons come from the frame (exported files, never redrawn), which stay
  props/data. Asset URLs from the MCP are temporary → download them in this run
  (`download_assets` for any the design context didn't give). SVGs stay files: never inline,
  redraw or swap for a library icon, unless the layer names an icon of the library the project
  already uses (e.g. `lucide/arrow-right`): then use that library's component.
- **Responsive**: one row per section at 390 / 768 / ≥1024 (layout, columns, height rule). A
  mobile frame decides the collapse; none → read `${CLAUDE_SKILL_DIR}/references/responsive.md`
  and reuse the site's existing collapse pattern (its carousel, tabs, breakpoints) first.
- **CMS table** when `payload.md` applies.

Open choices left → ask before building; none → build.

## 6. Build

- Layout with flex/grid + gap; never absolute positioning copied from Figma coordinates, except
  for real overlap (badge on a card, layered media).
- Semantic HTML, alt text, labelled controls, visible focus states.
- Enabled actions need an appropriate cursor and visible hover/focus feedback; reuse shared
  control styles. Disabled controls must not look actionable; text fields keep a text cursor.
- Copy: real text from the source step 4 names; never lorem ipsum.
- Assets go in the slot the plan names, as exported files with their own aspect ratio.

## 7. Verify (max 3 rounds)

Dev server: only a server this session started (default port taken → a free one; see
`AGENTS.md § Git`). Stop only what you started. A second dev server is refused (Next 16+,
one per dir) → AskUserQuestion: use the running one read-only (Recommended) / `build` + `start`
on a free port (rebuild after each fix) / stop it first.

Each round:

1. Scroll top to bottom once, then screenshot the result at the frame's width; `Read` it next
   to the frame screenshot.
2. Console errors → fix first.
3. List discrepancies, fix in order: layout/structure → spacing/sizing → colors/details.
4. Compare computed values of key elements against the Figma values from step 1; any mismatch
   is a finding (skip for a PNG source).
5. Motion rows: trigger the state headless (a hidden pane freezes transitions): Playwright MCP;
   "Browser is already in use" → a scratch Node script on the project's `playwright` package.
   Compare computed `transform`/`opacity`/`transition` (or `element.getAnimations()`) against
   the expected value; a screenshot doesn't prove motion.
6. Controls: the project has a `test:interactions` script → run it and fix its findings. Then,
   for controls it doesn't cover (links, buttons, tabs, accordions, carousels, form steps, menus,
   dialogs): hover (computed cursor and visual change), keyboard focus, disabled and
   reduced-motion states. Group missing feedback as findings.

Stop when no significant discrepancies remain or after round 3 (list what's left). Then `Read`
full-page screenshots at 390, 768 and 1024px against the Responsive rows, and at those and 1440
check no horizontal overflow (`scrollWidth === clientWidth`), no fixed box clipping text, no stack
of equal cards over ~1.5 screens. Page file `approved` or later → the served title, description,
JSON-LD types and links match its `## Search`; a mismatch or no render goes in the report.

## 8. Refine and finish

Open the page in the browser pane when the session has one (`preview_start` the dev server,
`navigate` to the route; Payload: the temporary dev route, kept until approval) so the user can
scroll and click. No pane, or it can't reach the server (e.g. the read-only one) → send the
final screenshot and the frame's with `SendUserFile`. AskUserQuestion: Looks right
(Recommended) / Adjust (describe) → targeted edit + re-screenshot, repeat.

Approved text now rendered from code or CMS → page file: `## Text` becomes `Live in: <place>`,
`Status: built`. Record a non-obvious convention with `lessons`; commit when requested.

## Report

```
CONVERT · <figma | png (estimated)> · <frame name>
target   <file(s)>
tokens   <reused n · added n>
motion   <n rows verified | none>
cms      <reused n · variants n · new n (core|project) · db done|handed off|none · prod pending|n/a>
rounds   <n> · remaining: <issues or none>
widths   <ok | issues at 390, 768, 1024, 1440>
controls <cursor, hover, focus, disabled verified | findings>
```
