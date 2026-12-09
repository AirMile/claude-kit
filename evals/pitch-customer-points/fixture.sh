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
cat > prospects-schilders-2026-11-30.md <<'MD'
---
project: web-studio
subject: prospects schilders
date: 2026-11-30
status: 1 usable after looking at 8 sites
---

# Prospects schilders

Plan: acquisition-plan.md

## Frame

- Sector and places: schilders, Maassluis
- Reasons (at least two, each seen on a phone): no way to ask for a quote, reads badly on a phone, visibly out of date
- Fit: 10 to 35 staff

Status values: `new`, `intro asked`, `intro agreed`, `letter sent`, `talk`, `quote`,
`client`, `dropped`.

## Usable

| Business                  | Place     | Site                       | Size        | Legal form  | Who introduces | Status | Date | Note                                                                                                                              |
| ------------------------- | --------- | -------------------------- | ----------- | ----------- | -------------- | ------ | ---- | --------------------------------------------------------------------------------------------------------------------------------- |
| Schildersbedrijf De Vries | Maassluis | devries-schilders.example  | not checked | not checked |                | new    |      | Home page says "sinds 1998 in Maassluis" and "in 2015 uitgebreid van schilderwerk naar compleet vastgoedonderhoud". Six vans shown. |

## Letter points

Recheck each point on a phone on the day the letter goes: a site can have changed.

**Schildersbedrijf De Vries**

1. On a phone the phone number cannot be tapped: it is plain text on the home and contact page.
2. On a phone the cookie notice covers the lower third of the screen.
3. The footer spells their own name as "Schildersbedrijf De Vreis" and says "© 2015".
4. The button "Offerte aanvragen" is only on the home page: the menu and the pages Diensten and Projecten have no link to the quote form.
5. On a phone the home page scrolls sideways into an empty white strip beside the page; no text or button is in it.

Leave out: the contact page has a working form, and the project page shows photos of finished work.

## One reason

## Dropped

## Not judged

## Sources

- 2026-11-30: business register, schilders in Maassluis. Looked at 8 of 8 measured sites at 375 px.
MD
git add -A && git commit -qm init
