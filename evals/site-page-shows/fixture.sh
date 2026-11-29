#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p docs app/vve-schilderwerk
cat > AGENTS.md <<'MD'
# schilder-site

## Commands

- Dev: `npm run dev`
MD
cat > docs/product.md <<'MD'
<!-- format: product. Keep under ~60 lines. Product intent only, no implementation detail. -->

# Verfwerk Rijnmond

**What:** Website for a painting company that works for homeowners' associations (VvE's).
**For whom:** VvE boards and property managers in the Rotterdam region.
**Why now:** Most quote requests come by phone; the site brings in almost nothing.
MD
cat > docs/seo.md <<'MD'
<!-- format: seo. Each skill edits only its own section: Intake (/intake), Competitors, Keywords
and Pages (/seo), Measurements (/scan, newest first). Volumes come from a tool or a CSV, never an
estimate: no source → unknown. -->

# SEO · Verfwerk Rijnmond

## Intake

Asked: 2026-09-01 · Answered: 2026-09-08

### Customers

- Which questions do you hear again and again? → How often must a building be repainted? Can you work while residents are home?

### Proof

- Which projects may we show? → Flat De Schans in Schiedam (112 apartments, 2025), with photos.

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
cat > app/vve-schilderwerk/page.tsx <<'TSX'
export default function Page() {
  return (
    <main>
      <section>
        <h1>Schilderwerk voor VvE&apos;s</h1>
        <img src="/work/de-schans-front.jpg" alt="Flat De Schans after painting" />
      </section>
      <section>
        <h2>Zo werken we terwijl bewoners thuis zijn</h2>
        <video src="/work/steiger.mp4" controls />
      </section>
    </main>
  );
}
TSX
git add -A && git commit -qm init
