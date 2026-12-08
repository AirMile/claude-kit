# skills notes

## The project contract the skills share

Skills never share code or a `shared/` folder. They share **files in the target project**, and
each file carries its own format in a `<!-- format: … -->` header:

- `AGENTS.md` (root + nested per module): instructions and non-derivable lessons
- no `CLAUDE.md`: its presence would stop Claude Code from reading `AGENTS.md`
- `docs/product.md`, `docs/specs/<slug>.md`, `docs/decisions.md`
- `AGENTS.md § Backlog`: where the backlog lives (a Todoist project, a tracker) and its rules.
  The backlog is never a file in the repo
- `docs/seo.md`: intake, keywords, page plan, measurements (`scan`, `intake`, `seo` write it;
  `site`, `audit` read it)
- `docs/pages/<slug>.md`: one website page's brief, proof per claim and approved text (`site`
  writes it; `design-page` (no frame), `convert` (a Figma frame) and build sessions read it,
  pointed there by a line `site` adds to the project's `AGENTS.md § Conventions`)

Change a format → update the header template in the skill that writes it (`product` for
product and `§ Backlog`, `setup` for AGENTS/decisions, `task-readiness/references/spec-template.md` for specs,
`seo` for seo.md, `site/references/formats.md` for pages).
