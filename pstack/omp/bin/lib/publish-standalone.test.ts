import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { publishStandalone } from "./publish-standalone";
import {
	findBrokenLocalLinks,
	parseGitHubSlug,
	renderThirdPartyNotices,
	rewriteRootReadme,
	validatePublishRemote,
} from "./standalone-render";

const REPO_ROOT = resolve(import.meta.dir, "../../../..");

function run(cmd: string, args: string[], cwd?: string): string {
	const res = spawnSync(cmd, args, { cwd, encoding: "utf8" });
	if (res.status !== 0) {
		throw new Error(`${cmd} ${args.join(" ")} failed: ${res.stderr || res.stdout}`);
	}
	return res.stdout.trim();
}

describe("standalone-render", () => {
	test("rewrites pstack/omp-relative links for repository root", () => {
		const sample = [
			"See [adapter](../docs/harness/omp.md), [gen](bin/generate-omp-tree.mjs),",
			"[handbook](../../harness/pstack-omp/README.md), and [upstream](../LICENSE) + [own](LICENSE).",
			'<picture><source srcset="assets/hero-dark.svg"><img src="assets/hero-light.svg"></picture>',
		].join("\n");
		const out = rewriteRootReadme(sample);
		expect(out).toContain("](pstack/docs/harness/omp.md)");
		expect(out).toContain("](pstack/omp/bin/generate-omp-tree.mjs)");
		expect(out).toContain("](harness/pstack-omp/README.md)");
		expect(out).toContain("](pstack/LICENSE)");
		expect(out).toContain("](LICENSE)");
		expect(out).toContain('srcset="pstack/omp/assets/hero-dark.svg"');
		expect(out).toContain('src="pstack/omp/assets/hero-light.svg"');
	});

	test("detects broken local Markdown links and HTML asset paths while ignoring URLs and code fences", () => {
		const dir = mkdtempSync(join(tmpdir(), "pstack-links-"));
		try {
			writeFileSync(join(dir, "exists.md"), "ok\n");
			writeFileSync(join(dir, "ok.svg"), "<svg/>");
			const md = [
				"[ok](exists.md#sec)",
				"[![badge](https://img.shields.io/badge/ok-000)](exists.md)",
				"[![bad-badge](https://img.shields.io/badge/bad-000)](missing-badge.md)",
				'<img src="ok.svg"><source srcset="missing.svg">',
				"[web](https://example.com/nope)",
				"[anchor](#local-heading)",
				"```md",
				"[ignored](missing-in-code.md)",
				"```",
				"[bad](missing.md)",
			].join("\n");
			expect(findBrokenLocalLinks(md, dir)).toEqual(["missing-badge.md", "missing.md", "missing.svg"]);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test("renders THIRD_PARTY_NOTICES and rejects leftover placeholders", () => {
		const out = renderThirdPartyNotices("v={{pstack_version}} sha={{upstream_sha}} d={{synced_date}}", {
			pstackVersion: "0.15.48",
			upstreamSha: "abcdef1234567",
			syncedDate: "2026-11-28",
		});
		expect(out).toBe("v=0.15.48 sha=abcdef1234567 d=2026-11-28");
		expect(() =>
			renderThirdPartyNotices("{{unknown_key}}", {
				pstackVersion: "1",
				upstreamSha: "abc",
				syncedDate: "2026-11-28",
			}),
		).toThrow("Unresolved placeholders");
	});

	test("parses GitHub slugs and blocks publishing to upstream cursor/plugins", () => {
		expect(parseGitHubSlug("https://github.com/junkaleb-hash/pstack-omp.git")).toBe("junkaleb-hash/pstack-omp");
		expect(parseGitHubSlug("git@github.com:junkaleb-hash/pstack-omp.git")).toBe("junkaleb-hash/pstack-omp");
		expect(parseGitHubSlug("/tmp/local-bare.git")).toBeNull();
		expect(() => validatePublishRemote("https://github.com/cursor/plugins.git")).toThrow("cursor/plugins");
		expect(() => validatePublishRemote("git@github.com:cursor/plugins.git")).toThrow("cursor/plugins");
		expect(() => validatePublishRemote("https://github.com/junkaleb-hash/pstack-omp.git")).not.toThrow();
	});
});

describe("publishStandalone (integration with local bare remote)", () => {
	test("publishes clean standalone Layout A tree, verifies idempotency, and excludes unrelated plugins", () => {
		const work = mkdtempSync(join(tmpdir(), "pstack-pub-test-"));
		const bareRemote = join(work, "remote.git");
		const verifyClone = join(work, "verify");
		try {
			mkdirSync(bareRemote, { recursive: true });
			run("git", ["init", "--bare", "-b", "main", bareRemote]);

			const first = publishStandalone({
				repo: REPO_ROOT,
				remote: bareRemote,
				branch: "main",
				dryRun: false,
				allowFork: true,
			});
			expect(first.status).toBe("pushed");
			expect(first.commitSha.length).toBe(40);

			// Second publish from identical HEAD must be a no-op.
			const second = publishStandalone({
				repo: REPO_ROOT,
				remote: bareRemote,
				branch: "main",
				dryRun: false,
				allowFork: true,
			});
			expect(second.status).toBe("up-to-date");
			expect(second.commitSha).toBe(first.commitSha);

			// Clone the published standalone repo and inspect its structure.
			run("git", ["clone", "--branch", "main", bareRemote, verifyClone]);
			expect(existsSync(join(verifyClone, "README.md"))).toBe(true);
			expect(existsSync(join(verifyClone, "README.ja.md"))).toBe(true);
			expect(existsSync(join(verifyClone, "README.zh-CN.md"))).toBe(true);
			expect(existsSync(join(verifyClone, "LICENSE"))).toBe(true);
			expect(existsSync(join(verifyClone, "THIRD_PARTY_NOTICES.md"))).toBe(true);
			expect(existsSync(join(verifyClone, "harness/pstack-omp/package.json"))).toBe(true);
			expect(existsSync(join(verifyClone, "cursor-team-kit/skills/deslop/SKILL.md"))).toBe(true);
			expect(existsSync(join(verifyClone, "cursor-team-kit/LICENSE"))).toBe(true);
			expect(existsSync(join(verifyClone, "scripts/generate-pstack-harness-trees.mjs"))).toBe(true);
			// Ensure no unrelated cursor/plugins directories leaked in.
			expect(existsSync(join(verifyClone, "advisor"))).toBe(false);
			expect(existsSync(join(verifyClone, "grok-voice"))).toBe(false);
			// Ensure generator check passes verbatim in a fresh clone of the standalone repo.
			const checkOut = run("node", ["pstack/omp/bin/generate-omp-tree.mjs", "--check"], verifyClone);
			expect(checkOut).toContain("harness/pstack-omp is up to date.");
			// Ensure root README links were rewritten away from ../docs/harness/omp.md.
			const rootReadme = readFileSync(join(verifyClone, "README.md"), "utf8");
			expect(rootReadme).not.toContain("](../docs/harness/omp.md)");
			expect(rootReadme).toContain("](pstack/docs/harness/omp.md)");
		} finally {
			rmSync(work, { recursive: true, force: true });
		}
	});
});
