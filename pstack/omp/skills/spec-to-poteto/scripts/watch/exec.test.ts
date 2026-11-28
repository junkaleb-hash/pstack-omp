import { describe, expect, test } from "bun:test";
import { exec, killLiveChildren } from "./exec";

describe("exec", () => {
  test("captures stdout and the exit code", async () => {
    const result = await exec(["/bin/sh", "-c", "echo out; echo err >&2; exit 3"]);
    expect(result).toMatchObject({ code: 3, stdout: "out\n", stderr: "err\n", timedOut: false });
  });

  test("passes the environment through", async () => {
    const result = await exec(["/bin/sh", "-c", 'printf %s "$WATCH_TEST_VAR"'], { env: { WATCH_TEST_VAR: "yes", PATH: "/bin:/usr/bin" } });
    expect(result.stdout).toBe("yes");
  });

  test("a hung command is killed at the timeout and reports 124", async () => {
    const started = Date.now();
    const result = await exec(["/bin/sh", "-c", "exec sleep 30"], { timeoutMs: 200 });
    expect(result.code).toBe(124);
    expect(result.timedOut).toBe(true);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  test("a missing binary reports 127", async () => {
    expect((await exec(["/no/such/binary"])).code).toBe(127);
  });

  test("killLiveChildren stops running commands", async () => {
    const pending = exec(["/bin/sh", "-c", "exec sleep 30"]);
    await new Promise((done) => setTimeout(done, 100));
    killLiveChildren();
    const result = await pending;
    expect(result.code).not.toBe(0);
  });
});
