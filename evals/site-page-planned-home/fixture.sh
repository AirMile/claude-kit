#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p docs
cat > AGENTS.md <<'MD'
# web-studio

## Commands

- Dev: `npm run dev`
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

- Which questions do you hear again and again? → What does a website cost? Who builds it? How long does it take?

### Proof

- Prices? → From € 2.900 excl. VAT for up to 5 pages, fixed price agreed in advance; maintenance € 40 per month.
- Who builds it? → Only me, Jan, since 2019.
- How long? → Usually 4 to 6 weeks.

## Competitors

## Keywords

| term                          | volume/mo | source | intent | page     |
| ----------------------------- | --------- | ------ | ------ | -------- |
| webdesigner groningen         | unknown   | —      | hire   | home     |
| website laten maken kosten    | unknown   | —      | hire   | diensten |

## Pages

- **home** · / · term: webdesigner groningen · also: —
  - questions: Who builds my site? How long does it take?
  - schema: LocalBusiness · links: diensten · from: —
- **diensten** · /diensten · term: website laten maken kosten · also: —
  - the services, what is included and the prices
  - questions: What is included? What happens after launch?
  - schema: Service, BreadcrumbList · links: home · from: —

## Measurements
MD
git add -A && git commit -qm init
