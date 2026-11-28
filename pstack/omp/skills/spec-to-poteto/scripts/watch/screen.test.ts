import { describe, expect, test } from "bun:test";
import { fixture } from "./__fixtures__/load";
import { hasTurnFooter, isAsking, isBusy, isPromptingOrBusy, postFooterTail, screenContainsTag } from "./screen";

describe("postFooterTail", () => {
  test("keeps only what follows the last turn footer", () => {
    expect(postFooterTail(fixture("screen-done.txt"), 4)).toBe("> ");
    expect(postFooterTail(fixture("screen-stale-asking-before-footer.txt"), 4)).toBe("  All steps complete.");
  });
  test("without a footer keeps the last N non-blank lines", () => {
    const screen = fixture("screen-no-footer.txt");
    expect(postFooterTail(screen, 2).split("\n")).toEqual(["  And more.", "  Last line."]);
    expect(postFooterTail(screen, 5).split("\n")).toHaveLength(5);
  });
  test("a footer older than the last 12 non-blank lines is ignored", () => {
    const lines = ["  1m · 1k · $1 this turn", ...Array.from({ length: 12 }, (_, i) => `line ${i}`)];
    expect(postFooterTail(lines.join("\n"), 3)).toBe("line 9\nline 10\nline 11");
  });
  test("blank screens give an empty tail", () => {
    expect(postFooterTail("", 4)).toBe("");
    expect(postFooterTail("\n  \n", 4)).toBe("");
  });
});

describe("hasTurnFooter", () => {
  test("footer among the last 6 non-blank lines", () => {
    expect(hasTurnFooter(fixture("screen-done.txt"))).toBe(true);
    expect(hasTurnFooter(fixture("screen-no-footer.txt"))).toBe(false);
    expect(hasTurnFooter(fixture("screen-busy.txt"))).toBe(false);
  });
  test("footer buried deeper than 6 lines does not count", () => {
    const lines = ["  5s · 1k · $0.01 this turn", ...Array.from({ length: 6 }, (_, i) => `after ${i}`)];
    expect(hasTurnFooter(lines.join("\n"))).toBe(false);
  });
});

describe("isAsking", () => {
  test("matches the whole line, with or without an ellipsis", () => {
    expect(isAsking("  Waiting for your answer…")).toBe(true);
    expect(isAsking("Waiting for your answer...")).toBe(true);
    expect(isAsking("Waiting for your answer")).toBe(true);
  });
  test("prose that merely mentions it does not match", () => {
    expect(isAsking('He wrote "Waiting for your answer" in prose')).toBe(false);
    expect(isAsking("")).toBe(false);
  });
  test("asking screen after its footer", () => {
    expect(isAsking(postFooterTail(fixture("screen-asking.txt"), 4))).toBe(true);
    expect(isAsking(postFooterTail(fixture("screen-done.txt"), 4))).toBe(false);
  });
});

describe("isBusy", () => {
  test.each(["●", "bg_3", "Working…", "Thinking…", "Running", "In background", "Job bg_12 is running", "Compacting…", "Compacting...", "Compacting"])(
    "busy marker %p",
    (line) => expect(isBusy(`  ${line}  `)).toBe(true),
  );
  test.each(["Running tests now", "● SQLite", "Working", "done"])("not busy %p", (line) => expect(isBusy(line)).toBe(false));
  test("busy fixture", () => {
    expect(isBusy(postFooterTail(fixture("screen-busy.txt"), 4))).toBe(true);
  });
  test("stale busy text before the footer is dropped", () => {
    expect(isBusy(postFooterTail(fixture("screen-stale-asking-before-footer.txt"), 4))).toBe(false);
  });
});

describe("isPromptingOrBusy", () => {
  test("pickers and key hints", () => {
    expect(isPromptingOrBusy(postFooterTail(fixture("screen-picker.txt"), 4))).toBe(true);
    expect(isPromptingOrBusy("Pick one. Enter to select · Esc to cancel")).toBe(true);
    expect(isPromptingOrBusy("hint: ↑/↓ to move, Esc to cancel")).toBe(true);
  });
  test("asking and busy count", () => {
    expect(isPromptingOrBusy("Working…")).toBe(true);
    expect(isPromptingOrBusy("Waiting for your answer…")).toBe(true);
  });
  test("an idle prompt does not", () => {
    expect(isPromptingOrBusy("> ")).toBe(false);
    expect(isPromptingOrBusy("")).toBe(false);
  });
});

test("screenContainsTag finds a tag wrapped across lines", () => {
  const screen = fixture("screen-wrapped-tag.txt");
  expect(screenContainsTag(screen, "[poteto-watch:demo:w123-101500]")).toBe(true);
  expect(screenContainsTag(screen, "[poteto-watch:demo:w999-000000]")).toBe(false);
});
