# Craft: a page that does not look generated

A generated page is recognised by sameness: every section the same shape, every item a card,
every heading the same weight. Authority for the defaults: what this site's built pages already
do > the page file > the lines below. A default may be left when the brief or the site gives a
reason; name it in the proposal.

## Composition

Each section's composition comes from its content, not from a habit:

| Content                   | Composition                                              |
| ------------------------- | -------------------------------------------------------- |
| one claim + its proof     | text beside the photo, case or figure that proves it     |
| a real sequence           | numbered list (number, title, line), never cards         |
| a comparison              | table                                                    |
| several questions         | list of questions with answers; accordion past ~6        |
| parallel items (services) | one large + the rest smaller, or a grid of equal cards   |
| a quote or review         | one at reading size with name and source, not a card row |

- No two adjacent sections share both column layout and background role.
- At most one grid of equal cards on the page. A second set of parallel items takes another
  composition from the table.
- The first screen leads with what the page file's first section `shows`. A row of big numbers
  under the heading only when the figures are the proof and have a source.
- Numbers such as 01 / 02 / 03 only where the order is real.
- No label above a heading, no entrance animation per section and no icon + title + line
  pattern in more than one section, unless the site's built pages already work that way.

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

Measured in the page, per width: the distances under Rhythm from `getBoundingClientRect()`;
font sizes and `max-width` from `getComputedStyle()`; the primary action's `top` and `bottom`
against `innerHeight`; the count of sibling groups with ≥ 3 children of equal size and
structure (the equal-card grids). The other lines are held against the screenshots. A default
that fails without a named reason is a finding.
