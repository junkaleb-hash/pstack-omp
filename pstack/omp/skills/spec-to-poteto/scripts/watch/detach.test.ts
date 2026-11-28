import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildChildArgv, spawnDetached } from "./detach";
import type { WatchConfig } from "./types";

const cfg: WatchConfig = {
  name: "demo",
  workerPane: "12",
  mainPane: "10",
  mainJsonl: "/m.jsonl",
  worktree: "/w/demo",
  repo: "/repo",
  pollSec: 5,
  confirmNeeded: 2,
  settleSec: 1,
  startedAt: 1700000000,
  mainWaitMax: 400,
  mainWaitStep: 3,
  startupGraceSec: 30,
  allowNonOmpMain: false,
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "watch-detach-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("buildChildArgv", () => {
  test("passes every setting, in the old order, without --detach", () => {
    expect(buildChildArgv("/e/watch-worktree.ts", cfg)).toEqual([
      "/e/watch-worktree.ts",
      "--name", "demo", "--worker-pane", "12", "--main-pane", "10", "--worktree", "/w/demo", "--repo", "/repo",
      "--poll", "5", "--confirm", "2", "--settle", "1", "--main-wait-max", "400", "--main-wait-step", "3",
      "--started-at", "1700000000", "--startup-grace", "30", "--main-jsonl", "/m.jsonl",
    ]);
  });
  test("--main-jsonl is omitted when empty", () => {
    expect(buildChildArgv("/e.ts", { ...cfg, mainJsonl: "" })).not.toContain("--main-jsonl");
  });
});

describe("spawnDetached", () => {
  test("starts a detached child whose output goes to the log file and whose env carries TERN_PANE/TERN_BIN", async () => {
    const entry = join(dir, "child.ts");
    writeFileSync(entry, 'console.log(JSON.stringify({ argv: process.argv.slice(2), pane: process.env.TERN_PANE, bin: process.env.TERN_BIN, pid: process.pid }));\n');
    const logFile = join(dir, "x.log");
    const pid = spawnDetached(cfg, { execPath: process.execPath, entry, logFile, ternBin: "/bin/tern", env: { PATH: process.env.PATH } });
    expect(pid).toBeGreaterThan(1);
    expect(pid).not.toBe(process.pid);

    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline && !(existsSync(logFile) && readFileSync(logFile, "utf8").includes("}"))) {
      await new Promise((done) => setTimeout(done, 50));
    }
    const out = JSON.parse(readFileSync(logFile, "utf8").trim());
    expect(out.pid).toBe(pid);
    expect(out.pane).toBe("10");
    expect(out.bin).toBe("/bin/tern");
    expect(out.argv).toEqual(buildChildArgv(entry, cfg).slice(1));
  });
});
