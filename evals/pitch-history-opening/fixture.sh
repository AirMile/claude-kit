#!/usr/bin/env bash
set -euo pipefail
# 92 years ago: a long history that is never a round anniversary this or next year.
Y=$(( $(date +%Y) - 92 ))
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
cat > prospects-aannemers-2026-11-30.md <<MD
---
project: web-studio
subject: prospects aannemers
date: 2026-11-30
status: 1 usable after looking at 9 sites
---

# Prospects aannemers

Plan: acquisition-plan.md

## Frame

- Sector and places: aannemers, Vlaardingen and Schiedam
- Reasons (at least two, each seen on a phone): no way to ask for a quote, no recent work shown
- Fit: 10 to 35 staff

## Usable

| Business | Place | Site | Size | Legal form | Who introduces | Status | Date | Note |
| -------- | ----- | ---- | ---- | ---------- | -------------- | ------ | ---- | ---- |
| Aannemingsbedrijf A. van der Lugt | Vlaardingen | avanderlugt.example | not checked | not checked | | new | | Home page says "sinds $Y gevestigd in Vlaardingen" and "maatwerk kozijnen, ramen en deuren uit de eigen machinale timmerwerkplaats". |

## Letter points

Recheck each point on a phone on the day the letter goes: a site can have changed.

**Aannemingsbedrijf A. van der Lugt**

1. The home page says "Vul het formulier in", but the contact page it links to has a phone number and an address and no form.
2. The newest project on the page Projecten is from 2020.

Leave out: project photos with before and after are good.

## Sources

- 2026-11-30: business register. Looked at 9 of 9 measured sites at 375 px.
MD
git add -A && git commit -qm init
