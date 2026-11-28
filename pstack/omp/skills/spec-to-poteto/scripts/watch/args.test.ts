import { describe, expect, test } from "bun:test";
import { parseArgs, USAGE } from "./args";

const ok = (argv: string[], env: Record<string, string> = {}) => {
  const result = parseArgs(argv, env);
  if (!result.ok) throw new Error(result.message);
  return result.args;
};

describe("parseArgs", () => {
  test("defaults match the old script", () => {
    const args = ok([]);
    expect(args).toMatchObject({
      action: "run",
      detach: false,
      name: "",
      workerPane: "",
      mainPane: "",
      mainJsonl: "",
      worktree: "",
      repo: "",
      pollSec: 5,
      confirmNeeded: 2,
      settleSec: 1,
      mainWaitMax: 400,
      mainWaitStep: 3,
      startupGraceSec: 30,
    });
    expect(args.startedAt).toBeUndefined();
  });

  test("main pane and main jsonl default from TERN_PANE and PI_SESSION_FILE", () => {
    const args = ok([], { TERN_PANE: "7", PI_SESSION_FILE: "/s/main.jsonl" });
    expect(args.mainPane).toBe("7");
    expect(args.mainJsonl).toBe("/s/main.jsonl");
    const overridden = ok(["--main-pane", "9", "--main-jsonl", "/x.jsonl"], { TERN_PANE: "7" });
    expect(overridden.mainPane).toBe("9");
    expect(overridden.mainJsonl).toBe("/x.jsonl");
  });

  test("every flag is accepted", () => {
    const args = ok([
      "--detach", "--name", "demo", "--worker-pane", "12", "--main-pane", "10", "--worktree", "/w",
      "--repo", "/r", "--main-jsonl", "/m.jsonl", "--poll", "2.5", "--confirm", "3", "--settle", "0",
      "--started-at", "1700000000", "--main-wait-max", "5", "--main-wait-step", "0.5", "--startup-grace", "60",
    ]);
    expect(args).toMatchObject({
      detach: true, name: "demo", workerPane: "12", mainPane: "10", worktree: "/w", repo: "/r",
      mainJsonl: "/m.jsonl", pollSec: 2.5, confirmNeeded: 3, settleSec: 0, startedAt: 1700000000,
      mainWaitMax: 5, mainWaitStep: 0.5, startupGraceSec: 60,
    });
  });

  test("actions", () => {
    expect(ok(["--stop", "--name", "x"]).action).toBe("stop");
    expect(ok(["--check-once"]).action).toBe("check-once");
    expect(ok(["--help"]).action).toBe("help");
  });

  test("unknown flag exits 2 with the old message", () => {
    expect(parseArgs(["--bogus"], {})).toEqual({ ok: false, message: "watch-worktree: unknown flag --bogus", exitCode: 2 });
  });

  test("missing value exits 2", () => {
    const result = parseArgs(["--name"], {});
    expect(result).toMatchObject({ ok: false, exitCode: 2 });
    expect(result.ok === false && result.message).toContain("--name requires a value");
  });

  test("bad numbers exit 2", () => {
    for (const argv of [["--poll", "abc"], ["--confirm", "1.5"], ["--settle", "-1"], ["--started-at", "x"]]) {
      expect(parseArgs(argv, {})).toMatchObject({ ok: false, exitCode: 2 });
    }
  });

  test("an empty --started-at means 'now' like the old script", () => {
    expect(ok(["--started-at", ""]).startedAt).toBeUndefined();
  });

  test("usage names every action", () => {
    expect(USAGE).toContain("--stop");
    expect(USAGE).toContain("--check-once");
    expect(USAGE).toContain("--detach");
  });
});
