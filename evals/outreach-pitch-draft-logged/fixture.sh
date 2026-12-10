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
- Language: Dutch.
MD
cat > prospects-loodgieters-2026-11-20.md <<'MD'
---
project: web-studio
subject: prospects loodgieters
date: 2026-11-20
status: 2 bruikbaar na het bekijken van 20 sites
---

# Prospects loodgieters

Plan: acquisition-plan.md

## Kader

- Sector en plaatsen: loodgieters, Schiedam
- Bewijs: Bakkerij Smit, live sinds maart 2026
- Aanleidingen (minstens twee, elk gezien op een telefoon): geen manier om een offerte aan te vragen, geen foto's van eigen werk
- Passend: 10 tot 35 medewerkers, B.V.

Statuswaarden: `nieuw`, `intro gevraagd`, `intro toegezegd`, `brief verstuurd`, `gesprek`,
`offerte`, `klant`, `afgevallen`.

## Bruikbaar

| Bedrijf           | Plaats   | Site          | Omvang                      | Rechtsvorm           | Wie introduceert | Status | Datum | Notitie |
| ----------------- | -------- | ------------- | --------------------------- | -------------------- | ---------------- | ------ | ----- | ------- |
| Loodgieter Alfa   | Schiedam | alfa.example  | nagegaan: 12 (eigen site)   | nagegaan: B.V. (site) |                  | nieuw  |       |         |
| Bravo Installatie | Schiedam | bravo.example | nagegaan: 18 (eigen site)   | nagegaan: B.V. (site) |                  | nieuw  |       |         |

## Briefpunten

**Loodgieter Alfa**

1. Geen knop of formulier om een offerte aan te vragen; een klant kan alleen bellen.
2. Geen foto van opgeleverd werk op de homepage.

**Bravo Installatie**

1. Geen formulier voor een aanvraag.
2. De enige foto is van de bus.

## Bronnen

- 2026-11-20: handelsregister, loodgieters in Schiedam. 20 van 20 gemeten sites bekeken op 375 px.
MD
cat > pitch-template.md <<'MD'
# Pitch template

Onderwerp: De website van <bedrijf>

Hi <voornaam>,

<opening>

<twee punten>

Bij Studio Noord ontwerpen en bouwen we websites op maat.

<vraag>

Met vriendelijke groet,
Studio Noord
MD
cat > outreach-drafts.md <<'MD'
---
project: web-studio
subject: outreach drafts
---

# Outreach drafts

## 2026-11-28

### Loodgieter Alfa (Schiedam)

Channel: post · e-mail: verboden zonder toestemming (plan, Channels)

```text
Betreft De website van Loodgieter Alfa

Hi Karin,

Recent kwam ik Loodgieter Alfa tegen en las ik dat jullie sinds 1978 in Schiedam werken. Met zoveel jaar ervaring hebben jullie een mooi verhaal te vertellen!

Tijdens onze analyse vielen ons twee verbeterpunten op. Zo ontbreekt een formulier om een offerte aan te vragen. Daarnaast toont de pagina Diensten geen foto van opgeleverd werk.

Bij Studio Noord ontwerpen en bouwen we websites op maat.

Hebben jullie binnenkort een halfuur tijd voor een kennismaking?

Met vriendelijke groet,
Studio Noord
```

- Sources: sinds 1978 in Schiedam (https://alfa.example/over-ons#:~:text=sinds%201978)
- Seen 2026-11-28: geen aanvraagformulier op Contact (https://alfa.example/contact, 375 px) · geen foto van eigen werk op Diensten (https://alfa.example/diensten, 375 px)
- Spare: none
- Left out: none
- Before sending: recheck both points on a phone that day · check the name
MD
git add -A && git commit -qm init
