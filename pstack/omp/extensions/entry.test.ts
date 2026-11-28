import { expect, test } from "bun:test";
import { type FakeEntry, makeCtx, makePi } from "./__fixtures__/fakes";
import * as policyModule from "./pstack-policy";
import potetoMode from "./poteto-mode";

const modeOn: FakeEntry = { type: "custom", customType: "pstack.mode", data: { on: true } };

test("the poteto-mode entry registers /poteto-mode and the pause-list gate together", async () => {
	const branch: FakeEntry[] = [modeOn];
	const fake = makePi(branch);
	potetoMode(fake.pi as never);
	expect([...fake.commands.keys()]).toEqual(["poteto-mode"]);

	// The gate is live from the same entry: --mirror is blocked without any git lookup.
	const ctx = makeCtx({ branch, hasUI: false });
	const result = (await fake.emit("tool_call", ctx, { toolName: "bash", toolCallId: "1", input: { command: "git push --mirror" } })) as { block?: boolean } | undefined;
	expect(result?.block).toBe(true);
});

test("pstack-policy is not an entry point of its own", () => {
	expect("default" in policyModule).toBe(false);
});
