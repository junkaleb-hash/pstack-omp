/**
 * pstack's OMP host adapter. The generator copies this file and lib/ into harness/pstack-omp/extensions/; paths below are relative to that copy.
 * Mirrors a plain Cursor CLI `/poteto-mode` call: the coordinator records the skill attachment in the session, then sends an
 * ordinary user message, so the attachment survives compaction and the first turn still fires before_agent_start. A session
 * turned on by the older extension, by the shortcut, or by `--poteto` gets the attachment once, on its next turn.
 * The switch restores per session branch; off keeps past attachments, and a status marker shows while it is on.
 * The root window with poteto-mode on, a root window running a pstack skill attached with `/skill:<name>` (poteto-grill, architect, how), and
 * every agent this package defines (role agents included) get the full OMP adapter in their system prompt, with OMP's
 * # Delegation section removed so host delegation rules do not stack on top. Each skill's "read the adapter first" line is
 * upstream's approach; it is inlined here too because runs given only the path skipped it and fell back to the host's agents.
 * Upstream gives the poteto-mode skill to poteto-agent delegates only, so the other agents get its path without being told to read it.
 * The extension code and agent definitions load only at process start: when either changes on disk afterwards, tell the
 * user to restart the window (the adapter is re-read every turn, so it is exempt).
 */
import { readFileSync } from "node:fs";
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { createPstackPolicy } from "./pstack-policy";
import { fingerprint } from "./lib/fingerprint";
import { type PstackPaths, pstackPaths } from "./lib/paths";
import { attachedSkill, isModeOn, MODE_ENTRY, pstackScope, scopePaths, SKILL_PROMPT } from "./lib/scope";

export const STATUS_KEY = "poteto-mode";
export const STATUS_TEXT = "poteto-mode";
export const SHORTCUT = "alt+shift+o";
export const FLAG = "poteto";

const STALE = "The pstack extension or its agent definitions changed on disk after this window started, so this window still runs the old ones. In your next reply, tell the user once to restart this window: exit omp, then resume this session with `omp --resume`.";

/** How many poteto-mode attachments the current branch carries. */
function countAttachments(ctx: ExtensionContext): number {
	return ctx.sessionManager.getBranch().filter((entry) => {
		if (entry.type !== "custom_message" || entry.customType !== SKILL_PROMPT) return false;
		const details: unknown = entry.details;
		return typeof details === "object" && details !== null && "name" in details && details.name === "poteto-mode";
	}).length;
}

/** The poteto-mode extension for a package layout; the default export uses the real one, tests pass a fixture root. */
export function createPotetoMode(paths: PstackPaths) {
	return function potetoMode(pi: ExtensionAPI): void {
		// A window opened from a brief without the path searched ~/.cursor/plugins/ and read Cursor's older copy.
		const skillAt = `When your definition or brief asks for the poteto-mode skill, read it at ${paths.skill}. Ignore a path under ~/.cursor/plugins/: it holds Cursor's older copy.`;
		const scope = scopePaths(paths);
		const loaded = fingerprint(paths);

		/** The skill as Cursor attaches it to a `/poteto-mode` message, in Cursor's wording and order. */
		const attachment = () => {
			const body = readFileSync(paths.skill, "utf8").replace(/^---\n[\s\S]*?\n---\n/, "").trim();
			return {
				customType: SKILL_PROMPT,
				display: true,
				attribution: "user" as const,
				details: { name: "poteto-mode", path: paths.skill, lineCount: body.split("\n").length },
				content: [
					"<manually_attached_skills>",
					"The user has manually attached the following skills to their message.",
					"These skills contain specific instructions or workflows that the user wants you to follow for this request.",
					"Only read the files if needed, the full skill content is inlined here.",
					"",
					"Skill Name: poteto-mode",
					`Path: ${paths.skill}`,
					"SKILL.md content:",
					body,
					"</manually_attached_skills>",
				].join("\n"),
			};
		};

		let active = false;
		// Set while an attachment is owed to the next turn that starts: the number of attachments the branch carried when it was
		// requested; the next turn's before_agent_start sends one until the branch carries more. Cases: restore for a session the
		// earlier extension turned on (skill was in the system prompt, nothing recorded), a switch-on that starts no turn
		// (shortcut, --poteto), and `/poteto-mode <task>` sent while a turn runs. For the last, OMP's queue would deliver a
		// separately queued attachment as its own turn (it only groups hidden companions of a known kind with the next user
		// message), so the task is queued alone and the attachment rides along when that turn starts.
		let awaiting: number | undefined;

		// Only the root window has a status line to show; a subagent's context must not clear or set it.
		const refreshStatus = (ctx: ExtensionContext) => {
			if (ctx.agent.kind !== "main") return;
			ctx.ui.setStatus(STATUS_KEY, active ? STATUS_TEXT : undefined);
		};

		const restore = (ctx: ExtensionContext) => {
			active = isModeOn(ctx);
			awaiting = active && countAttachments(ctx) === 0 ? 0 : undefined;
			refreshStatus(ctx);
		};
		pi.on("session_start", (_e, ctx) => {
			restore(ctx);
			if (ctx.agent.kind === "main" && pi.getFlag(FLAG) === true && !active) switchOn(ctx);
		});
		pi.on("session_switch", (_e, ctx) => restore(ctx));
		pi.on("session_branch", (_e, ctx) => restore(ctx));
		pi.on("session_tree", (_e, ctx) => restore(ctx));

		const record = (on: boolean, ctx: ExtensionContext) => {
			active = on;
			pi.appendEntry(MODE_ENTRY, { on });
			refreshStatus(ctx);
			ctx.ui.notify(on ? "poteto-mode 已开启" : "poteto-mode 已关闭", "info");
		};
		/** The command's switch: it sends the attachment itself, or owes it to the queued turn, so nothing is left to backfill here. */
		const setActive = (on: boolean, ctx: ExtensionContext) => {
			record(on, ctx);
			awaiting = undefined;
		};
		/** The switch for shortcut and flag: starts no turn; the next turn's before_agent_start attaches the skill once. */
		function switchOn(ctx: ExtensionContext) {
			record(true, ctx);
			awaiting = countAttachments(ctx) === 0 ? 0 : undefined;
		}

		pi.registerShortcut(SHORTCUT, {
			description: "开关 poteto-mode（开启后下一条消息带上技能）",
			handler: (ctx) => (active ? setActive(false, ctx) : switchOn(ctx)),
		});
		pi.registerFlag(FLAG, { description: "Start with poteto-mode on", type: "boolean" });

		pi.registerCommand("poteto-mode", {
			get description() {
				return `Poteto mode: ${active ? "on" : "off"}（附上 poteto-mode 技能发出任务；off 收起适配说明）`;
			},
			getArgumentCompletions: (prefix) =>
				[{ value: "off", label: "off", description: active ? "收起 pstack 适配说明" : "当前未开启" }].filter((item) => item.value.startsWith(prefix.trim())),
			handler: async (args, ctx) => {
				const task = (args ?? "").trim();
				if (task === "off") return setActive(false, ctx);
				if (!active) setActive(true, ctx);
				const text = `/poteto-mode ${task}`.trim();
				if (ctx.isIdle()) {
					awaiting = undefined;
					pi.sendMessage(attachment());
					pi.sendUserMessage(text);
					return;
				}
				// While a turn runs, the task waits for it as a follow-up; the attachment is added to that turn when it starts.
				awaiting = countAttachments(ctx);
				pi.sendUserMessage(text, { deliverAs: "followUp" });
			},
		});

		let warned = false;
		pi.on("before_agent_start", (event, ctx) => {
			const kind = pstackScope(ctx, scope);
			if (!kind) return;
			const coordinator = kind === "coordinator";
			// A pstack skill run outside /poteto-mode (poteto-grill, architect, how) needs the adapter as much as a run does:
			// given only the skill's pointer to it, the host's own delegation rules won and runs fell back to `task` and `reviewer`.
			const skill = kind === "skill" ? attachedSkill(ctx, scope.skills) : undefined;

			const stale = ctx.agent.kind === "main" && fingerprint(paths) !== loaded;
			if (stale && !warned) {
				warned = true;
				ctx.ui.notify("pstack 扩展已更新，这个窗口还在用旧版：/exit 后用 omp --resume 接回", "warning");
			}
			const attached = "The user attached the poteto-mode skill in this session. Load on demand: playbooks at skill://poteto-mode/playbooks/<name>.md, ## Principles leaves at skill://principle-<name>, and standalone skills (unslop, technical-writing, benchmark-checklist, show-me-your-work, etc.) at skill://<name>.";
			const invoked = `The user invoked the pstack skill ${skill} in this session, outside /poteto-mode. Follow that skill. Read a poteto-mode playbook, principle leaf (skill://principle-<name>), or standalone skill (skill://<name>) only where the skill points to one.`;
			const [tag, lead] = coordinator
				? ["poteto_mode", [attached, stale && STALE].filter(Boolean).join("\n\n")]
				: skill
					? ["pstack_skill", [invoked, stale && STALE].filter(Boolean).join("\n\n")]
					: ["pstack_delegate", `You are one of pstack's subagents. ${skillAt}`];
			// OMP's own "# Delegation" section runs up to the next `# `, `§ `, or `⁂ ` heading.
			const base = event.systemPrompt.map((part) => part.replace(/(^|\n)# Delegation\n[\s\S]*?(?=\n# |\n[§⁂] |$)/, "$1"));
			const block = [
				`<${tag}>`,
				lead,
				`The host's general delegation rules do not apply here. The pstack skills are written for Cursor; when one names a Cursor tool, subagent type, path, model, or product, map it with the OMP adapter inlined below (source: ${paths.adapter}; already loaded here, so do not re-read it from disk) and invent nothing beyond it.`,
				readFileSync(paths.adapter, "utf8").trim(),
				`</${tag}>`,
			].join("\n\n");
			const systemPrompt = [...base, block];
			if (!coordinator || awaiting === undefined) return { systemPrompt };
			// Cleared only once the attachment is in the branch: OMP can run this hook several times for one turn
			// (it re-runs when the base prompt changes underneath) and keeps only the last result.
			if (countAttachments(ctx) > awaiting) {
				awaiting = undefined;
				return { systemPrompt };
			}
			return { systemPrompt, message: attachment() };
		});
	};
}

/** The package's only entry point: it registers the pause-list gate too, so a gate that fails to load makes /poteto-mode fail with it. */
export default function potetoMode(pi: ExtensionAPI): void {
	const paths = pstackPaths(`${import.meta.dir}/..`, import.meta.dir);
	createPotetoMode(paths)(pi);
	createPstackPolicy(paths)(pi);
}
