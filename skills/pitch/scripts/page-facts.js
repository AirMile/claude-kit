#!/usr/bin/env node
/**
 * Read a prospect's own pages for what a pitch may say about them, from the
 * HTML the server sends, so a timeline or footer far below the first screen
 * is not missed:
 *
 *   node page-facts.js <url> [url ...]
 *     JSON per page: every year with the words around it, its age counted
 *     and `round` when that age is a round number this or next year;
 *     `startWord` is a hint that a word like "sinds" stands by it, never a
 *     verdict: which year is the beginning is read from `context`. Then every
 *     passage that names a role (directeur, eigenaar, oprichter), the forms,
 *     and the page's own links with their labels.
 *     `yearsOmitted`, `rolesOmitted` or `linksOmitted` above 0, or `cut: true`,
 *     means the page held more than was printed: look in the browser.
 *   node page-facts.js --check <url> "<quote>" [<url> "<quote>" ...]
 *     Per pair `found` with a link that opens the page at the quote, or
 *     `MISSING`. Spacing, case and the kind of quote mark do not matter.
 *
 * A path to a saved .html file works where a URL does. The output is for the
 * draft's evidence lines; what a visitor sees is still decided in the browser.
 * Exit 0 = printed (a page that fails is a fact: its `error`), with --check
 * only when every quote was found; 1 = --check with a quote missing or a page
 * that could not be read; 2 = usage.
 */

const fs = require("fs");
const { pathToFileURL } = require("url");

const TIMEOUT_MS = 15000;
const MAX_BYTES = 2_000_000;
const UA = "kit-pitch/1.0 (page check)";
const MAX_YEARS = 60;
const MAX_ROLES = 15;
const MAX_LINKS = 80;
/** A quote longer than this many words is linked by its first and last words. */
const FRAGMENT_WORDS = 8;
const FRAGMENT_EDGE = 4;

/** Words that hint a year is the year something began. */
const START =
  /\b(opgericht|oprichting|sinds|start(?:te|ten|en)?|gestart|begon(?:nen)?|begint|ontstaan|founded|since|established)\b/i;
const COPYRIGHT = /©|\(c\)|copyright/i;
const ROLE =
  /\b(directeur|directrice|directie|eigena(?:ar|ren|resse)|oprichters?|opgericht door|bedrijfsleider|zaakvoerder|aan het roer|contactpersoon|treedt toe|founder|owner|managing director)\b/gi;

const NAMED = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  copy: "©",
  shy: "",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  eacute: "é",
  egrave: "è",
  ecirc: "ê",
  euml: "ë",
  iuml: "ï",
  ouml: "ö",
  uuml: "ü",
  aacute: "á",
  agrave: "à",
  oacute: "ó",
  ccedil: "ç",
  euro: "€",
};

const fromCode = (n) => {
  try {
    return String.fromCodePoint(n);
  } catch {
    return " ";
  }
};

const decode = (s) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => fromCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => fromCode(Number(d)))
    .replace(
      /&([a-z]+);/gi,
      (m, name) => NAMED[name] ?? NAMED[name.toLowerCase()] ?? m,
    );

/**
 * What is left once comments and non-rendered blocks are gone. Scanned by
 * hand, once: a regex here goes quadratic on a page of unclosed openers.
 * One that never closes hides the rest of the page, as it does in a browser.
 */
function rendered(html) {
  const low = html.replace(/[A-Z]+/g, (c) => c.toLowerCase());
  const gone = /<!--|<(script|style|template|noscript)\b/gi;
  const out = [];
  let at = 0;
  for (let m; (m = gone.exec(html));) {
    out.push(html.slice(at, m.index), " ");
    at = html.length;
    const close = m[1]
      ? low.indexOf(`</${m[1].toLowerCase()}`, m.index)
      : html.indexOf("-->", m.index + 4);
    const end = close < 0 ? -1 : html.indexOf(">", close);
    if (end < 0) break;
    at = gone.lastIndex = end + 1;
  }
  out.push(html.slice(at));
  return out.join("");
}

/** Tags that end a line of text: a start word never reaches past one. */
const BLOCK =
  /^<\/?(?:li|p|div|h[1-6]|t[dhr]|br|d[dt]|[ou]l|table|section|article|header|footer|blockquote|address|nav|aside|main|figcaption|form|option)\b/i;

/** Every tag a space, or `line` where a block begins or ends; one pass. */
function untag(html, line = " ") {
  const out = [];
  let at = 0;
  for (;;) {
    const open = html.indexOf("<", at);
    const close = open < 0 ? -1 : html.indexOf(">", open + 1);
    if (close < 0) break;
    out.push(
      html.slice(at, open),
      BLOCK.test(html.slice(open, open + 14)) ? line : " ",
    );
    at = close + 1;
  }
  out.push(html.slice(at));
  return out.join("");
}

const visibleText = (html) =>
  decode(untag(rendered(html)))
    .replace(/[ ­]/g, (c) => (c === "­" ? "" : " "))
    .replace(/\s+/g, " ")
    .trim();

function attr(tag, name) {
  const m = tag.match(
    new RegExp(
      `(?:^|[\\s"'])${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`,
      "i",
    ),
  );
  return m ? decode(m[2] ?? m[3] ?? m[4] ?? "") : null;
}

function blocks(html, name) {
  return html
    .split(new RegExp(`<${name}\\b`, "i"))
    .slice(1)
    .map((part) => {
      const close = part.indexOf(">");
      const rest = close < 0 ? "" : part.slice(close + 1);
      const end = rest.search(new RegExp(`</${name}\\s*>`, "i"));
      return {
        tag: close < 0 ? part : part.slice(0, close),
        inner: end < 0 ? rest : rest.slice(0, end),
      };
    });
}

const around = (text, from, to, before, after) =>
  text
    .slice(Math.max(0, from - before), Math.min(text.length, to + after))
    .trim();

/** A round number of years this year, else next year, else nothing. */
function milestone(year, now) {
  const age = now - year;
  if (age >= 10 && age % 5 === 0) return `${now}: ${age} jaar`;
  if (age + 1 >= 10 && (age + 1) % 5 === 0)
    return `${now + 1}: ${age + 1} jaar`;
  return null;
}

/** The visible text with a newline at every block boundary. */
const lineText = (html) =>
  decode(untag(rendered(html).replace(/\n/g, " "), "\n"))
    .replace(/[ ­]/g, (c) => (c === "­" ? "" : " "))
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n[ \n]*/g, "\n")
    .trim();

/** How far a beginning's word may stand from its year, in its own sentence. */
const START_REACH = 80;
const JOINED = /^\s*(?:(?:in|anno|vanaf|het jaar|in het jaar)\s+)?$/i;
/** "1996 - 2006", "van 1986 tot 2001": the second year is where it ended. */
const RANGE = /^\s*(?:[-–—/]|tot|t\/m|tot en met)\s*$/i;
/** A year alone on its line labels the lines under it. */
const LABEL_CHARS = 14;
/** A sentence is looked at this far each way; past MAX_HINTS no hints at all. */
const SENTENCE_CHARS = 300;
const MAX_HINTS = 2000;

/**
 * Which years a start word marks. A word marks one year: one in its own
 * sentence ("opgericht in 1934" before the nearest), else the year its line
 * opens with, else the year that stands alone on a line above.
 */
function startYears(text, found) {
  const starts = new Set();
  if (found.length > MAX_HINTS) return starts;
  let words = 0;
  const lineOf = (at) => {
    const from = text.lastIndexOf("\n", at - 1) + 1;
    const end = text.indexOf("\n", at);
    return { from, to: end < 0 ? text.length : end };
  };
  const rangeEnd = (i) =>
    i > 0 && RANGE.test(text.slice(found[i - 1].index + 4, found[i].index));
  for (const w of text.matchAll(new RegExp(START.source, "gi"))) {
    if (++words > MAX_HINTS) break;
    const wordEnd = w.index + w[0].length;
    const line = lineOf(w.index);
    // The sentence around the word, inside its line.
    const headFrom = Math.max(line.from, w.index - SENTENCE_CHARS);
    // One letter of the word too: a capital there is what ends the sentence before.
    const head = text.slice(headFrom, w.index + 1);
    const stops = [...head.matchAll(/(?<!\b\p{Lu})[.!?]\s+(?=\p{Lu})/gu)];
    const last = stops[stops.length - 1];
    const from = last ? headFrom + last.index + last[0].length : headFrom;
    const tailTo = Math.min(line.to, wordEnd + SENTENCE_CHARS);
    const stop = text
      .slice(wordEnd, tailTo)
      .search(/(?<!\b\p{Lu})[.!?]\s+(?=\p{Lu})/u);
    const to = stop < 0 ? tailTo : wordEnd + stop + 1;
    let best = -1;
    let bestGap = Infinity;
    found.forEach((m, i) => {
      if (m.index < from || m.index >= to || rangeEnd(i)) return;
      const gap =
        m.index >= wordEnd
          ? // "opgericht in 1934" is that year's, whatever stands before it.
            JOINED.test(text.slice(wordEnd, m.index))
            ? -1
            : m.index - wordEnd
          : w.index - (m.index + 4);
      if (gap <= START_REACH && gap < bestGap) [best, bestGap] = [i, gap];
    });
    if (best < 0 && !found.some((m) => m.index >= from && m.index < to)) {
      // No year in the sentence: the year this line opens with, or a year
      // that is a line of its own above (a timeline's label).
      best = found.findIndex(
        (m) => m.index >= line.from && m.index < from && m.index === line.from,
      );
      if (best < 0) {
        const above = found.findLastIndex((m) => m.index < line.from);
        const own = above < 0 ? null : lineOf(found[above].index);
        if (
          own &&
          own.to + 1 === line.from &&
          own.to - own.from <= LABEL_CHARS
        ) {
          best = found.findIndex((m) => m.index >= own.from);
        }
      }
    }
    if (best >= 0) starts.add(best);
  }
  return starts;
}

function yearFacts(text, now) {
  // "2011 AB Haarlem" is a postcode, not a year; "SINDS 1986 IN DELFT" and
  // "1986 BV" are years.
  const found = [
    ...text.matchAll(
      /\b(1[89]\d\d|20\d\d)\b(?! ?(?!BV\b|NV\b)[A-Z]{2}\b(?! [A-Z]{2}))/g,
    ),
  ];
  const starts = startYears(text, found);
  const all = [];
  found.forEach((m, i) => {
    const year = Number(m[1]);
    const end = m.index + m[0].length;
    const prevEnd = i ? found[i - 1].index + 4 : 0;
    // A copyright mark belongs to the year after it, and to "1995 - 2026" whole.
    // "© Jansen, sinds 1976" is not: a start word stands in between.
    const before = text.slice(Math.max(prevEnd, m.index - 30), m.index);
    const mark = COPYRIGHT.exec(before);
    const copyright =
      (mark !== null && !START.test(before.slice(mark.index))) ||
      (i > 0 && all[i - 1].copyright && m.index - prevEnd <= 4);
    const start = !copyright && starts.has(i);
    const past = year <= now;
    all.push({
      year,
      context: around(text, m.index, end, 80, 120).replace(/\n/g, " "),
      startWord: start,
      copyright,
      age: past ? now - year : null,
      // Arithmetic only: whether this year is a beginning is the reader's call.
      round: past && !copyright ? milestone(year, now) : null,
    });
  });
  if (all.length <= MAX_YEARS) return { years: all, yearsOmitted: 0 };
  // Too many to print: hinted years first, the rest in page order.
  let startRoom = MAX_YEARS;
  let room = MAX_YEARS - all.filter((y) => y.startWord).length;
  const years = all.filter((y) => (y.startWord ? startRoom-- > 0 : room-- > 0));
  return { years, yearsOmitted: all.length - years.length };
}

/** Passages that name a role; matches close together are one passage. */
function roleFacts(text) {
  const spans = [];
  for (const m of text.matchAll(ROLE)) {
    const from = Math.max(0, m.index - 80);
    const to = Math.min(text.length, m.index + m[0].length + 80);
    const last = spans[spans.length - 1];
    if (last && from <= last.to) last.to = to;
    else spans.push({ from, to });
  }
  return {
    roles: spans
      .slice(0, MAX_ROLES)
      .map(({ from, to }) => text.slice(from, to).trim()),
    rolesOmitted: Math.max(0, spans.length - MAX_ROLES),
  };
}

const host = (h) => h.replace(/^www\./i, "").toLowerCase();

function ownLinks(html, base) {
  const seen = new Set();
  const out = [];
  let linksOmitted = 0;
  for (const { tag, inner } of blocks(html, "a")) {
    const href = attr(tag, "href");
    const label = visibleText(inner);
    if (!href || !label || /^(mailto|tel|javascript):|^#/i.test(href)) continue;
    let url;
    try {
      url = new URL(href, base);
    } catch {
      continue;
    }
    if (base.protocol !== "file:" && host(url.hostname) !== host(base.hostname))
      continue;
    url.hash = "";
    const key = `${label}\n${url.href}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (out.length >= MAX_LINKS) linksOmitted++;
    else out.push({ label, url: url.href });
  }
  return { links: out, linksOmitted };
}

function pageFacts(source, pageUrl, now = new Date().getFullYear()) {
  const html = rendered(source);
  const text = visibleText(source);
  const titleAt = html.search(/<title\b/i);
  const titleFrom = titleAt < 0 ? -1 : html.indexOf(">", titleAt) + 1;
  const titleLen =
    titleFrom < 1 ? -1 : html.slice(titleFrom).search(/<\/title/i);
  const title =
    titleLen < 0 ? null : html.slice(titleFrom, titleFrom + titleLen);
  return {
    title: title ? visibleText(title) || null : null,
    textChars: text.length,
    ...yearFacts(lineText(source), now),
    ...roleFacts(text),
    forms: blocks(html, "form").filter(
      ({ tag, inner }) => !/\bsearch\b/i.test(tag + inner.slice(0, 600)),
    ).length,
    iframes: (html.match(/<iframe\b/gi) || []).length,
    ...ownLinks(html, new URL(pageUrl)),
  };
}

const squash = (s) =>
  s
    .replace(/[‘’‚′`]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[ ­]/g, (c) => (c === "­" ? "" : " "))
    .replace(/\s+/g, " ")
    .trim();

/** The quote as its words: no quote marks around it, no closing punctuation. */
const bare = (quote) =>
  squash(quote)
    .replace(/^["']+|["']+$/g, "")
    .replace(/[.,;:!?…]+$/, "")
    .trim();

const WORD = /[\p{L}\p{N}]/u;

/** The quote as whole words: "een formulier" is not found in "geen formulier". */
function findQuote(source, quote) {
  const needle = bare(quote).toLowerCase();
  if (needle.length < 3) return false;
  const hay = squash(visibleText(source)).toLowerCase();
  for (
    let at = hay.indexOf(needle);
    at >= 0;
    at = hay.indexOf(needle, at + 1)
  ) {
    const before = hay[at - 1] || " ";
    const after = hay[at + needle.length] || " ";
    if (
      !(WORD.test(before) && WORD.test(needle[0])) &&
      !(WORD.test(after) && WORD.test(needle.at(-1)))
    )
      return true;
  }
  return false;
}

/** A link that opens the page scrolled to the quote (a URL text fragment). */
function fragmentLink(pageUrl, quote) {
  const enc = (s) => encodeURIComponent(s).replace(/-/g, "%2D");
  const words = bare(quote).split(" ");
  const text =
    words.length > FRAGMENT_WORDS
      ? `${enc(words.slice(0, FRAGMENT_EDGE).join(" "))},${enc(words.slice(-FRAGMENT_EDGE).join(" "))}`
      : enc(words.join(" "));
  return `${pageUrl.replace(/#.*$/, "")}#:~:text=${text}`;
}

function failure(err) {
  for (let e = err, i = 0; e && i < 5; e = e.cause, i++) {
    if (e.name === "TimeoutError" || e.name === "AbortError") return "timeout";
    const code = typeof e.code === "string" ? e.code : "";
    if (/CERT|ALTNAME|SELF_SIGNED|LEAF_SIGNATURE|ISSUER/i.test(code))
      return `certificate: ${code}`;
    if (code === "ENOTFOUND") return "no such domain";
    if (code) return code;
  }
  return err?.name || "error";
}

const isFile = (p) => {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
};

/** The page's bytes as text, in the charset its header or its head names. */
function decodePage(bytes, type) {
  const named = /charset\s*=\s*["']?([\w-]+)/i;
  const label = (named.exec(type) ||
    named.exec(bytes.subarray(0, 2048).toString("latin1")) || [0, "utf-8"])[1];
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

/** `{ url, html }` or `{ error }`; a saved file is read where a URL is fetched. */
async function load(input) {
  if (!/^https?:\/\//i.test(input) && isFile(input)) {
    try {
      const html = decodePage(fs.readFileSync(input), "");
      return { url: pathToFileURL(input).href, html };
    } catch (err) {
      return { error: failure(err) };
    }
  }
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return { error: "not a URL" };
  }
  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "text/html" },
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { error: `http ${res.status}` };
    const type = res.headers.get("content-type") || "";
    if (type && !/html/i.test(type)) return { error: `not html: ${type}` };
    const chunks = [];
    let size = 0;
    if (res.body) {
      for await (const chunk of res.body) {
        chunks.push(chunk);
        size += chunk.length;
        if (size >= MAX_BYTES) break;
      }
    }
    const html = decodePage(Buffer.concat(chunks), type);
    return size >= MAX_BYTES
      ? { url: res.url, html, cut: true }
      : { url: res.url, html };
  } catch (err) {
    return { error: failure(err) };
  }
}

async function check(pairs) {
  const pages = new Map();
  let ok = true;
  for (let i = 0; i < pairs.length; i += 2) {
    const [input, quote] = [pairs[i], pairs[i + 1]];
    if (!pages.has(input)) pages.set(input, await load(input));
    const page = pages.get(input);
    if (page.error) {
      ok = false;
      console.log(`ERROR   ${input}: ${page.error}`);
    } else if (findQuote(page.html, quote)) {
      console.log(`found   ${fragmentLink(page.url, quote)}`);
    } else {
      ok = false;
      const why = page.cut ? " (page cut at 2 MB: look in the browser)" : "";
      console.log(`MISSING ${input} "${bare(quote)}"${why}`);
    }
  }
  return ok;
}

async function main() {
  const args = process.argv.slice(2);
  const checking = args[0] === "--check";
  const rest = checking ? args.slice(1) : args;
  if (!rest.length || (checking && rest.length % 2)) {
    console.error(
      'Usage: node page-facts.js <url> [url ...]\n       node page-facts.js --check <url> "<quote>" [<url> "<quote>" ...]',
    );
    process.exit(2);
  }
  if (checking) process.exit((await check(rest)) ? 0 : 1);
  const results = [];
  for (const input of rest) {
    const page = await load(input);
    results.push(
      page.error
        ? { input, error: page.error }
        : {
            input,
            url: page.url,
            cut: Boolean(page.cut),
            ...pageFacts(page.html, page.url),
          },
    );
  }
  console.log(JSON.stringify(results, null, 2));
}

if (require.main === module) main();

module.exports = { pageFacts, findQuote, fragmentLink };
