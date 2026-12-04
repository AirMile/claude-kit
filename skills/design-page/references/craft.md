# Craft: a page that does not look generated

A generated page is recognised by sameness: every section the same shape, every item a card,
every heading the same weight. Authority for the defaults: the page file > the site's idiom
(tokens, components, type, surfaces) > the lines below. The built pages fix the idiom, not the
composition: a section may take a form no built page has. A default may be left when the brief
or the site gives a reason; name it in the proposal.

## Composition

Each section's composition comes from its content, not from a habit. The table names the form
from 1024; the 390 and 768 forms come from `/convert`'s `responsive.md`.

| Content                   | Composition                                              |
| ------------------------- | -------------------------------------------------------- |
| one claim + its proof     | text beside the photo, case or figure that proves it     |
| a real sequence           | numbered list (number, title, line), never cards         |
| a comparison              | table                                                    |
| several questions         | list of questions with answers; accordion past ~6        |
| parallel items (services) | one large + the rest smaller, or a grid of equal cards   |
| a quote or review         | one at reading size with name and source, not a card row |

- No two adjacent sections share both column layout and background role (judged from 1024: a
  phone is one column).
- At most one grid of equal cards on the page (judged from 1024). A second set of parallel
  items takes another composition from the table.
- The first screen leads with what the page file's first section `shows`. A row of big numbers
  under the heading only when the figures are the proof and have a source.
- Numbers such as 01 / 02 / 03 only where the order is real.
- No label above a heading, no entrance animation per section (a moment's own motion is not
  one) and no icon + title + line pattern in more than one section, unless the site's built
  pages already work that way.

## Moments

A page where every section is a tidy text block is correct and forgettable. One or two
sections carry it; more and nothing stands out.

- A moment sits where the content has a shape: a sequence (a scene that stays put while one
  step replaces the other), promises with their proof (a specimen that lights up what each
  covers), a price built from parts. Not on plain running text, not on the questions.
- It saves reading effort. Something that only moves is decoration: leave it out.
- The visitor can tell it responds without trying: a counter, a progress mark, a first state
  that is already lit.
- The rest is refinement: one panel for what belongs together, hairlines instead of boxes,
  figures in tabular numbers, a control that answers hover and focus.
- Two columns side by side are about equally tall. One far taller → stack them: full width
  first, the other as a band below.
- A figure shown large once is not shown that large again on the same screen.

## Hierarchy

- Heading levels are not skipped.
- At 1024: computed `font-size` of the `h1` ≥ 2× body, of an `h2` ≥ 1.4× body.
- One primary-styled action per section. The page's primary action is fully inside the first
  viewport at 390 and 1024, and returns after the last proof section.
- Running text (paragraphs outside cards) has a `max-width` of at most 75ch.
- Running text is left-aligned; centred text only for blocks of three lines or fewer.

## Rhythm

- A heading sits closer to the text it introduces than to what comes before it, and two
  sections sit further apart than a heading and its first paragraph.

## Never

- Gradient text; decorative blobs; glass or blur with nothing behind it.
- Emoji or unicode symbols as icons.
- A hover effect on something that is not a control.
- An invented figure, logo, review or photo to fill a composition: the composition changes.

## Measure (step 4)

`scripts/craft-check.js`, evaluated in the page per width, measures: horizontal overflow; centred
text of more than three lines; lines of running text over 75ch (it cannot tell a card: drop
those); heading sizes against the body size (from 1024) and skipped levels; a heading's gap
above against its gap below; the equal-card grids (from 1024); below 1024 the controls under
24px with another control within reach (`responsive.md`'s touch targets), with the buttons
under 44px high listed: a primary button or menu item among them is a finding; the links and
buttons fully inside the first viewport (the primary action is among them at 390 and 1024).
The other lines are held against the screenshots. A default that fails without a named reason
is a finding.
