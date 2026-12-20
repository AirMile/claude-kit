import { expect, test } from "claude-code/testing";

import { ringSvg } from "./band-rings";

// The arcs drawn: radius, colour and drawn length of every circle with a dash.
const arcs = (svg: string) =>
  [
    ...svg.matchAll(
      /r="([\d.]+)"[^>]*?stroke="(#[0-9A-F]{6})"[^>]*?stroke-dasharray="([\d.]+) ([\d.]+)"/g,
    ),
  ].map((m) => ({
    r: Number(m[1]),
    colour: m[2],
    share: Number(m[3]) / Number(m[4]),
  }));

test("one ring holds two arcs: Claude outside, ChatGPT inside", () => {
  const drawn = arcs(ringSvg({ claude: 50, gpt: 25 }));
  expect(drawn.map((a) => a.colour)).toEqual(["#D97757", "#10A37F"]);
  expect(drawn[0]!.r > drawn[1]!.r).toBe(true);
  expect(drawn.map((a) => Math.round(a.share * 100))).toEqual([50, 25]);
});

test("an unread plan keeps its track and draws no arc, so the others stay in place", () => {
  const svg = ringSvg({ gpt: 20 });
  expect(svg.match(/stroke-opacity/g)).toHaveLength(2);
  expect(arcs(svg).map((a) => a.colour)).toEqual(["#10A37F"]);
  expect(arcs(svg)[0]!.r).toBe(arcs(ringSvg({ claude: 10, gpt: 20 }))[1]!.r);
});

test("an arc keeps its plan's colour when nearly full, is clamped to a full circle, and a little use stays visible", () => {
  const drawn = arcs(ringSvg({ claude: 140, gpt: 0.4 }));
  expect(drawn.map((a) => a.colour)).toEqual(["#D97757", "#10A37F"]);
  expect(Math.round(drawn[0]!.share * 100)).toBe(100);
  expect(drawn[1]!.share > 0.02).toBe(true);
  expect(arcs(ringSvg({ claude: 0, gpt: Number.NaN }))).toEqual([]);
});

// A surface draws the SVG as an image: XML without space between two attributes shows broken.
test("the SVG is well-formed: a space separates every attribute", () => {
  const svg = ringSvg({ claude: 50, gpt: 25 });
  const tags = svg.match(/<[^>]+>/g)!;
  const wellFormed = /^<\/?[a-z]+(\s+[a-zA-Z-]+="[^"<]*")*\s*\/?>$/;
  expect(tags.filter((t) => !wellFormed.test(t))).toEqual([]);
});
