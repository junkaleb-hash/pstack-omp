/**
 * Enforces the command-shaped part of pstack's pause list ("always pause for irreversible writes: force-push to shared branches,
 * deploys, data deletion, customer messages") on the `bash` tool: force-push to a protected branch, deleting a protected remote
 * branch, `gh repo delete`. Deploys, data deletion and customer messages stay prompt-only; see lib/policy.ts.
 * Not an entry point: poteto-mode.ts registers it from its own default export, so a gate that fails to load takes /poteto-mode
 * down with it and the release check that exercises /poteto-mode catches it.
 * Active only inside pstack scope (poteto-mode on, a pstack skill attached, or a pstack subagent); the user's other sessions are never touched.
 * The root window with a UI asks the user, naming the exact command; a subagent or a window without UI is blocked and told to
 * get the user's explicit go-ahead (a delegate returns BLOCKED to its parent).
 */
import { resolve } from "node:path";
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { createFactsResolver, type GitRun, runGit } from "./lib/git-facts";
import type { PstackPaths } from "./lib/paths";
import { classifyCommand } from "./lib/policy";
import { pstackScope, scopePaths } from "./lib/scope";

const PAUSE_LIST = "This is on pstack's pause list (irreversible writes need the user's explicit go-ahead).";

export function createPstackPolicy(paths: PstackPaths, run: GitRun = runGit) {
	return function pstackPolicy(pi: ExtensionAPI): void {
		const scope = scopePaths(paths);
		pi.on("tool_call", async (event, ctx) => {
			if (event.toolName !== "bash") return;
			const input = event.input as { command?: unknown; cwd?: unknown };
			const command = input.command;
			if (typeof command !== "string") return;
			if (!pstackScope(ctx, scope)) return;

			// Judged on the parsed command words, not on the raw text: quoting, escapes and line continuations can spell `git` without the letters being adjacent.
			const cwd = typeof input.cwd === "string" ? resolve(ctx.cwd, input.cwd) : ctx.cwd;
			const hit = classifyCommand(command, createFactsResolver(run, cwd));
			if (!hit) return;

			if (ctx.agent.kind === "main" && ctx.hasUI) {
				const allowed = await ctx.ui.confirm("pstack 暂停清单：不可逆操作", `${hit.summary}\n\n${command}\n\n允许这一次执行吗？`);
				if (allowed) return;
				return { block: true, reason: `The user declined: ${hit.summary}. Do not retry this command; ask the user how to proceed.` };
			}
			return {
				block: true,
				reason: `${PAUSE_LIST} Blocked: ${hit.summary}. Do not run it. A subagent returns BLOCKED to its parent saying what it needed; the main session asks the user and waits for an explicit yes.`,
			};
		});
	};
}
