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

/** Relative link and asset rewrites from pstack/omp/README*.md to the standalone repository root. */
const ROOT_LINK_REWRITES: ReadonlyArray<readonly [string, string]> = [
	["](../docs/harness/omp.md)", "](pstack/docs/harness/omp.md)"],
	["](bin/generate-omp-tree.mjs)", "](pstack/omp/bin/generate-omp-tree.mjs)"],
	["](../../harness/pstack-omp/", "](harness/pstack-omp/"],
	["](../LICENSE)", "](pstack/LICENSE)"],
	["](assets/", "](pstack/omp/assets/"],
	['src="assets/', 'src="pstack/omp/assets/'],
	['srcset="assets/', 'srcset="pstack/omp/assets/'],
];

/** Rewrite pstack/omp-relative Markdown links and HTML asset paths so a README placed at repo root resolves cleanly. */
export function rewriteRootReadme(content: string): string {
	let out = content;
	for (const [from, to] of ROOT_LINK_REWRITES) {
		out = out.split(from).join(to);
	}
	return out;
}

/**
 * Verify that every local relative Markdown link and HTML src/srcset/href target in `content`
 * resolves to an existing path inside `rootDir`. Ignores external URLs, mailto links, and `#anchor` links.
 */
export function findBrokenLocalLinks(content: string, rootDir: string, fileRelPath = "README.md"): string[] {
	const broken: string[] = [];
	const baseDir = dirname(resolve(rootDir, fileRelPath));
	const rootReal = resolve(rootDir);
	// Skip fenced code blocks when scanning for links and HTML assets.
	const stripped = content.replace(/```[\s\S]*?```/g, "");
	const candidates: string[] = [];

	// Capture Markdown link/image destinations, including nested badge links like [![img](url)](local).
	for (const match of stripped.matchAll(/\]\(([^)\s]+)\)/g)) {
		candidates.push(match[1]);
	}
	// Capture HTML src, srcset, and href attributes inside <picture>, <source>, <img>, and <a>.
	for (const match of stripped.matchAll(/\b(?:src|srcset|href)="([^"\s]+)"/g)) {
		candidates.push(match[1]);
	}

	for (const raw of candidates) {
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
