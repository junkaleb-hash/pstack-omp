/**
 * Classifier for the part of pstack's pause list that has a command shape. poteto-mode says to always pause for irreversible
 * writes: force-push to shared branches, deploys, data deletion, customer messages. Only two items can be recognised from a
 * command line, so only they are here:
 * - force-push to a protected branch, and deleting a protected remote branch (git push);
 * - deleting a whole GitHub repository (`gh repo delete`).
 * Deploys, data deletion and customer messages have no generic command shape (every project deploys, deletes and notifies
 * differently), so they stay prompt-only: the skill tells the agent to pause, and nothing here can enforce it.
 *
 * Pure: git facts come in as arguments. A push without a refspec goes where git would send it (`remote.<name>.push`, then
 * `push.default`), not just to the current branch. Whatever cannot be established counts as needing confirmation: an unknown
 * destination, a remote default branch that could not be looked up (so no branch can be shown not to be it), unreadable config.
 * Limits: the command is analysed as written. `cd x && git push` is not followed (the push is judged against the facts for the
 * call's own directory), git aliases and shell variables are opaque (a forced push to a destination the shell computes counts
 * as protected), and `--forc` style abbreviated long options are not recognised.
 */
import { programName, shellScript, splitCommands, stripPrefixes } from "./shell";

/** Branches that count as shared on every remote, whether or not the remote's default branch resolves. */
export const DEFAULT_PROTECTED: readonly string[] = ["main", "master", "trunk"];

export interface GitFacts {
	/** Branch checked out where the push runs; undefined when unknown (not a repo, detached HEAD, lookup failed). */
	currentBranch?: string;
	/** The remote the push goes to, for messages. */
	remote?: string;
	/** The remote's default branch (`refs/remotes/<remote>/HEAD`); undefined when it could not be verified (not set, timeout, error). */
	defaultBranch?: string;
	protectedBranches: readonly string[];
	/** `push.default`; undefined when unset, which git reads as `simple`. */
	pushDefault?: string;
	/** `remote.<remote>.push` refspecs; they replace the implicit destination. */
	remotePush?: readonly string[];
	/** `branch.<current>.merge`, e.g. `refs/heads/main`. */
	upstreamMerge?: string;
	/** The git config could not be read, so an implicit destination cannot be established. */
	configUnreadable?: boolean;
}

/** Which repository a push runs in and where it goes, so facts can be looked up for it. */
export interface PushTarget {
	/** The remote named on the command line; undefined when git picks it (`branch.<name>.pushRemote`, `remote.pushDefault`, upstream, `origin`). */
	remote?: string;
	/** Every `git -C <dir>` value, in order; relative values chain from the call's working directory. */
	dirs: string[];
}

export interface PolicyHit {
	rule: "force-push" | "delete-remote-branch" | "repo-delete";
	summary: string;
}

/** Facts for every push, or a resolver called only for a push whose shape needs them. */
export type FactsSource = GitFacts | ((target: PushTarget) => GitFacts);

// A destination the shell or git expands later: it may be any branch, so it cannot be cleared.
const DYNAMIC = /[$`*?[]/;
// Global git options that take a separate value.
const GIT_VALUE_OPTIONS = ["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--super-prefix", "--config-env"];
// git push long options that take a separate value (when not written `--opt=value`).
const PUSH_VALUE_OPTIONS = ["--repo", "--receive-pack", "--exec", "--push-option"];

interface Push {
	force: boolean;
	delete: boolean;
	all: boolean;
	mirror: boolean;
	dryRun: boolean;
	remote?: string;
	refspecs: string[];
	dirs: string[];
}

/** The arguments after `git push`, plus the `-C` directories given before the subcommand; undefined when this is not a push. */
function parsePush(args: string[]): Push | undefined {
	const dirs: string[] = [];
	let i = 0;
	for (; i < args.length && args[i].startsWith("-"); i++) {
		if (args[i] === "-C" && i + 1 < args.length) dirs.push(args[i + 1]);
		if (GIT_VALUE_OPTIONS.includes(args[i])) i++;
	}
	if (args[i] !== "push") return undefined;

	const push: Push = { force: false, delete: false, all: false, mirror: false, dryRun: false, refspecs: [], dirs };
	const positional: string[] = [];
	let repo: string | undefined;
	for (let j = i + 1; j < args.length; j++) {
		const arg = args[j];
		if (arg === "--") {
			positional.push(...args.slice(j + 1));
			break;
		}
		if (arg.startsWith("--")) {
			const name = arg.split("=")[0];
			if (name === "--force" || name === "--force-with-lease") push.force = true;
			else if (name === "--delete") push.delete = true;
			else if (name === "--all") push.all = true;
			else if (name === "--mirror") push.mirror = true;
			else if (name === "--dry-run") push.dryRun = true;
			else if (name === "--no-dry-run") push.dryRun = false;
			const separate = PUSH_VALUE_OPTIONS.includes(name) && !arg.includes("=");
			if (name === "--repo") repo = arg.includes("=") ? arg.slice(arg.indexOf("=") + 1) : args[j + 1];
			if (separate) j++;
		} else if (arg.startsWith("-") && arg.length > 1) {
			for (let k = 1; k < arg.length; k++) {
				if (arg[k] === "f") push.force = true;
				else if (arg[k] === "d") push.delete = true;
				else if (arg[k] === "n") push.dryRun = true;
				else if (arg[k] === "o") {
					// `-o` takes a value: the rest of this cluster, or the next argument.
					if (k === arg.length - 1) j++;
					break;
				}
			}
		} else positional.push(arg);
	}
	if (repo !== undefined) {
		push.remote = repo;
		push.refspecs = positional;
	} else {
		push.remote = positional[0];
		push.refspecs = positional.slice(1);
	}
	return push;
}

/** One place a push writes to. `branch` undefined means it cannot be established. */
interface Destination {
	branch?: string;
	/** The refspec carries `+`. */
	forced: boolean;
	/** The refspec has an empty source (`:main`). */
	deleting: boolean;
	/** The matching refspec `:`: every branch that exists on both sides. */
	matching: boolean;
}

const UNKNOWN: Destination = { forced: false, deleting: false, matching: false };

function fromRefspecs(specs: readonly string[], facts: GitFacts): Destination[] {
	return specs.map((spec) => {
		const forced = spec.startsWith("+");
		const bare = forced ? spec.slice(1) : spec;
		if (bare === ":") return { forced, deleting: false, matching: true };
		const colon = bare.indexOf(":");
		const src = colon < 0 ? bare : bare.slice(0, colon);
		const target = colon < 0 ? bare : bare.slice(colon + 1);
		const branch = colon < 0 && (src === "HEAD" || src === "@") ? facts.currentBranch : target.replace(/^refs\/heads\//, "");
		return { branch, forced, deleting: colon >= 0 && src === "", matching: false };
	});
}

/** Where git sends a push that names no refspec: `remote.<name>.push`, else `push.default`. */
function implicitDestinations(facts: GitFacts): Destination[] {
	if (facts.configUnreadable) return [UNKNOWN];
	if (facts.remotePush && facts.remotePush.length > 0) return fromRefspecs(facts.remotePush, facts);
	switch (facts.pushDefault ?? "simple") {
		case "nothing":
			return [];
		case "matching":
			return [{ forced: false, deleting: false, matching: true }];
		case "upstream":
		case "tracking":
			// Without an upstream git refuses to push.
			return facts.upstreamMerge ? [{ branch: facts.upstreamMerge.replace(/^refs\/heads\//, ""), forced: false, deleting: false, matching: false }] : [];
		case "simple":
		case "current":
			return [{ branch: facts.currentBranch, forced: false, deleting: false, matching: false }];
		default:
			return [UNKNOWN];
	}
}

function classifyPush(push: Push, source: FactsSource): PolicyHit | undefined {
	if (push.dryRun) return undefined;
	const plus = push.refspecs.some((spec) => spec.startsWith("+"));
	const deleting = push.delete || push.refspecs.some((spec) => spec.startsWith(":"));
	// A push with explicit refspecs and nothing forcing or deleting cannot overwrite anything; do not spend a git lookup on it.
	// Without a refspec the config decides (`remote.<name>.push` may carry `+`), so that case is always looked up.
	if (push.refspecs.length > 0 && !push.force && !plus && !deleting && !push.mirror) return undefined;

	if (push.mirror) return { rule: "force-push", summary: "git push --mirror 会覆盖并删除远程的所有分支，包括受保护分支" };
	if (push.all && push.force) return { rule: "force-push", summary: "强制推送所有分支，其中包括受保护分支" };

	const facts = typeof source === "function" ? source({ remote: push.remote, dirs: push.dirs }) : source;
	const shared = new Set([...facts.protectedBranches, ...(facts.defaultBranch ? [facts.defaultBranch] : [])]);
	const remote = push.remote ?? facts.remote ?? "origin";

	/** Why a destination needs a confirmation, or undefined when it is shown to be an ordinary branch. */
	const concern = (branch: string | undefined): string | undefined => {
		if (branch === undefined) return "目标分支无法确定";
		if (DYNAMIC.test(branch)) return `目标 ${branch} 由 shell 或 git 展开，无法确定是哪个分支`;
		if (shared.has(branch)) return `受保护分支 ${branch}`;
		if (facts.defaultBranch === undefined) return `无法核实 ${branch} 不是 ${remote} 的默认分支（refs/remotes/${remote}/HEAD 查不到、超时或出错）`;
		return undefined;
	};

	const destinations = push.refspecs.length > 0 ? fromRefspecs(push.refspecs, facts) : implicitDestinations(facts);
	for (const destination of destinations) {
		const forcing = push.force || destination.forced;
		if (destination.matching) {
			if (forcing) return { rule: "force-push", summary: "强制推送 matching 目标（:），会更新所有同名分支，其中可能包括受保护分支" };
			continue;
		}
		const why = concern(destination.branch);
		if (why === undefined) continue;
		if (push.delete || destination.deleting) return { rule: "delete-remote-branch", summary: `删除远程分支：${why}` };
		if (forcing) return { rule: "force-push", summary: `强制推送：${why}` };
	}
	return undefined;
}

function classifyGh(args: string[]): PolicyHit | undefined {
	const words = args.filter((arg) => !arg.startsWith("-"));
	if (words[0] === "repo" && words[1] === "delete") {
		return { rule: "repo-delete", summary: "gh repo delete 会永久删除整个 GitHub 仓库" };
	}
	return undefined;
}

/** What the first simple command that breaks a pause-list rule does, or undefined when none does. */
export function classifyCommand(command: string, facts: FactsSource, depth = 0): PolicyHit | undefined {
	for (const simple of splitCommands(command)) {
		const [program, ...args] = stripPrefixes(simple);
		if (program === undefined) continue;
		const name = programName(program);
		let hit: PolicyHit | undefined;
		if (name === "git") {
			const push = parsePush(args);
			hit = push && classifyPush(push, facts);
		} else if (name === "gh") hit = classifyGh(args);
		else if (depth < 3) {
			// `bash -c '<script>'` and `eval <words>` run another command line.
			const script = name === "eval" ? args.join(" ") : shellScript(name, args);
			if (script !== undefined) hit = classifyCommand(script, facts, depth + 1);
		}
		if (hit) return hit;
	}
	return undefined;
}
