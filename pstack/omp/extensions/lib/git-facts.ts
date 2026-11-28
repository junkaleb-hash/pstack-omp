/**
 * Looks up the git facts the policy classifier needs for a push: the current branch, where git would send a push that names no
 * refspec (`remote.<name>.push`, `push.default`, `branch.<name>.remote/merge`), and the remote's default branch.
 * Every lookup of one tool call shares a single deadline, so several slow or hung git processes cannot stall the call.
 * A lookup that fails leaves its fact undefined; the classifier treats what it cannot establish as needing confirmation.
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { DEFAULT_PROTECTED, type GitFacts, type PushTarget } from "./policy";

/** `code` is git's exit status; undefined when git could not run or hit the timeout. */
export type GitResult = { code: number; out: string } | undefined;
/** Runs `git <args>` in `cwd`, giving up after `timeoutMs`. */
export type GitRun = (cwd: string, args: string[], timeoutMs: number) => GitResult;

/** Total time one tool call may spend on git lookups. */
export const LOOKUP_BUDGET_MS = 3000;

export const runGit: GitRun = (cwd, args, timeoutMs) => {
	const run = spawnSync("git", args, { cwd, encoding: "utf8", timeout: timeoutMs, stdio: ["ignore", "pipe", "ignore"] });
	return run.status === null ? undefined : { code: run.status, out: run.stdout.trim() };
};

/** `git config --list` output as key -> every value, in file order. Keys keep git's normal form (`branch.main.remote`, `push.default`). */
function parseConfig(text: string): Map<string, string[]> {
	const config = new Map<string, string[]>();
	for (const line of text.split("\n")) {
		const eq = line.indexOf("=");
		if (eq <= 0) continue;
		const key = line.slice(0, eq);
		config.set(key, [...(config.get(key) ?? []), line.slice(eq + 1)]);
	}
	return config;
}

/**
 * A resolver for one tool call; `now` is injectable for tests. Facts are looked up in the directory the push runs in
 * (the call's cwd, moved by every `git -C`).
 */
export function createFactsResolver(run: GitRun, cwd: string, options: { budgetMs?: number; now?: () => number } = {}) {
	const now = options.now ?? Date.now;
	const deadline = now() + (options.budgetMs ?? LOOKUP_BUDGET_MS);
	return (target: PushTarget): GitFacts => {
		const dir = target.dirs.reduce((from, next) => resolve(from, next), cwd);
		const git = (args: string[]): GitResult => {
			const left = deadline - now();
			return left > 0 ? run(dir, args, left) : undefined;
		};

		const head = git(["rev-parse", "--abbrev-ref", "HEAD"]);
		// A detached HEAD reports "HEAD": no branch.
		const currentBranch = head?.code === 0 && head.out !== "HEAD" && head.out !== "" ? head.out : undefined;
		const listed = git(["config", "--list"]);
		const config = parseConfig(listed?.code === 0 ? listed.out : "");
		const last = (key: string) => config.get(key)?.at(-1);
		const branchKey = (name: string) => (currentBranch === undefined ? undefined : last(`branch.${currentBranch}.${name}`));

		// git's own order for a push that names no remote.
		const remote = target.remote ?? branchKey("pushremote") ?? last("remote.pushdefault") ?? branchKey("remote") ?? "origin";
		const originHead = git(["symbolic-ref", "--short", `refs/remotes/${remote}/HEAD`]);
		const prefix = `${remote}/`;
		return {
			currentBranch,
			remote,
			defaultBranch: originHead?.code === 0 && originHead.out.startsWith(prefix) ? originHead.out.slice(prefix.length) : undefined,
			protectedBranches: DEFAULT_PROTECTED,
			pushDefault: last("push.default"),
			remotePush: config.get(`remote.${remote}.push`),
			upstreamMerge: branchKey("merge"),
			configUnreadable: listed?.code !== 0,
		};
	};
}
