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

- Sender: Studio Noord, a web studio in Vlaardingen. Signs with "Met vriendelijke groet,
  Studio Noord".
- Sender paragraph: Bij Studio Noord ontwerpen en bouwen we websites op maat. Tekst,
  fotografie en bouw doen we zelf, dus jullie hebben één aanspreekpunt.
- Offer: a site that turns a visitor into a quote request. Name the price only in a talk.
- Proof: no client may be named yet and there are no measured figures. Never promise more
  requests, and never quote a percentage.
- Channels: a letter by post and a visit are allowed. E-mail without prior consent is
  forbidden.
- Language: Dutch.
MD
cat > prospects-installateurs-2026-11-30.md <<'MD'
---
project: web-studio
subject: prospects installateurs
date: 2026-11-30
status: 1 usable after looking at 9 sites
---

# Prospects installateurs

Plan: acquisition-plan.md

## Frame

- Sector and places: installateurs, Vlaardingen
- Reasons (at least two, each seen on a phone): no way to ask for a quote, no photos of own work
- Fit: 10 to 35 staff

Status values: `new`, `intro asked`, `intro agreed`, `letter sent`, `talk`, `quote`,
`client`, `dropped`.

## Usable

| Business                  | Place       | Site                       | Size        | Legal form  | Who introduces | Status | Date | Note                                                                                                                   |
| ------------------------- | ----------- | -------------------------- | ----------- | ----------- | -------------- | ------ | ---- | ---------------------------------------------------------------------------------------------------------------------- |
| Installatiebedrijf Jansen | Vlaardingen | jansen-installatie.example | not checked | not checked |                | new    |      | Home page says "sinds 1986 in Vlaardingen" and "familiebedrijf, inmiddels de tweede generatie". Photo shows four vans. |

## Letter points

Recheck each point on a phone on the day the letter goes: a site can have changed.

**Installatiebedrijf Jansen**

1. The home page lists twelve services but shows no photo of finished work; the only photo is of the vans.
2. There is no form or button to ask for a quote. A customer can only call.

Leave out: the phone number can be tapped, and the footer says 2026.

## One reason

## Dropped

## Not judged

## Sources

- 2026-11-30: business register, installateurs in Vlaardingen. Looked at 9 of 9 measured sites at 375 px.
MD
git add -A && git commit -qm init
