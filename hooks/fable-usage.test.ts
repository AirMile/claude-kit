import { expect, test } from "claude-code/testing";

import { FABLE_USAGE, usageAnswer } from "./band-fixture";
import { parseFableUsage } from "./fable-usage";

test("the CLI's /usage gives the weekly Fable share", () => {
  expect(parseFableUsage(FABLE_USAGE)).toBe(82);
  // a version in the name, and a half point
  expect(
    parseFableUsage(usageAnswer("Current week (Fable 5.2): 7.5% used")),
  ).toBe(7.5);
});

test("without a Fable line, or with anything but that answer, there is no figure", () => {
  expect(
    parseFableUsage(usageAnswer("Current week (all models): 52% used")),
  ).toBeUndefined();
  expect(parseFableUsage("Current week (Fable): 82% used")).toBeUndefined();
  expect(parseFableUsage("{}")).toBeUndefined();
  expect(parseFableUsage("")).toBeUndefined();
});
