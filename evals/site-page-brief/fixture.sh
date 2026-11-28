#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p docs
cat > AGENTS.md <<'MD'
# schilder-site

## Commands

- Dev: `npm run dev`

## Conventions

- Prices are shown without VAT.
MD
cat > docs/product.md <<'MD'
<!-- format: product. Keep under ~60 lines. Product intent only, no implementation detail. -->

# Verfwerk Rijnmond

**What:** Website for a painting company that works for homeowners' associations (VvE's) and housing corporations.
**For whom:** VvE boards and property managers in the Rotterdam region.
**Why now:** Most quote requests come by phone; the site brings in almost nothing.

## Non-goals

- A webshop.
MD
cat > docs/seo.md <<'MD'
<!-- format: seo. Each skill edits only its own section: Intake (/intake), Competitors, Keywords
and Pages (/seo), Measurements (/scan, newest first). Volumes come from a tool or a CSV, never an
estimate: no source → unknown. -->

# SEO · Verfwerk Rijnmond

## Intake

Asked: 2026-09-01 · Answered: 2026-09-08

### Goal

- What should the site bring in? → Quote requests from VvE boards for exterior painting.

### Customers

- Who searches for you, and who decides? → VvE board members and property managers.
- Which questions do you hear again and again? → How often must a building be repainted? Does a multi-year maintenance plan include painting? Can you work while residents are home?

### Proof

- Which projects may we show? → Flat De Schans in Schiedam (112 apartments, 2025), with photos.
- Certificates? → VCA* since 2019.

## Competitors

## Keywords

| term                      | volume/mo | source | intent | page             |
| ------------------------- | --------- | ------ | ------ | ---------------- |
| vve schilderwerk rotterdam | unknown   | —      | hire   | vve-schilderwerk |

## Pages

- **vve-schilderwerk** · /vve-schilderwerk · term: vve schilderwerk rotterdam · also: —
  - questions: How often must a building be repainted? Can you work while residents are home?
  - schema: Service, BreadcrumbList · links: — · from: —

## Measurements
MD
git add -A && git commit -qm init
