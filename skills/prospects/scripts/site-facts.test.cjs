#!/usr/bin/env node
/**
 * Tests for the pure parsers in site-facts.js. Run: node skills/prospects/scripts/site-facts.test.cjs
 */

const assert = require("assert");
const { parseSite, failure, site } = require("./site-facts.js");

const filler = "Wij schilderen woningen en bedrijfspanden in de regio. ".repeat(10);
const html = `<!doctype html><html data-lang="xx" lang="nl"><head>
<title>Schilder &amp; Zn</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="WordPress 6.2.2">
<style>.a{color:red} /* 2031 */</style>
<script>var year = 2040; var cta = '<a href="tel:1">offerte</a><img src="x">';</script>
<!-- <a href="tel:2">Offerte</a> <form></form> <img src="old.jpg"> -->
</head><body>
<a href="tel:+31101234567">010 123 45 67</a>
<A HREF="TEL:0612345678"><span>Bel</span></A>
<a data-href="tel:999" href="/bel-ons">Bel ons</a>
<a href="mailto:info@example.nl">info@example.nl</a>
<a href="/contact">Vraag een <b>offerte</b> aan</a>
<a href="/offerte-aanvragen">Klik hier</a>
<a href="/nieuwsbrief">Nieuwsbrief aanvragen</a>
<a href="/prijzen">Wat kost mijn klus?
<a href="/over-ons">Over ons</a>
<button type="button">Afspraak maken</button>
<button>Menu</button>
<form action="/contact"><input name="naam"></form>
<form role="search" action="/"><input type="search" name="s"></form>
<img src="a.jpg"><img src="b.jpg">
<p>${filler}</p>
<footer>Sinds 1998. &copy; 2015 Schilder en Zn, info@example.nl</footer>
</body></html>`;

const page = parseSite(html);
assert.strictEqual(page.title, "Schilder & Zn");
assert.strictEqual(page.lang, "nl", "not data-lang");
assert.strictEqual(page.viewport, "width=device-width, initial-scale=1");
assert.strictEqual(page.generator, "WordPress 6.2.2");
assert.strictEqual(page.telLinks, 2, "any case; not data-href, script or comment");
assert.strictEqual(
  page.quoteLinks,
  4,
  "label, href, an unclosed link and a button; not the newsletter or 'Menu'",
);
assert.strictEqual(page.forms, 1, "a search box is not a contact form");
assert.strictEqual(page.images, 2, "not the ones in a script or comment");
assert.deepStrictEqual(page.years, [1998, 2015], "script and style years are not text");
assert.strictEqual(page.thin, false);
assert.ok(
  !JSON.stringify(page).includes("info@example.nl"),
  "no page text, so no e-mail address, in the output",
);

const shell = parseSite(
  '<html><head><title>App</title></head><body><div id="root"></div><script>render()</script></body></html>',
);
assert.strictEqual(shell.thin, true, "too little text to judge by counting");
assert.strictEqual(shell.viewport, null);
assert.strictEqual(shell.telLinks, 0);
assert.strictEqual(shell.quoteLinks, 0);
assert.deepStrictEqual(shell.years, []);

assert.strictEqual(
  parseSite("<p>Tom &amp;lt;b&amp;gt; Jerry</p>").textChars,
  "Tom &lt;b&gt; Jerry".length,
  "an escaped ampersand is decoded once",
);

// What fetch really throws: a TypeError whose cause carries the code.
const wrap = (code) => Object.assign(new TypeError("fetch failed"), { cause: { code } });
assert.strictEqual(
  failure(wrap("ERR_TLS_CERT_ALTNAME_INVALID")),
  "certificate: ERR_TLS_CERT_ALTNAME_INVALID",
);
assert.strictEqual(failure(wrap("CERT_HAS_EXPIRED")), "certificate: CERT_HAS_EXPIRED");
assert.strictEqual(
  failure(wrap("UNABLE_TO_VERIFY_LEAF_SIGNATURE")),
  "certificate: UNABLE_TO_VERIFY_LEAF_SIGNATURE",
);
assert.strictEqual(
  failure(wrap("ERR_SSL_WRONG_VERSION_NUMBER")),
  "ERR_SSL_WRONG_VERSION_NUMBER",
  "a TLS error that is not about the certificate is not a browser warning",
);
assert.strictEqual(failure(wrap("ENOTFOUND")), "no such domain");
assert.strictEqual(failure(wrap("ECONNREFUSED")), "ECONNREFUSED");
assert.strictEqual(
  failure(new DOMException("timed out", "TimeoutError")),
  "timeout",
  "a DOMException has a numeric code; the name decides",
);
assert.strictEqual(failure(new DOMException("aborted", "AbortError")), "timeout");
assert.strictEqual(
  failure({ cause: { cause: { code: "DEPTH_ZERO_SELF_SIGNED_CERT" } } }),
  "certificate: DEPTH_ZERO_SELF_SIGNED_CERT",
  "nested causes",
);

assert.strictEqual(site("m.schilder.nl"), site("www.schilder.nl"), "own mobile host");
assert.notStrictEqual(site("schilder.nl"), site("www.groep.nl"));

console.log("site-facts: ok");
