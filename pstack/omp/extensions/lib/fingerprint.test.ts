import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeRoot } from "../__fixtures__/fakes";
import { fingerprint } from "./fingerprint";

test("covers every extension file (lib included) and the agent definitions", () => {
	const paths = makeRoot();
	const before = fingerprint(paths);
	expect(fingerprint(paths)).toBe(before);

	writeFileSync(join(paths.extensions, "lib/scope.ts"), "// changed\n");
	const afterLib = fingerprint(paths);
	expect(afterLib).not.toBe(before);

	writeFileSync(join(paths.extensions, "new.ts"), "// added\n");
	const afterAdd = fingerprint(paths);
	expect(afterAdd).not.toBe(afterLib);

	writeFileSync(join(paths.agents, "poteto-agent.md"), "---\nname: poteto-agent\n---\nchanged\n");
	expect(fingerprint(paths)).not.toBe(afterAdd);
});

test("tests and fixtures do not count", () => {
	const paths = makeRoot();
	const before = fingerprint(paths);
	mkdirSync(join(paths.extensions, "__fixtures__"));
	writeFileSync(join(paths.extensions, "__fixtures__/fakes.ts"), "// fixture\n");
	writeFileSync(join(paths.extensions, "lib/scope.test.ts"), "// test\n");
	expect(fingerprint(paths)).toBe(before);
});

test("an unreadable directory gives a marker, not a throw", () => {
	expect(fingerprint({ extensions: "/nonexistent/x", agents: "/nonexistent/y" })).toBe("unreadable");
});
