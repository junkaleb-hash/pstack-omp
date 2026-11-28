import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fakeTern, fixture, LIVE, type FakeTernSpec } from "./__fixtures__/load";
import { mainPaneReady } from "./main-ready";
import type { JsonlState } from "./types";

const base = { mainPane: "10", mainJsonl: "", allowNonOmpMain: false };

const ready = (spec: FakeTernSpec, input = base, jsonl: JsonlState = "idle_finished") =>
  mainPaneReady({ tern: fakeTern({ screen: "> ", ...spec }), session: { jsonlState: () => jsonl } }, input);

describe("mainPaneReady", () => {
  test("idle main pane is ready", async () => {
    expect(await ready({})).toEqual({ ready: true });
  });
  test("a pane that is not live is gone", async () => {
    expect(await ready({ meta: { ...LIVE, status: "missing" } })).toEqual({ ready: false, kind: "gone", reason: "pane=missing" });
    expect(await ready({ meta: { ...LIVE, status: "exited" } })).toMatchObject({ kind: "gone", reason: "pane=exited" });
  });
  test("a plain shell is never a target", async () => {
    expect(await ready({ foreground: "shell" })).toEqual({ ready: false, kind: "shell", reason: "foreground=shell" });
  });
  test("tern working=true is busy", async () => {
    expect(await ready({ meta: { ...LIVE, working: "true" } })).toEqual({ ready: false, kind: "busy", reason: "tern_working=true" });
  });
  test("main session jsonl running or asking is busy", async () => {
    const dir = mkdtempSync(join(tmpdir(), "watch-main-"));
    try {
      const file = join(dir, "main.jsonl");
      writeFileSync(file, "{}\n");
      expect(await ready({}, { ...base, mainJsonl: file }, "running")).toEqual({ ready: false, kind: "busy", reason: "main_jsonl=running" });
      expect(await ready({}, { ...base, mainJsonl: file }, "waiting_for_answer")).toMatchObject({ reason: "main_jsonl=waiting_for_answer" });
      expect(await ready({}, { ...base, mainJsonl: file }, "idle_finished")).toEqual({ ready: true });
      // A jsonl path that does not exist is ignored.
      expect(await ready({}, { ...base, mainJsonl: join(dir, "missing.jsonl") }, "running")).toEqual({ ready: true });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  test("the session file Tern reports beats --main-jsonl", async () => {
    const dir = mkdtempSync(join(tmpdir(), "watch-main-"));
    try {
      const file = join(dir, "tern.jsonl");
      writeFileSync(file, "{}\n");
      const result = await ready({ meta: { ...LIVE, sessionFile: file } }, { ...base, mainJsonl: "/nonexistent" }, "running");
      expect(result).toMatchObject({ ready: false, reason: "main_jsonl=running" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  test("a busy, asking or picker screen is not ready", async () => {
    expect(await ready({ screen: fixture("screen-busy.txt") })).toEqual({ ready: false, kind: "busy", reason: "screen_prompt_or_busy" });
    expect(await ready({ screen: fixture("screen-asking.txt") })).toMatchObject({ reason: "screen_prompt_or_busy" });
    expect(await ready({ screen: fixture("screen-picker.txt") })).toMatchObject({ reason: "screen_prompt_or_busy" });
  });
  test("a finished turn on screen is ready", async () => {
    expect(await ready({ screen: fixture("screen-done.txt") })).toEqual({ ready: true });
  });
  test("a failed capture counts as an empty, ready screen", async () => {
    expect(await ready({ screen: null })).toEqual({ ready: true });
  });
  test("allowNonOmpMain skips the OMP-only checks but still reads the screen", async () => {
    const input = { ...base, allowNonOmpMain: true };
    const shell = fakeTern({ foreground: "shell", meta: { ...LIVE, working: "true" }, screen: "$ " });
    expect(await mainPaneReady({ tern: shell, session: { jsonlState: () => "running" } }, input)).toEqual({ ready: true });
    expect(shell.calls.some((c) => c.startsWith("fg:"))).toBe(false);
    expect(await ready({ screen: fixture("screen-busy.txt") }, input)).toMatchObject({ ready: false });
  });
});
