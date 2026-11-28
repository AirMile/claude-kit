# Formats

## Page file

`docs/pages/<slug>.md` in the target project. The status lives only here; no file means the page
is planned and not worked out.

```markdown
<!-- format: kit page. Brief first, then text. A claim without a source stays `missing`.
A client review copy is made from this file; changes come back here. Once the text is in the
CMS or code, replace ## Text with `Live in: <place>`. -->

# <slug>

Status: brief | text | approved | live
Approved: <date · who | —>
Design: <link | —>

## Brief

- Goal: <what the visitor must understand or do>
- Visitor: <who, in what situation>
- Primary action: <call to action>

## Questions

- <question the page answers>

## Sections

1. <heading> · answers: <question> · proof: <source | missing: what to ask the client>

## Search

- Title and description: <…>
- Schema: <types> · links: <slugs>

## Text
```
