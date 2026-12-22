import type { EngineInterface } from "claude-code";

import { lockModel, setMode } from "./auto-model";
import {
  type Effort,
  effortLabel,
  EFFORTS,
  family,
  familyName,
  type Mode,
  PROFILES,
  profileName,
} from "./model-policy";
import { type Limit, LIMITS, type Warm, WARMS } from "./limit-policy";
import { reset, setEffortLock } from "./model-switch";

// The band's own menus (kit-band.tsx draws and opens them), each line a name on the left and
// its buttons after it. Profile: a row of profiles, the active one marked, and under
// it the choice the profile leaves: with one on a row of models (Auto, or one locked while the
// effort stays automatic), with it off a row of efforts (a fixed effort only holds there). Limit:
// what waits near the plan limit, and what the active state does. Warm: when the prompt cache is
// kept warm, and under it the context's size with Compact now and Clear.

export type Menu = "usage" | "profile" | "limit" | "warm";

// The profile as a circle that fills with the work it allows; empty for off.
export const PROFILE_MARK: Record<Mode, string> = {
  lean: "◔",
  balanced: "◑",
  quality: "●",
  off: "○",
};

export const LIMIT_LABEL: Record<Limit, string> = {
  auto: "⏸ Auto",
  on: "⏸ On",
  off: "⏸ Off",
};
const LIMIT_NOTE: Record<Limit, string> = {
  auto: "running work waits, your prompts go through",
  on: "everything waits, your prompts are kept",
  off: "nothing waits",
};

export const WARM_LABEL: Record<Warm, string> = {
  auto: "♨ Auto",
  warm: "♨ Warm",
  compact: "♨ Compact",
  off: "♨ Off",
};

const MODES: readonly Mode[] = ["off", ...PROFILES];
// The session's own effort (nothing fixed), then low to max.
const LEVELS: readonly (Effort | undefined)[] = [undefined, ...EFFORTS];
const EFFORT_NAME: Record<Effort, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "XHigh",
  max: "Max",
};
const NAME_WIDTH = 8;

export type MenuState = {
  ui: ReturnType<EngineInterface["ui"]["resolve"]>;
  done: () => void;
};

// Compact and clear run just after the press: inside it they can be refused.
function soon($: EngineInterface, work: () => Promise<unknown>) {
  $.clock.after(50, async () => {
    await work();
    $.ui.invalidate("ui.render");
  });
}

async function pickEffort($: EngineInterface, level?: Effort) {
  await setEffortLock($, level);
  $.ui.invalidate("ui.render");
}

// A menu of one row stays as low as its text line. `stacked` rows are two cells high: a
// desktop's native button is taller than a text line, so one-cell rows let the buttons of
// neighbouring rows touch.
function menuRow(
  ui: MenuState["ui"],
  name: string,
  buttons: unknown[],
  stacked = false,
) {
  const { Box, Text } = ui;
  return (
    <Box
      key={`kit-row-${name}`}
      gap={1}
      minHeight={stacked ? 2 : 1}
      alignItems="center"
    >
      <Box width={NAME_WIDTH} flexShrink={0}>
        <Text dimColor>{name}</Text>
      </Box>
      <Box gap={1} rowGap={1} flexWrap="wrap">
        {buttons as never}
      </Box>
    </Box>
  );
}

// `mode` is the profile, `effort` what main requests run at (undefined: the session's own),
// `lock` the locked model family, `models` the plan's.
export function profileMenu(
  $: EngineInterface,
  s: MenuState & {
    mode: Mode;
    effort: Effort | undefined;
    lock: string | undefined;
    models: readonly string[];
  },
) {
  const { Box, Button } = s.ui;
  const off = s.mode === "off";
  const choice = (
    key: string,
    label: string,
    active: boolean,
    pick: () => Promise<void>,
    stays = false, // a pinned menu stays open: there is more to pick in it
  ) => (
    <Button
      key={key}
      label={label}
      variant={active ? "primary" : "secondary"}
      onPress={() => {
        if (!stays) s.done();
        return pick();
      }}
    />
  );
  const profiles = MODES.map((m) =>
    choice(
      `kit-mode-${m}`,
      `${PROFILE_MARK[m]} ${profileName(m)}`,
      m === s.mode,
      () => setMode($, m),
      m === "off",
    ),
  );
  const efforts = LEVELS.map((level) =>
    choice(
      `kit-effort-${level ?? "default"}`,
      level ? `${effortLabel(level)} ${EFFORT_NAME[level]}` : "Default",
      level === s.effort,
      () => pickEffort($, level),
    ),
  );
  const models = [undefined, ...s.models.map(family)].map((name) =>
    choice(
      `kit-model-${name ?? "auto"}`,
      name ? familyName(name) : "Auto",
      name === s.lock,
      () => lockModel($, name),
    ),
  );
  return (
    <Box flexDirection="column">
      {menuRow(s.ui, "Profile", profiles, true)}
      {off
        ? menuRow(s.ui, "Effort", efforts, true)
        : menuRow(s.ui, "Model", models, true)}
    </Box>
  );
}

export function limitMenu(
  s: MenuState & { limit: Limit; pick: (next: Limit) => Promise<void> },
) {
  const { Button, Text } = s.ui;
  const states = LIMITS.map((l) => (
    <Button
      key={`kit-limit-${l}`}
      label={LIMIT_LABEL[l]}
      variant={l === s.limit ? "primary" : "secondary"}
      onPress={() => {
        s.done();
        return s.pick(l);
      }}
    />
  ));
  const note = (
    <Text key="kit-note" dimColor>
      {LIMIT_NOTE[s.limit]}
    </Text>
  );
  return menuRow(s.ui, "Limit", [...states, note], true);
}

export function warmMenu(
  $: EngineInterface,
  s: MenuState & {
    warm: Warm;
    context: string | undefined; // the context's size, "120k"
    pick: (next: Warm) => Promise<void>;
  },
) {
  const { Box, Button, Text } = s.ui;
  const states = WARMS.map((w) => (
    <Button
      key={`kit-warm-${w}`}
      label={WARM_LABEL[w]}
      variant={w === s.warm ? "primary" : "secondary"}
      onPress={() => {
        s.done();
        return s.pick(w);
      }}
    />
  ));
  const action = (kind: "compact" | "clear", label: string) => (
    <Button
      key={`kit-${kind}`}
      label={label}
      onPress={() => {
        s.done();
        soon($, () => reset($, kind));
      }}
    />
  );
  return (
    <Box flexDirection="column">
      {menuRow(s.ui, "Cache", states, true)}
      {menuRow(
        s.ui,
        "Context",
        [
          action("compact", "⇲ Compact now"),
          action("clear", "⌫ Clear"),
          s.context ? (
            <Text key="kit-ctx" dimColor>
              {s.context}
            </Text>
          ) : null,
        ],
        true,
      )}
    </Box>
  );
}
