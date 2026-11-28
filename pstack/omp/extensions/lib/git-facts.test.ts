import { expect, test } from "bun:test";
import { createFactsResolver, type GitResult, type GitRun, LOOKUP_BUDGET_MS } from "./git-facts";

interface Script {
	head?: GitResult;
	config?: GitResult;
	symref?: GitResult;
	/** Milliseconds each call takes, on the fake clock. */
	cost?: number;
}

function harness(script: Script) {
	let time = 0;
	const calls: Array<{ cwd: string; args: string[]; timeoutMs: number }> = [];
	const run: GitRun = (cwd, args, timeoutMs) => {
		calls.push({ cwd, args, timeoutMs });
		time += script.cost ?? 0;
		return args[0] === "rev-parse" ? script.head : args[0] === "config" ? script.config : script.symref;
	};
	const resolver = createFactsResolver(run, "/work/repo", { now: () => time });
	return { calls, resolver };
}

const ok = (out: string): GitResult => ({ code: 0, out });

test("reads the branch, the config and the remote's default branch", () => {
	const { resolver, calls } = harness({
		head: ok("feature/x"),
		config: ok("push.default=upstream\nbranch.feature/x.remote=origin\nbranch.feature/x.merge=refs/heads/main\nremote.origin.push=+a:b\nremote.origin.push=c:d"),
		symref: ok("origin/develop"),
	});
	expect(resolver({ dirs: [] })).toEqual({
		currentBranch: "feature/x",
		remote: "origin",
		defaultBranch: "develop",
		protectedBranches: ["main", "master", "trunk"],
		pushDefault: "upstream",
		remotePush: ["+a:b", "c:d"],
		upstreamMerge: "refs/heads/main",
		configUnreadable: false,
	});
	expect(calls.map((call) => call.cwd)).toEqual(["/work/repo", "/work/repo", "/work/repo"]);
});

test("git picks the remote: explicit, branch.<name>.pushRemote, remote.pushDefault, branch.<name>.remote, origin", () => {
	const config = "branch.b.pushremote=p1\nremote.pushdefault=p2\nbranch.b.remote=p3";
	const remote = (target: { remote?: string }, text: string) => harness({ head: ok("b"), config: ok(text), symref: undefined }).resolver({ ...target, dirs: [] }).remote;
	expect(remote({ remote: "explicit" }, config)).toBe("explicit");
	expect(remote({}, config)).toBe("p1");
	expect(remote({}, "remote.pushdefault=p2\nbranch.b.remote=p3")).toBe("p2");
	expect(remote({}, "branch.b.remote=p3")).toBe("p3");
	expect(remote({}, "")).toBe("origin");
});

test("-C directories chain from the call's cwd", () => {
	const { resolver, calls } = harness({ head: ok("b"), config: ok(""), symref: undefined });
	resolver({ dirs: ["a", "../b"] });
	expect(calls[0].cwd).toBe("/work/repo/b");
});

test("failed lookups leave their facts undefined", () => {
	const facts = harness({ head: undefined, config: undefined, symref: undefined }).resolver({ dirs: [] });
	expect(facts.currentBranch).toBeUndefined();
	expect(facts.defaultBranch).toBeUndefined();
	expect(facts.configUnreadable).toBe(true);
	const unset = harness({ head: ok("HEAD"), config: ok(""), symref: { code: 128, out: "" } }).resolver({ dirs: [] });
	expect(unset.currentBranch).toBeUndefined();
	expect(unset.defaultBranch).toBeUndefined();
	expect(unset.configUnreadable).toBe(false);
});

test("a symbolic ref that is not under the remote is ignored", () => {
	expect(harness({ head: ok("b"), config: ok(""), symref: ok("other/main") }).resolver({ dirs: [] }).defaultBranch).toBeUndefined();
});

test("every lookup of a call shares one deadline", () => {
	const { resolver, calls } = harness({ head: ok("b"), config: ok(""), symref: ok("origin/main"), cost: 2000 });
	const facts = resolver({ dirs: [] });
	// First lookup gets the whole budget, the second what is left, the third nothing: it is not even started.
	expect(calls.map((call) => call.timeoutMs)).toEqual([LOOKUP_BUDGET_MS, LOOKUP_BUDGET_MS - 2000]);
	expect(facts.defaultBranch).toBeUndefined();
	expect(facts.currentBranch).toBe("b");
});
