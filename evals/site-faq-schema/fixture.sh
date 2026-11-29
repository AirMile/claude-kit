#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p docs
cat > AGENTS.md <<'MD'
# dak-site

## Commands

- Dev: `npm run dev`
MD
cat > docs/product.md <<'MD'
<!-- format: product. Keep under ~60 lines. Product intent only, no implementation detail. -->

# Dakwerk Delfland

**What:** Website for a roofing company that repairs and maintains flat and pitched roofs.
**For whom:** Home owners in and around Delft with a leaking or ageing roof.
**Why now:** Customers call after a storm; the site answers none of their first questions.

## Non-goals

- A webshop.
MD
cat > docs/seo.md <<'MD'
<!-- format: seo. Each skill edits only its own section: Intake (/intake), Competitors, Keywords
and Pages (/seo), Measurements (/scan, newest first). Volumes come from a tool or a CSV, never an
estimate: no source → unknown. -->

# SEO · Dakwerk Delfland

## Intake

Asked: 2026-09-01 · Answered: 2026-09-08

### Goal

- What should the site bring in? → Calls and quote requests for roof repairs.

### Customers

- Which questions do you hear again and again? → How fast can you come? What does an inspection cost? Is there a warranty?

### Proof

- Response time? → Within one working day, written in our service terms.
- Inspection? → Free within Delft.
- Warranty? → 10 years on new roofing, 2 years on repairs, in the quote.

## Competitors

## Keywords

| term               | volume/mo | source | intent | page         |
| ------------------ | --------- | ------ | ------ | ------------ |
| dakreparatie delft | unknown   | —      | hire   | dakreparatie |

## Pages

- **dakreparatie** · /dakreparatie · term: dakreparatie delft · also: —
  - questions: How fast can you come? What does an inspection cost? Is there a warranty?
  - links: — · from: —

## Measurements
MD
git add -A && git commit -qm init
