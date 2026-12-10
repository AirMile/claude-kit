#!/usr/bin/env node
/**
 * Tests for the pure parsers in page-facts.js. Run: node skills/pitch/scripts/page-facts.test.cjs
 */

const assert = require("assert");
const fs = require("fs");
const { pageFacts, findQuote, fragmentLink } = require("./page-facts.js");

// A home page whose history sits in a timeline far below the first screen.
const home = `<!doctype html><html lang="nl"><head><title>Husv&eacute; Installatietechniek</title>
<style>.t{color:red} /* 1901 */</style><script>var y = 1902;</script>
<!-- opgericht in 1903 -->
</head><body>
<nav><a href="/diensten">Diensten</a> <a href="/renovatie/">Verbouw/Renovatie</a>
<a href="/bedrijfsruimte-verbouwen/">Verbouwen</a> <a href="https://elders.example/x">Partner</a>
<a href="/renovatie/">Verbouw/Renovatie</a></nav>
<h1>Wij ontzorgen graag!</h1>
<p>Aan de hand van uw wensen maken we tekeningen en een&nbsp;gedetailleerde
   offerte. Dat is &#8220;zonder verrassingen&#8221; achteraf.</p>
<section class="timeline"><h2>Een stukje Geschiedenis</h2>
<div><b>1995</b> Sven Huigen loopt stage bij de woningstichting Maassluis</div>
<div><b>1997</b> Sven Huigen start Husve onderhoud als eenmanszaak</div>
<div><b>2016</b> Bjorn Huigen treedt toe als financieel directeur</div>
<div><b>2019</b> Patrick van der Kraan treedt toe als operationeel directeur</div></section>
<form role="search"><input type="search" name="s"></form>
<form action="/afspraak"><input name="naam"></form>
<iframe src="https://forms.example/embed"></iframe>
<footer>&copy; Copyright 1995 - 2026 | Husv&eacute; Installatietechniek B.V.</footer>
</body></html>`;

const facts = pageFacts(home, "https://www.husve.example/", 2026);
assert.strictEqual(facts.title, "Husvé Installatietechniek");

const year = (y) => facts.years.filter((e) => e.year === y);
assert.strictEqual(
  year(1901).length + year(1902).length + year(1903).length,
  0,
  "not style, script or comment",
);
const start = year(1997)[0];
assert.ok(start, "a year in a timeline below the fold is found");
assert.match(start.context, /Sven Huigen start Husve onderhoud/);
assert.strictEqual(start.startWord, true, "'start' marks a beginning");
assert.strictEqual(start.age, 29);
assert.strictEqual(start.round, "2027: 30 jaar", "counted, next year is round");
assert.strictEqual(year(2019)[0].round, null, "7 and 8 years are not round");
assert.ok(
  year(1995).some((e) => e.copyright) && year(1995).some((e) => !e.copyright),
  "a copyright year is marked, the timeline's is not",
);
assert.ok(
  year(1995).every((e) => !e.copyright || !e.startWord),
  "a copyright year is never a beginning",
);

assert.ok(
  facts.roles.some((r) =>
    /Patrick van der Kraan treedt toe als operationeel directeur/.test(r),
  ),
  "a named director is found",
);
assert.strictEqual(facts.forms, 1, "a search box is not a way to ask");
assert.strictEqual(facts.iframes, 1, "an embedded form may hide here: look");
assert.deepStrictEqual(
  facts.links,
  [
    { label: "Diensten", url: "https://www.husve.example/diensten" },
    { label: "Verbouw/Renovatie", url: "https://www.husve.example/renovatie/" },
    {
      label: "Verbouwen",
      url: "https://www.husve.example/bedrijfsruimte-verbouwen/",
    },
  ],
  "own pages once each, with the label that tells two look-alikes apart",
);

// A milestone this year, and none for a young business.
const old = pageFacts(
  "<p>Al sinds 1986 actief in Vlaardingen.</p>",
  "https://x.example/",
  2026,
);
assert.strictEqual(old.years[0].round, "2026: 40 jaar");
assert.strictEqual(old.years[0].startWord, true);
const plain = pageFacts(
  "<p>Opgericht in 1934.</p>",
  "https://x.example/",
  2026,
);
assert.strictEqual(plain.years[0].age, 92);
assert.strictEqual(plain.years[0].round, null, "92 and 93 are not round");
const project = pageFacts(
  "<p>Project afgerond in 1997.</p>",
  "https://x.example/",
  2026,
);
assert.strictEqual(project.years[0].startWord, false);
assert.strictEqual(
  project.years[0].round,
  "2027: 30 jaar",
  "the count is arithmetic: the reader decides what began",
);
const lines = pageFacts(
  "<p>1995 Stage bij de woningstichting</p><p>1997 Start als eenmanszaak</p>",
  "https://x.example/",
  2026,
);
assert.strictEqual(
  lines.years[0].startWord,
  false,
  "the next line's 'start' is not this year's",
);
assert.strictEqual(lines.years[1].startWord, true);
const many = pageFacts(
  Array.from({ length: 70 }, (_, i) => `<p>Project ${1950 + i}</p>`).join("") +
    "<p>Opgericht in 1934.</p>",
  "https://x.example/",
  2026,
);
assert.strictEqual(many.years.length, 60, "capped");
assert.strictEqual(many.yearsOmitted, 11, "and the cut is reported");
assert.ok(
  many.years.some((y) => y.year === 1934 && y.startWord),
  "a beginning survives the cap",
);
assert.strictEqual(facts.yearsOmitted, 0);
const future = pageFacts("<p>Tarieven 2027</p>", "https://x.example/", 2026);
assert.strictEqual(future.years[0].age, null, "a year ahead has no age");

// Quotes: found whatever the spacing, the case or the kind of quote mark.
assert.strictEqual(
  findQuote(home, "maken we tekeningen en een gedetailleerde offerte"),
  true,
);
assert.strictEqual(
  findQuote(home, "Maken we  tekeningen\nen een gedetailleerde offerte."),
  true,
);
assert.strictEqual(
  findQuote(home, '"zonder verrassingen"'),
  true,
  "curly and straight quotes match",
);
assert.strictEqual(
  findQuote(home, "een uitgebreide schriftelijke offerte"),
  false,
);
assert.strictEqual(
  findQuote(home, "opgericht in 1903"),
  false,
  "a comment is not on the page",
);
assert.strictEqual(
  findQuote(home, "  "),
  false,
  "an empty quote proves nothing",
);

assert.strictEqual(
  fragmentLink(
    "https://x.example/renovatie/#top",
    "een gedetailleerde offerte",
  ),
  "https://x.example/renovatie/#:~:text=een%20gedetailleerde%20offerte",
);
assert.strictEqual(
  fragmentLink("https://x.example/", "24-uurs service, ook 's nachts"),
  "https://x.example/#:~:text=24%2Duurs%20service%2C%20ook%20's%20nachts",
  "a dash and a comma are syntax in a text fragment",
);
const long = fragmentLink(
  "https://x.example/",
  "Aan de hand van uw wensen en ideeën maken we tekeningen en een gedetailleerde offerte voor uw verbouwing",
);
assert.strictEqual(
  long,
  "https://x.example/#:~:text=Aan%20de%20hand%20van,offerte%20voor%20uw%20verbouwing",
  "a long quote links by its first and last words",
);

const none = "<p>Op deze pagina staat geen offerteformulier.</p>";
assert.strictEqual(
  findQuote(none, "een offerteformulier"),
  false,
  "not inside another word",
);
assert.strictEqual(findQuote(none, "geen offerteformulier"), true);
assert.strictEqual(
  findQuote(none, "offerteformulier."),
  true,
  "at the end of a sentence",
);

// Each guard on its own, so removing one fails here.
assert.strictEqual(
  findQuote(
    "<!-- <p>verborgen tekst hier</p> --><p>zichtbaar</p>",
    "verborgen tekst hier",
  ),
  false,
  "a tag inside a comment is still a comment",
);
const footer = pageFacts(
  "<p>&copy; 2001 sinds jaar en dag uw schilder</p>",
  "https://x.example/",
  2026,
);
assert.strictEqual(footer.years[0].copyright, true);
assert.strictEqual(
  footer.years[0].startWord,
  false,
  "a copyright year beside 'sinds' is no beginning",
);
assert.strictEqual(footer.years[0].round, null);
const curly =
  "<p>Ook &rsquo;s nachts bereikbaar, de &ldquo;beste&rdquo; service.</p>";
assert.strictEqual(
  findQuote(curly, "ook 's nachts bereikbaar"),
  true,
  "a curly mark inside a quote",
);
assert.strictEqual(findQuote(curly, 'de "beste" service'), true);
assert.strictEqual(
  findQuote("<p>WIJ BOUWEN MAATWERK</p>", "wij bouwen maatwerk"),
  true,
  "page in capitals",
);
const boss = pageFacts(
  "<p>Onze directeur is Jan Jansen.</p>",
  "https://x.example/",
  2026,
);
assert.match(
  boss.roles[0],
  /directeur is Jan Jansen/,
  "the word 'directeur' alone names a role",
);
assert.strictEqual(
  pageFacts("<p>Wij schilderen.</p>", "https://x.example/", 2026).roles.length,
  0,
);

// A start word belongs to the one year nearest to it, not to its neighbours.
const startsOf = (html) =>
  pageFacts(html, "https://x.example/", 2026).years.map((y) => [
    y.year,
    y.startWord,
  ]);
assert.deepStrictEqual(
  startsOf(
    "<li><b>1976</b> Opgericht door Jan</li><li><b>2001</b> Verhuizing naar Schiedam</li>",
  ),
  [
    [1976, true],
    [2001, false],
  ],
  "short timeline lines",
);
assert.deepStrictEqual(
  startsOf("<p>In 1996 gestart als eenmanszaak, in 2006 verhuisd.</p>"),
  [
    [1996, true],
    [2006, false],
  ],
);
assert.deepStrictEqual(
  startsOf("<p>Kerkweg 5, 2011 AB Haarlem. Sinds 1986 uw schilder.</p>"),
  [[1986, true]],
  "a postcode is not a year",
);
const mark = pageFacts(
  "<p>&copy; 2026 De Wit, sinds 1934</p><p>Copyright 1995 - 2024</p>",
  "https://x.example/",
  2026,
).years;
assert.deepStrictEqual(
  mark.map((y) => [y.year, y.copyright, y.startWord]),
  [
    [2026, true, false],
    [1934, false, true],
    [1995, true, false],
    [2024, true, false],
  ],
  "the mark covers its own year or range, not the year after",
);
const allStarts = pageFacts(
  Array.from({ length: 80 }, (_, i) => `<p>Sinds ${1900 + i} bezig.</p>`).join(
    "",
  ),
  "https://x.example/",
  2026,
);
assert.strictEqual(allStarts.years.length, 60, "beginnings are capped too");
assert.strictEqual(allStarts.yearsOmitted, 20);
assert.strictEqual(
  pageFacts("<p>In deze map staat niets.</p>", "https://x.example/", 2026)
    .rolesOmitted,
  0,
);

// Timelines: the word stays on its own line and in its own sentence.
assert.deepStrictEqual(
  startsOf(
    "<ul><li>1956 Het bedrijf wordt door Kees Bakker opgericht.</li><li>2016 Zoon Rob neemt het over.</li></ul>",
  ),
  [
    [1956, true],
    [2016, false],
  ],
  "a start word at the end of a line is not the next line's",
);
assert.deepStrictEqual(
  startsOf(
    "<ul><li>1996 - 2006 Gestart als klusbedrijf in Delft</li><li>2006 - heden Installatiebedrijf</li></ul>",
  ),
  [
    [1996, true],
    [2006, false],
    [2006, false],
  ],
  "a range begins at its first year",
);
assert.deepStrictEqual(
  startsOf(
    "<ul><li>2016: nieuw pand.</li></ul><p>Sinds de oprichting in 1990 groeien we.</p>",
  ),
  [
    [2016, false],
    [1990, true],
  ],
);
assert.deepStrictEqual(
  startsOf(
    "<address>Zijlweg 4, 2016 AB Haarlem</address><p>Gestart als eenmanszaak, nu 12 man sterk.</p>",
  ),
  [],
);
assert.deepStrictEqual(
  startsOf(
    "<p>In 2001 verhuisden we naar Schiedam. Het bedrijf werd opgericht door Jan de Vries en zijn broer Piet in 1976.</p>",
  ),
  [
    [2001, false],
    [1976, true],
  ],
  "the next sentence's word is not this year's",
);
assert.deepStrictEqual(
  startsOf(
    '<div class="jaar">1976</div><div>Jan koopt een bus. Hij begint als schilder.</div><div class="jaar">2001</div><div>Verhuizing naar Schiedam</div>',
  ),
  [
    [1976, true],
    [2001, false],
  ],
  "a year alone on its line labels the text under it",
);
assert.deepStrictEqual(
  startsOf(
    "<li>1986 Jan koopt een vrachtwagen. Hij begint voor zichzelf.</li>",
  ),
  [[1986, true]],
  "the year a line opens with holds for its later sentences",
);
assert.deepStrictEqual(
  startsOf(
    "<p>Wij zijn gestart als klein bedrijf. Ons grootste project was in 2016 het stadhuis.</p>",
  ),
  [[2016, false]],
);

assert.deepStrictEqual(
  startsOf("<p>Verbouwd in 2019, opgericht in 1934.</p>"),
  [
    [2019, false],
    [1934, true],
  ],
  "'opgericht in' binds forward, however near the year before",
);
assert.deepStrictEqual(
  startsOf("<p>Van 1986 tot 2001 gestart en gebleven in Delft.</p>"),
  [
    [1986, true],
    [2001, false],
  ],
);
for (const html of [
  "<p>Sinds de overname hebben wij in heel Nederland en ver daarbuiten heel veel mooie projecten gedaan, zoals in 2016 het stadhuis.</p>",
  "<li>Ons project uit 2016 was groot. Wij zijn klein begonnen.</li>",
  "<p>Wij bouwden in 2016 het stadhuis van de gemeente</p><p>Gestart als eenmanszaak.</p>",
])
  assert.deepStrictEqual(startsOf(html), [[2016, false]], html);

// Hints stay near: no label from far above, no year a line merely mentions,
// no sentence broken at an initial.
for (const html of [
  '<div class="date">12 mei 2016</div><h3>Nieuw pand geopend</h3><p>Lees meer</p><p>Wij zijn ooit gestart als eenmanszaak.</p>',
  "<p>In 2016 verhuisden we naar Delft. Het bedrijf is opgericht door Jan Bakker.</p>",
])
  assert.deepStrictEqual(startsOf(html), [[2016, false]], html);
assert.deepStrictEqual(
  startsOf(
    "<h3>1991</h3><p>Nieuwe hal in Delft.</p><p>Het bedrijf is opgericht door J. Bakker in 1976.</p>",
  ),
  [
    [1991, false],
    [1976, true],
  ],
);
assert.deepStrictEqual(
  startsOf("<p>In 1976 is door J. Bakker het bedrijf opgericht.</p>"),
  [[1976, true]],
  "an initial does not end the sentence",
);
assert.deepStrictEqual(
  startsOf(
    "<p>Familiebedrijf uit 1952. Sinds de overname in 2011 leidt Piet de zaak.</p>",
  ),
  [
    [1952, false],
    [2011, true],
  ],
  "a start word that opens a sentence is not the sentence before's",
);
const flood = pageFacts(
  "<p>Sinds 2016 bezig.</p>".repeat(2500),
  "https://x.example/",
  2026,
);
assert.strictEqual(flood.years.length, 60);
assert.ok(!flood.years.some((y) => y.startWord), "too many to hint: none");

// Milestones: from ten years on, every five, this year before next year.
const ageOf = (y) =>
  pageFacts(`<p>Opgericht in ${y}.</p>`, "https://x.example/", 2026).years[0]
    .round;
assert.strictEqual(ageOf(2021), null, "five years is no anniversary");
assert.strictEqual(ageOf(2022), null, "nor five years next year");
assert.strictEqual(ageOf(2011), "2026: 15 jaar");
assert.strictEqual(ageOf(2012), "2027: 15 jaar");
assert.strictEqual(ageOf(2001), "2026: 25 jaar");

// Beginnings: each word counts, a year from the 1800s too, never the next year's.
for (const words of [
  "Founded in 1950",
  "Since 1950",
  "Established 1950",
  "Gestart in 1950",
  "Het begon in 1950",
  "Sinds 1887",
]) {
  const [y] = pageFacts(`<p>${words}.</p>`, "https://x.example/", 2026).years;
  assert.ok(y && y.startWord, words);
}
assert.deepStrictEqual(
  pageFacts(
    "<p>Opgericht in 1934 en 2001 verbouwd</p>",
    "https://x.example/",
    2026,
  ).years.map((y) => y.startWord),
  [true, false],
  "the words before the previous year are not this year's",
);

// Roles: each word, close matches as one passage, a name well before the word.
const rolesOf = (html) => pageFacts(html, "https://x.example/", 2026).roles;
for (const word of [
  "directie",
  "eigenaar",
  "oprichter",
  "bedrijfsleider",
  "founder",
])
  assert.strictEqual(rolesOf(`<p>Jan Jansen, ${word}.</p>`).length, 1, word);
assert.strictEqual(
  rolesOf("<p>Directeur Jan Jansen en mede eigenaar Piet Pieters.</p>").length,
  1,
  "two roles close together are one passage",
);
const gap = " en verder niets ".repeat(20);
assert.strictEqual(
  rolesOf(`<p>Jan is directeur.${gap}Piet is eigenaar.</p>`).length,
  2,
);
assert.strictEqual(
  rolesOf(
    Array.from(
      { length: 20 },
      (_, i) => `<p>Nummer ${i} is eigenaar.${gap}</p>`,
    ).join(""),
  ).length,
  15,
  "capped",
);
assert.strictEqual(
  pageFacts(
    Array.from(
      { length: 20 },
      (_, i) => `<p>Nummer ${i} is eigenaar.${gap}</p>`,
    ).join(""),
    "https://x.example/",
    2026,
  ).rolesOmitted,
  5,
  "and the cut is reported",
);
assert.match(
  rolesOf(
    `<p>Jan Jansen werkt hier al heel lang en is na al die jaren de eigenaar.</p>`,
  )[0],
  /Jan Jansen/,
  "the name sits well before the role",
);

// What is not rendered, and entities written as numbers.
const hidden =
  "<noscript>zet javascript aan</noscript><template>sjabloon tekst hier</template><p>caf&#233; &#x2013; open</p>";
assert.strictEqual(findQuote(hidden, "zet javascript aan"), false);
assert.strictEqual(findQuote(hidden, "sjabloon tekst hier"), false);
assert.strictEqual(findQuote(hidden, "café – open"), true);
assert.strictEqual(
  pageFacts(
    "<!-- <title>Oud</title> --><title>Nieuw</title>",
    "https://x.example/",
    2026,
  ).title,
  "Nieuw",
);
assert.strictEqual(
  pageFacts(
    '<form action="/zoek"><input type="search" name="q"></form>',
    "https://x.example/",
    2026,
  ).forms,
  0,
  "a search box without a role is still a search box",
);

// Links: no mail, phone or in-page links, none without a label, www or not.
const linked = pageFacts(
  `<a href="mailto:a@x.example">Mail</a><a href="tel:010">Bel</a>
   <a href="javascript:void(0)">Open</a><a href="#top">Omhoog</a>
   <a href="/leeg"><img src="a.png"></a>
   <a href="https://www.x.example/over#team">Over ons</a>`,
  "https://x.example/",
  2026,
).links;
assert.deepStrictEqual(linked, [
  { label: "Over ons", url: "https://www.x.example/over" },
]);
assert.strictEqual(
  pageFacts(
    Array.from({ length: 90 }, (_, i) => `<a href="/p${i}">P${i}</a>`).join(""),
    "https://x.example/",
    2026,
  ).links.length,
  80,
  "capped",
);
assert.strictEqual(
  pageFacts(
    Array.from({ length: 90 }, (_, i) => `<a href="/p${i}">P${i}</a>`).join(""),
    "https://x.example/",
    2026,
  ).linksOmitted,
  10,
);

// Quotes: whole words at both ends, a later whole-word hit, marks stripped.
assert.strictEqual(
  findQuote("<p>geen offerteformulier</p>", "geen offerte"),
  false,
  "not the start of a longer word",
);
assert.strictEqual(
  findQuote(
    "<p>geen offerteformulier, wel een offerte per mail</p>",
    "offerte",
  ),
  true,
  "a later whole-word hit counts",
);
assert.strictEqual(
  findQuote("<p>Wij bouwen maatwerk</p>", '"Wij bouwen maatwerk."'),
  true,
  "the quote's own marks and full stop are not the page's",
);
assert.strictEqual(findQuote("<p>ja hoor</p>", "ja"), false, "too short");
assert.strictEqual(findQuote("<p>bel ons</p>", "bel"), true);
assert.strictEqual(
  fragmentLink(
    "https://x.example/",
    '"een twee drie vier vijf zes zeven acht."',
  ),
  "https://x.example/#:~:text=een%20twee%20drie%20vier%20vijf%20zes%20zeven%20acht",
  "eight words link whole, without the marks",
);
assert.strictEqual(
  fragmentLink(
    "https://x.example/",
    "een twee drie vier vijf zes zeven acht negen",
  ),
  "https://x.example/#:~:text=een%20twee%20drie%20vier,zes%20zeven%20acht%20negen",
);

// Edges the cases above leave open.
const at = (y) =>
  pageFacts(`<p>Verhuisd in ${y}.</p>`, "https://x.example/", 2026).years[0];
assert.strictEqual(at(2016).round, "2026: 10 jaar", "ten years counts");
assert.strictEqual(at(2017).round, "2027: 10 jaar");
assert.strictEqual(at(2026).age, 0, "this year is a past year");
const today = pageFacts("<p>Sinds 1950 bezig.</p>", "https://x.example/")
  .years[0];
assert.strictEqual(today.age, new Date().getFullYear() - 1950, "counted now");
assert.match(
  pageFacts(
    "<p>De heer Jansen richtte het bedrijf op in 1990 en bouwde het uit.</p>",
    "https://x.example/",
    2026,
  ).years[0].context,
  /^De heer Jansen richtte het bedrijf op in 1990 en bouwde/,
  "the words before the year too",
);
assert.deepStrictEqual(
  pageFacts(
    "<li>1996 - 2006 Klusbedrijf</li>",
    "https://x.example/",
    2026,
  ).years.map((y) => [y.copyright, y.round]),
  [
    [false, "2026: 30 jaar"],
    [false, "2026: 20 jaar"],
  ],
  "a range without a mark is no copyright",
);
assert.strictEqual(
  pageFacts("<p>KvK 12015678 en 67812015</p>", "https://x.example/", 2026).years
    .length,
  0,
  "digits inside a number are no year",
);
assert.strictEqual(rolesOf("<p>Directeur Jan Jansen</p>").length, 1);
const between =
  "<!-- a --><p>tussen twee opmerkingen</p><!-- b --><script>1</script><p>tussen twee scripts</p><script>2</script>";
assert.strictEqual(findQuote(between, "tussen twee opmerkingen"), true);
assert.strictEqual(findQuote(between, "tussen twee scripts"), true);
const more = pageFacts(
  `<a href="/a">Lees meer</a><a href="/b">Lees meer</a><a href="/a">Project A</a>
   <a name="x">Anker</a><a href='/c'>Enkel</a><a href=/d>Kaal</a>
   <a href="/e">Met <abbr title="x">afk</abbr> erin</a>
   <!-- <form action="/x"></form><iframe src="/y"></iframe> -->
   <form role="search"><input name="q"></form>`,
  "https://x.example/",
  2026,
);
assert.deepStrictEqual(
  more.links.map((l) => `${l.label} ${new URL(l.url).pathname}`),
  [
    "Lees meer /a",
    "Lees meer /b",
    "Project A /a",
    "Enkel /c",
    "Kaal /d",
    "Met afk erin /e",
  ],
  "one label on two pages and two labels on one page are all kept",
);
assert.strictEqual(more.forms, 0, "not in a comment, not a search form");
assert.strictEqual(more.iframes, 0);
assert.deepStrictEqual(
  startsOf("<p>Het bedrijf is opgericht\nin 1976.</p>"),
  [[1976, true]],
  "a line break in the source is a space",
);
assert.deepStrictEqual(
  startsOf(
    "<h3>1976</h3><p>Nieuwe hal.</p><h3>1990</h3><p>Wij zijn gestart met glas.</p>",
  ),
  [
    [1976, false],
    [1990, true],
  ],
  "the label right above, not the first one",
);
assert.deepStrictEqual(
  startsOf("<h3>1996 - 2006</h3><p>Gestart als klusbedrijf.</p>"),
  [
    [1996, true],
    [2006, false],
  ],
);
assert.deepStrictEqual(startsOf("<p>Opgericht in ca. 1976.</p>"), [
  [1976, true],
]);
const hinted = pageFacts(
  "<p>Sinds 2016 bezig.</p>".repeat(1500),
  "https://x.example/",
  2026,
);
assert.ok(
  hinted.years.every((y) => y.startWord),
  "under the guard every year keeps its hint",
);

// Openers that never close: read in one pass, and hiding what follows them.
for (const opener of ["<", "<p ", "<!-- ", "<a href=", "a < b ", "<title "]) {
  const began = Date.now();
  const page = opener.repeat(Math.ceil(400000 / opener.length));
  pageFacts(page, "https://x.example/", 2026);
  findQuote(page, "een offerte");
  assert.ok(Date.now() - began < 3000, `no slow path on ${opener}`);
}
assert.strictEqual(
  findQuote(
    "<p>zichtbaar deel</p><!-- open <p>nooit gesloten</p>",
    "nooit gesloten",
  ),
  false,
);
assert.strictEqual(
  findQuote(
    "<p>voor</p><SCRIPT>var a;</SCRIPT><p>na het script</p>",
    "na het script",
  ),
  true,
);
assert.strictEqual(
  findQuote("<p>voor</p><script>var a = 'na';", "var a"),
  false,
);
assert.strictEqual(
  findQuote(
    '<script>var a = "<!--";</script><p>na de string</p>',
    "na de string",
  ),
  true,
  "an opener inside a script is the script's",
);
// Capitals are no postcode, and a name after the mark is no copyright year.
assert.deepStrictEqual(
  startsOf(
    "<p>AL SINDS 1976 UW BAKKER IN 2011 AB HAARLEM</p><p>Sinds 1986 BV</p>",
  ),
  [
    [1976, true],
    [2011, false],
    [1986, true],
  ],
);
assert.deepStrictEqual(
  pageFacts(
    "<p>&copy; Bakkerij Jansen, sinds 1976</p>",
    "https://x.example/",
    2026,
  ).years.map((y) => [y.copyright, y.round]),
  [[false, "2026: 50 jaar"]],
);

// The scanners' own rules, each on its own.
assert.deepStrictEqual(
  startsOf(
    "<li>1986 Jan koopt een bus. Wij zijn ooit gestart, zoals blijkt uit de vele mooie en grote projecten die wij in de regio en ver daarbuiten deden, zoals in 2016 het stadhuis.</li>",
  ),
  [
    [1986, false],
    [2016, false],
  ],
  "a sentence with a year of its own does not fall back on the line's",
);
assert.deepStrictEqual(
  startsOf("<p>Opgericht in <strong>1976</strong> door Jan.</p>"),
  [[1976, true]],
  "an inline tag is a space, not a line",
);
assert.deepStrictEqual(startsOf("<span>Sinds</span><span>1986</span>"), [
  [1986, true],
]);
assert.deepStrictEqual(
  startsOf("<p>Verbouwd in 2019</p>Opgericht door Jan."),
  [[2019, false]],
  "a closing tag ends the line too",
);
assert.strictEqual(
  findQuote("<SCRIPT>var geheim</SCRIPT>", "var geheim"),
  false,
);
assert.deepStrictEqual(
  pageFacts(
    "<p>&copy; 2026 Bakker</p><p>Project 1990 gebouwd</p>",
    "https://x.example/",
    2026,
  ).years.map((y) => y.copyright),
  [true, false],
  "the mark stops at its own year",
);
assert.deepStrictEqual(
  pageFacts(
    "<p>Opgericht door Jan Bakker &copy; 2026</p>",
    "https://x.example/",
    2026,
  ).years.map((y) => y.copyright),
  [true],
  "a start word before the mark changes nothing",
);
assert.deepStrictEqual(startsOf("<p>OPGERICHT IN 1986 DOOR JAN</p>"), [
  [1986, true],
]);
assert.deepStrictEqual(startsOf("<p>Nummer 20156789</p>"), []);
assert.strictEqual(
  pageFacts("<p>Geen titel</p>", "https://x.example/", 2026).title,
  null,
);
assert.strictEqual(
  pageFacts("<TITLE>Groot</TITLE>", "https://x.example/", 2026).title,
  "Groot",
);

// The command itself: exit codes, and a page longer than is read.
const { execFile } = require("child_process");
const http = require("http");
const os = require("os");
const path = require("path");
const script = path.join(__dirname, "page-facts.js");
const run = (args) =>
  new Promise((resolve) =>
    execFile(process.execPath, [script, ...args], (err, stdout) =>
      resolve({ code: err ? err.code : 0, stdout }),
    ),
  );

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "page-facts-"));
  const file = path.join(dir, "page.html");
  fs.writeFileSync(file, "<p>Vraag een offerte aan.</p>");
  const filled = (n) =>
    `<p>bovenaan staat dit</p>${"<p>vulling</p>".repeat(n)}<p>helemaal onderaan</p>`;
  const routes = {
    "/": [200, "text/html", filled(175000)], // about 2.5 MB
    "/mid": [200, "text/html", filled(110000)], // about 1.5 MB
    "/small": [200, "text/html; charset=utf-8", "<p>Café open</p>"],
    "/pdf": [200, "application/pdf", "%PDF"],
    "/plain": [200, "text/html", "<p>Café open</p>"],
    "/old": [
      200,
      "text/html; charset=iso-8859-1",
      Buffer.from("<p>Caf\u00e9 open</p>", "latin1"),
    ],
    "/meta": [
      200,
      "text/html",
      Buffer.from(
        '<meta charset="windows-1252"><p>Caf\u00e9 open</p>',
        "latin1",
      ),
    ],
    "/gone": [404, "text/html", "<p>weg</p>"],
  };
  const server = http.createServer((req, res) => {
    if (req.url === "/moved") {
      res.writeHead(302, { location: "/small" });
      return res.end();
    }
    const [status, type, body] = routes[req.url] || routes["/gone"];
    res.writeHead(status, { "content-type": type });
    res.end(body);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const site = `http://127.0.0.1:${server.address().port}/`;
  try {
    const hit = await run(["--check", file, "een offerte"]);
    assert.strictEqual(hit.code, 0);
    assert.match(hit.stdout, /^found {3}file:.*#:~:text=een%20offerte/);
    const miss = await run(["--check", file, "een offerte", file, "gratis"]);
    assert.strictEqual(miss.code, 1, "one quote missing fails the check");
    assert.match(miss.stdout, /MISSING .* "gratis"/);
    assert.doesNotMatch(miss.stdout, /cut/, "a whole page is not called cut");
    const dead = await run(["--check", "http://127.0.0.1:1/", "een offerte"]);
    assert.strictEqual(dead.code, 1, "a page that cannot be read fails too");
    assert.match(dead.stdout, /^ERROR /);
    assert.strictEqual((await run(["--check", file])).code, 2, "odd pairs");
    assert.strictEqual((await run([])).code, 2);
    const folder = JSON.parse((await run([dir])).stdout)[0];
    assert.ok(folder.error, "a folder is an error, not a crash");
    const facts = await run([file, "http://127.0.0.1:1/"]);
    assert.strictEqual(facts.code, 0, "a failed page is a fact, not a failure");
    const [okPage, deadPage] = JSON.parse(facts.stdout);
    assert.strictEqual(okPage.cut, false);
    assert.ok(deadPage.error);
    const cut = JSON.parse((await run([site])).stdout)[0];
    assert.strictEqual(cut.cut, true, "more than 2 MB is reported as cut");
    const top = await run(["--check", site, "bovenaan staat dit"]);
    assert.strictEqual(top.code, 0);
    const tail = await run(["--check", site, "helemaal onderaan"]);
    assert.strictEqual(tail.code, 1, "what lies past the cut is not read");
    assert.match(tail.stdout, /page cut at 2 MB/);
    const mid = JSON.parse((await run([`${site}mid`])).stdout)[0];
    assert.strictEqual(mid.cut, false, "1.5 MB is read whole");
    assert.strictEqual(
      (await run(["--check", `${site}mid`, "helemaal onderaan"])).code,
      0,
    );
    const [moved, pdf, gone] = JSON.parse(
      (await run([`${site}moved`, `${site}pdf`, `${site}gone`])).stdout,
    );
    assert.strictEqual(moved.url, `${site}small`, "a redirect is followed");
    assert.strictEqual(moved.textChars, "Café open".length, "read as utf-8");
    assert.match(pdf.error, /^not html/);
    assert.strictEqual(gone.error, "http 404");
    for (const old of ["old", "meta", "plain"])
      assert.strictEqual(
        (await run(["--check", `${site}${old}`, "Café open"])).code,
        0,
        `the charset the page names (${old})`,
      );
    const bare = await run([site.replace("http://", "") + "small"]);
    assert.ok(JSON.parse(bare.stdout)[0].error, "no scheme means https");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("page-facts: ok");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
