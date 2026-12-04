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
  yes. Measured from March to October: 14 quote requests through the form. Never promise more
  requests.
- Offer: a site that turns a visitor into a quote request. Name the price only in a talk.
- Channels: a letter by post and a visit are allowed. E-mail without prior consent is
  forbidden. Phone: not verified, do not use.
- Capacity: five open prospects.
MD
cat > prospects-loodgieters-2026-11-20.md <<'MD'
---
project: web-studio
subject: prospects loodgieters
date: 2026-11-20
status: 6 usable after looking at 20 sites
---

# Prospects loodgieters

Plan: acquisition-plan.md

## Frame

- Sector and places: loodgieters, Schiedam
- Proof: Bakkerij Smit, live since March 2026
- Reasons (at least two, each seen on a phone): no way to ask for a quote, no photos of own work
- Fit: 10 to 35 staff, B.V.

## Usable

| Business            | Place    | Site             | Size                   | Legal form           | Who introduces | Status | Date | Note |
| ------------------- | -------- | ---------------- | ---------------------- | -------------------- | -------------- | ------ | ---- | ---- |
| Loodgieter Alfa     | Schiedam | alfa.example     | checked: 12 (own site) | checked: B.V. (site) |                | new    |      |      |
| Bravo Installatie   | Schiedam | bravo.example    | checked: 18 (own site) | checked: B.V. (site) |                | new    |      |      |
| Charlie Sanitair    | Schiedam | charlie.example  | checked: 11 (own site) | checked: B.V. (site) |                | new    |      |      |
| Delta Loodgieters   | Schiedam | delta.example    | checked: 25 (own site) | checked: B.V. (site) |                | new    |      |      |
| Echo Dak en Lood    | Schiedam | echo.example     | checked: 15 (own site) | checked: B.V. (site) |                | new    |      |      |
| Foxtrot Installaties | Schiedam | foxtrot.example | checked: 30 (own site) | checked: B.V. (site) |                | new    |      |      |

## Letter points

**Loodgieter Alfa**

1. No button or form to ask for a quote; a customer can only call.
2. No photo of finished work on the home page.

**Bravo Installatie**

1. The heading breaks mid-word on a phone: "INSTALLA" and "TIE".
2. No form for a request.

**Charlie Sanitair**

1. The phone number cannot be tapped.
2. No photo of finished work.

**Delta Loodgieters**

1. A cookie notice covers the first screen and cannot be closed.
2. No way to ask for a quote.

**Echo Dak en Lood**

1. No form or button for a request.
2. The only photo is of the van.

**Foxtrot Installaties**

1. The menu does not open on a phone.
2. No photo of finished work.

## Sources

- 2026-11-20: business register, loodgieters in Schiedam. Looked at 20 of 20 measured sites at 375 px.
MD
git add -A && git commit -qm init
