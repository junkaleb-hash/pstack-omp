import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { PstackPaths } from "./paths";

/** Every file under `dir`, in a stable order. Tests and fixtures never ship in the generated tree, so they do not count. */
function files(dir: string): string[] {
	return readdirSync(dir)
		.sort()
		.flatMap((name) => {
			if (name === "__fixtures__" || name.endsWith(".test.ts")) return [];
			const path = join(dir, name);
			return statSync(path).isDirectory() ? files(path) : [path];
		});
}

/**
 * What a running process loaded and cannot pick up later: every file under the extensions directory (lib included) and the agent definitions.
 * "unreadable" when any of them cannot be read, so a half-written tree never looks like a match for a healthy one.
 */
export function fingerprint(paths: Pick<PstackPaths, "extensions" | "agents">): string {
	const hash = createHash("sha256");
	try {
		for (const file of files(paths.extensions)) hash.update(relative(paths.extensions, file)).update(readFileSync(file));
		for (const file of readdirSync(paths.agents).filter((name) => name.endsWith(".md")).sort()) {
			hash.update(file).update(readFileSync(join(paths.agents, file)));
		}
	} catch {
		return "unreadable";
	}
	return hash.digest("hex");
}
