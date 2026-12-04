#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p docs/pages
cat > AGENTS.md <<'MD'
# web-studio

## Commands

- Dev: `npm run dev`

## Conventions

- Pages: read docs/pages/<slug>.md before designing or building a page; none → offer /site page <slug>.
MD
cat > docs/product.md <<'MD'
<!-- format: product. Keep under ~60 lines. Product intent only, no implementation detail. -->

# Studio Noord

**What:** A one-person studio that builds custom websites for small businesses.
**For whom:** Small business owners in the Groningen region.
**Why now:** Most leads ask the same questions by mail before they request a quote.
MD
cat > docs/seo.md <<'MD'
<!-- format: seo. Each skill edits only its own section: Intake (/intake), Competitors, Keywords
and Pages (/seo), Measurements (/scan, newest first). Volumes come from a tool or a CSV, never an
estimate: no source → unknown. -->

# SEO · Studio Noord

## Intake

Asked: 2026-10-01 · Answered: 2026-10-05

### Customers

- Which questions do you hear again and again? → What does a website cost? Have you built a site for a business like mine?

### Proof

- Prices? → From € 2.900 excl. VAT for up to 5 pages; maintenance € 40 per month.
- Which projects may we show? → Bakkerij Smit (2025) and Fietsenmaker Dijk (2026), with screenshots.

## Competitors

## Keywords

| term                         | volume/mo | source | intent | page      |
| ---------------------------- | --------- | ------ | ------ | --------- |
| website laten maken groningen | unknown   | —      | hire   | diensten  |
| website voorbeelden mkb       | unknown   | —      | learn  | projecten |

## Pages

- **diensten** · /diensten · term: website laten maken groningen · also: —
  - questions: What does a website cost? What happens after launch?
  - schema: Service, BreadcrumbList · links: projecten · from: —
- **projecten** · /projecten · term: website voorbeelden mkb · also: —
  - questions: Have you built a site for a business like mine? What did those sites change?
  - schema: CollectionPage, BreadcrumbList · links: diensten · from: —

## Measurements
MD
cat > docs/pages/diensten.md <<'MD'
<!-- format: kit page. Brief first, then text. A claim without a source stays `missing`. -->

# diensten

Status: approved
Approved: 2026-11-02 · client
Design: —

## Brief

- Goal: an owner understands what a custom site costs and requests a quote
- Visitor: a small business owner comparing builders
- Primary action: request a quote

## Questions

- What does a website cost?
- What happens after launch?

## Sections

1. Wat een website kost · answers: what does a website cost? · proof: from € 2.900 excl. VAT for up to 5 pages (intake) · shows: price card
2. Na de livegang · answers: what happens after launch? · proof: maintenance € 40 per month (intake) · shows: text only

## Search

- Title and description: Website laten maken in Groningen · A custom site from € 2.900.
- Schema: Service, BreadcrumbList · links: projecten

## Text

### Wat een website kost

Een website op maat kost vanaf € 2.900 excl. btw voor maximaal 5 pagina's.

### Na de livegang

Onderhoud kost € 40 per maand.
MD
git add -A && git commit -qm init
