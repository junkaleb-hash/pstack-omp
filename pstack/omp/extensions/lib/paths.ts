import { realpathSync } from "node:fs";
import { join } from "node:path";

/** Where the extensions find the rest of the pstack package; tests point these at a temp fixture root. */
export interface PstackPaths {
	root: string;
	skills: string;
	/** The poteto-mode SKILL.md. */
	skill: string;
	/** The OMP adapter document that is inlined into system prompts. */
	adapter: string;
	/** Agent definitions (`*.md`) this package ships. */
	agents: string;
	/** Directory holding the extension code; the stale-window fingerprint covers it. */
	extensions: string;
}

/**
 * Physical paths: OMP may reach this package through a symlink, and records an attached skill under the spelling it was configured with.
 * `extensions` defaults to `<root>/extensions`, which is where the generated tree keeps the extension files.
 */
export function pstackPaths(root: string, extensions?: string): PstackPaths {
	const physical = realpathSync(root);
	const skills = join(physical, "skills");
	return {
		root: physical,
		skills,
		skill: join(skills, "poteto-mode/SKILL.md"),
		adapter: join(physical, "docs/harness/omp.md"),
		agents: join(physical, "agents"),
		extensions: extensions ?? join(physical, "extensions"),
	};
}
