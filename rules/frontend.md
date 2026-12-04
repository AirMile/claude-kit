---
paths:
  - "**/*.{tsx,jsx,vue,svelte,astro,html,css,scss}"
---

# Frontend edit rules

- **Simplest CSS first**: pick one approach and apply it; look at the rendered result before a
  second attempt. No blind trial-and-error.
- **Use the project's tokens**: before an arbitrary value (`#hex`, `13px`, `w-[317px]`), look for an
  existing CSS variable, `@theme` value or Tailwind token and use that. A raw color with a `dark:`
  twin → change both (better: make it a token).
- **Verify data first**: before building UI on a data source, read its actual shape.
- **Check structural edits in the browser**: after layout, positioning or responsive changes,
  screenshot the running page at 390, 768 and 1024px (the project's breakpoints win), before and
  after (a new page: after only): no horizontal overflow, no new console error. Skip for purely
  cosmetic edits.
- **Screenshot from the user + edit request**: screenshot the current state yourself, compare,
  edit, screenshot again.
- **Pasted element refs** (e.g. `[src/components/Button.tsx:42 …]` or `[button.icon-btn …]` from an
  inspect overlay): open that exact file and line or selector and edit there; don't search for a
  similar element elsewhere.
- **Dev server**: only use one this session started; default port taken → a free one via
  `PORT`, with the app's URL variables pointed at it (another port may serve another session's
  code). Stop only processes you started.
