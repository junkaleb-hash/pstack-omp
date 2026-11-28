import { describe, expect, test } from "bun:test";
import { fakeTern, fixture, LIVE } from "./__fixtures__/load";
import type { MainReadiness } from "./main-ready";
import { sendWakeup, type WakeupConfig } from "./wakeup-send";
import type { PaneMeta } from "./types";

const TAG = "[poteto-watch:demo:w1-000000]";
const cfg: WakeupConfig = {
  name: "demo",
  workerPane: "12",
  mainPane: "10",
  mainJsonl: "/main.jsonl",
  repo: "/repo",
  mainWaitMax: 400,
  mainWaitStep: 3,
  allowNonOmpMain: false,
  fallbackRepoDir: "/cwd",
};

interface Setup {
  ready?: Array<MainReadiness> | (() => MainReadiness);
  meta?: () => PaneMeta;
  screen?: () => string | null;
  hasTag?: (sessionFile: string, repoDir: string) => boolean;
  cfg?: Partial<WakeupConfig>;
}

function setup(opts: Setup = {}) {
  const tern = fakeTern({ meta: opts.meta ?? (() => LIVE), screen: opts.screen ?? (() => "> ") });
  const logs: string[] = [];
  const sleeps: number[] = [];
  const readyQueue = Array.isArray(opts.ready) ? [...opts.ready] : undefined;
  const tagLookups: Array<[string, string]> = [];
  const deps = {
    tern,
    session: {
      mainJsonlHasTag: (file: string, repoDir: string, tag: string) => {
        tagLookups.push([file, repoDir]);
        expect(tag).toBe(TAG);
        return opts.hasTag?.(file, repoDir) ?? false;
      },
    },
    mainReady: async (): Promise<MainReadiness> => {
      if (readyQueue) return readyQueue.length > 1 ? readyQueue.shift()! : readyQueue[0];
      return typeof opts.ready === "function" ? opts.ready() : { ready: true };
    },
    sleep: async (s: number) => void sleeps.push(s),
    log: (m: string) => void logs.push(m),
  };
  return { tern, logs, sleeps, tagLookups, run: (state = "idle_finished" as const) => sendWakeup(deps, { ...cfg, ...opts.cfg }, state, TAG) };
}

const busy = (reason = "tern_working=true"): MainReadiness => ({ ready: false, kind: "busy", reason });

describe("waiting for the main pane", () => {
  test("a ready pane gets the paste then enter", async () => {
    const t = setup({ hasTag: () => true });
    expect(await t.run()).toBe(true);
    expect(t.tern.sent.map((s) => [s.pane, s.mode])).toEqual([["10", "paste"], ["10", "keys"]]);
    expect(t.tern.sent[0].text).toContain(TAG);
    expect(t.tern.sent[1].text).toBe("enter");
    expect(t.logs).toContain(`Confirmed wake-up recorded in main pane session jsonl (${TAG}).`);
  });

  test("busy panes are polled every mainWaitStep seconds and logged on try 1 and every 10th", async () => {
    const queue: MainReadiness[] = [...Array.from({ length: 11 }, () => busy("main_jsonl=running")), { ready: true }];
    const t = setup({ ready: queue, hasTag: () => true });
    expect(await t.run()).toBe(true);
    expect(t.sleeps.filter((s) => s === 3)).toHaveLength(11);
    const waits = t.logs.filter((l) => l.startsWith("Waiting for main pane"));
    expect(waits).toEqual([
      "Waiting for main pane 10 to become ready (try=1/400, reason=main_jsonl=running).",
      "Waiting for main pane 10 to become ready (try=10/400, reason=main_jsonl=running).",
    ]);
  });

  test("gives up after mainWaitMax checks without sending", async () => {
    const t = setup({ ready: () => busy(), cfg: { mainWaitMax: 3 } });
    expect(await t.run()).toBe(false);
    expect(t.tern.sent).toEqual([]);
    expect(t.sleeps.filter((s) => s === 3)).toHaveLength(2);
    expect(t.logs.at(-1)).toBe("Main pane stayed busy/prompting for 3 checks (last reason=tern_working=true); skipping send.");
  });

  test("a vanished main pane skips the send", async () => {
    const t = setup({ ready: [{ ready: false, kind: "gone", reason: "pane=missing" }] });
    expect(await t.run()).toBe(false);
    expect(t.tern.sent).toEqual([]);
    expect(t.logs).toEqual(["Main pane 10 no longer exists; skipping send."]);
  });

  test("a main pane at a plain shell skips the send", async () => {
    const t = setup({ ready: [{ ready: false, kind: "shell", reason: "foreground=shell" }] });
    expect(await t.run()).toBe(false);
    expect(t.tern.sent).toEqual([]);
    expect(t.logs[0]).toContain("plain shell");
  });
});

describe("confirming delivery", () => {
  test("the tag lookup uses the pane's session file, else --main-jsonl, and the repo, else the cwd", async () => {
    const withSession = setup({ meta: () => ({ ...LIVE, sessionFile: "/tern.jsonl" }), hasTag: () => true });
    await withSession.run();
    expect(withSession.tagLookups[0]).toEqual(["/tern.jsonl", "/repo"]);

    const fallback = setup({ hasTag: () => true, cfg: { repo: "" } });
    await fallback.run();
    expect(fallback.tagLookups[0]).toEqual(["/main.jsonl", "/cwd"]);
  });

  test("tern working=true confirms", async () => {
    const t = setup({ meta: () => ({ ...LIVE, working: "true" }) });
    expect(await t.run()).toBe(true);
    expect(t.logs.at(-1)).toBe("Confirmed wake-up accepted by main pane 10 (tern working=true).");
  });

  test("working=unknown falls back to a busy screen", async () => {
    const t = setup({ meta: () => ({ ...LIVE, working: "unknown" }), screen: () => fixture("screen-busy.txt") });
    expect(await t.run()).toBe(true);
    expect(t.logs.at(-1)).toBe("Confirmed wake-up accepted by main pane 10 (main pane active).");
  });

  test("non-OMP main pane confirms by the tag on screen, also when wrapped", async () => {
    const t = setup({ cfg: { allowNonOmpMain: true }, screen: () => `> ${TAG.slice(0, 10)}\n${TAG.slice(10)}\n` });
    expect(await t.run()).toBe(true);
    expect(t.logs.at(-1)).toBe("Confirmed wake-up delivered to non-OMP main pane 10 (tag matched).");
    expect(t.tern.calls.some((c) => c.startsWith("meta:"))).toBe(false);
  });
});

describe("retries and duplicate-text suppression", () => {
  test("unconfirmed attempts: the text is pasted once when it is already visible, enter is repeated", async () => {
    // Tag never recorded and the pane never looks active, but the pasted text shows on screen.
    const t = setup({ screen: () => `> ${TAG}` });
    expect(await t.run()).toBe(false);
    const modes = t.tern.sent.map((s) => s.mode);
    expect(modes).toEqual(["paste", "keys", "keys", "keys"]);
    expect(t.logs.filter((l) => l.startsWith("Sending wake-up"))).toEqual([
      `Sending wake-up to main pane 10 (state=idle_finished, attempt=1, tag=${TAG}, text_sent=0)`,
      `Sending wake-up to main pane 10 (state=idle_finished, attempt=2, tag=${TAG}, text_sent=1)`,
      `Sending wake-up to main pane 10 (state=idle_finished, attempt=3, tag=${TAG}, text_sent=1)`,
    ]);
    expect(t.logs.at(-1)).toBe("Failed to confirm wake-up message after 3 attempts.");
  });

  test("the text is pasted again when it never reached the screen", async () => {
    const t = setup({ screen: () => "> " });
    expect(await t.run()).toBe(false);
    expect(t.tern.sent.map((s) => s.mode)).toEqual(["paste", "keys", "paste", "keys", "paste", "keys"]);
  });

  test("confirmation on a later attempt stops further sends", async () => {
    let lookups = 0;
    const t = setup({ screen: () => `> ${TAG}`, hasTag: () => ++lookups > 8 });
    expect(await t.run()).toBe(true);
    expect(t.tern.sent.map((s) => s.mode)).toEqual(["paste", "keys", "keys"]);
  });

  test("confirm checks use 0.5s steps; each attempt ends with a 1s pause", async () => {
    const t = setup();
    await t.run();
    expect(t.sleeps.filter((s) => s === 1)).toHaveLength(3);
    expect(t.sleeps.filter((s) => s === 0.5)).toHaveLength(3 + 3 * 8);
  });
});
