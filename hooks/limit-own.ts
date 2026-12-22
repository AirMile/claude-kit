import type { PromptOrigin, PromptSubmitInput, TurnStartInput } from "claude-code";

// With Limit on Auto only work that runs on near the plan limit is paused: what the person
// starts there goes through. This file knows which work that is (no `$`; limit-guard.ts feeds
// and asks it). A run is a main-chat turn or a typed command; `own` once it is known that the
// limit was near when the person started it. That is known at the start when this chat's last
// reading says so, else at the first reading after it: other chats use the plan too, so the last
// one can be hours old. A subagent shares the run it was spawned in, also after that turn ended.
// `own` is the reset it lasts until, 0 for not: near the next limit it is work that runs on.
// `near`, all through this file, is such a reset too: 0 while the limit is not near.

type Run = { turnId?: string; read: boolean; own: number };
// A prompt whose turn has not started: `line` is what that turn's text holds as whole lines (for
// a command the host's own tag), `next` that it is sure to start one.
type Waiting = { line: string; next: boolean };

let turn: Run | null = null; // the main-chat turn that runs
let typed: Waiting[] = []; // the person's
let others: string[] = []; // the lines of any other prompt's
const commands = new Set<Run>(); // typed commands that run
const agents = new Map<string, Run | null>(); // each subagent's run
const workflows = new Map<string, Run | null>(); // a workflow's, by its run id

// The person's hand, also through a button, a phone or an app that drives the session. A screen
// is asked for apart (limit-guard.ts `hasScreen`), so `sdk` here is never a bare `claude -p`.
export function isPerson(origin: PromptOrigin | undefined): boolean {
  if (origin?.kind === "plugin") return origin.asUser === true;
  return ["composer", "bridge", "sdk", "auto-continuation", "slack-ping"].includes(
    origin?.kind ?? "",
  );
}

// The tag: measured live (2.1.337), as is that a compaction makes no turn.step to pause.
const lineOf = (e: PromptSubmitInput) =>
  e.command ? `<command-name>/${e.command.name}</command-name>` : e.text.trim();
const holds = (text: string, line: string) =>
  line !== "" && `\n${text.trim()}\n`.includes(`\n${line}\n`);

// Before a prompt enters; its turn starts before that call is back. What the person typed over a running turn may be read inside it, unless it is a command
// or was asked to wait its turn: that turn is theirs from here on, or once the next reading says
// the limit is near. The subagents it already had keep the old run.
export function promptTyped(e: PromptSubmitInput, near: number) {
  if (!isPerson(e.origin)) others = [...others, lineOf(e)].slice(-10);
  if (e.isMeta || !isPerson(e.origin)) return;
  const over = e.turnId !== undefined && !e.command;
  typed = [...typed, { line: lineOf(e), next: !over }].slice(-10);
  if (!over || e.wait || !turn || turn.turnId !== e.turnId) return;
  if (turn.read && !turn.own) turn = { turnId: turn.turnId, read: near > 0, own: near };
}

// It was dropped after all.
export function promptGone(e: PromptSubmitInput) {
  const line = lineOf(e);
  if (!isPerson(e.origin)) others = others.filter((o) => o !== line);
  else typed = typed.filter((t) => t.line !== line);
}

// A main-chat turn starts: the person's when it holds what they typed (queued prompts can start
// one together), or when their prompt is due one and this is no other prompt's. That last also
// takes a text another plugin rewrote. One that is another prompt from start to end is not
// theirs for a line in it that they typed once.
export function turnStarts(e: TurnStartInput, near: number) {
  const other = others.find((line) => holds(e.text, line));
  const whole = other === e.text.trim();
  const mine =
    typed.find((t) => (whole ? t.line === other : holds(e.text, t.line))) ??
    (other === undefined ? typed.find((t) => t.next) : undefined);
  typed = typed.filter((t) => t !== mine && (whole || !holds(e.text, t.line)));
  others = others.filter((line) => !holds(e.text, line));
  turn = { turnId: e.turnId, read: !mine, own: mine ? near : 0 };
}

export function turnEnds(turnId: string) {
  if (turn?.turnId === turnId) turn = null;
}

// Around a typed command: a forked one raises no prompt and no spawn. Returns its end.
export function commandStarts(near: number): () => void {
  const run: Run = { read: false, own: near };
  commands.add(run);
  return () => void commands.delete(run);
}

// A subagent nobody spawned belongs to a forked command, or to a skill the turn forked, also
// after that ended.
function runOf(agentId: string): Run | null {
  if (agents.has(agentId)) return agents.get(agentId) ?? null;
  const running = [...commands];
  const run = running.find((r) => r.own) ?? turn ?? running[0] ?? null;
  if (run) agents.set(agentId, run);
  return run;
}

// A workflow's script starts agents long after the turn that started it: they all go with the
// first one.
export function agentStarts(
  agentId: string | undefined, parentId?: string, workflowId?: string,
) {
  if (!agentId) return;
  let run = parentId ? runOf(parentId) : turn;
  if (workflowId) {
    run = workflows.has(workflowId) ? (workflows.get(workflowId) ?? null) : run;
    workflows.set(workflowId, run);
  }
  agents.set(agentId, run);
}

// A new reading of the 5-hour window.
export function noteReading(near: number, now: number) {
  for (const run of [turn, ...commands, ...agents.values(), ...workflows.values()]) {
    if (!run) continue;
    if (run.own <= now) run.own = 0;
    if (!run.read) run.own ||= near;
    run.read = true;
  }
}

// With nothing running, a request of an agent nobody spawned is the engine's own (its memory).
export function isOwn(e: { agentId?: string }): boolean {
  if (!e.agentId) return !!turn?.own;
  const run = runOf(e.agentId);
  return run ? run.own > 0 : !agents.has(e.agentId);
}

// This chat was left (/clear, /resume).
export function forgetOwn() {
  turn = null;
  typed = [];
  others = [];
  commands.clear();
  agents.clear();
  workflows.clear();
}
