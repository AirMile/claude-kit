// Which model and effort a prompt or subagent gets (auto-model.ts applies it). Pure: no `$`.
// A prompt is sorted into one of four kinds of work; the profile the user picked (the band's
// buttons, /mode) maps each kind to a model and an effort, within what the Claude plan includes
// (plan.ts).

export type Kind = "question" | "routine" | "planning" | "heavy";
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export type Profile = "lean" | "balanced" | "quality";
export type Mode = Profile | "off";
export type Pick = { model: string; effort: Effort };

export const PROFILES: readonly Profile[] = ["lean", "balanced", "quality"];
// Effort levels, lowest first; the engine lowers one the running model lacks.
export const EFFORTS: readonly Effort[] = [
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
];
export const isEffort = (v: unknown): v is Effort =>
  EFFORTS.includes(v as Effort);
export const DEFAULT_MODE: Profile = "balanced";

const SONNET = "claude-sonnet-5-6";
const OPUS = "claude-opus-5-6";
const FABLE = "claude-fable-5-2";

export type Plan = "pro" | "max";
export type PlanChoice = Plan | "auto";
export const PLAN_CHOICES: readonly PlanChoice[] = ["auto", "pro", "max"];
export const isPlanChoice = (v: unknown): v is PlanChoice =>
  PLAN_CHOICES.includes(v as PlanChoice);

// The plan the login's global config (~/.claude.json) names. Not an official format: anything
// but a Max organization, an unreadable file included, counts as Pro, where kit never picks Fable.
export function planOfConfig(text: string): Plan {
  try {
    const config = JSON.parse(text) as {
      oauthAccount?: { organizationType?: unknown };
    } | null;
    return config?.oauthAccount?.organizationType === "claude_max"
      ? "max"
      : "pro";
  } catch {
    return "pro";
  }
}

// Every model the engine can switch to, cheapest first. No Haiku (too weak for the main chat; only
// the classifier uses it). Fable only on Max: on Pro it runs on paid usage credits.
const MODELS: Record<Plan, readonly string[]> = {
  pro: [SONNET, OPUS],
  max: [SONNET, OPUS, FABLE],
};
export const modelsFor = (plan: Plan): readonly string[] => MODELS[plan];
// The plan's model of a family (`opus`): a lock keeps the family, so a newer version carries over.
export const modelOf = (plan: Plan, name: string): string | undefined =>
  MODELS[plan].find((m) => family(m) === name);
// `opus` → `Opus`: what the menu and /mode call a family.
export const familyName = (name: string): string =>
  name.charAt(0).toUpperCase() + name.slice(1);
export const included = (plan: Plan, model: string): boolean =>
  plan === "max" || family(model) !== "fable";

const PRO: Record<Profile, Record<Kind, Pick>> = {
  lean: {
    question: { model: SONNET, effort: "low" },
    routine: { model: SONNET, effort: "medium" },
    planning: { model: OPUS, effort: "high" },
    heavy: { model: OPUS, effort: "high" },
  },
  balanced: {
    question: { model: SONNET, effort: "low" },
    routine: { model: SONNET, effort: "medium" },
    planning: { model: OPUS, effort: "high" },
    heavy: { model: OPUS, effort: "xhigh" },
  },
  quality: {
    question: { model: SONNET, effort: "medium" },
    routine: { model: OPUS, effort: "high" },
    planning: { model: OPUS, effort: "high" },
    heavy: { model: OPUS, effort: "xhigh" },
  },
};

const MAX: Record<Profile, Record<Kind, Pick>> = {
  lean: {
    question: { model: SONNET, effort: "low" },
    routine: { model: SONNET, effort: "medium" },
    planning: { model: OPUS, effort: "high" },
    heavy: { model: OPUS, effort: "xhigh" },
  },
  balanced: {
    question: { model: SONNET, effort: "low" },
    routine: { model: OPUS, effort: "medium" },
    planning: { model: OPUS, effort: "high" },
    heavy: { model: FABLE, effort: "high" },
  },
  quality: {
    question: { model: SONNET, effort: "medium" },
    routine: { model: OPUS, effort: "high" },
    planning: { model: FABLE, effort: "high" },
    heavy: { model: FABLE, effort: "xhigh" },
  },
};

const TABLES: Record<Plan, Record<Profile, Record<Kind, Pick>>> = {
  pro: PRO,
  max: MAX,
};

export const pick = (plan: Plan, profile: Profile, kind: Kind): Pick =>
  TABLES[plan][profile][kind];

// The classifier sees only these labels, so each says what it covers.
export const LABELS: Record<Kind, string> = {
  question:
    "question: explain, look something up, a short question or a one-line change",
  routine: "routine: write or change ordinary code, fix a clear bug, styling",
  planning:
    "planning: design, architecture, a plan, a review, weighing options",
  heavy: "heavy: large refactor, a stuck or hard bug, a long multi-step build",
};

export function kindOfLabel(label: string | undefined): Kind | undefined {
  return (Object.keys(LABELS) as Kind[]).find((k) => LABELS[k] === label);
}

// kit's own skills need no classifier: their work is known.
const COMMANDS: Record<string, Kind> = {
  "task-readiness": "planning",
  product: "planning",
  seo: "planning",
  theme: "planning",
  "design-page": "planning",
  improve: "planning",
  commit: "question",
  explain: "question",
  lessons: "question",
};

// Plain or kit-prefixed slash commands, including an expanded skill's command-name tag.
export function commandKind(text: string): Kind | undefined {
  const m =
    /^\s*\/([\w:-]+)/.exec(text) ??
    /<command-name>\/?([\w:-]+)<\/command-name>/.exec(text);
  const name = m?.[1]?.replace(/^kit:/, "");
  return name ? COMMANDS[name] : undefined;
}

// Subagents whose work is known by their type; others are classified on their prompt. The
// verifier is a review where edge cases decide the result, so it runs at high in every profile.
const AGENTS: Record<string, Kind> = {
  Explore: "question",
  "kit:verifier": "planning",
};

// A subagent's effort: the profile's pick, unless its Agent call asked for one (that call wins).
export const subagentEffort = (
  asked: Effort | undefined,
  picked: Effort,
): Effort | undefined => (asked ? undefined : picked);

// Kinds of work, lightest first.
const RANK: Record<Kind, number> = {
  question: 0,
  routine: 1,
  planning: 2,
  heavy: 3,
};
export const THIN_CHARS = 30;

// A reply such as "ja" or "doe maar" holds no task, so it would be sorted as the lightest work
// in the middle of heavy work. Thin: short, and not a question.
export const isThin = (text: string): boolean =>
  text.trim().length <= THIN_CHARS && !text.includes("?");

// The kind a prompt runs as: a thin one never lowers the work it continues (`last`).
export function carry(kind: Kind, last: Kind | undefined, text: string): Kind {
  return last && isThin(text) && RANK[last] > RANK[kind] ? last : kind;
}

export const agentKind = (type: string): Kind | undefined => AGENTS[type];

// The family a model id or alias belongs to: `claude-opus-5-6[1m]` and `opus` are both opus.
export function family(model: string): string | undefined {
  return /(haiku|sonnet|opus|fable|mythos)/i.exec(model)?.[1]?.toLowerCase();
}

// Model tiers, weakest first: how far the model a prompt needs is above the one running.
const TIERS = ["haiku", "sonnet", "opus", "fable"];

export type Escalation = { step: "none" } | { step: "effort"; effort: Effort };

// The effort a model runs at when the prompt needs a stronger one. Not `max`: it costs up to 3 times
// xhigh and scores no better on coding. Haiku stops at high: its xhigh can end a turn with no
// visible answer.
export const stretch = (running: string): Effort =>
  family(running) === "haiku" ? "high" : "xhigh";

// What a prompt that needs `want` does on `running`: nothing at or above it, below it the stretch
// effort (the engine lowers a level the model lacks). Never a model question mid-session: only
// the first prompt of a chat, or the first after a compaction, picks the model.
export function escalation(running: string, want: string): Escalation {
  const have = TIERS.indexOf(family(running) ?? "");
  const need = TIERS.indexOf(family(want) ?? "");
  if (have < 0 || need <= have) return { step: "none" };
  return { step: "effort", effort: stretch(running) };
}

// Whether the first prompt after a compaction is asked to go to `want`, the pick for `kind` (the
// prompt's own, never the kind a thin reply continues). Up for any work that needs it; down only
// for a real task: a loose question or a "ja" says nothing about the work that comes after it.
export function offersSwitch(
  running: string,
  want: string,
  kind: Kind,
  text: string,
): boolean {
  const have = TIERS.indexOf(family(running) ?? "");
  const need = TIERS.indexOf(family(want) ?? "");
  if (have < 0 || need < 0 || need === have) return false;
  if (need > have) return true;
  return kind !== "question" && (!isThin(text) || !!commandKind(text));
}

// A model switch, kept in $.store per session id so a mod reload or restart keeps it.
export type Switch = { chosen: string; base: string };
const MAX_SWITCHES = 20;

function switches(stored: unknown): Record<string, Switch> {
  const out: Record<string, Switch> = {};
  if (!stored || typeof stored !== "object") return out;
  for (const [id, v] of Object.entries(stored)) {
    const s = v as Partial<Switch> | null;
    if (typeof s?.chosen === "string" && typeof s.base === "string")
      out[id] = { chosen: s.chosen, base: s.base };
  }
  return out;
}

export const switchOf = (stored: unknown, id: string): Switch | undefined =>
  switches(stored)[id];

// The stored map with this session's switch set (or dropped), the newest MAX_SWITCHES kept.
export function withSwitch(
  stored: unknown,
  id: string,
  s: Switch | undefined,
): Record<string, Switch> {
  const all = switches(stored);
  delete all[id];
  if (s) all[id] = s;
  return Object.fromEntries(Object.entries(all).slice(-MAX_SWITCHES));
}

// What the status line and the question call a model: `claude-opus-5-6` → `Opus 5.6`.
export function displayName(model: string): string {
  const m = /(haiku|sonnet|opus|fable|mythos)-(\d+)(?:-(\d+))?/i.exec(model);
  if (!m?.[1] || !m[2]) return model;
  const name = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
  return `${name} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
}

export const isMode = (v: unknown): v is Mode =>
  v === "off" || PROFILES.includes(v as Profile);

export const profileName = (mode: Mode): string =>
  mode.charAt(0).toUpperCase() + mode.slice(1);

// The band's effort as one block that fills with the level: low ▂ medium ▄ high ▆ xhigh ▇
// max █. The name stays in the profile menu and /mode.
const FILL: Partial<Record<string, string>> = {
  low: "▂",
  medium: "▄",
  high: "▆",
  xhigh: "▇",
  max: "█",
};
export const effortLabel = (effort: string): string => FILL[effort] ?? effort;
