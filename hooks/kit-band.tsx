import type { CommandSpec, EngineInterface, On } from "claude-code";

import { getMode, runState } from "./auto-model";
import {
  LIMIT_LABEL,
  limitMenu,
  type Menu,
  PROFILE_MARK,
  profileMenu,
  WARM_LABEL,
  warmMenu,
} from "./band-menus";
import {
  gptMeters,
  meterFigures,
  meterLine,
  meterRows,
  NO_FIGURES,
  shownRows,
  type Usage,
  usageTable,
} from "./band-meters";
import { gptCached, gptOn, gptStatus, setGptOn } from "./codex-run";
import { fableCached } from "./fable-usage";
import { warmInfo } from "./keep-warm";
import { limitInfo, resumeNow, setLimit } from "./limit-guard";
import { getHold, setWarm } from "./limit-hold";
import { limitCommandRun, warmCommandRun } from "./limit-command";
import { planCompact } from "./auto-compact";
import type { Warm } from "./limit-policy";
import {
  type Effort,
  displayName,
  effortLabel,
  modelsFor,
} from "./model-policy";
import { modelLock } from "./model-switch";
import { getPlan } from "./plan";

// The band above the prompt, one line that never wraps, an open menu (a bordered
// block) above it: shown while the pointer rests on its button, kept open by a press. Left:
// plan usage (band-meters.tsx: per window both plans' shares, on a terminal in its own form;
// elsewhere a table names them and holds the GPT switch and the weekly Fable limit; register.tsx
// measures after each turn).
// Right, in this order: the effort main requests run at, the model and the profile's mark
// (◔ ◑ ● for Lean, Balanced, Quality from auto-model.ts, ○ dim for off), together opening the
// profile menu with the profiles and the models to lock (the efforts with the profile off); the
// chat's Limit, opening its menu (limit-guard.ts: what waits near the plan limit); and Warm with
// the pings so far, opening its menu: when the cache is kept warm (keep-warm.ts,
// auto-compact.ts), and the context's size with Compact now and Clear, run just after the press. The
// plan-limit pause with Resume now (limit-guard.ts) follows on its own line. It yields to a
// survey. /band draws it again; /warm and /limit set the switches in text.

export const bandCommand: CommandSpec = {
  name: "band",
  description: "Show kit's band above the prompt (usage, model, switches)",
  immediate: true,
};

let menu: Menu | null = null; // the unfolded menu row
let usage: Usage[] = []; // context and plan limits, from register.tsx

// Context and plan limits, as register.tsx measures them after each turn.
export function bandUsage(figures: Usage[]): void {
  usage = figures;
}

function unfold($: EngineInterface, next: Menu | null) {
  menu = menu === next ? null : next;
  $.ui.invalidate("ui.render");
}

// Flips the GPT switch and, turned on, reads its meters (drawn as they arrive).
async function switchGpt($: EngineInterface, next: boolean) {
  const redraw = () => $.ui.invalidate("ui.render");
  await setGptOn($, next);
  redraw();
  if (!next) return;
  await gptStatus($);
  redraw();
}

// A pick in the Warm menu: on Compact the turn that just ended is planned too (auto-compact.ts).
async function pickWarm($: EngineInterface, next: Warm) {
  await setWarm($, next);
  if (next === "compact") await planCompact($);
}

export function kitBand(on: On) {
  on("ui.render", { component: "AbovePrompt" }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e);
    const ui = $.ui.resolve(e);
    const { Box, Button, Text } = ui;
    const now = await getMode($);
    const run = await runState($);
    const pause = await limitInfo($);
    const hold = await getHold($);
    const gpt = await gptOn($);
    const plan = await getPlan($);
    const models = modelsFor(plan);
    const lock = await modelLock($);
    const fable = plan === "max" ? fableCached() : undefined;
    const ctx = usage.find((u) => u.label === "ctx");
    // ChatGPT's figures come from their last read, so a switch shows them at once.
    const time = await $.clock.now();
    const codex = gptCached();
    const read = meterRows([
      ...usage,
      ...gptMeters(codex?.error ? undefined : codex?.limits, time),
    ]);
    const rows = read.length || e.surface === "terminal" ? read : NO_FIGURES;
    // The line leaves GPT out while it is off; its table keeps the figures.
    const drawn = shownRows(rows, gpt);
    const shown = drawn.length ? drawn : NO_FIGURES;
    const flip = () => {
      void switchGpt($, !gpt);
    };
    const done = () => unfold($, null);
    // The effort as a cell that fills: its block on a dim ground, so low reads as a level.
    const cell = (effort: string) => (
      <Text backgroundColor="#334155" dimColor={false}>
        {effortLabel(effort)}
      </Text>
    );
    const close = (
      <Button key="kit-menu-close" label="×" dimColor onPress={done} />
    );

    // Each menu is drawn: the pressed one open, the others hidden until the pointer rests on
    // their button (or on the menu itself), which shares its hover scope. A press still opens
    // it for the keyboard.
    const MENUS: Menu[] = ["usage", "profile", "limit", "warm"];
    const bodyOf = (m: Menu) => {
      // "usage" names the line's figures; a terminal's line has no menu.
      if (m === "usage")
        return (
          e.surface !== "terminal" && usageTable(ui, rows, gpt, flip, fable)
        );
      const state = { ui: $.ui.resolve(e), done };
      if (m === "limit")
        return limitMenu({
          ...state,
          limit: hold.limit,
          pick: (limit) => setLimit($, limit),
        });
      if (m === "warm")
        return warmMenu($, {
          ...state,
          warm: hold.warm,
          context: ctx?.value,
          pick: (warm) => pickWarm($, warm),
        });
      const effort = run.effort as Effort | undefined;
      return profileMenu($, { ...state, mode: now, effort, lock, models });
    };
    const menus = MENUS.map((m) => {
      const body = bodyOf(m);
      if (!body) return null;
      const open = menu === m;
      // The blank line below the block belongs to the hovered Box (padding, not margin), so the
      // pointer crossing it from the button keeps the menu shown. Each block sits above its
      // button: the usage menu at the left, the others at the right.
      return (
        <Box
          key={`kit-menu-${m}`}
          flexDirection="column"
          alignItems={m === "usage" ? "flex-start" : "flex-end"}
          paddingBottom={1}
          display={open ? "flex" : "none"}
          hover={open ? undefined : { scope: `kit-${m}`, display: "flex" }}
        >
          <Box
            gap={1}
            alignItems="flex-start"
            borderStyle="round"
            borderColor="#334155"
            paddingX={1}
          >
            {body}
            {open ? close : null}
          </Box>
        </Box>
      );
    });
    const meters = (
      <Box key="kit-meters" gap={2}>
        {e.surface === "terminal"
          ? meterLine(ui, drawn, fable)
          : meterFigures(ui, shown)}
      </Box>
    );
    // A trigger (a button, for the profile with the model beside it) in a Box that joins its
    // menu's hover scope.
    const trigger = (m: Menu, button: unknown) => (
      <Box
        key={`kit-trigger-${m}`}
        hover={{ scope: `kit-${m}`, backgroundColor: "#1e293b" }}
      >
        {button as never}
      </Box>
    );

    return (
      <Box flexDirection="column">
        {menus}
        <Box justifyContent="space-between" gap={2}>
          <Box key="kit-usage" gap={2} flexShrink={1}>
            {e.surface === "terminal" ? meters : trigger("usage", meters)}
          </Box>
          <Box key="kit-actions" gap={1} flexShrink={0}>
            {trigger(
              "profile",
              <Box gap={1} alignItems="center">
                <Text key="kit-run" dimColor>
                  {run.effort ? cell(run.effort) : null}
                  {run.effort ? " " : ""}
                  {displayName(run.model)}
                </Text>
                <Button
                  key="kit-profile"
                  label={PROFILE_MARK[now]}
                  dimColor={!run.auto}
                  onPress={() => unfold($, "profile")}
                />
              </Box>,
            )}
            {trigger(
              "limit",
              <Button
                key="kit-limit"
                label={LIMIT_LABEL[hold.limit]}
                dimColor={hold.limit === "off"}
                onPress={() => unfold($, "limit")}
              />,
            )}
            {trigger(
              "warm",
              <Button
                key="kit-warm"
                label={`${WARM_LABEL[hold.warm]}${warmInfo()}`}
                dimColor={hold.warm === "off"}
                onPress={() => unfold($, "warm")}
              />,
            )}
          </Box>
        </Box>
        {pause ? (
          <Box gap={1} flexWrap="wrap">
            <Text color="#f59e0b">{pause}</Text>
            <Button
              key="kit-resume"
              label="Resume now"
              onPress={() => {
                void resumeNow($);
              }}
            />
          </Box>
        ) : null}
      </Box>
    );
  });

  on("command.run", { command: "warm" }, async ($, e) => ({
    text: await warmCommandRun($, e.args),
  }));

  on("command.run", { command: "limit" }, async ($, e) => ({
    text: await limitCommandRun($, e.args),
  }));

  // There is no call that unfolds a band the person folded; a redraw is what a plugin has.
  on("command.run", { command: "band" }, async ($) => {
    $.ui.invalidate("ui.render");
    return {
      text: "kit band drawn above the prompt. Folded ([+])? ctrl+x ctrl+a unfolds it.",
    };
  });
}
