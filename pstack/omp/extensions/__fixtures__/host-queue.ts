/**
 * A model of how OMP 19.2.1 drains follow-ups, so tests can replay what an extension queued. Sources:
 * - modes/settings.ts: `followUpMode` defaults to "one-at-a-time": each queue item starts its own turn after the current one ends.
 * - session/agent-session.ts (setQueuedMessageGrouping): an item joins the next one only when it is a hidden companion
 *   (`isHiddenUserCompanion`: display false and a known customType such as a magic-keyword notice or an image attachment).
 *   A visible skill attachment (`display: true`, user attribution) is a user prompt by itself, so it is its own turn.
 * - #prepareQueuedUserMessages / #prepareAgentStart: every group with a user-authored message runs before_agent_start, whose
 *   returned `message` is delivered right after the group's own messages.
 */
import type { FakeCtx, FakeEntry } from "./fakes";

type Sent = { kind: "message"; message: Record<string, unknown>; options?: { deliverAs?: string } } | { kind: "user"; content: string; options?: { deliverAs?: string } };

export interface QueuedItem {
	role: "user" | "custom";
	customType?: string;
	display?: boolean;
	attribution?: string;
	text: string;
}

export interface DeliveredTurn {
	/** What the model receives this turn, in order: the queue items, then whatever before_agent_start added. */
	delivered: QueuedItem[];
}

const HIDDEN_COMPANION_TYPES = ["session-agent-notice", "image-attachment", "video-attachment", "image-attachment-description"];

function isHiddenCompanion(item: QueuedItem): boolean {
	return item.role === "custom" && item.display === false && item.customType !== undefined && HIDDEN_COMPANION_TYPES.includes(item.customType);
}

function isUserAuthored(item: QueuedItem): boolean {
	if (item.role === "user") return true;
	return item.role === "custom" && item.attribution === "user" && item.display !== false;
}

/** The items an extension queued with `deliverAs: "followUp"`, in order. */
export function queuedFollowUps(sent: readonly Sent[]): QueuedItem[] {
	return sent
		.filter((entry) => entry.options?.deliverAs === "followUp")
		.map((entry) =>
			entry.kind === "user"
				? { role: "user" as const, text: entry.content }
				: {
						role: "custom" as const,
						customType: String(entry.message.customType),
						display: entry.message.display !== false,
						attribution: String(entry.message.attribution ?? "agent"),
						text: String(entry.message.content),
					},
		);
}

/** Splits the queue into turns the way the host does and runs before_agent_start for each; delivered custom messages reach the branch. */
export async function drainFollowUps(
	queue: readonly QueuedItem[],
	ctx: FakeCtx,
	branch: FakeEntry[],
	beforeAgentStart: (ctx: FakeCtx, prompt: string) => Promise<{ message?: Record<string, unknown> } | undefined>,
): Promise<DeliveredTurn[]> {
	const groups: QueuedItem[][] = [];
	for (const item of queue) {
		const previous = groups.at(-1)?.at(-1);
		if (previous && isHiddenCompanion(previous)) groups.at(-1)?.push(item);
		else groups.push([item]);
	}
	const turns: DeliveredTurn[] = [];
	for (const group of groups) {
		const users = group.filter(isUserAuthored);
		if (users.length === 0) continue;
		const result = await beforeAgentStart(ctx, users.map((item) => item.text).join("\n\n"));
		const delivered = [...group];
		if (result?.message) {
			delivered.push({
				role: "custom",
				customType: String(result.message.customType),
				display: result.message.display !== false,
				attribution: String(result.message.attribution ?? "user"),
				text: String(result.message.content),
			});
			branch.push({ type: "custom_message", ...result.message });
		}
		turns.push({ delivered });
	}
	return turns;
}
