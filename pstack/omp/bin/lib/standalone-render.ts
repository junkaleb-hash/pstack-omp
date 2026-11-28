import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";

/** Tracked paths exported verbatim from the local workbench HEAD into the standalone repo. */
export const STANDALONE_ARCHIVE_PATHS = [
	"pstack",
	"harness/pstack-omp",
	"cursor-team-kit/skills/deslop",
	"cursor-team-kit/LICENSE",
	"scripts/generate-pstack-harness-trees.mjs",
] as const;

/** Minimal .gitignore for the clean standalone public repository. */
export const STANDALONE_GITIGNORE = [
	".DS_Store",
	"node_modules/",
	"worktrees/",
	"*.log",
	"",
].join("\n");

/** Relative link rewrites from pstack/omp/README*.md to the standalone repository root. */
const ROOT_LINK_REWRITES: ReadonlyArray<readonly [string, string]> = [
	["](../docs/harness/omp.md)", "](pstack/docs/harness/omp.md)"],
	["](bin/generate-omp-tree.mjs)", "](pstack/omp/bin/generate-omp-tree.mjs)"],
	["](../../harness/pstack-omp/", "](harness/pstack-omp/"],
	["](../LICENSE)", "](pstack/LICENSE)"],
];

/** Rewrite pstack/omp-relative Markdown links so a README placed at repo root resolves cleanly. */
export function rewriteRootReadme(content: string): string {
	let out = content;
	for (const [from, to] of ROOT_LINK_REWRITES) {
		out = out.split(from).join(to);
	}
	return out;
}

/**
 * Verify that every local relative Markdown link in `content` resolves to an existing path inside `rootDir`.
 * Ignores external URLs, mailto links, and same-file `#anchor` links.
 */
export function findBrokenLocalLinks(content: string, rootDir: string, fileRelPath = "README.md"): string[] {
	const broken: string[] = [];
	const baseDir = dirname(resolve(rootDir, fileRelPath));
	const rootReal = resolve(rootDir);
	// Match standard Markdown links [label](target) while skipping fenced code blocks.
	const stripped = content.replace(/```[\s\S]*?```/g, "");
	const linkRe = /\[[^\]]+\]\(([^)\s]+)\)/g;
	for (const match of stripped.matchAll(linkRe)) {
		const raw = match[1];
		if (
			raw.startsWith("http://") ||
			raw.startsWith("https://") ||
			raw.startsWith("mailto:") ||
			raw.startsWith("#")
		) {
			continue;
		}
		const targetPath = raw.split("#")[0];
		if (!targetPath) continue;
		const resolved = resolve(baseDir, targetPath);
		if (!resolved.startsWith(rootReal) || !existsSync(resolved)) {
			broken.push(raw);
		}
	}
	return broken;
}

export interface NoticeMetadata {
	pstackVersion: string;
	upstreamSha: string;
	syncedDate: string;
}

/** Populate placeholders in THIRD_PARTY_NOTICES.md and ensure none remain unresolved. */
export function renderThirdPartyNotices(template: string, meta: NoticeMetadata): string {
	const rendered = template
		.replaceAll("{{pstack_version}}", meta.pstackVersion)
		.replaceAll("{{upstream_sha}}", meta.upstreamSha)
		.replaceAll("{{synced_date}}", meta.syncedDate);
	const leftover = rendered.match(/\{\{[^}]+\}\}/g);
	if (leftover) {
		throw new Error(`Unresolved placeholders in THIRD_PARTY_NOTICES.md: ${leftover.join(", ")}`);
	}
	return rendered;
}

/** Parse owner/repo from a GitHub HTTPS or SSH remote URL; returns null for non-GitHub or local remotes. */
export function parseGitHubSlug(remote: string): string | null {
	const httpsMatch = /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(remote.trim());
	if (httpsMatch) return `${httpsMatch[1]}/${httpsMatch[2]}`;
	const sshMatch = /^git@github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?$/i.exec(remote.trim());
	if (sshMatch) return `${sshMatch[1]}/${sshMatch[2]}`;
	return null;
}

/** Hard safeguard preventing any accidental publish to upstream cursor/plugins. */
export function validatePublishRemote(remote: string): void {
	const trimmed = remote.trim();
	if (!trimmed) {
		throw new Error("Publish remote URL cannot be empty.");
	}
	const slug = parseGitHubSlug(trimmed);
	if (slug && slug.toLowerCase() === "cursor/plugins") {
		throw new Error("Refusing to publish to upstream repository cursor/plugins.");
	}
	if (/github\.com[:/]cursor\/plugins(?:\.git)?\/?$/i.test(trimmed)) {
		throw new Error("Refusing to publish to upstream repository cursor/plugins.");
	}
}
