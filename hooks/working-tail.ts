import type { SessionMessage, SessionCompactTrigger } from "claude-code";

// The last steps before an automatic compaction, pure: they stay in the context whole, after the
// native summary (compaction.ts). Core compacts in the middle of the work there, and most of what
// the chat read again afterwards came from its last steps. A compaction between turns (/compact,
// the Warm switch) keeps none: the next prompt may be other work. The rows are the engine's own,
// told by their handles, so calls and results stay as they were. Thinking goes: it is bound to
// everything that came before it, and the API may refuse it (a 400) once a summary took that
// place (platform.claude.com, "Compaction and preserved thinking").

// Replayed on 334 automatic compactions (30 days): 20k tokens held 49% of the files read again
// in the 25 steps after one, 10k 34% and 30k 58%.
const ROOM_TOKENS = 20_000;
// In a small window the tail must not fill what the compaction just freed: core gives up when
// the context is full again within three turns, three times in a row.
const SHARE = 0.1;
const CHARS_PER_TOKEN = 2.2; // measured: the median of 1293 tool results over 4,000 characters
const CALL_CHARS = 300; // a call's own frame
const IMAGE_CHARS = 4_000; // about 1,800 tokens; `text` leaves images out

// Characters the tail may take, from the context's size before.
export const tailRoom = (tokensBefore: number): number =>
  Math.min(ROOM_TOKENS, tokensBefore * SHARE) * CHARS_PER_TOKEN;

function images(result: unknown): number {
  if (!result || typeof result !== "object") return 0;
  if (Array.isArray(result)) return result.reduce((n, b) => n + images(b), 0);
  const { type, content } = result as { type?: unknown; content?: unknown };
  return type === "image" ? 1 : Array.isArray(content) ? images(content) : 0;
}

// Core gives none when it reused a summary it had computed ahead: then what the rows hold, which
// leaves out the system prompt and tools, so the room comes out smaller, never larger.
const sizeBefore = (
  tokens: number | undefined,
  rows: readonly SessionMessage[],
): number =>
  tokens && tokens > 0
    ? tokens
    : rows.reduce((n, m) => n + size(m), 0) / CHARS_PER_TOKEN;

// A row of thinking alone: the engine hands each block of a reply as its own row.
const isThinking = (m: SessionMessage) =>
  m.role === "assistant" && !m.text && !m.toolUses.length;

function size(m: SessionMessage): number {
  let n = m.text.length;
  for (const u of m.toolUses)
    n += CALL_CHARS + JSON.stringify(u.input ?? {}).length;
  for (const r of m.toolResults ?? [])
    n += r.text.length + images(r.result) * IMAGE_CHARS;
  return n;
}

// The longest run of whole steps at the end of `messages` that fits `room`, thinking left out. It
// starts with a call or a text after a user row, and only where every result in it has its call.
// That may be a later call of a reply whose earlier ones stay behind. The first row is the prompt or an earlier summary, so it never belongs. Empty
// when a row has no handle or a call has no result yet.
export function workingTail(
  messages: readonly SessionMessage[],
  room: number,
): readonly SessionMessage[] {
  const open = new Set<string>(); // results whose call is further back
  let from = messages.length;
  let used = 0;
  for (let i = messages.length - 1; i > 0; i -= 1) {
    const m = messages[i]!;
    used += size(m);
    if (used > room) break;
    if (!m.handle) return [];
    for (const r of m.toolResults ?? []) open.add(r.tool_use_id);
    for (const u of m.toolUses) if (!open.delete(u.tool_use_id)) return [];
    if (m.role === "assistant" && messages[i - 1]!.role === "user" && !open.size)
      from = i;
  }
  return messages.slice(from).filter((m) => !isThinking(m));
}

// Core's rows with the tail's put in, right after the summary and in the order of the
// conversation. Core may have kept the last step itself: those rows stay, once, but not their
// thinking, which other rows now come before.
export function withTail(
  compacted: readonly SessionMessage[],
  before: readonly SessionMessage[],
  tail: readonly SessionMessage[],
): readonly SessionMessage[] {
  const known = new Set(before.map((m) => m.handle));
  const isOld = (m: SessionMessage) => !!m.handle && known.has(m.handle);
  const keep = new Set(
    [...compacted.filter(isOld), ...tail].map((m) => m.handle),
  );
  const first = compacted.findIndex(isOld);
  const at = first < 0 ? 1 : first;
  return [
    ...compacted.slice(0, at),
    ...before.filter((m) => !!m.handle && keep.has(m.handle) && !isThinking(m)),
    ...compacted.slice(at).filter((m) => !isOld(m)),
  ];
}

export const steps = (tail: readonly SessionMessage[]): number =>
  tail.reduce((n, m) => n + m.toolUses.length, 0);

// The conversation after an automatic compaction, its last steps kept; as core left it for any
// other trigger, with nothing to add to what core kept, or when the rows are not what is expected.
export function keepTail(
  trigger: SessionCompactTrigger,
  before: readonly SessionMessage[],
  compacted: readonly SessionMessage[],
  tokensBefore?: number,
): { messages: readonly SessionMessage[]; steps: number } {
  const asIs = { messages: compacted, steps: 0 };
  if (trigger !== "auto") return asIs;
  try {
    const room = tailRoom(sizeBefore(tokensBefore, before));
    const tail = workingTail(before, room);
    const has = new Set(compacted.map((m) => m.handle));
    if (!steps(tail.filter((m) => !has.has(m.handle)))) return asIs;
    return { messages: withTail(compacted, before, tail), steps: steps(tail) };
  } catch {
    return asIs; // never at the cost of the native compaction
  }
}
