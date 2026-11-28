import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { finalizePstackSync } from "./finalize-pstack-sync";
import {
	acquireLock,
	patchState,
	readLockMeta,
	readState,
	releaseLock,
	shouldTriggerSync,
	updateLockMeta,
} from "./sync-state";
import { buildSyncBrief } from "./watch-upstream";

const REPO_ROOT = resolve(import.meta.dir, "../../../..");

function run(cmd: string, args: string[], cwd?: string): string {
	const res = spawnSync(cmd, args, {
		cwd,
		env: { ...process.env, PSTACK_NOTIFY: "0" },
		encoding: "utf8",
	});
	if (res.status !== 0) {
		throw new Error(`${cmd} ${args.join(" ")} failed: ${res.stderr || res.stdout}`);
	}
	return res.stdout.trim();
}

describe("sync-state locking & circuit breaker", () => {
	test("enforces exclusive lock, recovers stale PID locks, and respects handoff window", () => {
		const dir = mkdtempSync(join(tmpdir(), "pstack-lock-"));
		try {
			const first = acquireLock(dir, { pid: process.pid, upstreamSha: "aaa1111" });
			expect(first.acquired).toBe(true);

			// Live PID blocks concurrent acquisition.
			const blocked = acquireLock(dir, { pid: process.pid });
			expect(blocked.acquired).toBe(false);

			// Simulate a dead PID with an active handoff window: still protected.
			updateLockMeta(dir, { pid: 9999999, handoffUntil: Date.now() + 60_000 });
			const duringHandoff = acquireLock(dir, { pid: process.pid });
			expect(duringHandoff.acquired).toBe(false);

			// Simulate an expired handoff with a dead PID: stale lock is reclaimed.
			updateLockMeta(dir, { pid: 9999999, handoffUntil: Date.now() - 1_000 });
			const reclaimed = acquireLock(dir, { pid: process.pid, upstreamSha: "bbb2222" });
			expect(reclaimed.acquired).toBe(true);
			expect(readLockMeta(dir)?.upstreamSha).toBe("bbb2222");

			releaseLock(dir, process.pid);
			expect(readLockMeta(dir)).toBeNull();
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test("circuit breaker stops retry loops on same failed SHA unless --force or newer SHA arrives", () => {
		const failedState = {
			status: "failed" as const,
			upstreamSha: "1111111",
			updatedAt: new Date().toISOString(),
		};
		expect(shouldTriggerSync(failedState, "1111111", {}).run).toBe(false);
		expect(shouldTriggerSync(failedState, "1111111", { force: true }).run).toBe(true);
		expect(shouldTriggerSync(failedState, "2222222", {}).run).toBe(true);

		const doneState = {
			status: "done" as const,
			lastPublishedUpstreamSha: "3333333",
			updatedAt: new Date().toISOString(),
		};
		expect(shouldTriggerSync(doneState, "3333333", {}).run).toBe(false);
		expect(shouldTriggerSync(doneState, "4444444", {}).run).toBe(true);
	});
});

describe("watch-upstream brief builder", () => {
	test("includes worktree guardrails, upstream log, and exact finalize-pstack-sync invocation", () => {
		const brief = buildSyncBrief({
			repo: "/tmp/repo",
			branch: "omp",
			worktree: "/tmp/repo/worktrees/pstack-sync-abc1234",
			baseHead: "deadbeef",
			upstreamSha: "abc1234567890",
			upstreamLog: "abc1234 feat(pstack): sample upstream change",
			upstreamStat: " pstack/README.md | 2 +-",
			standaloneRemote: "/tmp/bare.git",
			standaloneBranch: "main",
		});
		expect(brief).toContain("abc1234 feat(pstack): sample upstream change");
		expect(brief).toContain('"/tmp/repo/pstack/omp/bin/finalize-pstack-sync"');
		expect(brief).toContain('--worktree "/tmp/repo/worktrees/pstack-sync-abc1234"');
		expect(brief).toContain('--base-head "deadbeef"');
		expect(brief).toContain('--upstream-sha "abc1234567890"');
		expect(brief).toContain('--remote "/tmp/bare.git"');
	});
});

describe("finalizePstackSync (end-to-end with isolated repo + worktree + bare standalone remote)", () => {
	test("rejects dirty worktree, refuses to clobber moved checkout, and publishes verified sync atomically", () => {
		const prevNotify = process.env.PSTACK_NOTIFY;
		process.env.PSTACK_NOTIFY = "0";
		const work = mkdtempSync(join(tmpdir(), "pstack-finalize-test-"));
		const everydayRepo = join(work, "everyday");
		const syncWt = join(work, "wt");
		const bareStandalone = join(work, "standalone.git");
		const stateDir = join(work, "state");

		try {
			mkdirSync(bareStandalone, { recursive: true });
			run("git", ["init", "--bare", "-b", "main", bareStandalone]);

			// Clone local repo into a temporary everyday checkout on a dedicated omp branch (works in both workbench and standalone clones).
			run("git", ["clone", "--quiet", "--no-hardlinks", REPO_ROOT, everydayRepo]);
			run("git", ["-C", everydayRepo, "checkout", "-B", "omp"]);
			run("git", ["-C", everydayRepo, "config", "user.name", "Test Bot"]);
			run("git", ["-C", everydayRepo, "config", "user.email", "bot@example.com"]);
			// Ensure origin/main exists inside the test repo for pstack-check content parity checks.
			const originCheck = spawnSync("git", ["-C", REPO_ROOT, "rev-parse", "--verify", "origin/main"], {
				encoding: "utf8",
			});
			const upstreamRef = originCheck.status === 0 ? originCheck.stdout.trim() : run("git", ["-C", everydayRepo, "rev-parse", "HEAD"]);
			run("git", ["-C", everydayRepo, "update-ref", "refs/remotes/origin/main", upstreamRef]);

			// Create a guaranteed-unrelated commit on a separate orphan ref to exercise the descendant check deterministically.
			const unrelatedSha = run("git", ["-C", everydayRepo, "commit-tree", "HEAD^{tree}", "-m", "unrelated"]);

			// Seed an extra base commit so HEAD~1 always exists even in shallow clones.
			writeFileSync(join(everydayRepo, "pstack/omp/.sync-test-seed"), "seed\n");
			run("git", ["-C", everydayRepo, "add", "pstack/omp/.sync-test-seed"]);
			run("git", ["-C", everydayRepo, "commit", "-m", "test: seed base commit"]);

			const baseHead = run("git", ["-C", everydayRepo, "rev-parse", "HEAD"]);
			run("git", ["-C", everydayRepo, "worktree", "add", "--detach", syncWt, baseHead]);

			// 1. Dirty worktree must be rejected before touching everydayRepo.
			writeFileSync(join(syncWt, "pstack/omp/dirty-temp.txt"), "uncommitted\n");
			expect(() =>
				finalizePstackSync({
					worktree: syncWt,
					repo: everydayRepo,
					branch: "omp",
					baseHead,
					remote: bareStandalone,
					standaloneBranch: "main",
					stateDir,
					skipPush: false,
					skipLoadCheck: true,
					skipUnitTests: true,
					allowFork: true,
					dryRun: false,
				}),
			).toThrow("uncommitted changes");
			rmSync(join(syncWt, "pstack/omp/dirty-temp.txt"));

			// 2. Make a valid OMP-owned commit in the worktree.
			writeFileSync(join(syncWt, "pstack/omp/sync-marker.txt"), "verified\n");
			run("git", ["-C", syncWt, "add", "pstack/omp/sync-marker.txt"]);
			run("git", ["-C", syncWt, "commit", "-m", "omp: test adaptation commit"]);
			const expectedHead = run("git", ["-C", syncWt, "rev-parse", "HEAD"]);
			// 3a. Passing an unrelated baseHead triggers the descendant lineage guard.
			const prevCommit = run("git", ["-C", everydayRepo, "rev-parse", "HEAD~1"]);
			expect(() =>
				finalizePstackSync({
					worktree: syncWt,
					repo: everydayRepo,
					branch: "omp",
					baseHead: unrelatedSha,
					remote: bareStandalone,
					standaloneBranch: "main",
					stateDir,
					skipPush: false,
					skipLoadCheck: true,
					skipUnitTests: true,
					allowFork: true,
					dryRun: false,
				}),
			).toThrow("not a descendant of base HEAD");

			// 3b. Passing an ancestor commit as baseHead simulates everydayRepo having moved -> must refuse to clobber.
			expect(() =>
				finalizePstackSync({
					worktree: syncWt,
					repo: everydayRepo,
					branch: "omp",
					baseHead: prevCommit,
					remote: bareStandalone,
					standaloneBranch: "main",
					stateDir,
					skipPush: false,
					skipLoadCheck: true,
					skipUnitTests: true,
					allowFork: true,
					dryRun: false,
				}),
			).toThrow("moved during sync");
			// 4. Real publish with matching baseHead fast-forwards everydayRepo and pushes standalone bare remote.
			const res = finalizePstackSync({
				worktree: syncWt,
				repo: everydayRepo,
				branch: "omp",
				baseHead,
				remote: bareStandalone,
				standaloneBranch: "main",
				stateDir,
				skipPush: false,
				skipLoadCheck: true,
				skipUnitTests: true,
				allowFork: true,
				dryRun: false,
			});

			expect(res.status).toBe("published");
			expect(res.worktreeHead).toBe(expectedHead);
			expect(res.standaloneSha?.length).toBe(40);
			expect(run("git", ["-C", everydayRepo, "rev-parse", "HEAD"])).toBe(expectedHead);
			expect(existsSync(join(everydayRepo, "pstack/omp/sync-marker.txt"))).toBe(true);

			// Verify standalone bare remote received the commit on main.
			const remoteHead = run("git", ["-C", bareStandalone, "rev-parse", "refs/heads/main"]);
			expect(remoteHead).toBe(res.standaloneSha);

			// Verify state.json transitioned to done with pendingCleanupWorktree recorded.
			const state = readState(stateDir);
			expect(state.status).toBe("done");
			expect(state.lastPublishedOmpSha).toBe(expectedHead);
			expect(state.pendingCleanupWorktree).toBeTruthy();

			// Keep patchState imported and exercised.
			const cleared = patchState(stateDir, { pendingCleanupWorktree: undefined });
			expect(cleared.pendingCleanupWorktree).toBeUndefined();
		} finally {
			if (prevNotify === undefined) delete process.env.PSTACK_NOTIFY;
			else process.env.PSTACK_NOTIFY = prevNotify;
			rmSync(work, { recursive: true, force: true });
		}
	}, 30_000);
});
