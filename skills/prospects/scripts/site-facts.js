#!/usr/bin/env node
/**
 * Collect what a prospect's home page offers a visitor, as JSON on stdout: one
 * object per URL with status, final URL, fetch time and counts (tappable phone
 * links, a way to ask for a quote, forms, images, viewport meta, years in the
 * text). It reads the HTML the server sends and copies no page text, so no
 * address or name ends up in the output. The counts are hints for where to
 * look, never findings on their own.
 * Exit 0 = facts printed (a failed site is a fact, not an error), 2 = no URL.
 *
 * Usage: node site-facts.js <url> [url ...]
 */

const TIMEOUT_MS = 15000;
const MAX_BYTES = 2_000_000;
const UA = "kit-prospects/1.0 (site check)";
/** Below this many characters of visible text, counting says nothing. */
const THIN_CHARS = 400;
/** Words that mark a link or button as the way to ask for a price or a visit. */
const QUOTE =
  /offerte|prijsopgave|afspraak|aanvraag|aanvragen|wat kost|quote|quotation|estimate|angebot|devis/i;
/** Requests for something else that use the same words. */
const NOT_QUOTE = /nieuwsbrief|newsletter|brochure|catalog|vacature|sollicit/i;

const decode = (s) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");

/** An attribute by its whole name: `href`, not `data-href`. */
function attr(tag, name) {
  const m = tag.match(
    new RegExp(`(?:^|[\\s"'])${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"),
  );
  return m ? decode(m[2] ?? m[3] ?? m[4] ?? "") : null;
}

/** What is left once comments and non-rendered blocks are gone. */
const rendered = (html) =>
  html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|template)\b[\s\S]*?<\/\1\s*>/gi, " ");

const visibleText = (html) =>
  decode(rendered(html).replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

/** Each `<name …>` with what follows it up to its end tag or the next one. */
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

const asksQuote = (s) => QUOTE.test(s) && !NOT_QUOTE.test(s);

function parseSite(source) {
  const html = rendered(source);
  const body = visibleText(source);
  const links = blocks(html, "a").map(({ tag, inner }) => ({
    href: attr(tag, "href") || "",
    label: visibleText(inner),
  }));
  const buttons = blocks(html, "button").filter((b) => asksQuote(visibleText(b.inner)));
  // A search box is a form, but not a way to reach the business.
  const forms = blocks(html, "form").filter(
    ({ tag, inner }) => !/\bsearch\b/i.test(tag + inner.slice(0, 600)),
  );
  const meta = (name) => {
    const tag = (html.match(/<meta\b[^>]*>/gi) || []).find(
      (t) => (attr(t, "name") || "").toLowerCase() === name,
    );
    return tag ? attr(tag, "content") : null;
  };
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const htmlTag = (html.match(/<html\b[^>]*>/i) || [])[0];
  const years = [...new Set(body.match(/\b(?:19[89]\d|20[0-4]\d)\b/g) || [])]
    .map(Number)
    .sort((a, b) => a - b);
  return {
    title: title ? visibleText(title[1]) || null : null,
    lang: htmlTag ? attr(htmlTag, "lang") : null,
    viewport: meta("viewport"),
    generator: meta("generator"),
    telLinks: links.filter((l) => /^tel:/i.test(l.href)).length,
    quoteLinks: links.filter((l) => asksQuote(`${l.label} ${l.href}`)).length + buttons.length,
    forms: forms.length,
    images: (html.match(/<img\b/gi) || []).length,
    textChars: body.length,
    thin: body.length < THIN_CHARS,
    years,
  };
}

/**
 * Name the failure. Only a certificate problem is something a visitor sees as
 * a browser warning; any other TLS or network error may be ours.
 */
function failure(err) {
  for (let e = err, i = 0; e && i < 5; e = e.cause, i++) {
    if (e.name === "TimeoutError" || e.name === "AbortError") return "timeout";
    const code = typeof e.code === "string" ? e.code : "";
    if (/CERT|ALTNAME|SELF_SIGNED|LEAF_SIGNATURE|ISSUER/i.test(code)) return `certificate: ${code}`;
    if (code === "ENOTFOUND") return "no such domain";
    if (code) return code;
  }
  return err?.name || "error";
}

/** The part of a host that names the business: `m.x.nl` and `x.nl` match. */
const site = (host) => host.split(".").slice(-2).join(".");

async function readCapped(res) {
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    chunks.push(chunk);
    size += chunk.length;
    if (size >= MAX_BYTES) break;
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function check(input) {
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return { input, error: "not a URL" };
  }
  const started = Date.now();
  const controller = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "text/html" },
      redirect: "follow",
      signal: controller,
    });
    const base = {
      input,
      status: res.status,
      finalUrl: res.url,
      movedHost: site(new URL(res.url).hostname) !== site(url.hostname),
    };
    const type = res.headers.get("content-type") || "";
    // An error or block page is not the business's home page: count nothing.
    if (!res.ok) return { ...base, error: `http ${res.status}` };
    if (type && !/html/i.test(type)) return { ...base, error: `not html: ${type}` };
    const html = res.body ? await readCapped(res) : "";
    return { ...base, ms: Date.now() - started, ...parseSite(html) };
  } catch (err) {
    return { input, error: failure(err), ms: Date.now() - started };
  }
}

async function main() {
  const urls = process.argv.slice(2);
  if (!urls.length) {
    console.error("Usage: node site-facts.js <url> [url ...]");
    process.exit(2);
  }
  const results = [];
  // One at a time: a polite check, and the times stay comparable.
  for (const u of urls) results.push(await check(u));
  console.log(JSON.stringify(results, null, 2));
}

if (require.main === module) main();

module.exports = { parseSite, failure, site };
