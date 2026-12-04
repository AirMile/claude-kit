// Evaluated inside a page by the design-page skill (step 4), once per width. Measures the
// defaults of references/craft.md that a render can decide and returns JSON. `findings` holds
// the failing ones as sentences; the other keys are the evidence. A default the proposal left
// with a reason is not a finding: the caller drops it. Scrolls the page to the top first, so
// every position is measured in one known state.
(() => {
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const wide = vw >= 1024;
  const px = (v) => parseFloat(v) || 0;
  const all = [...document.querySelectorAll("body *")];
  // Larger than the 1 × 1 box of screen-reader-only text.
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return (
      r.width > 1 &&
      r.height > 1 &&
      getComputedStyle(el).visibility !== "hidden"
    );
  };
  const name = (el) =>
    `${el.tagName.toLowerCase()} "${el.textContent.replace(/\s+/g, " ").trim().slice(0, 50)}"`;
  const top = (el) => Math.round(el.getBoundingClientRect().top);
  const chrome = (el) => el.closest("header, nav, footer");
  const pinned = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement)
      if (/^(fixed|sticky)$/.test(getComputedStyle(n).position)) return true;
    return false;
  };
  const hasOwnText = (el) =>
    [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());

  // One entry per rendered line of an element's text. Text nodes only (an element's own box
  // is as wide as its row), and not the label of a button.
  const lines = (el) => {
    const half = (px(getComputedStyle(el).fontSize) || 16) / 2;
    const rects = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim() || n.parentElement.closest("button")) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      rects.push(...range.getClientRects());
    }
    const out = [];
    for (const r of rects.sort((a, b) => a.top - b.top || a.left - b.left)) {
      if (r.width < 1) continue;
      const last = out[out.length - 1];
      if (last && Math.abs(last.top - r.top) < half) {
        last.left = Math.min(last.left, r.left);
        last.right = Math.max(last.right, r.right);
      } else out.push({ top: r.top, left: r.left, right: r.right });
    }
    return out;
  };
  const canvas = document.createElement("canvas").getContext("2d");
  const chWidth = (el) => {
    const cs = getComputedStyle(el);
    canvas.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    return canvas.measureText("0").width || px(cs.fontSize) / 2;
  };

  // Running text: the innermost blocks that hold text, outside header, nav and footer.
  const headingSel = "h1, h2, h3, h4, h5, h6";
  const blockSel = `p, li, blockquote, dd, figcaption, div, section, article, ul, ol, table, ${headingSel}`;
  const blocks = all.filter(
    (el) =>
      (el.matches("p, li, blockquote, dd, figcaption") || hasOwnText(el)) &&
      el.textContent.trim() &&
      !el.matches(`${headingSel}, script, style, button, a, label, option`) &&
      !el.closest("button, a, svg") &&
      !el.querySelector(blockSel) &&
      !chrome(el) &&
      !getComputedStyle(el).display.startsWith("inline") &&
      visible(el),
  );
  const measured = blocks.map((el) => ({
    el,
    lines: lines(el),
    ch: chWidth(el),
  }));

  const sizes = measured
    .filter((m) => m.lines.length >= 2)
    .map((m) => px(getComputedStyle(m.el).fontSize));
  const body =
    sizes.sort((a, b) => a - b)[Math.floor(sizes.length / 2)] ||
    px(getComputedStyle(document.body).fontSize);

  const centredOver3Lines = measured
    .filter(
      (m) =>
        m.lines.length > 3 && getComputedStyle(m.el).textAlign === "center",
    )
    .map((m) => ({ el: name(m.el), lines: m.lines.length, top: top(m.el) }));

  // Half a ch of slack for sub-pixel rounding of a box that is exactly 75ch.
  const linesOver75ch = measured
    .map((m) => ({
      m,
      ch: Math.max(0, ...m.lines.map((l) => l.right - l.left)) / m.ch,
    }))
    .filter((x) => x.ch > 75.5)
    .map((x) => ({ el: name(x.m.el), ch: Math.round(x.ch), top: top(x.m.el) }));

  const headings = [...document.querySelectorAll(headingSel)].filter(
    (el) => visible(el) && !chrome(el),
  );
  // A heading's size is the largest text it renders: one built from spans carries it on a child.
  const textSize = (el) =>
    Math.max(
      0,
      ...[el, ...el.querySelectorAll("*")]
        .filter(hasOwnText)
        .map((n) => px(getComputedStyle(n).fontSize)),
    );
  const headingsTooSmall = headings
    .map((el) => ({ el, level: +el.tagName[1], size: textSize(el) }))
    .filter((h) => h.size > 0)
    .filter(
      (h) =>
        (h.level === 1 && h.size < body * 2) ||
        (h.level === 2 && h.size < body * 1.4),
    )
    .map((h) => ({
      el: name(h.el),
      size: h.size,
      needs: h.level === 1 ? body * 2 : body * 1.4,
    }));

  const skippedLevels = [];
  headings.reduce((prev, el) => {
    const level = +el.tagName[1];
    if (prev && level > prev + 1)
      skippedLevels.push({ from: `h${prev}`, to: `h${level}`, el: name(el) });
    return level;
  }, 0);

  // A heading belongs to what follows it: the gap to the nearest content above it (in its own
  // column) must be larger than the gap to the nearest content below it.
  // Inline text is measured by the block that holds it: an inline box sits inside the line.
  const blockOf = (el) => {
    while (el.parentElement && getComputedStyle(el).display === "inline")
      el = el.parentElement;
    return el;
  };
  const content = [
    ...new Set(
      all
        .filter(
          (el) =>
            (hasOwnText(el) || el.matches("img, video, svg, canvas")) &&
            !el.closest("svg svg"),
        )
        .map(blockOf),
    ),
  ]
    .filter((el) => visible(el) && !chrome(el) && !pinned(el))
    .map((el) => ({ el, r: el.getBoundingClientRect() }));
  const headingsCloserToPrevious = [];
  for (const h of headings) {
    // The h1 opens the page: what sits above it is a way back or nothing, not a block.
    if (pinned(h) || h.tagName === "H1") continue;
    const r = h.getBoundingClientRect();
    const near = content.filter(
      (c) =>
        !c.el.contains(h) &&
        !h.contains(c.el) &&
        c.r.left < r.right &&
        c.r.right > r.left,
    );
    const above = near
      .filter((c) => c.r.bottom <= r.top + 1)
      .map((c) => r.top - c.r.bottom);
    const below = near
      .filter((c) => c.r.top >= r.bottom - 1)
      .map((c) => c.r.top - r.bottom);
    if (!above.length || !below.length) continue;
    const gap = {
      above: Math.round(Math.min(...above)),
      below: Math.round(Math.min(...below)),
    };
    if (gap.above <= gap.below)
      headingsCloserToPrevious.push({ el: name(h), ...gap });
  }

  // Sibling groups of >= 3 children with equal size and structure, at least two in one row.
  const shape = (el) => [...el.children].map((c) => c.tagName).join(",");
  const equalCardGrids = all
    .filter((el) => !chrome(el))
    .map((el) => {
      const kids = [...el.children].filter(visible);
      if (kids.length < 3) return null;
      const r = kids.map((k) => k.getBoundingClientRect());
      const same = kids.every(
        (k, n) =>
          k.children.length > 0 &&
          shape(k) === shape(kids[0]) &&
          Math.abs(r[n].width - r[0].width) <= 1 &&
          Math.abs(r[n].height - r[0].height) <= 2,
      );
      const inRow = r.some((a, n) =>
        r.some((b, m) => m > n && Math.abs(a.top - b.top) <= 1),
      );
      return same && inRow && r[0].width >= 120 && r[0].height >= 80
        ? { el: name(kids[0]), count: kids.length, top: top(el) }
        : null;
    })
    .filter(Boolean);

  // Touch targets (WCAG 2.5.8): a control under 24px fails when a 24px circle on its centre
  // reaches another control (half a pixel of slack). A link inside a sentence and a labelled
  // checkbox or radio are exempt. Buttons under 44px high are listed for the caller.
  const labelled = (el) =>
    /^(checkbox|radio)$/.test(el.type) &&
    (el.closest("label") ||
      (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)));
  const inSentence = (el) =>
    getComputedStyle(el).display === "inline" && hasOwnText(blockOf(el));
  const targets = [
    ...document.querySelectorAll(
      'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"]',
    ),
  ]
    .filter(
      (el) => visible(el) && !el.disabled && !labelled(el) && !inSentence(el),
    )
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        el,
        r,
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
        small: Math.min(r.width, r.height) < 24,
      };
    });
  const reaches = (a, b) => {
    if (b.small) return Math.hypot(a.x - b.x, a.y - b.y) < 23.5;
    const dx = Math.max(b.r.left - a.x, 0, a.x - b.r.right);
    const dy = Math.max(b.r.top - a.y, 0, a.y - b.r.bottom);
    return Math.hypot(dx, dy) < 11.5;
  };
  const sized = (t) => ({
    el: name(t.el),
    width: Math.round(t.r.width),
    height: Math.round(t.r.height),
    top: top(t.el),
  });
  const smallTargets = targets
    .filter(
      (a) =>
        a.small &&
        targets.some(
          (b) =>
            b !== a &&
            !a.el.contains(b.el) &&
            !b.el.contains(a.el) &&
            reaches(a, b),
        ),
    )
    .map(sized);
  const buttonsUnder44 = targets
    .filter(
      (t) =>
        t.el.matches(
          'button, summary, [role="button"], input[type="submit"]',
        ) && t.r.height < 44,
    )
    .map(sized);

  // Links and buttons outside header, nav and footer that sit fully inside the first viewport.
  const actionsInFirstViewport = [
    ...document.querySelectorAll("a[href], button"),
  ]
    .filter((el) => !chrome(el) && visible(el))
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= vh && r.left >= 0 && r.right <= vw;
    })
    .map(
      (el) =>
        el.textContent.replace(/\s+/g, " ").trim() ||
        el.getAttribute("aria-label") ||
        "",
    )
    .filter(Boolean)
    .slice(0, 20);

  const horizontalOverflow =
    vw === 0 ? null : document.documentElement.scrollWidth > vw;

  const findings = [];
  const add = (list, text) =>
    list.length && findings.push(`${list.length} × ${text}: ${list[0].el}`);
  if (horizontalOverflow) findings.push("horizontal overflow");
  add(centredOver3Lines, "centred text of more than three lines");
  add(linesOver75ch, "line of running text over 75ch");
  add(skippedLevels, "skipped heading level");
  add(
    headingsCloserToPrevious,
    "heading closer to what precedes it than to its own text",
  );
  if (wide)
    add(headingsTooSmall, "heading font-size under 2× (h1) or 1.4× (h2) body");
  if (wide && equalCardGrids.length > 1)
    add(equalCardGrids, "grid of equal cards (at most one per page)");
  if (!wide)
    add(smallTargets, "control under 24px with another control within reach");
  if (!actionsInFirstViewport.length)
    findings.push("no link or button fully inside the first viewport");

  return {
    url: location.pathname,
    width: vw,
    bodyFontSize: body,
    findings,
    horizontalOverflow,
    centredOver3Lines,
    linesOver75ch,
    headingsTooSmall,
    skippedLevels,
    headingsCloserToPrevious,
    equalCardGrids,
    smallTargets,
    buttonsUnder44,
    actionsInFirstViewport,
  };
})();
