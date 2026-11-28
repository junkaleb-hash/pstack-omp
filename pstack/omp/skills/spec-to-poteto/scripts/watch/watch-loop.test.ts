import { describe, expect, test } from "bun:test";
import { fakeTern, LIVE } from "./__fixtures__/load";
import type { PaneMeta, WorkerState } from "./types";
import { runWatchLoop, type LoopConfig } from "./watch-loop";

const cfg: LoopConfig = { name: "demo", workerPane: "12", mainPane: "10", worktree: "/w", pollSec: 5, confirmNeeded: 2, settleSec: 1 };

function setup(states: WorkerState[], opts: { waitCodes?: number[]; main?: PaneMeta[]; confirm?: number; settle?: number } = {}) {
  const queue = [...states];
  const waitCodes = [...(opts.waitCodes ?? [])];
  const mainQueue = [...(opts.main ?? [])];
  const tern = fakeTern({
    meta: () => (mainQueue.length > 1 ? mainQueue.shift()! : (mainQueue[0] ?? LIVE)),
    waitCode: () => waitCodes.shift() ?? 124,
  });
  const logs: string[] = [];
  const sleeps: number[] = [];
  const wakeups: WorkerState[] = [];
  const run = () =>
    runWatchLoop(
      {
        tern,
        checkWorker: async () => {
          const next = queue.shift();
          if (next === undefined) throw new Error("checkWorker called more often than scripted");
          return next;
        },
        sendWakeup: async (state) => {
          wakeups.push(state);
          return true;
        },
        sleep: async (s) => void sleeps.push(s),
        log: (m) => void logs.push(m),
      },
      { ...cfg, confirmNeeded: opts.confirm ?? cfg.confirmNeeded, settleSec: opts.settle ?? cfg.settleSec },
      4242,
    );
  return { run, logs, sleeps, wakeups, tern, remaining: () => queue.length };
}

describe("runWatchLoop", () => {
  test("logs start and exit lines", async () => {
    const t = setup(["exited"]);
    await t.run();
    expect(t.logs[0]).toBe("Watchdog started (pid=4242, name=demo, worker=12, main=10, worktree=/w, poll=5s, confirm=2, settle=1s)");
    expect(t.logs.at(-1)).toBe("Watchdog exited.");
  });

  test("running resets the confirm counter", async () => {
    const t = setup(["idle_finished", "running", "idle_finished", "idle_finished", "idle_finished"]);
    await t.run();
    const observed = t.logs.filter((l) => l.startsWith("Observed"));
    expect(observed).toEqual([
      "Observed non-running state=idle_finished (hits=1/2)",
      "Observed non-running state=idle_finished (hits=1/2)",
      "Observed non-running state=idle_finished (hits=2/2)",
    ]);
    expect(t.wakeups).toEqual(["idle_finished"]);
  });

  test("a different non-running state restarts the count", async () => {
    const t = setup(["idle_finished", "waiting_for_answer", "waiting_for_answer", "waiting_for_answer"]);
    await t.run();
    expect(t.logs.filter((l) => l.startsWith("Observed")).map((l) => l.slice(-10))).toEqual(["(hits=1/2)", "(hits=1/2)", "(hits=2/2)"]);
    expect(t.wakeups).toEqual(["waiting_for_answer"]);
  });

  test("confirm N is honoured", async () => {
    const t = setup(["idle_finished", "idle_finished", "idle_finished", "idle_finished"], { confirm: 3 });
    await t.run();
    expect(t.logs.filter((l) => l.startsWith("Observed"))).toHaveLength(3);
    // 3 observations plus the settle re-check.
    expect(t.remaining()).toBe(0);
  });

  test("settle sleeps once, then re-checks; the re-check state is what gets sent", async () => {
    const t = setup(["idle_finished", "idle_finished", "waiting_for_answer"]);
    await t.run();
    expect(t.sleeps).toEqual([1]);
    expect(t.wakeups).toEqual(["waiting_for_answer"]);
  });

  test("a worker that resumes during settle keeps being watched", async () => {
    const t = setup(["idle_finished", "idle_finished", "running", "idle_finished", "idle_finished", "idle_finished"]);
    await t.run();
    expect(t.logs).toContain("Worker resumed running during settle window; continuing watch.");
    expect(t.wakeups).toEqual(["idle_finished"]);
    // After resuming, the count restarts at 1.
    const observed = t.logs.filter((l) => l.startsWith("Observed")).map((l) => l.slice(-10));
    expect(observed).toEqual(["(hits=1/2)", "(hits=2/2)", "(hits=1/2)", "(hits=2/2)"]);
  });

  test("settle 0 does not sleep", async () => {
    const t = setup(["idle_finished", "idle_finished", "idle_finished"], { settle: 0 });
    await t.run();
    expect(t.sleeps).toEqual([]);
  });

  test("exited wakes immediately, without confirm or re-check", async () => {
    const t = setup(["exited"]);
    await t.run();
    expect(t.wakeups).toEqual(["exited"]);
    expect(t.logs.filter((l) => l.startsWith("Observed"))).toEqual(["Observed non-running state=exited (hits=1/2)"]);
    expect(t.sleeps).toEqual([1]);
    expect(t.remaining()).toBe(0);
  });

  test("tern wait returning anything but a timeout turns 'running' into exited", async () => {
    const t = setup(["running"], { waitCodes: [0] });
    await t.run();
    expect(t.wakeups).toEqual(["exited"]);
  });

  test("tern wait timing out keeps 'running' running", async () => {
    const t = setup(["running", "running", "exited"], { waitCodes: [124, 124, 124] });
    await t.run();
    expect(t.wakeups).toEqual(["exited"]);
    expect(t.tern.calls.filter((c) => c.startsWith("wait:12"))).toHaveLength(3);
  });

  test("other states are kept when the wait ended with an exit code", async () => {
    const t = setup(["exited_to_shell", "exited_to_shell", "exited_to_shell"], { waitCodes: [1, 1, 1] });
    await t.run();
    expect(t.wakeups).toEqual(["exited_to_shell"]);
  });

  test("the loop exits without waking when the main pane disappears", async () => {
    const t = setup(["running"], { main: [LIVE, { status: "exited", working: "unknown", sessionFile: "" }] });
    await t.run();
    expect(t.wakeups).toEqual([]);
    expect(t.logs).toContain("Main pane 10 is no longer live (exited); exiting.");
    expect(t.logs.at(-1)).toBe("Watchdog exited.");
  });

  test("a main pane that is gone before the first poll never polls the worker", async () => {
    const t = setup([], { main: [{ status: "missing", working: "unknown", sessionFile: "" }] });
    await t.run();
    expect(t.tern.calls.some((c) => c.startsWith("wait:"))).toBe(false);
  });
});
