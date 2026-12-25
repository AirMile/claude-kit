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
import { setEffortLock } from "./model-switch";

// The band's own menus (kit-band.tsx draws and opens them). Profile: each line a name on the left
// and its buttons after it, a row of profiles, the active one marked, and under
// it the choice the profile leaves: with one on a row of models (Auto, or one locked while the
// effort stays automatic), with it off a row of efforts (a fixed effort only holds there). Limit
// and Warm: a legend of what each mode does.

export type Menu = "usage" | "profile" | "limit" | "warm";

// The profile as a circle that fills with the work it allows; empty for off.
export const PROFILE_MARK: Record<Mode, string> = {
  lean: "◔",
  balanced: "◑",
  quality: "●",
  off: "○",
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
const LABEL_WIDTH = 10;

export type MenuState = {
  ui: ReturnType<EngineInterface["ui"]["resolve"]>;
  done: () => void;
};

async function pickEffort($: EngineInterface, level?: Effort) {
  await setEffortLock($, level);
  $.ui.invalidate("ui.render");
}

// Rows are two cells high: a desktop's native button is taller than a text line, so one-cell
// rows let the buttons of neighbouring rows touch.
function menuRow(ui: MenuState["ui"], name: string, buttons: unknown[]) {
  const { Box, Text } = ui;
  return (
    <Box key={`kit-row-${name}`} gap={1} minHeight={2} alignItems="center">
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
      {menuRow(s.ui, "Profile", profiles)}
      {off
        ? menuRow(s.ui, "Effort", efforts)
        : menuRow(s.ui, "Model", models)}
    </Box>
  );
}

// What a button's modes do, a line per mode, the active one bright. The button itself steps
// through them (band-modes.ts), so nothing here is pressed.
export function legend<M extends string>(
  ui: MenuState["ui"],
  name: string,
  active: M,
  labels: Record<M, string>,
  notes: Record<M, string>,
) {
  const { Box, Text } = ui;
  return (
    <Box flexDirection="column">
      <Text dimColor>{name} · press the button for the next mode</Text>
      {(Object.keys(labels) as M[]).map((mode) => (
        <Box key={`kit-mode-row-${mode}`} gap={1}>
          <Box width={LABEL_WIDTH} flexShrink={0}>
            <Text bold={mode === active} dimColor={mode !== active}>
              {labels[mode]}
            </Text>
          </Box>
          <Text dimColor={mode !== active}>{notes[mode]}</Text>
        </Box>
      ))}
    </Box>
  );
}
