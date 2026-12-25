import { expect, test } from "claude-code/testing";

import { newTask } from "./flow-policy";
import { load, state } from "./flow-state";

// What load (flow-state.ts) keeps in memory from one session to the next.
const at = (id: string, get: () => Promise<unknown>) =>
  ({ session: { id: async () => id }, store: { get } }) as never;
const empty = async () => undefined;
const broken = async () => {
  throw new Error("store unreadable");
};

test("a waiver and the last verified task are this session's only", async () => {
  await load(at("a", empty));
  state.waived = true;
  state.last = { task: newTask(1, "light"), print: "p1" };
  await load(at("a", empty));
  expect(state.waived).toBe(true); // the same session keeps them
  await load(at("b", broken)); // a resume whose store cannot be read
  expect(state.waived).toBeUndefined();
  expect(state.last).toBeUndefined();
  state.waived = true; // said in b, while its store is still unread
  state.last = { task: newTask(2, "light"), print: "p2" };
  await load(at("b", broken));
  await load(at("b", empty));
  expect(state.waived).toBe(true);
  expect(state.last?.task.id).toBe(2);
  await load(at("c", empty));
  expect(state.waived).toBeUndefined();
  expect(state.last).toBeUndefined();
});
