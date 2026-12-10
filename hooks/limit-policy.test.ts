import { expect, test } from "claude-code/testing";

import {
  ALWAYS_FOR_MS,
  clockTime,
  type Hold,
  holdOf,
  nextWarm,
  overLimit,
  rise,
  shouldPing,
  stopAt,
  wantsPing,
  withHold,
} from "./limit-policy";

const NOW = Date.parse("2026-10-16T12:00:00Z");
const IN_2H = "2026-10-16T14:00:00Z";

test("the pause point drops as the account burns faster", async () => {
  expect(stopAt([])).toBe(95);
  expect(stopAt([0.5])).toBe(95);
  expect(stopAt([0.5, 2])).toBe(92); // three rises of 2 points may land meanwhile
  expect(stopAt([20])).toBe(90); // never earlier than 90
});

test("on Max the same percentage is a far bigger share, so the pause point sits later", async () => {
  expect(stopAt([], "pro")).toBe(95);
  expect(stopAt([], "max")).toBe(98);
  expect(stopAt([0.2], "max")).toBe(98);
  expect(stopAt([2], "max")).toBe(93); // the margin for fast climbs is the same on both
  expect(stopAt([20], "max")).toBe(90); // never earlier than 90
});

test("only a running 5-hour window at the limit pauses", async () => {
  const at = (kind: string, pct: number, resetsAt = IN_2H) => ({
    kind,
    percentUsed: pct,
    resetsAt,
  });
  expect(overLimit([at("five_hour", 94)], 95, NOW)).toBe(null);
  expect(overLimit([at("five_hour", 96)], 95, NOW)).toEqual({
    until: Date.parse(IN_2H),
    percent: 96,
  });
  // A reading whose reset has passed is stale.
  expect(overLimit([at("five_hour", 99, "2026-10-16T11:00:00Z")], 95, NOW)).toBe(null);
  expect(overLimit([at("spend_limit", 99)], 95, NOW)).toBe(null);
  // The weekly window never pauses, even over the limit.
  const week = "2026-10-19T09:00:00Z";
  expect(overLimit([at("seven_day", 99, week)], 95, NOW)).toBe(null);
  expect(overLimit([at("five_hour", 97), at("seven_day", 99, week)], 95, NOW)?.until).toBe(
    Date.parse(IN_2H),
  );
});

test("a rise counts only within one window period", async () => {
  const r = (pct: number, resetsAt = IN_2H) => ({ kind: "five_hour", percentUsed: pct, resetsAt });
  expect(rise(undefined, r(10))).toBe(null);
  expect(rise(r(10), r(12.5))).toBe(2.5);
  expect(rise(r(10), r(10))).toBe(null);
  expect(rise(r(90, "2026-10-16T09:00:00Z"), r(2))).toBe(null); // reset between
});

test("keep-alives only while the reset is near and not imminent", async () => {
  const h = 60 * 60_000;
  expect(shouldPing(NOW + 2 * h, NOW)).toBe(true);
  expect(shouldPing(NOW + 6 * h, NOW)).toBe(false); // a cold start is cheaper
  expect(shouldPing(NOW + 5 * 60_000, NOW)).toBe(false); // resumes before it lapses
});

test("resume time reads as a clock time, with the day when not today", async () => {
  const at = new Date(NOW);
  at.setHours(14, 5, 0, 0);
  expect(clockTime(at.getTime(), at.getTime() - 60_000)).toBe("14:05");
  expect(clockTime(at.getTime() + 24 * 60 * 60_000, at.getTime())).toMatch(/^\w{3} 14:05$/);
});

const OFF = { limit: false, warm: "off" as const };
const LIMIT = { limit: true, warm: "off" as const };
const WARM = { limit: false, warm: "warm" as const };

test("the Warm button cycles off, warm, compact; each chat keeps its own two switches", async () => {
  expect(nextWarm("off")).toBe("warm");
  expect(nextWarm("warm")).toBe("compact");
  expect(nextWarm("compact")).toBe("off");
  expect(holdOf(undefined, "s1")).toEqual(OFF); // a new chat starts with both off
  expect(holdOf({ s1: LIMIT, s2: "bogus" }, "s2")).toEqual(OFF);
  expect(holdOf({ s1: { limit: true, warm: "hot" } }, "s1")).toEqual(OFF);
  const both = { limit: true, warm: "compact" as const };
  expect(holdOf({ s1: both }, "s1")).toEqual(both); // Limit and Warm at once
  const kept = withHold({ s1: OFF }, "s2", WARM);
  expect(kept).toEqual({ s1: OFF, s2: WARM });
  const many = Object.fromEntries(
    Array.from({ length: 25 }, (_, i) => [`s${i}`, OFF]),
  );
  const trimmed = withHold(many, "new", WARM);
  expect(Object.keys(trimmed).length).toBe(20);
  expect(trimmed.new).toEqual(WARM);
});

test("a hold stored by the one button of before is read as the two switches", async () => {
  const old = { a: "off", b: "pause", c: "warm" };
  expect(holdOf(old, "a")).toEqual(OFF);
  expect(holdOf(old, "b")).toEqual(LIMIT);
  expect(holdOf(old, "c")).toEqual(WARM);
  expect(withHold(old, "d", OFF)).toEqual({ a: OFF, b: LIMIT, c: WARM, d: OFF });
});

test("Limit pings while work is open, Always for a day, Off never", async () => {
  const idle = {
    hold: LIMIT as Hold,
    openWork: false,
    pauseUntil: null,
    pauseRefused: false,
    lastTurn: NOW - 60 * 60_000,
    lastActive: NOW - 55 * 60_000, // the cache's last ten minutes
  };
  expect(wantsPing(idle, NOW)).toBe(false); // nothing open: let it cool
  expect(wantsPing({ ...idle, openWork: true }, NOW)).toBe(true);
  expect(wantsPing({ ...idle, hold: OFF, openWork: true }, NOW)).toBe(false);
  expect(wantsPing({ ...idle, hold: WARM }, NOW)).toBe(true);
  expect(wantsPing({ ...idle, hold: { limit: false, warm: "compact" } }, NOW)).toBe(true);
  const dayAgo = NOW - ALWAYS_FOR_MS - 1;
  expect(wantsPing({ ...idle, hold: WARM, lastTurn: dayAgo }, NOW)).toBe(false);
  // Both on: past Warm's day, Limit still pings while work is open.
  const both = { limit: true, warm: "warm" as const };
  expect(wantsPing({ ...idle, hold: both, lastTurn: dayAgo }, NOW)).toBe(false);
  expect(wantsPing({ ...idle, hold: both, lastTurn: dayAgo, openWork: true }, NOW)).toBe(true);
  // A pause decides by its reset alone.
  const paused = { ...idle, pauseUntil: Date.parse(IN_2H) };
  expect(wantsPing(paused, NOW)).toBe(true);
  expect(wantsPing({ ...paused, pauseRefused: true }, NOW)).toBe(false);
  // A planned compact goes before a ping, except in a pause, which holds the compact back.
  expect(wantsPing({ ...idle, hold: WARM, compactDue: true }, NOW)).toBe(false);
  expect(wantsPing({ ...idle, openWork: true, compactDue: true }, NOW)).toBe(false);
  expect(wantsPing({ ...paused, compactDue: true }, NOW)).toBe(true);
});

test("no ping while the cache is fresh, nor once a sleep let it go cold", async () => {
  const always = {
    hold: WARM,
    openWork: false,
    pauseUntil: null,
    pauseRefused: false,
    lastTurn: NOW - 60 * 60_000,
  };
  expect(wantsPing({ ...always, lastActive: NOW - 30 * 60_000 }, NOW)).toBe(false);
  expect(wantsPing({ ...always, lastActive: NOW - 50 * 60_000 }, NOW)).toBe(true);
  // The laptop slept past the hour: a ping would rebuild the cache, not renew it.
  expect(wantsPing({ ...always, lastActive: NOW - 3 * 60 * 60_000 }, NOW)).toBe(false);
});
