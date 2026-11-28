import { spawn, spawnSync } from "node:child_process";
import {
	appendFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
	acquireLock,
	cleanProfileEnv,
	defaultStateDir,
	isPidAlive,
	notifyMac,
	patchState,
	readLockMeta,
	readState,
	releaseLock,
	shouldTriggerSync,
	updateLockMeta,
} from "./sync-state";

export const WATCHED_UPSTREAM_PATHS = [
	"pstack",
	"cursor-team-kit/skills/deslop",
	"scripts/generate-pstack-harness-trees.mjs",
] as const;

export interface SyncJobSpec {
	repo: string;
	branch: string;
	profile: string;
	sessionName: string;
	worktree: string;
	baseHead: string;
	upstreamSha: string;
	commitCount: number;
	briefFile: string;
	logFile: string;
	stateDir: string;
	sessionsDir: string;
	standaloneRemote?: string;
	standaloneBranch: string;
}

export interface WatchOptions {
	repo: string;
	branch: string;
	profile: string;
	sessionName: string;
	stateDir: string;
	standaloneRemote?: string;
	standaloneBranch: string;
	force: boolean;
	dryRun: boolean;
	runJobPath?: string;
}

function runSync(
	cmd: string,
	args: string[],
	opts: { cwd?: string; env?: NodeJS.ProcessEnv; allowFail?: boolean } = {},
): { status: number; stdout: string; stderr: string } {
	const res = spawnSync(cmd, args, {
		cwd: opts.cwd,
		env: opts.env ?? cleanProfileEnv(),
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
	return runSync("git", ["-C", dir, ...args], { allowFail });
}

function ternEnv(): NodeJS.ProcessEnv {
	const env = cleanProfileEnv();
	// Always address the Tern session daemon globally so launchd and in-pane runs behave identically.
	delete env.TERN_PANE;
	delete env.TERN_WINDOW_KEY;
	return env;
}

/** Build the concrete poteto-mode task brief handed to OMP inside the isolated sync worktree. */
export function buildSyncBrief(params: {
	repo: string;
	branch: string;
	worktree: string;
	baseHead: string;
	upstreamSha: string;
	upstreamLog: string;
	upstreamStat: string;
	standaloneRemote?: string;
	standaloneBranch: string;
}): string {
	const finalizeArgs = [
		`"${params.repo}/pstack/omp/bin/finalize-pstack-sync"`,
		`--worktree "${params.worktree}"`,
		`--repo "${params.repo}"`,
		`--branch "${params.branch}"`,
		`--base-head "${params.baseHead}"`,
		`--upstream-sha "${params.upstreamSha}"`,
		`--standalone-branch "${params.standaloneBranch}"`,
	];
	if (params.standaloneRemote) {
		finalizeArgs.push(`--remote "${params.standaloneRemote}"`);
	}

	return [
		`# pstack 上游自动同步与 OMP 适配任务`,
		``,
		`你当前位于隔离的 git worktree：\`${params.worktree}\`（基于日常分支 \`${params.branch}\` 的 \`${params.baseHead}\` 切出）。`,
		`严禁直接修改日常检出目录 \`${params.repo}\`；所有合并、适配、生成、测试和提交都只在当前 worktree 里进行。`,
		``,
		`## 新增上游提交（\`origin/main\`，目标提交 \`${params.upstreamSha}\`）`,
		``,
		"```",
		params.upstreamLog.trim(),
		"```",
		``,
		`## 涉及变更统计`,
		``,
		"```",
		params.upstreamStat.trim(),
		"```",
		``,
		`## 必须按顺序完成的步骤`,
		``,
		`1. **合并上游**：在当前 worktree 执行 \`git merge -m "Merge remote-tracking branch 'origin/main' into ${params.branch}" origin/main\`。若出现冲突，所有上游文件必须与 \`origin/main\` 逐字节保持一致，只能调整 \`pstack/omp/\` 与 \`pstack/docs/harness/omp.md\`。`,
		`2. **审查上游变化并补齐 OMP 适配**：`,
		`   - 运行 \`node pstack/omp/bin/generate-omp-tree.mjs\`。`,
		`   - 仔细检查上游在 \`pstack/\`、\`cursor-team-kit/skills/deslop/\` 和 \`scripts/generate-pstack-harness-trees.mjs\` 的改动：`,
		`     - 若上游新增了 Cursor 工具/字段/路径/模型映射、修改了 \`setup-pstack\` 角色表或调整了上游生成脚本，更新 \`pstack/docs/harness/omp.md\`、\`pstack/omp/bin/generate-omp-tree.mjs\`、\`pstack/omp/agents/\` 或 \`pstack/omp/extensions/\`。`,
		`     - 若上游新增或移除了技能/角色，同步更新 \`pstack/omp/summaries-zh.json\`、\`pstack/omp/summaries-en.json\` 和 \`pstack/omp/summaries-ja.json\`（不要留下缺失或多余条目）。`,
		`   - 严禁修改任何上游原文件（只能改 \`pstack/omp/\`、\`pstack/docs/harness/omp.md\` 以及脚本重新生成的 \`harness/pstack-omp/\`）。代码注释一律使用英文。`,
		`3. **全量验证**：`,
		`   - 运行 \`node pstack/omp/bin/generate-omp-tree.mjs\` 重新生成 \`harness/pstack-omp/\`。`,
		`   - 运行 \`bun test pstack/omp\` 确认全部单元测试通过。`,
		`   - 运行 \`/usr/bin/python3 pstack/omp/bin/pstack-check content --repo "${params.worktree}" --no-fetch\` 确认上游零改动且生成树一致。`,
		`4. **本地提交**：将合并结果、适配修改和重新生成的 \`harness/pstack-omp/\` 干净提交在当前 worktree，确保 \`git status --porcelain\` 为空。`,
		`5. **调用确定性发布脚本**：`,
		``,
		"```sh",
		finalizeArgs.join(" "),
		"```",
		``,
		`## 安全红线`,
		``,
		`- 严禁强推、删除远程分支或删除仓库；严禁手动修改 \`${params.repo}\`。`,
		`- 如果遇到无法确定意图的破坏性上游重构，或 \`finalize-pstack-sync\` 报错拒绝发布，立即停下并清晰汇报具体阻塞原因、已验证证据和建议处理方式。`,
		``,
	].join("\n");
}

function ensureWorktreesIgnored(repo: string): void {
	const excludePath = resolve(repo, git(repo, ["rev-parse", "--git-path", "info/exclude"]).stdout.trim());
	mkdirSync(dirname(excludePath), { recursive: true });
	const existing = existsSync(excludePath) ? readFileSync(excludePath, "utf8") : "";
	if (!/^\/?worktrees\/?$/m.test(existing)) {
		appendFileSync(excludePath, `${existing.endsWith("\n") || existing.length === 0 ? "" : "\n"}/worktrees/\n`, "utf8");
	}
}

function cleanupPendingWorktree(repo: string, stateDir: string): void {
	const state = readState(stateDir);
	const pending = state.pendingCleanupWorktree;
	if (!pending) return;
	const prefix = join(realpathSync(repo), "worktrees", "pstack-sync-");
	if (pending.startsWith(prefix) && existsSync(pending)) {
		git(repo, ["worktree", "remove", "--force", pending], true);
	}
	patchState(stateDir, { pendingCleanupWorktree: undefined });
}

function sleepMs(ms: number): void {
	Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function ensureTernDaemon(): { sessions: Array<{ id: number; name: string }> } {
	const env = ternEnv();
	const probe = () => runSync("tern", ["ls", "--json"], { env, allowFail: true });
	let res = probe();
	if (res.status !== 0) {
		runSync("tern", ["daemon", "--login"], { env, allowFail: true });
		for (let i = 0; i < 20; i++) {
			sleepMs(250);
			res = probe();
			if (res.status === 0) break;
		}
	}
	if (res.status !== 0 && process.platform === "darwin") {
		// Launch Tern in the background without stealing focus as a final fallback.
		runSync("open", ["-g", "-a", "Tern"], { env, allowFail: true });
		for (let i = 0; i < 32; i++) {
			sleepMs(250);
			res = probe();
			if (res.status === 0) break;
		}
	}
	if (res.status !== 0) {
		throw new Error(`Tern daemon is unreachable: ${(res.stderr || res.stdout).trim()}`);
	}
	const parsed = JSON.parse(res.stdout) as { sessions?: Array<{ id: number; name: string }> };
	return { sessions: parsed.sessions ?? [] };
}

/**
 * Execute inside the spawned Tern session: claim lock, stream OMP (--poteto) live to both Tern and log file,
 * clean up on verified publish, or keep the tab open and notify on failure.
 */
export async function runSyncJob(jobPath: string): Promise<number> {
	const job = JSON.parse(readFileSync(jobPath, "utf8")) as SyncJobSpec;
	updateLockMeta(job.stateDir, { pid: process.pid, upstreamSha: job.upstreamSha, handoffUntil: undefined });
	mkdirSync(dirname(job.logFile), { recursive: true });
	mkdirSync(job.sessionsDir, { recursive: true });

	const banner = [
		`============================================================`,
		`pstack 上游自动适配任务（OMP --poteto）`,
		`上游提交: ${job.upstreamSha}（共 ${job.commitCount} 个提交）`,
		`隔离工作树: ${job.worktree}`,
		`日志文件: ${job.logFile}`,
		`============================================================`,
		``,
	].join("\n");
	process.stdout.write(banner);
	writeFileSync(job.logFile, banner, "utf8");

	let exitCode = 1;
	try {
		const brief = readFileSync(job.briefFile, "utf8");
		const child = spawn(
			"omp",
			[
				`--profile=${job.profile}`,
				"--poteto",
				"-p",
				"--wait-async",
				"--session-dir",
				job.sessionsDir,
				brief,
			],
			{
				cwd: job.worktree,
				env: cleanProfileEnv(),
				stdio: ["ignore", "pipe", "pipe"],
			},
		);

		child.stdout.on("data", (chunk: Buffer) => {
			process.stdout.write(chunk);
			appendFileSync(job.logFile, chunk);
		});
		child.stderr.on("data", (chunk: Buffer) => {
			process.stderr.write(chunk);
			appendFileSync(job.logFile, chunk);
		});

		const exitWait = Promise.withResolvers<number>();
		child.on("close", (code) => exitWait.resolve(code ?? 1));
		child.on("error", (err) => {
			const msg = `\nFailed to spawn omp: ${err.message}\n`;
			process.stderr.write(msg);
			appendFileSync(job.logFile, msg);
			exitWait.resolve(1);
		});
		const ompExit = await exitWait.promise;

		const after = readState(job.stateDir);
		if (after.status === "done" && after.lastPublishedUpstreamSha === job.upstreamSha) {
			// Step out of the worktree before removing it so the process never sits in an unlinked directory.
			process.chdir("/tmp");
			git(job.repo, ["worktree", "remove", "--force", job.worktree], true);
			patchState(job.stateDir, { pendingCleanupWorktree: undefined });
			const okLine = `\n[done] pstack 上游同步、适配、验证与公开仓库推送已全部完成，正在关闭临时工作树。\n`;
			process.stdout.write(okLine);
			appendFileSync(job.logFile, okLine);
			exitCode = 0;
		} else {
			const reason =
				after.error ||
				`OMP 结束（退出码 ${ompExit}），但未完成 finalize-pstack-sync 发布`;
			patchState(job.stateDir, {
				status: "failed",
				upstreamSha: job.upstreamSha,
				worktree: job.worktree,
				logFile: job.logFile,
				error: reason,
			});
			notifyMac(`pstack 自动适配未完成（上游 ${job.upstreamSha.slice(0, 7)}），请切到 Tern 会话 ${job.sessionName} 接手`);
			const helpMsg = [
				``,
				`[needs-attention] ${reason}`,
				`工作树已保留：${job.worktree}`,
				`完整日志：${job.logFile}`,
				`手动接管命令：`,
				`  cd "${job.worktree}" && omp --profile=${job.profile} --session-dir "${job.sessionsDir}" --continue --poteto`,
				``,
			].join("\n");
			process.stderr.write(helpMsg);
			appendFileSync(job.logFile, helpMsg);
			exitCode = 1;
		}
	} finally {
		releaseLock(job.stateDir, process.pid);
	}
	return exitCode;
}

/** Poll upstream cursor/plugins and wake a dedicated Tern + OMP (--poteto) session on new commits. */
export function watchUpstream(opts: WatchOptions): void {
	const repo = realpathSync(opts.repo);
	cleanupPendingWorktree(repo, opts.stateDir);

	const lock = acquireLock(opts.stateDir, { pid: process.pid });
	if (!lock.acquired) {
		console.log(`watch-upstream: sync already running (pid ${lock.holder?.pid ?? "unknown"})`);
		return;
	}

	let handedOff = false;
	try {
		const fetch = git(repo, ["fetch", "--quiet", "origin", "main"], true);
		if (fetch.status !== 0) {
			console.error(`watch-upstream: fetch origin main failed (network/offline?): ${(fetch.stderr || fetch.stdout).trim()}`);
			return;
		}

		const revList = git(repo, ["rev-list", "HEAD..origin/main", "--", ...WATCHED_UPSTREAM_PATHS]).stdout.trim();
		if (!revList) {
			const headShort = git(repo, ["rev-parse", "--short", "HEAD"]).stdout.trim();
			const rawPlugin: unknown = JSON.parse(readFileSync(join(repo, "pstack/plugin.json"), "utf8"));
			const ver =
				rawPlugin && typeof rawPlugin === "object" && "version" in rawPlugin && typeof rawPlugin.version === "string"
					? rawPlugin.version
					: "unknown";
			console.log(`watch-upstream: up to date (pstack ${ver} at ${headShort})`);
			return;
		}

		const commits = revList.split("\n").filter(Boolean);
		const latestUpstreamSha = git(repo, [
			"log",
			"-1",
			"--format=%H",
			"HEAD..origin/main",
			"--",
			...WATCHED_UPSTREAM_PATHS,
		]).stdout.trim();
		const upstreamLog = git(repo, [
			"log",
			"--oneline",
			"HEAD..origin/main",
			"--",
			...WATCHED_UPSTREAM_PATHS,
		]).stdout.trim();
		const upstreamStat = git(repo, [
			"diff",
			"--stat",
			"HEAD..origin/main",
			"--",
			...WATCHED_UPSTREAM_PATHS,
		]).stdout.trim();

		const state = readState(opts.stateDir);
		const decision = shouldTriggerSync(state, latestUpstreamSha, { force: opts.force });
		if (!decision.run) {
			console.log(`watch-upstream: skipped (${decision.reason})`);
			return;
		}

		if (opts.dryRun) {
			console.log(`watch-upstream [dry-run]: would sync ${commits.length} upstream commit(s) up to ${latestUpstreamSha.slice(0, 7)}`);
			console.log(upstreamLog);
			return;
		}

		const currentBranch = git(repo, ["symbolic-ref", "--short", "HEAD"], true).stdout.trim();
		if (currentBranch !== opts.branch) {
			const msg = `日常目录当前分支是 ${currentBranch}，不是 ${opts.branch}，跳过自动同步`;
			patchState(opts.stateDir, { status: "failed", upstreamSha: latestUpstreamSha, error: msg });
			notifyMac(msg);
			throw new Error(msg);
		}

		const dirty = git(repo, ["status", "--porcelain"]).stdout.trim();
		if (dirty) {
			const adopt = runSync("/usr/bin/python3", [join(repo, "pstack/omp/bin/adopt-local-edits"), "--repo", repo], {
				allowFail: true,
			});
			if (adopt.status !== 0) {
				const reason = (adopt.stderr || adopt.stdout).trim();
				patchState(opts.stateDir, { status: "failed", upstreamSha: latestUpstreamSha, error: reason });
				notifyMac(`pstack 日常目录有未收拢改动，跳过上游同步：${reason}`);
				throw new Error(reason);
			}
			if (adopt.stdout.trim()) console.log(adopt.stdout.trim());
		}

		const baseHead = git(repo, ["rev-parse", "HEAD"]).stdout.trim();
		ensureWorktreesIgnored(repo);
		const stamp = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
		const shortUp = latestUpstreamSha.slice(0, 7);
		const worktree = join(repo, "worktrees", `pstack-sync-${shortUp}-${stamp}`);
		git(repo, ["worktree", "add", "--quiet", "--detach", worktree, baseHead]);

		const briefsDir = join(opts.stateDir, "briefs");
		const jobsDir = join(opts.stateDir, "jobs");
		const sessionsDir = join(opts.stateDir, "sessions");
		const logsDir = join(homedir(), ".omp/agent/logs");
		mkdirSync(briefsDir, { recursive: true });
		mkdirSync(jobsDir, { recursive: true });
		mkdirSync(sessionsDir, { recursive: true });
		mkdirSync(logsDir, { recursive: true });

		const briefFile = join(briefsDir, `sync-${shortUp}-${stamp}.md`);
		const jobFile = join(jobsDir, `job-${shortUp}-${stamp}.json`);
		const logFile = join(logsDir, `pstack-sync-${shortUp}-${stamp}.log`);

		writeFileSync(
			briefFile,
			buildSyncBrief({
				repo,
				branch: opts.branch,
				worktree,
				baseHead,
				upstreamSha: latestUpstreamSha,
				upstreamLog,
				upstreamStat,
				standaloneRemote: opts.standaloneRemote,
				standaloneBranch: opts.standaloneBranch,
			}),
			"utf8",
		);

		const job: SyncJobSpec = {
			repo,
			branch: opts.branch,
			profile: opts.profile,
			sessionName: opts.sessionName,
			worktree,
			baseHead,
			upstreamSha: latestUpstreamSha,
			commitCount: commits.length,
			briefFile,
			logFile,
			stateDir: opts.stateDir,
			sessionsDir,
			standaloneRemote: opts.standaloneRemote,
			standaloneBranch: opts.standaloneBranch,
		};
		writeFileSync(jobFile, `${JSON.stringify(job, null, 2)}\n`, "utf8");

		let ternInfo: { sessions: Array<{ id: number; name: string }> };
		try {
			ternInfo = ensureTernDaemon();
		} catch (err) {
			git(repo, ["worktree", "remove", "--force", worktree], true);
			const msg = err instanceof Error ? err.message : String(err);
			patchState(opts.stateDir, { status: "failed", upstreamSha: latestUpstreamSha, error: msg });
			notifyMac(`检测到 pstack 上游更新，但无法连接 Tern：${msg}`);
			throw err;
		}

		const launcher = join(repo, "pstack/omp/bin/watch-upstream");
		const hasSession = ternInfo.sessions.some((s) => s.name === opts.sessionName);
		const ternArgs = hasSession
			? ["new", "tab", opts.sessionName, "--cwd", worktree, "--keep-open", "--", launcher, "--run-job", jobFile]
			: ["new", "session", opts.sessionName, "--cwd", worktree, "--end-on-success", "--", launcher, "--run-job", jobFile];

		// Record running state and grant a short handoff grace window BEFORE launching Tern so a fast finish cannot be overwritten.
		patchState(opts.stateDir, {
			status: "running",
			upstreamSha: latestUpstreamSha,
			baseHead,
			worktree,
			sessionName: opts.sessionName,
			logFile,
			error: undefined,
		});
		updateLockMeta(opts.stateDir, {
			upstreamSha: latestUpstreamSha,
			handoffUntil: Date.now() + 20_000,
		});

		const launched = runSync("tern", ternArgs, { env: ternEnv(), allowFail: true });
		if (launched.status !== 0) {
			git(repo, ["worktree", "remove", "--force", worktree], true);
			const msg = `Tern 启动同步会话失败：${(launched.stderr || launched.stdout).trim()}`;
			patchState(opts.stateDir, { status: "failed", upstreamSha: latestUpstreamSha, error: msg });
			notifyMac(msg);
			throw new Error(msg);
		}

		const paneId = launched.stdout.trim() || undefined;
		if (paneId) {
			const current = readState(opts.stateDir);
			if (current.status === "running") {
				patchState(opts.stateDir, { paneId });
			}
		}

		// Wait briefly for the spawned runner inside Tern to claim the lock PID as proof of liveness.
		let confirmed = false;
		for (let i = 0; i < 40; i++) {
			const meta = readLockMeta(opts.stateDir);
			if (meta && meta.pid !== process.pid && isPidAlive(meta.pid)) {
				confirmed = true;
				break;
			}
			sleepMs(200);
		}
		if (!confirmed) {
			const after = readState(opts.stateDir);
			// It may have already finished extremely quickly in tests or errors.
			if (after.status !== "done" && after.status !== "failed") {
				const msg = `Tern 已创建会话 ${opts.sessionName}，但同步进程未在 8 秒内接管锁，请检查日志 ${logFile}`;
				notifyMac(msg);
			}
		}
		handedOff = true;
		notifyMac(`检测到 pstack 上游更新（${commits.length} 个提交），已在 Tern 会话 ${opts.sessionName} 启动 OMP (poteto-mode) 自动适配`);
	} finally {
		if (!handedOff) {
			releaseLock(opts.stateDir, process.pid);
		}
	}
}

function parseCli(argv: string[]): WatchOptions {
	const defaultRepo = resolve(dirname(new URL(import.meta.url).pathname), "../../../..");
	let repo = process.env.PSTACK_REPO ?? defaultRepo;
	let branch = process.env.PSTACK_BRANCH ?? "omp";
	let profile = process.env.PSTACK_SYNC_PROFILE ?? "default";
	let sessionName = process.env.PSTACK_SYNC_SESSION ?? "pstack-sync";
	let stateDir = defaultStateDir();
	let standaloneRemote = process.env.PSTACK_STANDALONE_REMOTE;
	let standaloneBranch = "main";
	let force = false;
	let dryRun = false;
	let runJobPath: string | undefined;

	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "--repo") repo = argv[++i];
		else if (arg === "--branch") branch = argv[++i];
		else if (arg === "--profile") profile = argv[++i];
		else if (arg === "--session") sessionName = argv[++i];
		else if (arg === "--state-dir") stateDir = argv[++i];
		else if (arg === "--remote") standaloneRemote = argv[++i];
		else if (arg === "--standalone-branch") standaloneBranch = argv[++i];
		else if (arg === "--force") force = true;
		else if (arg === "--dry-run") dryRun = true;
		else if (arg === "--run-job") runJobPath = argv[++i];
		else if (arg === "--help" || arg === "-h") {
			console.log(
				"Usage: watch-upstream [--repo <dir>] [--branch omp] [--profile default] [--session pstack-sync] [--remote <url>] [--force] [--dry-run]",
			);
			process.exit(0);
		} else {
			throw new Error(`Unknown argument: ${arg}`);
		}
	}

	return {
		repo,
		branch,
		profile,
		sessionName,
		stateDir,
		standaloneRemote,
		standaloneBranch,
		force,
		dryRun,
		runJobPath,
	};
}

if (import.meta.main) {
	const opts = parseCli(process.argv.slice(2));
	if (opts.runJobPath) {
		runSyncJob(opts.runJobPath)
			.then((code) => process.exit(code))
			.catch((err) => {
				console.error(`watch-upstream --run-job failed: ${err instanceof Error ? err.message : String(err)}`);
				process.exit(1);
			});
	} else {
		try {
			watchUpstream(opts);
		} catch (err) {
			console.error(`watch-upstream failed: ${err instanceof Error ? err.message : String(err)}`);
			process.exit(1);
		}
	}
}
