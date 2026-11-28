import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixture, fixturePath } from "./__fixtures__/load";
import { createSessionReader } from "./session";
import { encodeDir, sessionRoots } from "./session-paths";

let home: string;
beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), "watch-home-")));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

const STARTED = 1_700_000_000;

/** Copy a fixture into `<root>/<dir>/<file>` with a given mtime (epoch seconds). */
function place(root: string, dir: string, file: string, source: string, mtimeSec: number): string {
  const folder = join(root, dir);
  mkdirSync(folder, { recursive: true });
  const target = join(folder, file);
  copyFileSync(fixturePath(source), target);
  utimesSync(target, mtimeSec, mtimeSec);
  return target;
}

describe("encodeDir", () => {
  test("paths under home, home itself, foreign paths and root", () => {
    expect(encodeDir("/Users/u/code/app", "/Users/u")).toBe("-code-app");
    expect(encodeDir("/Users/u/", "/Users/u")).toBe("-");
    expect(encodeDir("/work/demo/wt", "/Users/u")).toBe("--work-demo-wt--");
    expect(encodeDir("/", "/Users/u")).toBe("----");
  });
});

describe("sessionRoots", () => {
  test("default root first, then profiles in sorted order; missing dirs skipped", () => {
    mkdirSync(join(home, ".omp/profiles/b/agent/sessions"), { recursive: true });
    mkdirSync(join(home, ".omp/profiles/a/agent/sessions"), { recursive: true });
    mkdirSync(join(home, ".omp/profiles/c/agent"), { recursive: true });
    expect(sessionRoots(home)).toEqual([
      join(home, ".omp/profiles/a/agent/sessions"),
      join(home, ".omp/profiles/b/agent/sessions"),
    ]);
    mkdirSync(join(home, ".omp/agent/sessions"), { recursive: true });
    expect(sessionRoots(home)[0]).toBe(join(home, ".omp/agent/sessions"));
    expect(sessionRoots(home)).toHaveLength(3);
  });
});

describe("jsonlState", () => {
  test("an explicit session file wins", () => {
    const reader = createSessionReader(home);
    expect(reader.jsonlState(fixturePath("session-asking.jsonl"), "", 0)).toBe("waiting_for_answer");
  });

  test("nothing to look at is unknown", () => {
    expect(createSessionReader(home).jsonlState("", "", 0)).toBe("unknown");
    expect(createSessionReader(home).jsonlState("/no/such.jsonl", "", 0)).toBe("unknown");
  });

  test("finds the newest session in the worktree folder of the default root", () => {
    const wt = join(home, "code", "wt");
    mkdirSync(wt, { recursive: true });
    const dir = encodeDir(realpathSync(wt), home);
    place(join(home, ".omp/agent/sessions"), dir, "old.jsonl", "session-running-user.jsonl", STARTED + 10);
    place(join(home, ".omp/agent/sessions"), dir, "new.jsonl", "session-finished.jsonl", STARTED + 20);
    expect(createSessionReader(home).jsonlState("", wt, STARTED)).toBe("idle_finished");
  });

  test("sessions older than the launch (minus 5s) are ignored", () => {
    const wt = join(home, "code", "wt");
    mkdirSync(wt, { recursive: true });
    place(join(home, ".omp/agent/sessions"), encodeDir(realpathSync(wt), home), "stale.jsonl", "session-finished.jsonl", STARTED - 100);
    expect(createSessionReader(home).jsonlState("", wt, STARTED)).toBe("unknown");
    utimesSync(join(home, ".omp/agent/sessions", encodeDir(realpathSync(wt), home), "stale.jsonl"), STARTED - 3, STARTED - 3);
    expect(createSessionReader(home).jsonlState("", wt, STARTED)).toBe("idle_finished");
  });

  test("profile session roots are searched and the newest across roots wins", () => {
    const wt = join(home, "code", "wt");
    mkdirSync(wt, { recursive: true });
    const dir = encodeDir(realpathSync(wt), home);
    place(join(home, ".omp/agent/sessions"), dir, "a.jsonl", "session-finished.jsonl", STARTED + 10);
    place(join(home, ".omp/profiles/work/agent/sessions"), dir, "b.jsonl", "session-asking.jsonl", STARTED + 30);
    expect(createSessionReader(home).jsonlState("", wt, STARTED)).toBe("waiting_for_answer");
  });

  test("falls back to scanning recent folders by the session header cwd", () => {
    const wt = join(home, "elsewhere", "feat");
    mkdirSync(wt, { recursive: true });
    // Same cwd the fixture header carries, so rewrite the header for this temp worktree.
    const root = join(home, ".omp/agent/sessions");
    const folder = join(root, "unrelated-folder-name");
    mkdirSync(folder, { recursive: true });
    const body = fixture("session-finished.jsonl").replace("/work/demo/worktrees/feat", realpathSync(wt));
    const file = join(folder, "s.jsonl");
    writeFileSync(file, body);
    utimesSync(file, STARTED + 5, STARTED + 5);
    utimesSync(folder, STARTED + 5, STARTED + 5);
    expect(createSessionReader(home).jsonlState("", wt, STARTED)).toBe("idle_finished");

    // A folder whose header cwd differs is not picked.
    const other = join(home, "elsewhere", "other");
    mkdirSync(other, { recursive: true });
    expect(createSessionReader(home).jsonlState("", other, STARTED)).toBe("unknown");
  });
});

describe("mainJsonlHasTag", () => {
  const TAG = "[poteto-watch:demo:w1-000000]";

  test("explicit session file containing the tag", () => {
    const file = join(home, "main.jsonl");
    writeFileSync(file, `${fixture("session-finished.jsonl")}{"text":"${TAG}"}\n`);
    expect(createSessionReader(home).mainJsonlHasTag(file, "", TAG)).toBe(true);
    expect(createSessionReader(home).mainJsonlHasTag(file, "", "[poteto-watch:other:w2-000000]")).toBe(false);
  });

  test("nothing given is false", () => {
    expect(createSessionReader(home).mainJsonlHasTag("", "", TAG)).toBe(false);
  });

  test("falls back to the 5 newest sessions of the repo's folder", () => {
    const repo = join(home, "code", "app");
    mkdirSync(repo, { recursive: true });
    const dir = encodeDir(realpathSync(repo), home);
    const root = join(home, ".omp/agent/sessions");
    // Six sessions; the tagged one is the oldest, so it falls outside the newest five.
    const tagged = place(root, dir, "tagged.jsonl", "session-finished.jsonl", STARTED);
    for (let i = 1; i <= 5; i++) place(root, dir, `s${i}.jsonl`, "session-finished.jsonl", STARTED + i);
    writeFileSync(tagged, `${TAG}\n`);
    utimesSync(tagged, STARTED, STARTED);
    expect(createSessionReader(home).mainJsonlHasTag("", repo, TAG)).toBe(false);
    utimesSync(tagged, STARTED + 100, STARTED + 100);
    expect(createSessionReader(home).mainJsonlHasTag("", repo, TAG)).toBe(true);
  });

  test("only the last 256 KiB are searched", () => {
    const file = join(home, "main.jsonl");
    writeFileSync(file, `${TAG}\n${"x".repeat(300_000)}\n`);
    expect(createSessionReader(home).mainJsonlHasTag(file, "", TAG)).toBe(false);
  });
});
