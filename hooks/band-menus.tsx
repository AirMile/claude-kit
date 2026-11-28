import type { EngineInterface } from "claude-code";

import { setMode } from "./auto-model";
import {
  type Effort,
  effortLabel,
  EFFORTS,
  type Mode,
  PROFILES,
  profileName,
} from "./model-policy";
import { reset, setEffortLock } from "./model-switch";

// The band's own menus (kit-band.tsx draws and opens them), each line a name on the left and
// its buttons after it. Profile: a row of profiles, the active one marked; with the profile
// off also a row of efforts, since a fixed effort only holds there. Context: Compact and Clear.

export type Menu = "usage" | "profile" | "ctx";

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

// `mode` is the profile, `effort` what main requests run at (undefined: the session's own).
export function profileMenu(
  $: EngineInterface,
  s: MenuState & { mode: Mode; effort: Effort | undefined },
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
  return (
    <Box flexDirection="column">
      {menuRow(s.ui, "Profile", profiles, off)}
      {off ? menuRow(s.ui, "Effort", efforts, off) : null}
    </Box>
  );
}

export function contextMenu($: EngineInterface, s: MenuState) {
  const { Button } = s.ui;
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
  return menuRow(s.ui, "Context", [
    action("compact", "⇲ Compact"),
    action("clear", "⌫ Clear"),
  ]);
}
