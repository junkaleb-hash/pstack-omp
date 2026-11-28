import { spawnSync } from "node:child_process";
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
	findBrokenLocalLinks,
	parseGitHubSlug,
	renderThirdPartyNotices,
	rewriteRootReadme,
	STANDALONE_ARCHIVE_PATHS,
	STANDALONE_GITIGNORE,
	validatePublishRemote,
} from "./standalone-render";

export interface PublishOptions {
	repo: string;
	remote: string;
	branch: string;
	dryRun: boolean;
	allowFork: boolean;
	keepStage?: string;
}

export interface PublishResult {
	status: "pushed" | "dry-run" | "up-to-date";
	commitSha: string;
	upstreamSha: string;
	sourceSha: string;
	pstackVersion: string;
	stageDir?: string;
}

const DEFAULT_REMOTE = "https://github.com/junkaleb-hash/pstack-omp.git";
const ROOT_READMES = ["README.md", "README.ja.md", "README.zh-CN.md"] as const;

function runCmd(
	cmd: string,
	args: string[],
	opts: { cwd?: string; input?: Buffer | string; allowFail?: boolean } = {},
): { status: number; stdout: string; stderr: string } {
	const res = spawnSync(cmd, args, {
		cwd: opts.cwd,
		input: opts.input,
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	const status = res.status ?? 1;
	if (!opts.allowFail && status !== 0) {
		const detail = (res.stderr || res.stdout || res.error?.message || "").trim();
		throw new Error(`Command failed (${cmd} ${args.join(" ")}): ${detail}`);
	}
	return { status, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}

function git(repo: string, args: string[], allowFail = false): { status: number; stdout: string; stderr: string } {
	return runCmd("git", ["-C", repo, ...args], { allowFail });
}

function assertNotForkOnGitHub(remote: string): void {
	const slug = parseGitHubSlug(remote);
	if (!slug) return;
	const view = runCmd("gh", ["repo", "view", slug, "--json", "isFork"], { allowFail: true });
	if (view.status !== 0) {
		throw new Error(
			`Cannot verify GitHub repository ${slug} via gh CLI: ${(view.stderr || view.stdout).trim()}`,
		);
	}
	const parsed = JSON.parse(view.stdout) as { isFork?: boolean };
	if (parsed.isFork === true) {
		throw new Error(
			`Refusing to push standalone tree into ${slug} because it is still a GitHub fork. Delete and recreate it as an independent repository first (or pass --allow-fork).`,
		);
	}
}

function resolveRemote(repo: string, explicit?: string): string {
	if (explicit) return explicit;
	if (process.env.PSTACK_STANDALONE_REMOTE) return process.env.PSTACK_STANDALONE_REMOTE;
	const configured = git(repo, ["config", "--get", "pstack.standaloneRemote"], true);
	if (configured.status === 0 && configured.stdout.trim()) return configured.stdout.trim();
	return DEFAULT_REMOTE;
}

function readGitIdentity(repo: string): { name: string; email: string } {
	const name = git(repo, ["config", "--get", "user.name"], true).stdout.trim() || "Kaleb";
	const email = git(repo, ["config", "--get", "user.email"], true).stdout.trim() || "kaleb@users.noreply.github.com";
	return { name, email };
}

function prepareStageRepo(remote: string, branch: string, stageDir: string): void {
	const lsRemote = runCmd("git", ["ls-remote", "--heads", remote, branch], { allowFail: true });
	if (lsRemote.status !== 0) {
		throw new Error(`Cannot reach remote ${remote}: ${(lsRemote.stderr || lsRemote.stdout).trim()}`);
	}
	if (lsRemote.stdout.trim()) {
		runCmd("git", ["clone", "--depth", "1", "--branch", branch, "--single-branch", remote, stageDir]);
		return;
	}
	// Remote exists but does not have the target branch yet (e.g., freshly created empty repository).
	mkdirSync(stageDir, { recursive: true });
	runCmd("git", ["init", "-b", branch], { cwd: stageDir });
	runCmd("git", ["remote", "add", "origin", remote], { cwd: stageDir });
}

function cleanWorkingFiles(dir: string): void {
	for (const entry of readdirSync(dir)) {
		if (entry === ".git") continue;
		rmSync(join(dir, entry), { recursive: true, force: true });
	}
}

function extractArchive(repo: string, stageDir: string): void {
	const archive = spawnSync("git", ["-C", repo, "archive", "HEAD", "--", ...STANDALONE_ARCHIVE_PATHS], {
		maxBuffer: 128 * 1024 * 1024,
	});
	if (archive.status !== 0) {
		throw new Error(`git archive failed: ${archive.stderr?.toString("utf8").trim()}`);
	}
	const unpack = spawnSync("tar", ["-x", "-C", stageDir], {
		input: archive.stdout,
		maxBuffer: 64 * 1024 * 1024,
	});
	if (unpack.status !== 0) {
		throw new Error(`tar unpack failed: ${unpack.stderr?.toString("utf8").trim()}`);
	}
}

/** Build, verify, commit, and optionally push the standalone Layout A repository tree. */
export function publishStandalone(opts: PublishOptions): PublishResult {
	const repo = realpathSync(opts.repo);
	validatePublishRemote(opts.remote);

	if (!opts.dryRun && !opts.allowFork) {
		assertNotForkOnGitHub(opts.remote);
	}

	const sourceSha = git(repo, ["rev-parse", "HEAD"]).stdout.trim();
	const upstreamBase = git(repo, ["merge-base", "HEAD", "origin/main"], true);
	const upstreamSha = upstreamBase.status === 0 && upstreamBase.stdout.trim() ? upstreamBase.stdout.trim() : sourceSha;
	const pluginJson = JSON.parse(git(repo, ["show", "HEAD:pstack/plugin.json"]).stdout) as { version?: string };
	const pstackVersion = pluginJson.version ?? "unknown";
	const syncedDate = git(repo, ["show", "-s", "--format=%cs", "HEAD"]).stdout.trim();

	const stageDir = opts.keepStage ? resolve(opts.keepStage) : mkdtempSync(join(tmpdir(), "pstack-standalone-"));
	const shouldCleanup = !opts.keepStage;

	try {
		if (opts.keepStage) {
			rmSync(stageDir, { recursive: true, force: true });
		}

		if (opts.dryRun && !existsSync(opts.remote) && !opts.remote.includes("://") && !opts.remote.startsWith("git@")) {
			mkdirSync(stageDir, { recursive: true });
			runCmd("git", ["init", "-b", opts.branch], { cwd: stageDir });
		} else {
			prepareStageRepo(opts.remote, opts.branch, stageDir);
		}

		cleanWorkingFiles(stageDir);
		extractArchive(repo, stageDir);

		// Render root trilingual READMEs from pstack/omp/README*.md with root-adjusted relative links.
		for (const readme of ROOT_READMES) {
			const srcPath = join(stageDir, "pstack/omp", readme);
			const raw = readFileSync(srcPath, "utf8");
			const rewritten = rewriteRootReadme(raw);
			writeFileSync(join(stageDir, readme), rewritten, "utf8");
		}

		// Copy adapter MIT license and stamp THIRD_PARTY_NOTICES.md at the root.
		copyFileSync(join(stageDir, "pstack/omp/LICENSE"), join(stageDir, "LICENSE"));
		const noticeTemplate = readFileSync(join(stageDir, "pstack/omp/THIRD_PARTY_NOTICES.md"), "utf8");
		writeFileSync(
			join(stageDir, "THIRD_PARTY_NOTICES.md"),
			renderThirdPartyNotices(noticeTemplate, { pstackVersion, upstreamSha, syncedDate }),
			"utf8",
		);
		writeFileSync(join(stageDir, ".gitignore"), STANDALONE_GITIGNORE, "utf8");

		// Validate every local relative link in the rendered root READMEs and notices.
		for (const doc of [...ROOT_READMES, "THIRD_PARTY_NOTICES.md"]) {
			const broken = findBrokenLocalLinks(readFileSync(join(stageDir, doc), "utf8"), stageDir, doc);
			if (broken.length > 0) {
				throw new Error(`Broken local links in standalone ${doc}: ${broken.join(", ")}`);
			}
		}

		// Prove the standalone tree is self-consistent by checking regeneration inside the staged tree.
		runCmd("node", [join(stageDir, "pstack/omp/bin/generate-omp-tree.mjs"), "--check"], { cwd: stageDir });

		const identity = readGitIdentity(repo);
		git(stageDir, ["config", "user.name", identity.name]);
		git(stageDir, ["config", "user.email", identity.email]);
		git(stageDir, ["add", "-A"]);

		const dirty = git(stageDir, ["status", "--porcelain"]).stdout.trim();
		if (!dirty) {
			const existingSha = git(stageDir, ["rev-parse", "HEAD"], true).stdout.trim();
			return {
				status: "up-to-date",
				commitSha: existingSha,
				upstreamSha,
				sourceSha,
				pstackVersion,
				stageDir: opts.keepStage ? stageDir : undefined,
			};
		}

		const subject = `Sync pstack ${pstackVersion} (upstream ${upstreamSha.slice(0, 7)}, omp ${sourceSha.slice(0, 7)})`;
		const body = [
			`Synced verified standalone tree from local workbench commit ${sourceSha}.`,
			`Upstream cursor/plugins commit: ${upstreamSha}.`,
		].join("\n");
		git(stageDir, ["commit", "--quiet", "-m", `${subject}\n\n${body}`]);
		const commitSha = git(stageDir, ["rev-parse", "HEAD"]).stdout.trim();

		if (opts.dryRun) {
			return {
				status: "dry-run",
				commitSha,
				upstreamSha,
				sourceSha,
				pstackVersion,
				stageDir: opts.keepStage ? stageDir : undefined,
			};
		}

		git(stageDir, ["push", "origin", `HEAD:refs/heads/${opts.branch}`]);
		return {
			status: "pushed",
			commitSha,
			upstreamSha,
			sourceSha,
			pstackVersion,
			stageDir: opts.keepStage ? stageDir : undefined,
		};
	} finally {
		if (shouldCleanup) {
			rmSync(stageDir, { recursive: true, force: true });
		}
	}
}

function parseCli(argv: string[]): PublishOptions {
	const defaultRepo = resolve(dirname(new URL(import.meta.url).pathname), "../../../..");
	let repo = process.env.PSTACK_REPO ?? defaultRepo;
	let remote: string | undefined;
	let branch = "main";
	let dryRun = false;
	let allowFork = false;
	let keepStage: string | undefined;

	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "--repo") {
			repo = argv[++i];
		} else if (arg === "--remote") {
			remote = argv[++i];
		} else if (arg === "--branch") {
			branch = argv[++i];
		} else if (arg === "--dry-run") {
			dryRun = true;
		} else if (arg === "--allow-fork") {
			allowFork = true;
		} else if (arg === "--keep-stage") {
			keepStage = argv[++i];
		} else if (arg === "--help" || arg === "-h") {
			console.log(
				"Usage: publish-standalone [--repo <path>] [--remote <url>] [--branch main] [--dry-run] [--allow-fork] [--keep-stage <dir>]",
			);
			process.exit(0);
		} else {
			throw new Error(`Unknown argument: ${arg}`);
		}
	}

	return {
		repo,
		remote: resolveRemote(repo, remote),
		branch,
		dryRun,
		allowFork,
		keepStage,
	};
}

if (import.meta.main) {
	try {
		const opts = parseCli(process.argv.slice(2));
		const result = publishStandalone(opts);
		console.log(
			`publish-standalone: ${result.status} (pstack ${result.pstackVersion}, standalone ${result.commitSha.slice(0, 7)}, upstream ${result.upstreamSha.slice(0, 7)})`,
		);
	} catch (err) {
		console.error(`publish-standalone failed: ${err instanceof Error ? err.message : String(err)}`);
		process.exit(1);
	}
}
