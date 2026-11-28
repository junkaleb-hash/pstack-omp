import { describe, expect, test } from "bun:test";
import { AGENT_NAMES, type FakeEntry, makeCtx, makePi, makeRoot, skillPrompt } from "./__fixtures__/fakes";
import type { GitResult, GitRun } from "./lib/git-facts";
import { createPstackPolicy } from "./pstack-policy";

const paths = makeRoot();
const modeOn: FakeEntry = { type: "custom", customType: "pstack.mode", data: { on: true } };
const delegateInit: FakeEntry = { type: "session_init", agent: AGENT_NAMES[0] };
const FORCE_MAIN = "git push --force origin main";

interface GitScript {
	/** `git rev-parse --abbrev-ref HEAD` output; undefined = the lookup failed. */
	head?: string;
	/** `git config --list` output; undefined = the lookup failed. */
	config?: string;
	/** `git symbolic-ref --short refs/remotes/<remote>/HEAD` output; undefined = the ref is not set. */
	symref?: string;
}

/** A fake git: answers the three lookups from a script and records every call. */
function fakeGit(script: GitScript = { head: "feature/x", config: "", symref: "origin/develop" }) {
	const calls: Array<{ cwd: string; args: string[]; timeoutMs: number }> = [];
	const run: GitRun = (cwd, args, timeoutMs) => {
		calls.push({ cwd, args, timeoutMs });
		const answer = (out: string | undefined, failure: number): GitResult => (out === undefined ? (failure === 0 ? undefined : { code: failure, out: "" }) : { code: 0, out });
		if (args[0] === "rev-parse") return answer(script.head, 0);
		if (args[0] === "config") return answer(script.config, 0);
		return answer(script.symref, 128);
	};
	return { run, calls };
}

async function run(options: { branch: FakeEntry[]; kind?: "main" | "sub"; hasUI?: boolean; confirm?: boolean; command: string; cwd?: string; toolName?: string }, git = fakeGit()) {
	const fake = makePi(options.branch);
	createPstackPolicy(paths, git.run)(fake.pi as never);
	const ctx = makeCtx({ kind: options.kind, hasUI: options.hasUI, confirm: options.confirm, branch: options.branch });
	const input: Record<string, unknown> = { command: options.command };
	if (options.cwd) input.cwd = options.cwd;
	const result = (await fake.emit("tool_call", ctx, { toolName: options.toolName ?? "bash", toolCallId: "1", input })) as { block?: boolean; reason?: string } | undefined;
	return { result, ctx, git };
}

const blocked = async (command: string, git = fakeGit(), branch: FakeEntry[] = [modeOn]) => (await run({ branch, command, hasUI: false }, git)).result?.block === true;

describe("out of scope", () => {
	test("a session that is not in pstack scope is never blocked or asked", async () => {
		for (const command of [FORCE_MAIN, "git push origin :main", "gh repo delete x --yes", "g'i't push -f origin main"]) {
			const { result, ctx, git } = await run({ branch: [], command });
			expect(result).toBeUndefined();
			expect(ctx.ui.confirms).toEqual([]);
			expect(git.calls).toEqual([]);
		}
	});

	test("poteto-mode switched off again is out of scope", async () => {
		const { result } = await run({ branch: [modeOn, { type: "custom", customType: "pstack.mode", data: { on: false } }], command: FORCE_MAIN });
		expect(result).toBeUndefined();
	});

	test("a subagent that is not one of this package's agents is out of scope", async () => {
		const { result } = await run({ branch: [{ type: "session_init", agent: "reviewer" }], kind: "sub", command: FORCE_MAIN });
		expect(result).toBeUndefined();
	});

	test("other tools and ordinary commands are left alone inside scope", async () => {
		expect((await run({ branch: [modeOn], command: FORCE_MAIN, toolName: "read" })).result).toBeUndefined();
		const plain = await run({ branch: [modeOn], command: "git push origin feature/x && git log --all" });
		expect(plain.result).toBeUndefined();
		expect(plain.ctx.ui.confirms).toEqual([]);
		expect(plain.git.calls).toEqual([]);
	});
});

describe("main session with a UI", () => {
	test("yes allows this one call, and the dialog names the exact command", async () => {
		const { result, ctx } = await run({ branch: [modeOn], command: FORCE_MAIN, confirm: true });
		expect(result).toBeUndefined();
		expect(ctx.ui.confirms).toHaveLength(1);
		expect(ctx.ui.confirms[0][1]).toContain(FORCE_MAIN);
	});

	test("no blocks", async () => {
		const { result, ctx } = await run({ branch: [modeOn], command: FORCE_MAIN, confirm: false });
		expect(result?.block).toBe(true);
		expect(result?.reason).toContain("declined");
		expect(ctx.ui.confirms).toHaveLength(1);
	});

	test("a window running a pstack skill is in scope", async () => {
		const grill = skillPrompt("poteto-grill", `${paths.skills}/poteto-grill/SKILL.md`);
		const { result, ctx } = await run({ branch: [grill], command: "gh repo delete owner/name", confirm: false });
		expect(result?.block).toBe(true);
		expect(ctx.ui.confirms).toHaveLength(1);
	});

	test("each call asks again", async () => {
		const first = await run({ branch: [modeOn], command: FORCE_MAIN, confirm: true });
		const second = await run({ branch: [modeOn], command: "git push origin :main", confirm: false });
		expect(first.result).toBeUndefined();
		expect(second.result?.block).toBe(true);
	});

	test("an unverifiable force-push asks, and the dialog says why", async () => {
		const git = fakeGit({ head: "feature/x", config: "", symref: undefined });
		const { result, ctx } = await run({ branch: [modeOn], command: "git push --force-with-lease origin feature/x", confirm: true }, git);
		expect(result).toBeUndefined();
		expect(ctx.ui.confirms).toHaveLength(1);
		expect(ctx.ui.confirms[0][1]).toContain("refs/remotes/origin/HEAD");
	});
});

describe("subagent or no UI", () => {
	test("a pstack subagent is blocked with a reason, without a dialog", async () => {
		const { result, ctx } = await run({ branch: [delegateInit], kind: "sub", command: FORCE_MAIN, confirm: true });
		expect(result?.block).toBe(true);
		expect(result?.reason).toContain("pause list");
		expect(result?.reason).toContain("BLOCKED");
		expect(ctx.ui.confirms).toEqual([]);
	});

	test("a main session without a UI is blocked", async () => {
		const { result, ctx } = await run({ branch: [modeOn], hasUI: false, command: "git push origin :main", confirm: true });
		expect(result?.block).toBe(true);
		expect(ctx.ui.confirms).toEqual([]);
	});
});

describe("the command is judged after parsing, not by its raw text", () => {
	test.each(["g'i't push -f origin main", "g\\it push -f origin main", 'gi""t push -f origin main', "git \\\n push -f origin main", "'gh' repo delete x"])("%s", async (command) => {
		expect(await blocked(command)).toBe(true);
	});

	test("here-doc bodies and dry runs are not blocked", async () => {
		expect(await blocked("cat <<EOF\ngit push -f origin main\nEOF")).toBe(false);
		expect(await blocked("git push --dry-run -f origin main")).toBe(false);
	});
});

describe("git lookups", () => {
	test("run in the call's cwd, share one deadline, and resolve the remote's default branch", async () => {
		const git = fakeGit({ head: "feature/x", config: "", symref: "origin/develop" });
		expect(await blocked("git push -f origin develop", git)).toBe(true);
		const { calls } = git;
		expect(calls.map((call) => call.args[0])).toEqual(["rev-parse", "config", "symbolic-ref"]);
		expect(calls.every((call) => call.cwd === "/work/repo")).toBe(true);
		expect(calls[2].args).toEqual(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
		for (const call of calls) expect(call.timeoutMs).toBeGreaterThan(0);
		// One budget for the whole call: a later lookup never gets more time than an earlier one.
		expect(calls[0].timeoutMs).toBeLessThanOrEqual(3000);
		expect(calls[2].timeoutMs).toBeLessThanOrEqual(calls[0].timeoutMs);
	});

	test("the tool input's cwd moves the lookup directory", async () => {
		const git = fakeGit({ head: "main", config: "", symref: "origin/main" });
		const { result } = await run({ branch: [modeOn], command: "git push -f", hasUI: false, cwd: "sub/dir" }, git);
		expect(result?.block).toBe(true);
		expect(git.calls[0].cwd).toBe("/work/repo/sub/dir");
	});

	test("git -C moves the lookup directory", async () => {
		const git = fakeGit({ head: "main", config: "", symref: "origin/main" });
		expect(await blocked("git -C ../other push -f", git)).toBe(true);
		expect(git.calls[0].cwd).toBe("/work/other");
	});

	test("failed lookups never clear a forced push or a delete", async () => {
		const failing = () => fakeGit({ head: undefined, config: undefined, symref: undefined });
		expect(await blocked("git push -f origin main", failing())).toBe(true);
		expect(await blocked("git push -f origin feature/x", failing())).toBe(true);
		expect(await blocked("git push -f", failing())).toBe(true);
		expect(await blocked("git push origin :old", failing())).toBe(true);
		// ...but an ordinary push never needs git at all.
		const git = failing();
		expect(await blocked("git push origin feature/x", git)).toBe(false);
		expect(git.calls).toEqual([]);
	});

	test("a missing refs/remotes/<remote>/HEAD is not a clean bill", async () => {
		const git = fakeGit({ head: "feature/x", config: "", symref: undefined });
		expect(await blocked("git push -f origin feature/x", git)).toBe(true);
		expect(await blocked("git push origin feature/x", git)).toBe(false);
	});
});

describe("where a push without a refspec goes", () => {
	test("push.default upstream follows branch.<current>.merge", async () => {
		const config = "push.default=upstream\nbranch.feature/x.remote=origin\nbranch.feature/x.merge=refs/heads/main";
		expect(await blocked("git push -f", fakeGit({ head: "feature/x", config, symref: "origin/main" }))).toBe(true);
	});

	test("the default simple mode uses the current branch", async () => {
		const config = "branch.feature/x.remote=origin\nbranch.feature/x.merge=refs/heads/main";
		expect(await blocked("git push -f", fakeGit({ head: "feature/x", config, symref: "origin/main" }))).toBe(false);
		expect(await blocked("git push -f", fakeGit({ head: "main", config, symref: "origin/main" }))).toBe(true);
	});

	test("remote.<name>.push is used, and branch.<current>.pushRemote picks the remote", async () => {
		const git = fakeGit({
			head: "feature/x",
			config: "branch.feature/x.pushremote=fork\nremote.pushdefault=other\nremote.fork.push=+refs/heads/feature/x:refs/heads/main",
			symref: "fork/main",
		});
		expect(await blocked("git push", git)).toBe(true);
		expect(git.calls.at(-1)?.args).toEqual(["symbolic-ref", "--short", "refs/remotes/fork/HEAD"]);
	});

	test("a plain push whose config does not force passes", async () => {
		expect(await blocked("git push", fakeGit({ head: "feature/x", config: "push.default=current", symref: "origin/main" }))).toBe(false);
	});

	test("push.default matching with a forced push needs confirmation", async () => {
		expect(await blocked("git push -f", fakeGit({ head: "feature/x", config: "push.default=matching", symref: "origin/main" }))).toBe(true);
	});
});
