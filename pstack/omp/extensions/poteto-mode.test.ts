import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ADAPTER_TEXT, AGENT_NAMES, type FakeCtx, type FakeEntry, makeCtx, makePi, makeRoot, SKILL_BODY, skillPrompt } from "./__fixtures__/fakes";
import { drainFollowUps, queuedFollowUps } from "./__fixtures__/host-queue";
import { createPotetoMode, FLAG, SHORTCUT, STATUS_KEY, STATUS_TEXT } from "./poteto-mode";

const PROMPT = ["# Role\nyou are an agent\n\n# Delegation\nuse the task tool for everything\n\n# Other\nkeep this"];

interface Turn {
	systemPrompt: string[];
	message?: { customType: string; details: { name: string } };
}

function setup(options: { branch?: FakeEntry[]; flags?: Record<string, boolean | string | undefined> } = {}) {
	const paths = makeRoot();
	const branch = options.branch ?? [];
	const fake = makePi(branch, options.flags);
	createPotetoMode(paths)(fake.pi as never);
	const main = (extra: { idle?: boolean } = {}) => makeCtx({ branch, ...extra });
	const turn = async (ctx: FakeCtx) => (await fake.emit("before_agent_start", ctx, { systemPrompt: PROMPT })) as Turn | undefined;
	const modeEntries = () => branch.filter((entry) => entry.customType === "pstack.mode").map((entry) => (entry.data as { on: boolean }).on);
	const lastStatus = (ctx: FakeCtx) => ctx.ui.statuses.at(-1);
	return { paths, branch, fake, main, turn, modeEntries, lastStatus };
}

describe("/poteto-mode command", () => {
	test("on: records the switch, shows the status, sends the attachment then the user message", async () => {
		const { fake, main, modeEntries, lastStatus, turn } = setup();
		const ctx = main();
		await fake.commands.get("poteto-mode")?.handler("fix the bug", ctx);
		expect(modeEntries()).toEqual([true]);
		expect(lastStatus(ctx)).toEqual([STATUS_KEY, STATUS_TEXT]);
		expect(fake.messages).toHaveLength(1);
		expect(fake.messages[0].message.customType).toBe("skill-prompt");
		expect(String(fake.messages[0].message.content)).toContain(SKILL_BODY);
		expect(fake.messages[0].options).toBeUndefined();
		expect(fake.userMessages).toEqual([{ content: "/poteto-mode fix the bug", options: undefined }]);
		// The command sent the attachment itself: the next turn must not attach it again.
		expect((await turn(ctx))?.message).toBeUndefined();
	});

	test("a bare /poteto-mode sends just the command", async () => {
		const { fake, main } = setup();
		await fake.commands.get("poteto-mode")?.handler("", main());
		expect(fake.userMessages.map((entry) => entry.content)).toEqual(["/poteto-mode"]);
	});

	test("off: records the switch, clears the status, sends nothing", async () => {
		const { fake, main, modeEntries, lastStatus, turn } = setup();
		const ctx = main();
		await fake.commands.get("poteto-mode")?.handler("go", ctx);
		await fake.commands.get("poteto-mode")?.handler("off", ctx);
		expect(modeEntries()).toEqual([true, false]);
		expect(lastStatus(ctx)).toEqual([STATUS_KEY, undefined]);
		expect(fake.messages).toHaveLength(1);
		expect(fake.userMessages).toHaveLength(1);
		expect(ctx.ui.notifications.map(([text]) => text)).toEqual(["poteto-mode 已开启", "poteto-mode 已关闭"]);
		expect(await turn(ctx)).toBeUndefined();
	});

	describe("busy: the task waits for the running turn", () => {
		test("only the task is queued, as a follow-up", async () => {
			const { fake, main } = setup();
			await fake.commands.get("poteto-mode")?.handler("later", main({ idle: false }));
			expect(fake.messages).toEqual([]);
			expect(fake.userMessages).toEqual([{ content: "/poteto-mode later", options: { deliverAs: "followUp" } }]);
		});

		test("replayed through the host's queue rules, the skill and the task arrive in the same turn", async () => {
			const { fake, main, branch, turn } = setup();
			const ctx = main({ idle: false });
			await fake.commands.get("poteto-mode")?.handler("later", ctx);
			const turns = await drainFollowUps(queuedFollowUps(fake.sent), ctx, branch, (c) => turn(c));
			expect(turns).toHaveLength(1);
			const [first] = turns;
			expect(first.delivered.map((item) => item.role === "user" ? item.text : item.customType)).toEqual(["/poteto-mode later", "skill-prompt"]);
			expect(first.delivered[1].text).toContain(SKILL_BODY);
		});

		test("a skill queued as its own follow-up would be a turn without the task (the shape this replaced)", async () => {
			const { fake, main, branch, turn } = setup();
			const ctx = main({ idle: false });
			fake.pi.sendMessage({ customType: "skill-prompt", display: true, attribution: "user", content: "skill" }, { deliverAs: "followUp" });
			fake.pi.sendUserMessage("/poteto-mode later", { deliverAs: "followUp" });
			const turns = await drainFollowUps(queuedFollowUps(fake.sent), ctx, branch, (c) => turn(c));
			expect(turns).toHaveLength(2);
			expect(turns[0].delivered.some((item) => item.text.includes("/poteto-mode"))).toBe(false);
		});

		test("an attachment already on the branch is sent again with the new task", async () => {
			const { fake, main, branch, turn } = setup({ branch: [skillPrompt("poteto-mode", "/x"), { type: "custom", customType: "pstack.mode", data: { on: true } }] });
			const ctx = main({ idle: false });
			await fake.commands.get("poteto-mode")?.handler("again", ctx);
			const turns = await drainFollowUps(queuedFollowUps(fake.sent), ctx, branch, (c) => turn(c));
			expect(turns).toHaveLength(1);
			expect(turns[0].delivered.map((item) => item.customType)).toEqual([undefined, "skill-prompt"]);
		});

		test("the hook may run several times for one turn; the attachment is offered each time until it is recorded", async () => {
			const { fake, main, branch, turn } = setup();
			const ctx = main({ idle: false });
			await fake.commands.get("poteto-mode")?.handler("later", ctx);
			expect((await turn(ctx))?.message?.customType).toBe("skill-prompt");
			expect((await turn(ctx))?.message?.customType).toBe("skill-prompt");
			branch.push({ type: "custom_message", customType: "skill-prompt", details: { name: "poteto-mode", path: "/x" } });
			expect((await turn(ctx))?.message).toBeUndefined();
		});

		test("off before the queued turn runs sends no attachment", async () => {
			const { fake, main, branch, turn } = setup();
			const ctx = main({ idle: false });
			await fake.commands.get("poteto-mode")?.handler("later", ctx);
			await fake.commands.get("poteto-mode")?.handler("off", ctx);
			const turns = await drainFollowUps(queuedFollowUps(fake.sent), ctx, branch, (c) => turn(c));
			expect(turns[0].delivered.some((item) => item.customType === "skill-prompt")).toBe(false);
		});
	});

	test("idle: the attachment and the task are sent at once, with no delivery option", async () => {
		const { fake, main } = setup();
		await fake.commands.get("poteto-mode")?.handler("now", main({ idle: true }));
		expect(fake.messages[0].options).toBeUndefined();
		expect(fake.userMessages[0].options).toBeUndefined();
	});

	test("the description shows the state", async () => {
		const { fake, main } = setup();
		const command = fake.commands.get("poteto-mode") as { description?: string; handler: (args: string, ctx: FakeCtx) => unknown };
		expect(command.description).toContain("off");
		await command.handler("x", main());
		expect(command.description).toContain("on");
	});
});

describe("shortcut", () => {
	test("is registered on a key OMP and the user's setup leave free", () => {
		const { fake } = setup();
		expect([...fake.shortcuts.keys()]).toEqual([SHORTCUT]);
		expect(SHORTCUT).toBe("alt+shift+o");
	});

	test("toggle on starts no turn; the next turn attaches the skill once", async () => {
		const { fake, main, branch, modeEntries, lastStatus, turn } = setup();
		const ctx = main();
		await fake.shortcuts.get(SHORTCUT)?.handler(ctx);
		expect(modeEntries()).toEqual([true]);
		expect(lastStatus(ctx)).toEqual([STATUS_KEY, STATUS_TEXT]);
		expect(fake.messages).toEqual([]);
		expect(fake.userMessages).toEqual([]);

		const first = await turn(ctx);
		expect(first?.message?.customType).toBe("skill-prompt");
		expect(first?.message?.details.name).toBe("poteto-mode");
		expect(first?.systemPrompt.join("\n")).toContain("<poteto_mode>");
		// Until the attachment reaches the branch OMP may run the hook again, and must get it again.
		expect((await turn(ctx))?.message?.customType).toBe("skill-prompt");
		branch.push({ type: "custom_message", ...first?.message });
		expect((await turn(ctx))?.message).toBeUndefined();
	});

	test("toggle off clears the status and records off", async () => {
		const { fake, main, modeEntries, lastStatus, turn } = setup();
		const ctx = main();
		await fake.shortcuts.get(SHORTCUT)?.handler(ctx);
		await fake.shortcuts.get(SHORTCUT)?.handler(ctx);
		expect(modeEntries()).toEqual([true, false]);
		expect(lastStatus(ctx)).toEqual([STATUS_KEY, undefined]);
		expect(fake.messages).toEqual([]);
		expect(await turn(ctx)).toBeUndefined();
	});

	test("toggling on again after an earlier attachment does not attach twice", async () => {
		const { fake, main, turn } = setup({ branch: [skillPrompt("poteto-mode", "/x")] });
		const ctx = main();
		await fake.shortcuts.get(SHORTCUT)?.handler(ctx);
		const result = await turn(ctx);
		expect(result?.message).toBeUndefined();
		expect(result?.systemPrompt.join("\n")).toContain("<poteto_mode>");
	});
});

describe("--poteto flag", () => {
	test("is a registered boolean flag", () => {
		const { fake } = setup();
		expect(fake.registeredFlags.get(FLAG)?.type).toBe("boolean");
		expect(FLAG).toBe("poteto");
	});

	test("turns poteto-mode on at the main session's start without starting a turn", async () => {
		const { fake, main, modeEntries, lastStatus, turn } = setup({ flags: { poteto: true } });
		const ctx = main();
		await fake.emit("session_start", ctx);
		expect(modeEntries()).toEqual([true]);
		expect(lastStatus(ctx)).toEqual([STATUS_KEY, STATUS_TEXT]);
		expect(fake.messages).toEqual([]);
		expect(fake.userMessages).toEqual([]);
		expect((await turn(ctx))?.message?.customType).toBe("skill-prompt");
	});

	test("does nothing when already on, or when the flag is not given", async () => {
		const on = setup({ flags: { poteto: true }, branch: [{ type: "custom", customType: "pstack.mode", data: { on: true } }] });
		await on.fake.emit("session_start", on.main());
		expect(on.modeEntries()).toEqual([true]);

		const off = setup({ flags: {} });
		const ctx = off.main();
		await off.fake.emit("session_start", ctx);
		expect(off.modeEntries()).toEqual([]);
		expect(off.lastStatus(ctx)).toEqual([STATUS_KEY, undefined]);
	});

	test("a subagent session ignores the flag", async () => {
		const { fake, branch, modeEntries } = setup({ flags: { poteto: true } });
		await fake.emit("session_start", makeCtx({ kind: "sub", branch }));
		expect(modeEntries()).toEqual([]);
	});
});

describe("restore from the branch", () => {
	test("session_start shows the status for a branch that is on", async () => {
		const { fake, main, lastStatus } = setup({ branch: [{ type: "custom", customType: "pstack.mode", data: { on: true } }, skillPrompt("poteto-mode", "/x")] });
		const ctx = main();
		await fake.emit("session_start", ctx);
		expect(lastStatus(ctx)).toEqual([STATUS_KEY, STATUS_TEXT]);
	});

	test("a session turned on by the older extension gets the attachment once", async () => {
		const { fake, main, branch, turn } = setup({ branch: [{ type: "custom", customType: "pstack.mode", data: { on: true } }] });
		const ctx = main();
		await fake.emit("session_start", ctx);
		const first = await turn(ctx);
		expect(first?.message?.customType).toBe("skill-prompt");
		branch.push({ type: "custom_message", ...first?.message });
		expect((await turn(ctx))?.message).toBeUndefined();
	});

	test("the latest entry wins, and switch / branch / tree events re-read the branch", async () => {
		const { fake, main, branch, lastStatus } = setup({ branch: [{ type: "custom", customType: "pstack.mode", data: { on: true } }, { type: "custom", customType: "pstack.mode", data: { on: false } }] });
		const ctx = main();
		await fake.emit("session_start", ctx);
		expect(lastStatus(ctx)).toEqual([STATUS_KEY, undefined]);
		for (const event of ["session_switch", "session_branch", "session_tree"]) {
			branch.push({ type: "custom", customType: "pstack.mode", data: { on: true } });
			await fake.emit(event, ctx);
			expect(lastStatus(ctx)).toEqual([STATUS_KEY, STATUS_TEXT]);
			branch.push({ type: "custom", customType: "pstack.mode", data: { on: false } });
			await fake.emit(event, ctx);
			expect(lastStatus(ctx)).toEqual([STATUS_KEY, undefined]);
		}
	});

	test("a subagent's events never touch the status line", async () => {
		const { fake, branch } = setup();
		const ctx = makeCtx({ kind: "sub", branch });
		await fake.emit("session_start", ctx);
		await fake.emit("session_switch", ctx);
		expect(ctx.ui.statuses).toEqual([]);
	});
});

describe("before_agent_start", () => {
	const modeOn: FakeEntry = { type: "custom", customType: "pstack.mode", data: { on: true } };

	test("coordinator: strips # Delegation, injects the adapter", async () => {
		const { main, turn, paths } = setup({ branch: [modeOn, skillPrompt("poteto-mode", "/x")] });
		const result = await turn(main());
		const prompt = result?.systemPrompt.join("\n") ?? "";
		expect(prompt).not.toContain("# Delegation");
		expect(prompt).not.toContain("use the task tool for everything");
		expect(prompt).toContain("# Role");
		expect(prompt).toContain("# Other\nkeep this");
		expect(prompt).toContain("<poteto_mode>");
		expect(prompt).toContain(ADAPTER_TEXT);
		expect(prompt).toContain(paths.adapter);
		expect(result?.message).toBeUndefined();
	});

	test("coordinator: preserves ⁂ Workflow and § Workflow headers after # Delegation", async () => {
		for (const divider of ["⁂ Workflow", "§ Workflow"]) {
			const { main, fake } = setup({ branch: [modeOn, skillPrompt("poteto-mode", "/x")] });
			const systemPrompt = [
				`# Exploration\nkeep exploration\n\n# Delegation\nuse task\n## Delegation gates\ngate rules\n\n${divider}\n# 1. Before Editing\nkeep editing`,
			];
			const result = (await fake.emit("before_agent_start", main(), { systemPrompt })) as Turn | undefined;
			const prompt = result?.systemPrompt.join("\n") ?? "";
			expect(prompt).not.toContain("# Delegation");
			expect(prompt).not.toContain("## Delegation gates");
			expect(prompt).toContain("# Exploration\nkeep exploration");
			expect(prompt).toContain(`${divider}\n# 1. Before Editing\nkeep editing`);
		}
	});

	test("skill: a pstack skill attached outside poteto-mode gets the adapter", async () => {
		const { main, turn, paths } = setup();
		const ctx = main();
		ctx.sessionManager.getBranch().push(skillPrompt("poteto-grill", join(paths.skills, "poteto-grill/SKILL.md")));
		const prompt = (await turn(ctx))?.systemPrompt.join("\n") ?? "";
		expect(prompt).toContain("<pstack_skill>");
		expect(prompt).toContain("pstack skill poteto-grill");
		expect(prompt).toContain(ADAPTER_TEXT);
		expect(prompt).not.toContain("# Delegation");
	});

	test("skill: a skill from outside the package does not count", async () => {
		const { main, turn } = setup({ branch: [skillPrompt("their-skill", "/somewhere/else/skills/their-skill/SKILL.md")] });
		expect(await turn(main())).toBeUndefined();
	});

	test("delegate: a subagent from this package's agents gets the adapter and the skill path", async () => {
		const { branch, turn, paths } = setup();
		branch.push({ type: "session_init", agent: AGENT_NAMES[1] });
		const result = await turn(makeCtx({ kind: "sub", branch }));
		const prompt = result?.systemPrompt.join("\n") ?? "";
		expect(prompt).toContain("<pstack_delegate>");
		expect(prompt).toContain(paths.skill);
		expect(prompt).toContain(ADAPTER_TEXT);
		expect(prompt).not.toContain("# Delegation");
		expect(result?.message).toBeUndefined();
	});

	test("out of scope: nothing is injected", async () => {
		const { branch, main, turn } = setup();
		expect(await turn(main())).toBeUndefined();
		branch.push({ type: "session_init", agent: "reviewer" });
		expect(await turn(makeCtx({ kind: "sub", branch }))).toBeUndefined();
		// poteto-mode on in the branch does not make a subagent a coordinator.
		const other = setup({ branch: [modeOn] });
		const sub = makeCtx({ kind: "sub", branch: other.branch });
		expect(await other.turn(sub)).toBeUndefined();
	});
});

describe("stale window warning", () => {
	test("a change to any extension file, lib included, warns once; a subagent never warns", async () => {
		const { paths, main, turn, branch } = setup({ branch: [{ type: "custom", customType: "pstack.mode", data: { on: true } }, skillPrompt("poteto-mode", "/x")] });
		const ctx = main();
		expect((await turn(ctx))?.systemPrompt.join("\n")).not.toContain("restart this window");

		writeFileSync(join(paths.extensions, "lib/scope.ts"), "// changed\n");
		const stale = await turn(ctx);
		expect(stale?.systemPrompt.join("\n")).toContain("restart this window");
		expect(ctx.ui.notifications.filter(([, type]) => type === "warning")).toHaveLength(1);
		await turn(ctx);
		expect(ctx.ui.notifications.filter(([, type]) => type === "warning")).toHaveLength(1);

		branch.push({ type: "session_init", agent: AGENT_NAMES[0] });
		const sub = makeCtx({ kind: "sub", branch });
		expect((await turn(sub))?.systemPrompt.join("\n")).not.toContain("restart this window");
		expect(sub.ui.notifications).toEqual([]);
	});

	test("a changed agent definition warns", async () => {
		const { paths, main, turn } = setup({ branch: [{ type: "custom", customType: "pstack.mode", data: { on: true } }, skillPrompt("poteto-mode", "/x")] });
		writeFileSync(join(paths.agents, `${AGENT_NAMES[0]}.md`), "---\nname: poteto-agent\n---\nchanged\n");
		expect((await turn(main()))?.systemPrompt.join("\n")).toContain("restart this window");
	});
});
