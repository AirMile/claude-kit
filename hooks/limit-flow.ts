import type { EngineInterface } from "claude-code";

import { codeMark } from "./flow-state";
import { limitPaused } from "./limit-guard";

// The plan-limit pause meets flow. A question typed during the pause is no moment to judge the
// work that waits. A turn that changed code itself is, and so is one that began before the pause
// and ends as it starts: flow's hold makes it go on, so the pause cuts it and the reset resumes it.

let found: string | undefined; // the code as a turn that started during the pause found it

// A main-chat turn starts (auto-compact.ts).
export async function pausedTurnStart($: EngineInterface) {
  found = limitPaused() ? await codeMark($) : undefined;
}

// The turn that ends was typed during the pause and changed no code (register.tsx).
export async function onlyAsked($: EngineInterface): Promise<boolean> {
  return limitPaused() && found !== undefined && found === (await codeMark($));
}
