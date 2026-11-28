import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { checkRoleWarnings, updateDefaultAllowlist, verifyWorktreeInOmp } from "./omp-verify";
import { publishStandalone } from "./publish-standalone";
import { cleanProfileEnv, defaultStateDir, notifyMac, patchState, readState } from "./sync-state";

export interface FinalizeOptions {
	worktree: string;
	repo: string;
	branch: string;
	baseHead?: string;
	upstreamSha?: string;
	remote?: string;
	standaloneBranch: string;
	stateDir: string;
	skipPush: boolean;
	skipLoadCheck: boolean;
	/** Internal test seam to prevent recursive `bun test pstack/omp` inside unit tests; never exposed as a CLI flag. */
	skipUnitTests?: boolean;
	allowFork: boolean;
	dryRun: boolean;
}

export interface FinalizeResult {
	status: "published" | "fast-forwarded" | "dry-run";
	oldVersion: string;
	newVersion: string;
	worktreeHead: string;
	upstreamSha: string;
	standaloneSha?: string;
	addedAllowlist: string[];
	roleWarnings: string[];
}

function runCmd(
	cmd: string,
	args: string[],
	opts: { cwd?: string; allowFail?: boolean } = {},
): { status: number; stdout: string; stderr: string } {
	const res = spawnSync(cmd, args, {
		cwd: opts.cwd,
		env: cleanProfileEnv(),
		encoding: "utf8",
		maxBuffer: 32 * 1024 * 1024,
	});
	const status = res.status ?? 1;
	if (!opts.allowFail && status !== 0) {
		const detail = (res.stderr || res.stdout || res.error?.message || "").trim();
		throw new Error(`Command failed (${cmd} ${args.join(" ")}): ${detail.slice(-600)}`);
	}
	return { status, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

function git(dir: string, args: string[], allowFail = false): { status: number; stdout: string; stderr: string } {
	return runCmd("git", ["-C", dir, ...args], { allowFail });
}

function readPstackVersion(dir: string): string {
	try {
		const parsed = JSON.parse(readFileSync(join(dir, "pstack/plugin.json"), "utf8")) as { version?: string };
		return parsed.version ?? "unknown";
	} catch {
		return "unknown";
	}
}

function resolveDefaultRepo(worktree: string): string {
	if (process.env.PSTACK_REPO) return realpathSync(process.env.PSTACK_REPO);
	const commonDir = git(worktree, ["rev-parse", "--git-common-dir"]).stdout.trim();
	const absCommon = resolve(worktree, commonDir);
	// Common git dir is <repo>/.git.
	return realpathSync(dirname(absCommon));
}

function resolveStandaloneRemote(repo: string, explicit?: string): string {
	if (explicit) return explicit;
	if (process.env.PSTACK_STANDALONE_REMOTE) return process.env.PSTACK_STANDALONE_REMOTE;
	const configured = git(repo, ["config", "--get", "pstack.standaloneRemote"], true);
	if (configured.status === 0 && configured.stdout.trim()) return configured.stdout.trim();
	return "https://github.com/junkaleb-hash/pstack-omp.git";
}

/**
 * Deterministic verification & publish gate executed once the OMP poteto-mode agent
 * finishes merging and adapting inside an isolated sync worktree.
 */
export function finalizePstackSync(opts: FinalizeOptions): FinalizeResult {
	const worktree = realpathSync(opts.worktree);
	const repo = realpathSync(opts.repo);
	const state = readState(opts.stateDir);
	const baseHead = opts.baseHead || state.baseHead;

	// 1. Worktree must be clean and committed.
	const wtDirty = git(worktree, ["status", "--porcelain"]).stdout.trim();
	if (wtDirty) {
		throw new Error(`Worktree has uncommitted changes; commit everything first:\n${wtDirty}`);
	}

	const worktreeHead = git(worktree, ["rev-parse", "HEAD"]).stdout.trim();
	const upstreamSha =
		opts.upstreamSha ||
		state.upstreamSha ||
		git(worktree, ["merge-base", "HEAD", "origin/main"], true).stdout.trim() ||
		worktreeHead;

	// 2. Lineage checks: worktree must include both the original base commit and target upstream commit.
	if (baseHead) {
		const isAnc = git(worktree, ["merge-base", "--is-ancestor", baseHead, worktreeHead], true);
		if (isAnc.status !== 0) {
			throw new Error(`Worktree HEAD (${worktreeHead.slice(0, 7)}) is not a descendant of base HEAD (${baseHead.slice(0, 7)})`);
		}
	}
	if (opts.upstreamSha) {
		const hasUpstream = git(worktree, ["merge-base", "--is-ancestor", opts.upstreamSha, worktreeHead], true);
		if (hasUpstream.status !== 0) {
			throw new Error(`Worktree HEAD (${worktreeHead.slice(0, 7)}) does not contain upstream commit ${opts.upstreamSha.slice(0, 7)}`);
		}
	}

	// 3. Generated tree, upstream parity, and unit test gates inside the worktree.
	runCmd("node", [join(worktree, "pstack/omp/bin/generate-omp-tree.mjs"), "--check"], { cwd: worktree });
	runCmd("/usr/bin/python3", [join(worktree, "pstack/omp/bin/pstack-check"), "content", "--repo", worktree, "--no-fetch"], {
		cwd: worktree,
	});
	if (!opts.skipUnitTests) {
		runCmd("bun", ["test", "pstack/omp"], { cwd: worktree });
	}

	// 4. Real OMP RPC load verification against the worktree overlay.
	let missingSkills: string[] = [];
	if (!opts.skipLoadCheck) {
		const loadResult = verifyWorktreeInOmp(repo, worktree);
		missingSkills = loadResult.missingSkills;
	}

	const oldVersion = readPstackVersion(repo);
	const newVersion = readPstackVersion(worktree);

	if (opts.dryRun) {
		return {
			status: "dry-run",
			oldVersion,
			newVersion,
			worktreeHead,
			upstreamSha,
			addedAllowlist: missingSkills,
			roleWarnings: [],
		};
	}

	// 5. Refuse to clobber everyday checkout if it moved or became dirty during adaptation.
	const currentBranch = git(repo, ["symbolic-ref", "--short", "HEAD"], true).stdout.trim();
	if (currentBranch !== opts.branch) {
		throw new Error(`Everyday checkout ${repo} is on branch '${currentBranch}', expected '${opts.branch}'`);
	}
	const repoDirty = git(repo, ["status", "--porcelain"]).stdout.trim();
	if (repoDirty) {
		throw new Error(`Everyday checkout ${repo} has uncommitted changes; refusing to fast-forward:\n${repoDirty}`);
	}
	const repoHead = git(repo, ["rev-parse", "HEAD"]).stdout.trim();
	if (baseHead && repoHead !== baseHead) {
		throw new Error(
			`Everyday checkout ${repo} moved during sync (${baseHead.slice(0, 7)} -> ${repoHead.slice(0, 7)}); refusing to clobber`,
		);
	}

	// 6. Atomically fast-forward everyday checkout to the verified commit.
	git(repo, ["merge", "--quiet", "--ff-only", worktreeHead]);

	// 7. Update default profile allowlist if active, and gather non-fatal role warnings.
	let addedAllowlist: string[] = [];
	let roleWarnings: string[] = [];
	if (!opts.skipLoadCheck) {
		try {
			addedAllowlist = updateDefaultAllowlist(missingSkills);
		} catch (err) {
			roleWarnings.push(`白名单更新失败（本地已发布）：${err instanceof Error ? err.message : String(err)}`);
		}
		roleWarnings = [...roleWarnings, ...checkRoleWarnings(repo)];
	}

	// 8. Push standalone public repository (never rolling back the already-verified local publish on push failure).
	let standaloneSha: string | undefined;
	if (!opts.skipPush) {
		try {
			const pub = publishStandalone({
				repo,
				remote: resolveStandaloneRemote(repo, opts.remote),
				branch: opts.standaloneBranch,
				dryRun: false,
				allowFork: opts.allowFork,
			});
			standaloneSha = pub.commitSha;
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			patchState(opts.stateDir, {
				status: "failed",
				upstreamSha,
				worktree,
				lastPublishedOmpSha: worktreeHead,
				error: `Local checkout updated to ${newVersion}, but standalone publish failed: ${msg}`,
			});
			notifyMac(`pstack 本机已更新到 ${newVersion}，但推送公开仓库失败：${msg}`);
			throw err;
		}
	}

	patchState(opts.stateDir, {
		status: "done",
		upstreamSha,
		baseHead,
		worktree,
		lastPublishedUpstreamSha: upstreamSha,
		lastPublishedOmpSha: worktreeHead,
		lastPublishedStandaloneSha: standaloneSha,
		pendingCleanupWorktree: worktree !== repo ? worktree : undefined,
		error: undefined,
	});

	const parts = [`pstack ${oldVersion} → ${newVersion}（${worktreeHead.slice(0, 7)}）`];
	if (standaloneSha) parts.push(`公开仓库已推送（${standaloneSha.slice(0, 7)}）`);
	if (addedAllowlist.length > 0) parts.push(`白名单新加：${addedAllowlist.join(" ")}`);
	if (roleWarnings.length > 0) parts.push(`提醒：${roleWarnings.join("；")}`);
	notifyMac(parts.join("；"));

	return {
		status: opts.skipPush ? "fast-forwarded" : "published",
		oldVersion,
		newVersion,
		worktreeHead,
		upstreamSha,
		standaloneSha,
		addedAllowlist,
		roleWarnings,
	};
}

function parseCli(argv: string[]): FinalizeOptions {
	let worktree = process.cwd();
	let repo: string | undefined;
	let branch = process.env.PSTACK_BRANCH || "omp";
	let baseHead: string | undefined;
	let upstreamSha: string | undefined;
	let remote: string | undefined;
	let standaloneBranch = "main";
	let stateDir = defaultStateDir();
	let skipPush = false;
	let skipLoadCheck = false;
	let allowFork = false;
	let dryRun = false;

	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "--worktree") worktree = argv[++i];
		else if (arg === "--repo") repo = argv[++i];
		else if (arg === "--branch") branch = argv[++i];
		else if (arg === "--base-head") baseHead = argv[++i];
		else if (arg === "--upstream-sha") upstreamSha = argv[++i];
		else if (arg === "--remote") remote = argv[++i];
		else if (arg === "--standalone-branch") standaloneBranch = argv[++i];
		else if (arg === "--state-dir") stateDir = argv[++i];
		else if (arg === "--skip-push") skipPush = true;
		else if (arg === "--skip-load-check") skipLoadCheck = true;
		else if (arg === "--allow-fork") allowFork = true;
		else if (arg === "--dry-run") dryRun = true;
		else if (arg === "--help" || arg === "-h") {
			console.log(
				"Usage: finalize-pstack-sync [--worktree <dir>] [--repo <dir>] [--branch omp] [--base-head <sha>] [--upstream-sha <sha>] [--remote <url>] [--standalone-branch main] [--skip-push] [--dry-run]",
			);
			process.exit(0);
		} else {
			throw new Error(`Unknown argument: ${arg}`);
		}
	}

	return {
		worktree,
		repo: repo ? resolve(repo) : resolveDefaultRepo(worktree),
		branch,
		baseHead,
		upstreamSha,
		remote,
		standaloneBranch,
		stateDir,
		skipPush,
		skipLoadCheck,
		allowFork,
		dryRun,
	};
}

if (import.meta.main) {
	try {
		const opts = parseCli(process.argv.slice(2));
		const result = finalizePstackSync(opts);
		console.log(
			`finalize-pstack-sync: ${result.status} (${result.oldVersion} -> ${result.newVersion}, omp ${result.worktreeHead.slice(0, 7)}${result.standaloneSha ? `, standalone ${result.standaloneSha.slice(0, 7)}` : ""})`,
		);
	} catch (err) {
		console.error(`finalize-pstack-sync failed: ${err instanceof Error ? err.message : String(err)}`);
		process.exit(1);
	}
}
