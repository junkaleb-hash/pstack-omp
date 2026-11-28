import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { waitForPidFile } from "./detach-handshake";

let dir: string;
let pidFile: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "watch-handshake-"));
  pidFile = join(dir, "demo.pid");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Fake clock: every sleep advances time, so tests need no real waiting. */
function clock() {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => void (t += ms) };
}

describe("waitForPidFile", () => {
  test("ready as soon as the pid file names the child", async () => {
    writeFileSync(pidFile, "4242\n");
    expect(await waitForPidFile(pidFile, 4242, { isAlive: () => true, ...clock() })).toBe("ready");
  });

  test("polls until the child writes the file", async () => {
    const c = clock();
    let polls = 0;
    const result = await waitForPidFile(pidFile, 4242, {
      isAlive: () => true,
      now: c.now,
      sleep: async (ms) => {
        await c.sleep(ms);
        if (++polls === 3) writeFileSync(pidFile, "4242\n");
      },
    });
    expect(result).toBe("ready");
    expect(polls).toBe(3);
  });

  test("a pid file naming another process does not count", async () => {
    writeFileSync(pidFile, "9999\n");
    expect(await waitForPidFile(pidFile, 4242, { isAlive: () => true, timeoutMs: 100, ...clock() })).toBe("timeout");
  });

  test("a child that is already gone without a pid file is 'exited'", async () => {
    expect(await waitForPidFile(pidFile, 4242, { isAlive: () => false, ...clock() })).toBe("exited");
  });

  test("a child that registered and then exited is still 'ready'", async () => {
    writeFileSync(pidFile, "4242\n");
    expect(await waitForPidFile(pidFile, 4242, { isAlive: () => false, ...clock() })).toBe("ready");
  });

  test("a child that is alive but never registers times out", async () => {
    const result = await waitForPidFile(pidFile, 4242, { isAlive: () => true, timeoutMs: 500, pollMs: 100, ...clock() });
    expect(result).toBe("timeout");
  });
});
