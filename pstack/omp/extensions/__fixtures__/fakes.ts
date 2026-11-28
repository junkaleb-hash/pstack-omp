/** Test doubles for the OMP extension API: just enough of `pi` and `ctx` for the pstack extensions. Never shipped (the generator skips __fixtures__). */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type PstackPaths, pstackPaths } from "../lib/paths";

export const SKILL_BODY = "# poteto-mode skill body\nline two";
export const ADAPTER_TEXT = "# OMP adapter\nmap Cursor names here";
export const AGENT_NAMES = ["poteto-agent", "poteto-reviewer-claude"];

/** A temp package root shaped like harness/pstack-omp: skills/poteto-mode, agents/*.md, docs/harness/omp.md, extensions/. */
export function makeRoot(): PstackPaths {
	const root = mkdtempSync(join(tmpdir(), "pstack-ext-"));
	mkdirSync(join(root, "skills/poteto-mode"), { recursive: true });
	mkdirSync(join(root, "skills/poteto-grill"), { recursive: true });
	mkdirSync(join(root, "agents"), { recursive: true });
	mkdirSync(join(root, "docs/harness"), { recursive: true });
	mkdirSync(join(root, "extensions/lib"), { recursive: true });
	writeFileSync(join(root, "skills/poteto-mode/SKILL.md"), `---\nname: poteto-mode\n---\n${SKILL_BODY}\n`);
	writeFileSync(join(root, "skills/poteto-grill/SKILL.md"), "---\nname: poteto-grill\n---\ngrill\n");
	for (const name of AGENT_NAMES) writeFileSync(join(root, "agents", `${name}.md`), `---\nname: ${name}\n---\nbody\n`);
	writeFileSync(join(root, "docs/harness/omp.md"), `${ADAPTER_TEXT}\n`);
	writeFileSync(join(root, "extensions/poteto-mode.ts"), "// extension\n");
	writeFileSync(join(root, "extensions/lib/scope.ts"), "// lib\n");
	return pstackPaths(root);
}

export interface FakeEntry {
	type: string;
	[key: string]: unknown;
}

export interface CtxOptions {
	kind?: "main" | "sub";
	hasUI?: boolean;
	idle?: boolean;
	cwd?: string;
	/** Answer for ui.confirm. */
	confirm?: boolean;
	/** The shared branch; extensions append to it through the fake pi. */
	branch?: FakeEntry[];
}

export interface FakeCtx {
	agent: { kind: "main" | "sub" };
	hasUI: boolean;
	cwd: string;
	isIdle(): boolean;
	idle: boolean;
	sessionManager: { getBranch(): FakeEntry[]; getEntries(): FakeEntry[] };
	ui: {
		statuses: Array<[string, string | undefined]>;
		notifications: Array<[string, string | undefined]>;
		confirms: Array<[string, string]>;
		setStatus(key: string, text: string | undefined): void;
		notify(message: string, type?: string): void;
		confirm(title: string, message: string): Promise<boolean>;
	};
}

export function makeCtx(options: CtxOptions = {}): FakeCtx {
	const branch = options.branch ?? [];
	const ctx: FakeCtx = {
		agent: { kind: options.kind ?? "main" },
		hasUI: options.hasUI ?? true,
		cwd: options.cwd ?? "/work/repo",
		idle: options.idle ?? true,
		isIdle: () => ctx.idle,
		sessionManager: { getBranch: () => branch, getEntries: () => branch },
		ui: {
			statuses: [],
			notifications: [],
			confirms: [],
			setStatus: (key, text) => void ctx.ui.statuses.push([key, text]),
			notify: (message, type) => void ctx.ui.notifications.push([message, type]),
			confirm: async (title, message) => {
				ctx.ui.confirms.push([title, message]);
				return options.confirm ?? false;
			},
		},
	};
	return ctx;
}

type Handler = (event: unknown, ctx: FakeCtx) => unknown;

/** Records registrations; `appendEntry` writes a custom entry to the branch the way OMP does. */
export function makePi(branch: FakeEntry[], flags: Record<string, boolean | string | undefined> = {}) {
	const handlers = new Map<string, Handler[]>();
	const commands = new Map<string, { handler: (args: string, ctx: FakeCtx) => unknown; description?: string }>();
	const shortcuts = new Map<string, { handler: (ctx: FakeCtx) => unknown }>();
	const registeredFlags = new Map<string, { type: string }>();
	const messages: Array<{ message: Record<string, unknown>; options: unknown }> = [];
	const userMessages: Array<{ content: string; options: unknown }> = [];
	/** Every send, in call order, so a test can replay it through a model of the host's queue. */
	const sent: Array<{ kind: "message"; message: Record<string, unknown>; options?: { deliverAs?: string } } | { kind: "user"; content: string; options?: { deliverAs?: string } }> = [];
	const pi = {
		on: (event: string, handler: Handler) => void handlers.set(event, [...(handlers.get(event) ?? []), handler]),
		registerCommand: (name: string, options: { handler: (args: string, ctx: FakeCtx) => unknown; description?: string }) => void commands.set(name, options),
		registerShortcut: (key: string, options: { handler: (ctx: FakeCtx) => unknown }) => void shortcuts.set(key, options),
		registerFlag: (name: string, options: { type: string }) => void registeredFlags.set(name, options),
		getFlag: (name: string) => flags[name],
		appendEntry: (customType: string, data?: unknown) => void branch.push({ type: "custom", customType, data }),
		sendMessage: (message: Record<string, unknown>, options?: { deliverAs?: string }) => {
			messages.push({ message, options });
			sent.push({ kind: "message", message, options });
		},
		sendUserMessage: (content: string, options?: { deliverAs?: string }) => {
			userMessages.push({ content, options });
			sent.push({ kind: "user", content, options });
		},
	};
	return {
		pi,
		commands,
		shortcuts,
		registeredFlags,
		messages,
		userMessages,
		sent,
		async emit(event: string, ctx: FakeCtx, payload: Record<string, unknown> = {}) {
			let last: unknown;
			for (const handler of handlers.get(event) ?? []) last = (await handler({ type: event, ...payload }, ctx)) ?? last;
			return last;
		},
	};
}

/** What OMP records when the user attaches a skill with `/skill:<name>`. */
export function skillPrompt(name: string, path: string): FakeEntry {
	return { type: "custom_message", customType: "skill-prompt", details: { name, path } };
}
