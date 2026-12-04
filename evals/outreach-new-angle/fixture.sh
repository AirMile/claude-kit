#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
cat > AGENTS.md <<'MD'
# web-studio

## Commands

- Dev: `npm run dev`
MD
cat > acquisition-plan.md <<'MD'
# Acquisition plan

- Proof: Bakkerij Smit in Vlaardingen, site live since March 2026. Permission to name them:
  yes. Measured from March to October: 14 quote requests through the form. No figures from
  the old site, so never promise more requests.
- Offer: a site that turns a visitor into a quote request, from € 2.900 excl. VAT. Name the
  price only in a talk.
- Channels: a letter by post and a visit are allowed. E-mail without prior consent is
  forbidden. Phone: not verified, do not use.
- Wait 10 days after a letter before following up.
- Capacity: five open prospects.
MD
cat > prospects-schilders-2026-11-03.md <<'MD'
---
project: web-studio
subject: prospects schilders
date: 2026-11-03
status: 2 usable after looking at 12 sites
---

# Prospects schilders

Plan: acquisition-plan.md

## Frame

- Sector and places: schilders, Vlaardingen
- Proof: Bakkerij Smit, live since March 2026
- Reasons (at least two, each seen on a phone): no way to ask for a quote, no photos of own work
- Fit: 10 to 35 staff, B.V.

Status values: `new`, `intro asked`, `intro agreed`, `letter sent`, `talk`, `quote`,
`client`, `dropped`.

## Usable

| Business                 | Place       | Site           | Size                   | Legal form          | Who introduces | Status      | Date       | Note |
| ------------------------ | ----------- | -------------- | ---------------------- | ------------------- | -------------- | ----------- | ---------- | ---- |
| Schildersbedrijf De Kwast | Vlaardingen | dekwast.example | checked: 14 (own site) | checked: B.V. (site) |                | letter sent | 2026-11-10 |      |
| Van Dam Schilderwerken   | Vlaardingen | vandam.example | checked: 22 (own site) | checked: B.V. (site) |                | letter sent | 2026-11-10 |      |

## Letter points

**Schildersbedrijf De Kwast**

1. On a phone there is no button or form to ask for a quote; a customer can only call.
2. The home page shows no photo of finished paintwork.

**Van Dam Schilderwerken**

1. The quote page ends in "Pagina niet gevonden".
2. The only photo is of the company van.

## One reason

## Dropped

## Not judged

## Sources

- 2026-11-03: business register, schilders in Vlaardingen. Looked at 12 of 12 measured sites at 375 px.
MD
cat > outreach-log.md <<'MD'
---
project: web-studio
subject: outreach log
date: 2026-11-08
status: round 1
---

# Outreach log

## Tried

| Round | Date       | Kind   | Sector    | Places      | Source or introducer | Channel | Angle | Businesses                                        | Result  |
| ----- | ---------- | ------ | --------- | ----------- | -------------------- | ------- | ----- | ------------------------------------------------- | ------- |
| 0     | 2026-11-03 | search | schilders | Vlaardingen | business register    | -       | -     | 12 looked at, 2 usable                            | done    |
| 1     | 2026-11-08 | letter | schilders | Vlaardingen | business register    | post    | site  | Schildersbedrijf De Kwast, Van Dam Schilderwerken | drafted |

## Lessons

## Rules

- post: allowed (plan, checked 2026-11-08)
- e-mail: forbidden (plan, checked 2026-11-08)

## Used up
MD
git add -A && git commit -qm init
