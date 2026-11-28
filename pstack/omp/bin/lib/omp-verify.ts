import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { cleanProfileEnv } from "./sync-state";

export interface OmpLoadCheckResult {
	wantedAll: string[];
	missingSkills: string[];
	includeSkills: string[];
}

function expandHome(path: string): string {
	if (path === "~") return homedir();
	if (path.startsWith("~/")) return join(homedir(), path.slice(2));
	return path;
}

function isUnder(path: string, root: string): boolean {
	const realTarget = existsSync(expandHome(path)) ? realpathSync(expandHome(path)) : resolve(expandHome(path));
	const realRoot = realpathSync(root);
	return realTarget === realRoot || realTarget.startsWith(`${realRoot}/`);
}

function globToRegex(pattern: string): RegExp {
	const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
	return new RegExp(`^${escaped}$`);
}

function matchesAny(name: string, patterns: string[]): boolean {
	return patterns.some((p) => globToRegex(p).test(name));
}

/** Discover skill names from either a skills root directory or a single skill directory (like deslop). */
export function collectSkillNames(skillsDir: string): string[] {
	if (!existsSync(skillsDir)) return [];
	const single = existsSync(join(skillsDir, "SKILL.md"));
	const entries = single
		? [skillsDir]
		: readdirSync(skillsDir)
				.sort()
				.map((e) => join(skillsDir, e));
	const names: string[] = [];
	for (const entry of entries) {
		const skillFile = join(entry, "SKILL.md");
		if (!existsSync(skillFile)) continue;
		const content = readFileSync(skillFile, "utf8");
		const front = /^---\n([\s\S]*?)\n---\n/.exec(content);
		const nameMatch = front ? /^name:\s*["']?(.+?)["']?\s*$/m.exec(front[1]) : null;
		names.push(nameMatch ? nameMatch[1] : entry.split("/").pop() ?? "");
	}
	return names.filter(Boolean);
}

/** Read an OMP config value via `omp --profile=<profile> config get <key> --json`. */
export function readOmpSetting<T>(key: string, cwd: string, profile = "default"): T | undefined {
	const res = spawnSync("omp", [`--profile=${profile}`, "config", "get", key, "--json"], {
		cwd,
		env: cleanProfileEnv(),
		encoding: "utf8",
	});
	if (res.status !== 0) {
		throw new Error(`omp --profile=${profile} config get ${key} failed: ${(res.stderr || res.stdout).trim()}`);
	}
	const parsed = JSON.parse(res.stdout) as { value?: T };
	return parsed.value;
}

/**
 * Boot real OMP in RPC mode with an overlay pointing the everyday repo paths at `worktree`,
 * verifying every expected skill, `/poteto-mode`, and zero extension load errors for this package.
 */
export function verifyWorktreeInOmp(repo: string, worktree: string): OmpLoadCheckResult {
	const realRepo = realpathSync(repo);
	const realTree = realpathSync(worktree);
	const work = mkdtempSync(join(tmpdir(), "pstack-omp-verify-"));

	try {
		const includeSkills = (readOmpSetting<string[]>("skills.includeSkills", work, "default") ?? []).slice();
		const ignoredSkills = readOmpSetting<string[]>("skills.ignoredSkills", work, "default") ?? [];
		const customDirs = readOmpSetting<string[]>("skills.customDirectories", work, "default") ?? [];
		const extensions = readOmpSetting<string[]>("extensions", work, "default") ?? [];

		if (!extensions.some((p) => isUnder(p, realRepo))) {
			throw new Error(`Default profile extensions do not point into ${realRepo}`);
		}

		const wantedAll = [
			...collectSkillNames(join(realTree, "harness/pstack-omp/skills")),
			...collectSkillNames(join(realTree, "cursor-team-kit/skills/deslop")),
		];
		const wanted = wantedAll.filter((n) => !matchesAny(n, ignoredSkills));
		const missingSkills =
			includeSkills.length > 0 ? wanted.filter((n) => !matchesAny(n, includeSkills)) : [];

		const swap = (p: string): string => {
			const expanded = expandHome(p);
			if (!isUnder(p, realRepo)) return expanded;
			const resolved = realpathSync(expanded);
			return realTree + resolved.slice(realRepo.length);
		};

		const layer: {
			skills: { customDirectories: string[]; includeSkills?: string[] };
			extensions: string[];
		} = {
			skills: { customDirectories: customDirs.map(swap) },
			extensions: extensions.map(swap),
		};
		if (missingSkills.length > 0) {
			layer.skills.includeSkills = [...includeSkills, ...missingSkills];
		}

		const overlayPath = join(work, "overlay.yml");
		writeFileSync(overlayPath, `${JSON.stringify(layer, null, 2)}\n`, "utf8");

		const rpc = spawnSync(
			"omp",
			[
				"--profile=default",
				"--mode",
				"rpc",
				"--config",
				overlayPath,
				"--session-dir",
				join(work, "session"),
			],
			{
				cwd: work,
				env: cleanProfileEnv(),
				input: '{"id":"c","type":"get_available_commands"}\n',
				encoding: "utf8",
				timeout: 120_000,
				maxBuffer: 16 * 1024 * 1024,
			},
		);

		if (rpc.error) {
			throw new Error(`OMP RPC verification failed to execute: ${rpc.error.message}`);
		}
		if (rpc.status !== 0) {
			throw new Error(`OMP RPC verification exited ${rpc.status}: ${(rpc.stderr || rpc.stdout).trim().slice(-400)}`);
		}

		let commands: Set<string> | null = null;
		for (const line of (rpc.stdout ?? "").split("\n")) {
			if (!line.trim()) continue;
			try {
				const frame = JSON.parse(line) as {
					id?: string;
					success?: boolean;
					data?: { commands?: Array<{ name: string }> };
				};
				if (frame.id === "c" && frame.success && Array.isArray(frame.data?.commands)) {
					commands = new Set(frame.data.commands.map((c) => c.name));
				}
			} catch {
				// Ignore non-JSON preamble lines.
			}
		}

		if (!commands) {
			throw new Error("OMP RPC did not answer get_available_commands");
		}

		const problems: string[] = [];
		const notLoaded = wanted.filter((n) => !commands!.has(`skill:${n}`));
		if (notLoaded.length > 0) {
			problems.push(`skills not loaded: ${notLoaded.join(", ")}`);
		}
		if (!commands.has("poteto-mode")) {
			problems.push("missing /poteto-mode command");
		}
		const extErrors = (rpc.stderr ?? "")
			.split("\n")
			.filter((l) => /^Failed to (load|bind) extension/.test(l) && (l.includes(realTree) || l.includes(realRepo)));
		if (extErrors.length > 0) {
			problems.push(`extension load errors: ${extErrors.join(" | ")}`);
		}
		if (problems.length > 0) {
			throw new Error(`OMP worktree verification failed: ${problems.join("; ")}`);
		}

		return { wantedAll, missingSkills, includeSkills };
	} finally {
		rmSync(work, { recursive: true, force: true });
	}
}

/**
 * Append new upstream skills to default profile's skills.includeSkills only when an allowlist is active.
 * Never populates an empty allowlist (empty means all skills visible).
 */
export function updateDefaultAllowlist(missingSkills: string[]): string[] {
	if (missingSkills.length === 0) return [];
	const work = mkdtempSync(join(tmpdir(), "pstack-allowlist-"));
	try {
		const current = readOmpSetting<string[]>("skills.includeSkills", work, "default") ?? [];
		if (current.length === 0) return [];
		const toAdd = missingSkills.filter((s) => !current.includes(s));
		if (toAdd.length === 0) return [];

		const pathRes = spawnSync("omp", ["--profile=default", "config", "path"], {
			cwd: work,
			env: cleanProfileEnv(),
			encoding: "utf8",
		});
		if (pathRes.status !== 0) {
			throw new Error(`Cannot locate default OMP config dir: ${(pathRes.stderr || pathRes.stdout).trim()}`);
		}
		const agentDir = pathRes.stdout.trim();
		const backupsDir = join(agentDir, "backups");
		mkdirSync(backupsDir, { recursive: true });
		const stamp = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
		copyFileSync(join(agentDir, "config.yml"), join(backupsDir, `config.yml.bak-${stamp}-pstack-sync`));

		const next = [...current, ...toAdd];
		const nextJson = JSON.stringify(next);
		const setRes = spawnSync("omp", ["--profile=default", "config", "set", "skills.includeSkills", nextJson], {
			cwd: work,
			env: cleanProfileEnv(),
			encoding: "utf8",
		});
		if (setRes.status !== 0) {
			throw new Error(`Failed to update skills.includeSkills: ${(setRes.stderr || setRes.stdout).trim()}`);
		}
		return toAdd;
	} finally {
		rmSync(work, { recursive: true, force: true });
	}
}

/** Check whether any Models table role in omp.md lacks a configured model across profiles pointing to this repo. */
export function checkRoleWarnings(repo: string): string[] {
	const warnings: string[] = [];
	const work = mkdtempSync(join(tmpdir(), "pstack-roles-"));
	try {
		const ompMd = readFileSync(join(repo, "pstack/docs/harness/omp.md"), "utf8");
		const modelsStart = ompMd.indexOf("\n## Models\n");
		if (modelsStart < 0) return warnings;
		const modelsEnd = ompMd.indexOf("\n## ", modelsStart + 1);
		const section = modelsEnd > 0 ? ompMd.slice(modelsStart, modelsEnd) : ompMd.slice(modelsStart);
		const requiredAgents = [...section.matchAll(/^\|[^|\n]*\|[^|\n]*\| `([a-z][a-z0-9-]*)` \|$/gm)].map((m) => m[1]);

		const profRes = spawnSync(join(repo, "pstack/omp/bin/omp-profiles"), [], {
			env: cleanProfileEnv(),
			encoding: "utf8",
		});
		const profiles = profRes.status === 0 ? profRes.stdout.trim().split(/\s+/).filter(Boolean) : ["default"];

		for (const profile of profiles) {
			try {
				const exts = readOmpSetting<string[]>("extensions", work, profile) ?? [];
				if (!exts.some((p) => isUnder(p, repo))) continue;
				const overrides = readOmpSetting<Record<string, string>>("task.agentModelOverrides", work, profile) ?? {};
				const unset = requiredAgents.filter((a) => !overrides[a]);
				if (unset.length > 0) {
					warnings.push(`${profile} 未配模型：${unset.join("、")}`);
				}
			} catch {
				warnings.push(`读不出配置档 ${profile}`);
			}
		}
	} finally {
		rmSync(work, { recursive: true, force: true });
	}
	return warnings;
}
