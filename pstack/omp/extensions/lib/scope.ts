/**
 * Where pstack applies in a session, shared by the poteto-mode extension and the pstack-policy extension so both agree.
 * All helpers are pure reads of the session branch / agent definitions.
 */
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import type { PstackPaths } from "./paths";

/** Custom entry type that records the poteto-mode switch on a session branch. */
export const MODE_ENTRY = "pstack.mode";
/** OMP's message type for a skill the user attached (what `/skill:<name>` records). */
export const SKILL_PROMPT = "skill-prompt";

export type PstackScope = "coordinator" | "skill" | "delegate";

/** What the scope decision reads from the package. */
export interface ScopePaths {
	skills: PstackPaths["skills"];
	/** Names of every agent this package defines, the role agents included. */
	agentNames: ReadonlySet<string>;
}

/** The `name:` of every agent definition under `dir`. */
export function agentNames(dir: string): Set<string> {
	const names = readdirSync(dir)
		.filter((file) => file.endsWith(".md"))
		.map((file) => /^name:\s*["']?([^"'\n]+?)["']?\s*$/m.exec(readFileSync(join(dir, file), "utf8"))?.[1])
		.filter((name) => name !== undefined);
	return new Set(names);
}

/** The scope inputs for a package layout. */
export function scopePaths(paths: Pick<PstackPaths, "skills" | "agents">): ScopePaths {
	return { skills: paths.skills, agentNames: agentNames(paths.agents) };
}

/** Whether the latest `pstack.mode` entry on the current branch switched poteto-mode on. */
export function isModeOn(ctx: ExtensionContext): boolean {
	let on = false;
	for (const entry of ctx.sessionManager.getBranch()) {
		if (entry && typeof entry === "object" && "type" in entry && entry.type === "custom" && "customType" in entry && entry.customType === MODE_ENTRY && "data" in entry && entry.data && typeof entry.data === "object" && "on" in entry.data) {
			on = entry.data.on === true;
		}
	}
	return on;
}

/** A path with its symlinks resolved; a file that is gone keeps the spelling it was recorded with. */
function physical(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		return path;
	}
}

/** The latest pstack skill the user attached with `/skill:<name>` on this branch, such as poteto-grill. */
export function attachedSkill(ctx: ExtensionContext, skills: string): string | undefined {
	let name: string | undefined;
	for (const entry of ctx.sessionManager.getBranch()) {
		if (entry.type !== "custom_message" || entry.customType !== SKILL_PROMPT) continue;
		const details: unknown = entry.details;
		if (typeof details !== "object" || details === null || !("path" in details) || !("name" in details)) continue;
		if (typeof details.path === "string" && physical(details.path).startsWith(`${skills}/`) && typeof details.name === "string") name = details.name;
	}
	return name;
}

/** Whether this is a subagent session started from one of this package's agent definitions. */
export function isDelegate(ctx: ExtensionContext, names: ReadonlySet<string>): boolean {
	if (ctx.agent.kind !== "sub") return false;
	const spawnedAs = ctx.sessionManager.getEntries().find((entry) => entry.type === "session_init");
	return spawnedAs?.type === "session_init" && names.has(spawnedAs.agent ?? "");
}

/**
 * Which pstack role this session plays, if any:
 * - coordinator: the root window with poteto-mode on;
 * - skill: a root window running a pstack skill attached with `/skill:<name>` outside poteto-mode;
 * - delegate: a subagent spawned from one of this package's agent definitions;
 * - undefined: the user's other sessions, where pstack must stay out of the way.
 */
export function pstackScope(ctx: ExtensionContext, paths: ScopePaths): PstackScope | undefined {
	const main = ctx.agent.kind === "main";
	if (main && isModeOn(ctx)) return "coordinator";
	if (main && attachedSkill(ctx, paths.skills) !== undefined) return "skill";
	if (isDelegate(ctx, paths.agentNames)) return "delegate";
	return undefined;
}
