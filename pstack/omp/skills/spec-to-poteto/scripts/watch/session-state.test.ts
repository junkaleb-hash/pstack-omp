import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixture, fixturePath } from "./__fixtures__/load";
import { classifyLines, readSessionState } from "./session-state";
import type { JsonlState } from "./types";

const lines = (name: string) => fixture(name).split("\n").filter(Boolean);

describe("classifyLines", () => {
  test.each<[string, JsonlState]>([
    ["session-finished.jsonl", "idle_finished"],
    ["session-running-tooluse.jsonl", "running"],
    ["session-running-user.jsonl", "running"],
    ["session-running-custom-message.jsonl", "running"],
    ["session-asking.jsonl", "waiting_for_answer"],
    ["session-error.jsonl", "idle_error"],
    ["session-aborted.jsonl", "idle_error"],
    ["session-exit.jsonl", "exited_to_shell"],
    ["session-only-ignored.jsonl", "unknown"],
  ])("%s → %s", (name, expected) => {
    expect(classifyLines(lines(name))).toBe(expected);
  });

  test("trailing ignored records and unparsable lines are skipped", () => {
    const input = [
      '{"type":"message","message":{"role":"assistant","stopReason":"stop","content":[]}}',
      "this is not json",
      '{"type":"model_usage"}',
      "42",
      '{"type":"custom","customType":"something_else"}',
    ];
    expect(classifyLines(input)).toBe("idle_finished");
  });

  test("a tool call without stopReason toolUse still means running", () => {
    expect(
      classifyLines(['{"type":"message","message":{"role":"assistant","stopReason":"stop","content":[{"type":"toolCall"}]}}']),
    ).toBe("running");
  });

  test("tool_execution_start for another tool is running", () => {
    expect(classifyLines(['{"type":"custom","customType":"tool_execution_start","data":{"toolName":"bash"}}'])).toBe("running");
    expect(classifyLines(['{"type":"custom","customType":"tool_execution_start"}'])).toBe("running");
  });

  test("empty input is unknown", () => {
    expect(classifyLines([])).toBe("unknown");
  });
});

describe("readSessionState", () => {
  const dir = mkdtempSync(join(tmpdir(), "watch-state-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  test("reads a fixture file", () => {
    expect(readSessionState(fixturePath("session-asking.jsonl"))).toBe("waiting_for_answer");
  });

  test("missing and empty files are unknown", () => {
    expect(readSessionState(join(dir, "nope.jsonl"))).toBe("unknown");
    const empty = join(dir, "empty.jsonl");
    writeFileSync(empty, "");
    expect(readSessionState(empty)).toBe("unknown");
  });

  test("a record larger than the first 64 KiB chunk is still found", () => {
    const big = JSON.stringify({
      type: "message",
      message: { role: "assistant", stopReason: "stop", content: [{ type: "text", text: "x".repeat(300_000) }] },
    });
    const file = join(dir, "big.jsonl");
    writeFileSync(file, `${fixture("session-header.jsonl")}${big}\n`);
    expect(readSessionState(file)).toBe("idle_finished");
  });

  test("a cut first line of a partial read is dropped, older lines are consulted", () => {
    const filler = JSON.stringify({ type: "model_usage", pad: "p".repeat(200_000) });
    const file = join(dir, "padded.jsonl");
    writeFileSync(
      file,
      `{"type":"message","message":{"role":"user","content":[]}}\n${filler}\n${filler}\n`,
    );
    expect(readSessionState(file)).toBe("running");
  });
});
