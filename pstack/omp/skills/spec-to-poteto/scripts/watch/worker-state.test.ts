import { describe, expect, test } from "bun:test";
import { fixture } from "./__fixtures__/load";
import { fakeTern, LIVE, type FakeTernSpec } from "./__fixtures__/load";
import type { JsonlState, PaneMeta } from "./types";
import { checkWorkerState } from "./worker-state";

const START = 1000;
const input = { workerPane: "12", worktree: "/work/demo/worktrees/feat", startedAt: START, startupGraceSec: 30 };

function check(opts: {
  jsonl?: JsonlState;
  meta?: Partial<PaneMeta>;
  elapsed?: number;
  tern?: FakeTernSpec;
}) {
  const tern = fakeTern({ meta: { ...LIVE, ...opts.meta }, ...opts.tern });
  const session = { jsonlState: () => opts.jsonl ?? "unknown" };
  const result = checkWorkerState({ tern, session, nowSec: () => START + (opts.elapsed ?? 100) }, input);
  return result.then((state) => ({ state, tern }));
}

describe("pane liveness", () => {
  test("a pane that is not live is exited", async () => {
    expect((await check({ meta: { status: "exited" } })).state).toBe("exited");
    expect((await check({ meta: { status: "missing" } })).state).toBe("exited");
  });
  test("foreground shell after 10s means OMP exited to the shell", async () => {
    const { state } = await check({ jsonl: "running", tern: { foreground: "shell" } });
    expect(state).toBe("exited_to_shell");
  });
  test("foreground is not consulted during the first 10 seconds", async () => {
    const { state, tern } = await check({ jsonl: "idle_finished", elapsed: 9, tern: { foreground: "shell", screen: "> " } });
    expect(tern.calls.some((c) => c.startsWith("fg:"))).toBe(false);
    expect(state).toBe("idle_finished");
  });
});

describe("jsonl is the primary signal", () => {
  test("running and waiting_for_answer are returned directly", async () => {
    expect((await check({ jsonl: "running" })).state).toBe("running");
    const asking = await check({ jsonl: "waiting_for_answer" });
    expect(asking.state).toBe("waiting_for_answer");
    expect(asking.tern.calls.some((c) => c.startsWith("capture"))).toBe(false);
  });

  test("done: idle jsonl with a quiet screen is idle_finished", async () => {
    const { state } = await check({ jsonl: "idle_finished", tern: { screen: fixture("screen-done.txt") } });
    expect(state).toBe("idle_finished");
  });

  test("failed: idle_error stays idle_error on a quiet screen", async () => {
    const { state } = await check({ jsonl: "idle_error", tern: { screen: fixture("screen-done.txt") } });
    expect(state).toBe("idle_error");
  });

  test("idle jsonl but tern working=true is running", async () => {
    const { state } = await check({ jsonl: "idle_finished", meta: { working: "true" } });
    expect(state).toBe("running");
  });

  test("asking: idle jsonl but the screen shows the question box", async () => {
    const { state } = await check({ jsonl: "idle_finished", tern: { screen: fixture("screen-asking.txt") } });
    expect(state).toBe("waiting_for_answer");
  });

  test("busy: idle jsonl but the screen is busy after the footer", async () => {
    const screen = `${fixture("screen-done.txt").split("\n").slice(0, 6).join("\n")}\n  Working…\n`;
    const { state } = await check({ jsonl: "idle_finished", tern: { screen } });
    expect(state).toBe("running");
  });

  test("stale 'Waiting for your answer' above the footer is ignored", async () => {
    const { state } = await check({ jsonl: "idle_finished", tern: { screen: fixture("screen-stale-asking-before-footer.txt") } });
    expect(state).toBe("idle_finished");
  });

  test("a failed capture falls back to the jsonl state", async () => {
    const { state } = await check({ jsonl: "idle_finished", tern: { screen: null } });
    expect(state).toBe("idle_finished");
  });
});

describe("exited_to_shell jsonl", () => {
  test("OMP in the foreground (resumed session): idle unless tern says working", async () => {
    expect((await check({ jsonl: "exited_to_shell", elapsed: 5, tern: { foreground: "omp" } })).state).toBe("idle_finished");
    expect((await check({ jsonl: "exited_to_shell", elapsed: 5, meta: { working: "true" }, tern: { foreground: "omp" } })).state).toBe("running");
  });
  test("no OMP in the foreground: exited_to_shell", async () => {
    expect((await check({ jsonl: "exited_to_shell", elapsed: 5, tern: { foreground: "other" } })).state).toBe("exited_to_shell");
  });
});

describe("screen-only fallback (no jsonl)", () => {
  test("unknown: capture failure means the pane is gone", async () => {
    expect((await check({ tern: { screen: null } })).state).toBe("exited");
  });
  test("asking beats everything", async () => {
    const { state } = await check({ meta: { working: "true" }, tern: { screen: fixture("screen-asking.txt") } });
    expect(state).toBe("waiting_for_answer");
  });
  test("tern working=true is running", async () => {
    expect((await check({ meta: { working: "true" }, tern: { screen: fixture("screen-done.txt") } })).state).toBe("running");
  });
  test("busy screen is running", async () => {
    expect((await check({ tern: { screen: fixture("screen-busy.txt") } })).state).toBe("running");
  });
  test("startup grace keeps a quiet pane running", async () => {
    const quiet = { screen: fixture("screen-done.txt") };
    expect((await check({ elapsed: 20, tern: quiet })).state).toBe("running");
    expect((await check({ elapsed: 30, tern: quiet })).state).toBe("idle_finished");
  });
  test("a turn footer without jsonl means finished, no footer means running", async () => {
    expect((await check({ tern: { screen: fixture("screen-done.txt") } })).state).toBe("idle_finished");
    expect((await check({ tern: { screen: fixture("screen-no-footer.txt") } })).state).toBe("running");
    expect((await check({ tern: { screen: fixture("screen-fresh-start.txt") } })).state).toBe("running");
  });
});
