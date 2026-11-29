#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p docs/pages app/dakreparatie
cat > AGENTS.md <<'MD'
# dak-site

## Commands

- Dev: `npm run dev`

## Conventions

- Pages: read docs/pages/<slug>.md before designing or building a page; none → offer /site page <slug>.
MD
cat > docs/product.md <<'MD'
<!-- format: product. Keep under ~60 lines. Product intent only, no implementation detail. -->

# Dakwerk Delfland

**What:** Website for a roofing company that repairs and maintains flat and pitched roofs.
**For whom:** Home owners in and around Delft with a leaking or ageing roof.
**Why now:** Customers call after a storm; the site answers none of their first questions.
MD
cat > docs/pages/dakreparatie.md <<'MD'
<!-- format: kit page. Brief first, then text. A claim without a source stays `missing`.
A client review copy is made from this file; changes come back here. Once the text is in the
CMS or code, replace ## Text with `Live in: <place>`. -->

# dakreparatie

Status: approved
Approved: 2026-09-20 · client
Design: —

## Brief

- Goal: a home owner with a leak calls for a repair
- Visitor: a home owner in Delft after a storm
- Primary action: call the company

## Questions

- How fast can you come?

## Sections

1. Dakreparatie binnen een werkdag · answers: how fast can you come? · proof: service terms

## Search

- Title and description: Dakreparatie Delft binnen een werkdag · Free inspection within Delft.
- Schema: Service, BreadcrumbList · links: —

## Text

### Dakreparatie binnen een werkdag

Bel voor een lek; we komen binnen een werkdag. De inspectie in Delft is gratis.
MD
git add -A && git commit -qm init
cat > app/dakreparatie/page.tsx <<'TSX'
export const metadata = {
  title: "Dakreparatie Delft binnen een werkdag",
  description: "Free inspection within Delft.",
};

export default function Page() {
  return (
    <main>
      <h1>Dakreparatie binnen een werkdag</h1>
      <p>Bel voor een lek; we komen binnen een werkdag. De inspectie in Delft is gratis.</p>
    </main>
  );
}
TSX
