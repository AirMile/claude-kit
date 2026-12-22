import type { EngineInterface } from "claude-code";

import type { Meters } from "./delegate-policy";

export const PLANS = ["claude", "gpt"] as const;
type PlanName = (typeof PLANS)[number];
export const PLAN_NAME: Record<PlanName, string> = {
  claude: "Claude",
  gpt: "GPT",
};
export const PLAN_COLOUR: Record<PlanName, string> = {
  claude: "#D97757",
  gpt: "#10A37F",
};

// The band's plan meters, per window (5h, week). A terminal draws text: Claude's share with
// ChatGPT's dim beside it and Claude's time until reset (`5h 30%·2% 3h29m`). Every other
// surface draws both shares, a dot in each plan's colour before it (`5h ●30% ●2% 3h29m`), and on
// hover a table that names them, with the GPT switch. With GPT off it leaves both lines; the
// table still shows its figures. Claude's weekly Fable limit (fable-usage.ts) stands on Claude's line in the table and, on a
// terminal, after the week.

// One usage figure: "ctx 266k", "session 70% · 1h18m"; pct colors it from 60% and 85%.
export type Usage = {
  label: string;
  value: string;
  note?: string;
  pct: number;
};

type Ui = ReturnType<EngineInterface["ui"]["resolve"]>;
export type MeterRow = {
  label: string;
  claude?: Usage;
  gpt?: Usage;
};

const WINDOWS = ["5h", "wk"] as const;
const KINDS = [
  ["five_hour", "5h"],
  ["seven_day", "wk"],
] as const;

export function untilReset(iso: string | undefined, now: number): string {
  const min = iso
    ? Math.max(0, Math.round((Date.parse(iso) - now) / 60000))
    : 0;
  const [d, h, m] = [
    Math.floor(min / 1440),
    Math.floor(min / 60) % 24,
    min % 60,
  ];
  return d ? `${d}d${h}h` : h ? `${h}h${m}m` : `${m}m`;
}

// ChatGPT's windows as band figures, labelled `gpt 5h`, `gpt wk`.
export function gptMeters(
  windows: Meters | undefined,
  now: number,
): Usage[] {
  return KINDS.flatMap(([kind, label]) => {
    const w = windows?.[kind];
    return w
      ? [
          {
            label: `gpt ${label}`,
            value: `${Math.round(w.pct)}%`,
            pct: w.pct,
            note: untilReset(w.resetsAt, now),
          },
        ]
      : [];
  });
}

// Both windows before any plan reported: a drawing surface still shows its windows, whose
// table holds the switch.
export const NO_FIGURES: readonly MeterRow[] = WINDOWS.map((label) => ({
  label,
}));

// The two windows, each with whichever plan reported it: the hover table's figures, GPT
// switched off included.
export function meterRows(usage: readonly Usage[]): MeterRow[] {
  return WINDOWS.map((label) => ({
    label,
    claude: usage.find((u) => u.label === label),
    gpt: usage.find((u) => u.label === `gpt ${label}`),
  })).filter((r) => r.claude || r.gpt);
}

// What the band line draws: the rows without GPT while it is off.
export function shownRows(
  rows: readonly MeterRow[],
  gptOn: boolean,
): MeterRow[] {
  return rows
    .map((r) => ({
      ...r,
      gpt: gptOn ? r.gpt : undefined,
    }))
    .filter((r) => r.claude || r.gpt);
}

// The terminal's line: `5h 30%·2% 3h29m`, GPT's share dim beside Claude's, then Claude's reset;
// last the weekly Fable limit, `fable 82%`.
export function meterLine(ui: Ui, rows: readonly MeterRow[], fable?: number) {
  const { Text } = ui;
  const lines = rows.map((r) => (
      <Text key={`kit-usage-${r.label}`} wrap="truncate-end">
        <Text dimColor>{`${r.label} `}</Text>
        <Text bold>{r.claude?.value ?? "–"}</Text>
        {r.gpt ? <Text dimColor>{`·${r.gpt.value}`}</Text> : null}
        {r.claude?.note ? <Text dimColor>{` ${r.claude.note}`}</Text> : null}
      </Text>
    ));
  if (fable === undefined) return lines;
  return [
    ...lines,
    <Text key="kit-usage-fable" wrap="truncate-end">
      <Text dimColor>fable </Text>
      <Text bold>{`${Math.round(fable)}%`}</Text>
    </Text>,
  ];
}

// Per window each plan's share behind its dot, then Claude's time until reset.
export function meterFigures(ui: Ui, rows: readonly MeterRow[]) {
  const { Text } = ui;
  return rows.map((r) => (
    <Text key={`kit-usage-${r.label}`} wrap="truncate-end">
      <Text dimColor>{r.label}</Text>
      {PLANS.filter((p) => p === "claude" || r[p]).map((p) => (
        <Text key={`kit-usage-${r.label}-${p}`}>
          <Text color={PLAN_COLOUR[p]}>{" ● "}</Text>
          {r[p]?.value ?? "–"}
        </Text>
      ))}
      {r.claude?.note ? <Text dimColor>{` ${r.claude.note}`}</Text> : null}
    </Text>
  ));
}

// The figures by name: a line per plan in its dot's colour, Claude's with its weekly Fable limit,
// then GPT's switch (shown also while off, so it can be turned on again).
export function usageTable(
  ui: Ui,
  rows: readonly MeterRow[],
  gptOn: boolean,
  flip: () => void,
  fable?: number,
) {
  const { Box, Button, Text } = ui;
  if (!rows.length) return null;
  return (
    <Box flexDirection="column">
      {PLANS.map((p) => (
        <Box key={`kit-plan-${p}`} gap={2} alignItems="center">
          <Box width={10} flexShrink={0}>
            <Text color={PLAN_COLOUR[p]}>{`● ${PLAN_NAME[p]}`}</Text>
          </Box>
          {rows.map((r) => (
            <Box key={`kit-plan-${p}-${r.label}`} width={16} flexShrink={0}>
              <Text>{`${r.label} ${r[p]?.value ?? "–"}`}</Text>
              {r[p]?.note ? <Text dimColor>{` ${r[p]!.note}`}</Text> : null}
            </Box>
          ))}
          {p === "claude" && fable !== undefined ? (
            <Text key="kit-plan-fable">{`Fable wk ${Math.round(fable)}%`}</Text>
          ) : null}
        </Box>
      ))}
      {/* The switch has its own row under the table: a desktop's native button is taller than a
          text line. Two cells high, so it keeps clear of the line above and the border below. */}
      <Box key="kit-switches" gap={1} minHeight={2} alignItems="center">
        <Text color={PLAN_COLOUR.gpt}>{PLAN_NAME.gpt}</Text>
        <Button
          key="kit-switch-gpt"
          label={gptOn ? "on" : "off"}
          dimColor={!gptOn}
          onPress={flip}
        />
      </Box>
    </Box>
  );
}
