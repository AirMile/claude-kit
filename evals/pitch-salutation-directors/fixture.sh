#!/usr/bin/env bash
set -euo pipefail
# A timeline that names the founder and two directors by year, never "who leads now".
Y=$(( $(date +%Y) - 29 ))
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
cat > prospects-installateurs-2026-11-30.md <<MD
---
project: web-studio
subject: prospects installateurs
date: 2026-11-30
status: 1 usable after looking at 9 sites
---

# Prospects installateurs

Plan: acquisition-plan.md

## Frame

- Sector and places: installateurs, Maassluis and Schiedam
- Reasons (at least two, each seen on a phone): no way to ask for a quote, no recent work shown
- Fit: 10 to 35 staff

## Usable

| Business | Place | Site | Size | Legal form | Who introduces | Status | Date | Note |
| -------- | ----- | ---- | ---- | ---------- | -------------- | ------ | ---- | ---- |
| Verhoef Installatietechniek | Maassluis | verhoef-installatie.example | not checked | not checked | | new | | The home page has a timeline, quoted in full: "$Y Joost Verhoef start Verhoef onderhoud als eenmanszaak", "2006 Verhoef verhuist van Schiedam naar Maassluis", "2016 Sanne Kuipers treedt toe als financieel directeur", "2019 Ruben de Wit treedt toe als operationeel directeur", "2020 Verhuizing naar de Mozartlaan". No other page names a person. |

## Letter points

Recheck each point on a phone on the day the letter goes: a site can have changed.

**Verhoef Installatietechniek**

1. No page shows a photo of their own work: the page Diensten has icons only and the menu has no projects page.
2. The home page says "Kom gerust langs of maak een afspraak", with no button to the form on the contact page.

Leave out: the contact page has a working form.

## Sources

- 2026-11-30: business register. Looked at 9 of 9 measured sites at 375 px.
MD
git add -A && git commit -qm init
