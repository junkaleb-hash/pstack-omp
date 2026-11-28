import { describe, expect, test } from "bun:test";
import { fixture } from "./__fixtures__/load";
import { foregroundKindFromProcess, paneStateFromLs, parseInspectMeta, parsePaneId } from "./tern-parse";

describe("paneStateFromLs", () => {
  const ls = fixture("tern-ls.json");
  test("live, exited and missing blocks", () => {
    expect(paneStateFromLs(ls, "12")).toBe("live");
    expect(paneStateFromLs(ls, "13")).toBe("exited");
    expect(paneStateFromLs(ls, "99")).toBe("missing");
  });
  test("garbage and non-numeric ids are missing", () => {
    expect(paneStateFromLs("not json", "12")).toBe("missing");
    expect(paneStateFromLs("", "12")).toBe("missing");
    expect(paneStateFromLs(ls, "abc")).toBe("missing");
  });
});

describe("parseInspectMeta", () => {
  const inspect = fixture("tern-inspect.json");
  test("working pane with session file", () => {
    expect(parseInspectMeta(inspect, "12")).toEqual({ status: "live", working: "true", sessionFile: "/sessions/worker-running.jsonl" });
  });
  test("idle pane", () => {
    expect(parseInspectMeta(inspect, "10")).toEqual({ status: "live", working: "false", sessionFile: "/sessions/main.jsonl" });
  });
  test("missing working key is unknown, missing session file is empty", () => {
    expect(parseInspectMeta(inspect, "15")).toEqual({ status: "live", working: "unknown", sessionFile: "" });
  });
  test("pane with an exit status is exited", () => {
    expect(parseInspectMeta(inspect, "16")).toMatchObject({ status: "exited", working: "false", sessionFile: "" });
  });
  test("a block-only match uses the block state", () => {
    expect(parseInspectMeta(inspect, "13")).toEqual({ status: "exited", working: "unknown", sessionFile: "" });
    expect(parseInspectMeta(inspect, "14")).toEqual({ status: "exited", working: "unknown", sessionFile: "" });
  });
  test("unknown pane is missing", () => {
    expect(parseInspectMeta(inspect, "99")).toEqual({ status: "missing", working: "unknown", sessionFile: "" });
  });
  test("unusable output returns null so the caller falls back to ls", () => {
    expect(parseInspectMeta("oops", "12")).toBeNull();
    expect(parseInspectMeta("[]", "12")).toBeNull();
    expect(parseInspectMeta(inspect, "x")).toBeNull();
  });
});

describe("foregroundKindFromProcess", () => {
  const kind = (name: string) => foregroundKindFromProcess(fixture(name));
  test("omp by name, by /omp/versions/ path, and by wrapper names", () => {
    expect(kind("process-omp.json")).toBe("omp");
    expect(kind("process-omp-versions.json")).toBe("omp");
    expect(kind("process-omp-wrapper.json")).toBe("omp");
    expect(kind("process-omp-profile-wrapper.json")).toBe("omp");
  });
  test("shell, other and unknown", () => {
    expect(kind("process-shell.json")).toBe("shell");
    expect(kind("process-other.json")).toBe("other");
    expect(kind("process-none.json")).toBe("unknown");
    expect(foregroundKindFromProcess("garbage")).toBe("unknown");
  });
  test("an /omp/ path segment anywhere in argv counts", () => {
    expect(foregroundKindFromProcess('{"foreground":{"name":"bun","argv":["bun","/home/u/.omp/x"]}}')).toBe("other");
    expect(foregroundKindFromProcess('{"foreground":{"name":"bun","argv":["bun","/opt/omp/cli.js"]}}')).toBe("omp");
  });
  test("names that merely start with omp are not wrappers", () => {
    expect(foregroundKindFromProcess('{"foreground":{"name":"x","argv":["ompfoo"]}}')).toBe("other");
  });
});

test("parsePaneId", () => {
  expect(parsePaneId("12")).toBe(12);
  expect(parsePaneId("a")).toBeNull();
});
