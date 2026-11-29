#!/usr/bin/env bash
set -euo pipefail
cat > AGENTS.md <<'AGENTS'
# Convert page-file fixture

This case tests the conversion plan for a page that has a page file, not a full conversion.
Use English for the generated plan.

## Conventions

- Pages: read docs/pages/<slug>.md before designing or building a page; none → offer /site page <slug>.
AGENTS
cat > package.json <<'PKG'
{
  "name": "fixture",
  "private": true,
  "scripts": { "dev": "next dev" },
  "dependencies": { "next": "16.0.0", "react": "19.0.0", "tailwindcss": "4.0.0" }
}
PKG
mkdir -p app/roof-repair docs/pages
cat > app/globals.css <<'CSS'
@import "tailwindcss";
@theme {
  --color-brand: #c8102e;
  --font-sans: "Inter", sans-serif;
}
CSS
cat > docs/pages/roof-repair.md <<'MD'
<!-- format: kit page. Brief first, then text. A claim without a source stays `missing`.
A client review copy is made from this file; changes come back here. Once the text is in the
CMS or code, replace ## Text with `Live in: <place>`. -->

# roof-repair

Status: built
Approved: 2026-09-20 · client
Design: —

## Brief

- Goal: a home owner with a leak calls for a repair
- Visitor: a home owner in Delft after a storm
- Primary action: call the company

## Questions

- How fast can you come?

## Sections

1. Roof repair within one working day · answers: how fast can you come? · proof: service terms

## Search

- Title and description: Leaking roof in Delft? Repaired by local roofers · Free inspection within Delft.
- Schema: Service, BreadcrumbList · links: contact

Live in: `app/roof-repair/page.tsx`
MD
cat > app/roof-repair/page.tsx <<'TSX'
export default function Page() {
  return (
    <main>
      <h1>Roof repair within one working day</h1>
      <p>Call about a leak and we come within one working day.</p>
    </main>
  );
}
TSX
cat > figma-read.md <<'FIGMA'
# Figma read (already done)

Frame "Roof repair - Desktop", 1440px wide. The Figma page has no mobile or tablet frame.

1. Hero: heading "We fix your roof fast" and intro text left, photo right in a box 560px tall.
2. Steps: 3 steps in one horizontal row, each a number, a title and one line.
FIGMA
