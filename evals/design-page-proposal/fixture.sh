#!/usr/bin/env bash
set -euo pipefail
mkdir -p app components/sections docs/pages public/photos
cat > AGENTS.md <<'MD'
# schilder-site

## Commands

- Dev: `npm run dev`

## Conventions

- Design tokens live in app/globals.css; use them instead of raw colors, sizes and spacing.
- Pages: read docs/pages/<slug>.md before designing or building a page; none → offer /site page <slug>.
MD
cat > package.json <<'PKG'
{
  "name": "schilder-site",
  "private": true,
  "scripts": { "dev": "next dev" },
  "dependencies": { "next": "16.0.0", "react": "19.0.0", "tailwindcss": "4.0.0" }
}
PKG
cat > app/globals.css <<'CSS'
@import "tailwindcss";
@theme {
  --color-bg: #fbfaf7;
  --color-surface: #f1eee6;
  --color-fg: #1d2420;
  --color-muted: #5b655f;
  --color-primary: #1f5a45;
  --color-primary-fg: #ffffff;
  --font-display: "Fraunces", serif;
  --font-sans: "Public Sans", sans-serif;
  --spacing-section: clamp(4rem, 8vw, 7rem);
}
CSS
cat > components/sections/section.tsx <<'TSX'
import type { ReactNode } from "react";

export function Section({ tone = "bg", children }: { tone?: "bg" | "surface"; children: ReactNode }) {
  return (
    <section className={tone === "surface" ? "bg-surface py-section" : "bg-bg py-section"}>
      <div className="mx-auto max-w-6xl px-6">{children}</div>
    </section>
  );
}
TSX
cat > components/sections/split-section.tsx <<'TSX'
import Image from "next/image";
import type { ReactNode } from "react";
import { Section } from "./section";

// Text beside one image. `reverse` puts the image on the left.
export function SplitSection({
  heading,
  children,
  image,
  alt,
  reverse = false,
}: {
  heading: string;
  children: ReactNode;
  image: string;
  alt: string;
  reverse?: boolean;
}) {
  return (
    <Section>
      <div className="grid items-center gap-10 lg:grid-cols-2">
        <div className={reverse ? "lg:order-2" : undefined}>
          <h2 className="font-display text-3xl">{heading}</h2>
          <div className="mt-4 text-muted">{children}</div>
        </div>
        <Image src={image} alt={alt} width={1200} height={900} className="aspect-[4/3] object-cover" />
      </div>
    </Section>
  );
}
TSX
: > public/photos/de-schans-gevel.jpg
: > public/photos/de-schans-steiger.jpg
cat > docs/pages/vve-schilderwerk.md <<'MD'
<!-- format: kit page. Brief first, then text. A claim without a source stays `missing`. -->

# vve-schilderwerk

Status: approved
Approved: 2026-11-20 · client (J. de Wit)
Design: —

## Brief

- Goal: a VvE board asks for a quote for exterior painting
- Visitor: a board member or property manager comparing painters before the members' meeting
- Primary action: Vraag een offerte aan

## Questions

- How often must a building be repainted?
- Can you work while residents are home?
- What does the work involve, step by step?

## Sections

1. Schilderwerk voor VvE's in Rotterdam · answers: is this for us · proof: project De Schans · shows: photo public/photos/de-schans-gevel.jpg
2. Wat wij voor een VvE doen · answers: what does the work involve · proof: client answer · shows: text only
3. Zo verloopt het werk · answers: step by step, residents at home · proof: client answer · shows: text only
4. Waarom besturen voor ons kiezen · answers: why this painter · proof: VCA* certificate since 2019 · shows: text only
5. Flat De Schans, Schiedam · answers: have you done this before · proof: project De Schans, 112 apartments, 2025 · shows: photo public/photos/de-schans-steiger.jpg
6. Offerte aanvragen · answers: what happens next · proof: client answer · shows: text only

## Search

- Title and description: VvE schilderwerk Rotterdam | Verfwerk Rijnmond · Buitenschilderwerk voor VvE's, met een vaste contactpersoon en werk terwijl bewoners thuis zijn.
- Schema: Service, BreadcrumbList · links: contact

## Text

### 1. Schilderwerk voor VvE's in Rotterdam

Buitenschilderwerk voor appartementencomplexen, gepland rond de bewoners. [Vraag een offerte aan]

### 2. Wat wij voor een VvE doen

- Buitenschilderwerk: kozijnen, deuren en gevelbekleding.
- Houtrotherstel: aangetast hout vervangen voordat er geschilderd wordt.
- Inspectie: een rapport per gevel voor het meerjarenonderhoudsplan.
- Trappenhuizen: wanden en leuningen, per portiek.

### 3. Zo verloopt het werk

1. Inspectie: wij lopen het gebouw na en leggen de staat per gevel vast.
2. Offerte: een prijs per gevel, met de planning erbij.
3. Bewonersbrief: elke bewoner weet twee weken vooraf wanneer zijn gevel aan de beurt is.
4. Uitvoering en oplevering: per gevel, samen met het bestuur nagelopen.

### 4. Waarom besturen voor ons kiezen

- Een vaste contactpersoon voor het bestuur.
- VCA*-gecertificeerd sinds 2019.
- Bewoners kunnen thuis blijven tijdens het werk.

### 5. Flat De Schans, Schiedam

112 appartementen, buitenschilderwerk in 2025. Het werk liep per gevel, zodat geen bewoner
langer dan een week een steiger voor het raam had.

### 6. Offerte aanvragen

Stuur het meerjarenonderhoudsplan mee, dan krijgt u binnen een week een offerte. [Vraag een offerte aan]
MD
