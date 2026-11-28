import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface SyncState {
	status: "idle" | "running" | "done" | "failed";
	upstreamSha?: string;
	baseHead?: string;
	worktree?: string;
	sessionName?: string;
	paneId?: string;
	logFile?: string;
	updatedAt: string;
	lastPublishedUpstreamSha?: string;
	lastPublishedOmpSha?: string;
	lastPublishedStandaloneSha?: string;
	pendingCleanupWorktree?: string;
	error?: string;
}

export interface LockMeta {
	pid: number;
	upstreamSha?: string;
	startedAt: string;
	handoffUntil?: number;
}

export interface TriggerDecision {
	run: boolean;
	reason?: string;
}

/** Default state directory under ~/.local/state/pstack-sync, overridable for tests. */
export function defaultStateDir(): string {
	return process.env.PSTACK_SYNC_STATE_DIR || join(homedir(), ".local/state/pstack-sync");
}

/** Standard launchd-safe PATH plus scrubbed profile env vars so named profiles never leak in. */
export function cleanProfileEnv(baseEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = { ...baseEnv };
	const home = env.HOME || homedir();
	const prefix = [
		join(home, ".bun/bin"),
		join(home, "Library/Application Support/Tern/omp/bin"),
		join(home, ".local/bin"),
		"/opt/homebrew/bin",
		"/usr/local/bin",
		"/usr/bin",
		"/bin",
	].join(":");
	env.PATH = env.PATH ? `${prefix}:${env.PATH}` : prefix;
	delete env.OMP_PROFILE;
	delete env.PI_PROFILE;
	const agentDir = env.PI_CODING_AGENT_DIR ?? "";
	if (agentDir.startsWith(join(home, ".omp/profiles/"))) {
		delete env.PI_CODING_AGENT_DIR;
	}
	return env;
}

/** Check whether a local process ID is still alive. */
export function isPidAlive(pid: number): boolean {
	if (!Number.isInteger(pid) || pid <= 0) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (err) {
		const code = (err as NodeJS.ErrnoException).code;
		// EPERM means the process exists but belongs to another user.
		return code === "EPERM";
	}
}

export function readState(stateDir: string): SyncState {
	const path = join(stateDir, "state.json");
	if (!existsSync(path)) {
		return { status: "idle", updatedAt: new Date(0).toISOString() };
	}
	try {
		return JSON.parse(readFileSync(path, "utf8")) as SyncState;
	} catch {
		return { status: "idle", updatedAt: new Date(0).toISOString() };
	}
}

/** Atomically write state.json via a sibling temp file + rename. */
export function writeState(stateDir: string, state: SyncState): void {
	mkdirSync(stateDir, { recursive: true });
	const target = join(stateDir, "state.json");
	const tmp = `${target}.tmp-${process.pid}-${Date.now()}`;
	writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, "utf8");
	renameSync(tmp, target);
}

export function patchState(stateDir: string, patch: Partial<SyncState>): SyncState {
	const next: SyncState = {
		...readState(stateDir),
		...patch,
		updatedAt: new Date().toISOString(),
	};
	writeState(stateDir, next);
	return next;
}

export function lockDirPath(stateDir: string): string {
	return join(stateDir, "lock");
}

export function lockMetaPath(stateDir: string): string {
	return join(lockDirPath(stateDir), "meta.json");
}

export function readLockMeta(stateDir: string): LockMeta | null {
	const path = lockMetaPath(stateDir);
	if (!existsSync(path)) return null;
	try {
		return JSON.parse(readFileSync(path, "utf8")) as LockMeta;
	} catch {
		return null;
	}
}

export function isLockActive(meta: LockMeta | null, nowMs = Date.now()): boolean {
	if (!meta) return false;
	if (meta.handoffUntil && nowMs < meta.handoffUntil) return true;
	return isPidAlive(meta.pid);
}

/**
 * Acquire an exclusive directory lock. Clears stale locks whose holder PID is gone and handoff window expired.
 */
export function acquireLock(
	stateDir: string,
	meta: Omit<LockMeta, "startedAt">,
	nowMs = Date.now(),
): { acquired: true } | { acquired: false; holder: LockMeta | null } {
	mkdirSync(stateDir, { recursive: true });
	const dir = lockDirPath(stateDir);
	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			mkdirSync(dir);
			const full: LockMeta = { ...meta, startedAt: new Date(nowMs).toISOString() };
			writeFileSync(lockMetaPath(stateDir), `${JSON.stringify(full, null, 2)}\n`, "utf8");
			return { acquired: true };
		} catch (err) {
			if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
			const existing = readLockMeta(stateDir);
			if (isLockActive(existing, nowMs)) {
				return { acquired: false, holder: existing };
			}
			// Stale lock left by a crashed process: reclaim once.
			rmSync(dir, { recursive: true, force: true });
		}
	}
	return { acquired: false, holder: readLockMeta(stateDir) };
}

/** Update lock metadata during handoff (e.g. from watch-upstream to the Tern runner PID). */
export function updateLockMeta(stateDir: string, patch: Partial<LockMeta>): void {
	const dir = lockDirPath(stateDir);
	if (!existsSync(dir)) return;
	const current = readLockMeta(stateDir) ?? { pid: process.pid, startedAt: new Date().toISOString() };
	const next: LockMeta = { ...current, ...patch };
	const tmp = `${lockMetaPath(stateDir)}.tmp-${process.pid}`;
	writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, "utf8");
	renameSync(tmp, lockMetaPath(stateDir));
}

/** Release the lock directory if owned by expectedPid (or unconditionally when expectedPid is omitted). */
export function releaseLock(stateDir: string, expectedPid?: number): void {
	const dir = lockDirPath(stateDir);
	if (!existsSync(dir)) return;
	if (expectedPid !== undefined) {
		const meta = readLockMeta(stateDir);
		if (meta && meta.pid !== expectedPid && isLockActive(meta)) return;
	}
	rmSync(dir, { recursive: true, force: true });
}

/**
 * Circuit-breaker decision: prevent duplicate runs and infinite retry loops for the same failed upstream SHA.
 */
export function shouldTriggerSync(
	state: SyncState,
	latestUpstreamSha: string,
	opts: { force?: boolean; activeLock?: LockMeta | null },
): TriggerDecision {
	if (opts.activeLock) {
		return { run: false, reason: `sync already running (pid ${opts.activeLock.pid})` };
	}
	if (state.lastPublishedUpstreamSha === latestUpstreamSha && !opts.force) {
		return { run: false, reason: `upstream ${latestUpstreamSha.slice(0, 7)} already synced and published` };
	}
	if (state.status === "failed" && state.upstreamSha === latestUpstreamSha && !opts.force) {
		return {
			run: false,
			reason: `previous sync failed for upstream ${latestUpstreamSha.slice(0, 7)}; fix manually, pass --force, or wait for a newer upstream commit`,
		};
	}
	return { run: true };
}

/** Emit a macOS desktop notification (unless PSTACK_NOTIFY=0) and always echo to stdout. */
export function notifyMac(message: string, title = "pstack 自动同步"): void {
	const clean = message.replaceAll('"', "").replaceAll("\n", " ").trim();
	console.log(clean);
	if (process.env.PSTACK_NOTIFY === "0" || process.platform !== "darwin") return;
	spawnSync("osascript", ["-e", `display notification "${clean}" with title "${title}"`], {
		stdio: "ignore",
	});
}
