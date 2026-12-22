import { checked, testPassed } from "./flow-evidence";
import type { Task } from "./flow-policy";

// The kit:verifier's report, pure: what it says, and how it lands on the task's record.

// The verifier's answer: PASS when its suite passed and no criterion failed or stayed unclear.
const flagged = (answer: string): boolean =>
  /^-\s*\[(?:fail|unclear)\]/im.test(answer);
export const verifierPassed = (answer: string): boolean =>
  /^suite:\s*pass\b/im.test(answer) && !flagged(answer);

// The task saw its checks, a real test pass among them, on this code.
export const suiteGreen = (t: Task, print: string | undefined): boolean =>
  checked(t, print) && testPassed(t, print);

// A scoped re-check (`suite: not run (…)`, agents/verifier.md) leans on a suite that was green
// when it started, so never on a test the verifier ran itself. Without one it proves nothing
// (undefined: the record stays as it was), but it is no reported failure either.
// FAILED: a count of failures, quoted or not. BROKEN: a failure in words, once CLEAN is taken
// out: a quoted file or command on one ("tests/http error.test.js"), a bare file, `0 failed`.
const FAILED = /\b[1-9]\d* (?:fail\w*|errors?)\b/i;
const CLEAN =
  /(?<!\w)(["'`])(?:(?!\1).)*\.\w(?:(?!\1).)*\1|\b(?:0|no) (?:fail\w*|errors?)\b|\S*\.\w\S*/gi;
const BROKEN =
  /\b(?:fail\w*|errors?|crash\w*|timed out|non-?zero)\b|\bexit\D*[1-9]/i;
export function verifierOutcome(
  answer: string,
  green: boolean,
): "pass" | "fail" | undefined {
  const scoped = /^suite:\s*not (?:re-?)?run\b(.*)$/im.exec(answer)?.[1];
  if (scoped === undefined) return verifierPassed(answer) ? "pass" : "fail";
  if (
    flagged(answer) ||
    !/^-\s*\[pass\]/im.test(answer) ||
    FAILED.test(scoped) ||
    BROKEN.test(scoped.replace(CLEAN, ""))
  )
    return "fail";
  return green ? "pass" : undefined;
}

export function onVerifier(
  task: Task,
  passed: boolean,
  now: number,
  print: string | undefined,
): Task {
  // An answer that started before the one on record is stale: an old PASS must not clear a newer FAIL.
  if (now < (task.verifierStartedAt ?? 0)) return task;
  return passed
    ? {
        ...task,
        verifier: "pass",
        verifierStartedAt: now,
        lastVerifierAt: now,
        verifiedPrint: print,
      }
    : {
        ...task,
        verifier: "fail",
        verifierStartedAt: now,
        lastVerifierAt: 0,
        verifiedPrint: undefined,
      };
}
