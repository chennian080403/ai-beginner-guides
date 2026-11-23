/**
 * ESC Recall — 按 ESC 中断后，把刚发出去的那条消息放回输入框
 *
 * 做法：不抢占 ESC 键位，而是监听 pi 的 `agent_settled` 事件。
 * pi 自己按下 ESC 时的原生行为原封不动（能取消自动补全、能停 bash、
 * 双击 ESC 打开会话树、把排队中的消息放回输入框），事件里带
 * `aborted: true` 就说明这轮是被中断的，此时再把刚发的用户消息补回输入框。
 *
 * 另外提供 /recall：不中断，直接把上一条用户消息放回输入框。
 *
 * 安全约束：输入框里已经有你正在打的字时绝不覆盖，只做提示。
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

function lastUserMessageText(ctx: ExtensionContext): string | undefined {
	const entries = ctx.sessionManager.getEntries();
	for (let i = entries.length - 1; i >= 0; i--) {
		const entry = entries[i] as { type?: string; message?: { role?: string; content?: unknown } };
		if (entry?.type !== "message") continue;
		const message = entry.message;
		if (!message || message.role !== "user") continue;

		const content = message.content;
		let text = "";
		if (typeof content === "string") {
			text = content;
		} else if (Array.isArray(content)) {
			text = content
				.filter((block): block is { type: "text"; text: string } => block?.type === "text" && typeof block.text === "string")
				.map((block) => block.text)
				.join("\n");
		}
		if (text.trim()) return text;
	}
	return undefined;
}

function recallIntoEditor(ctx: ExtensionContext, reason: string): void {
	const text = lastUserMessageText(ctx);
	if (!text) return;

	if (ctx.ui.getEditorText().trim()) {
		ctx.ui.notify("输入框已有内容，没有覆盖。想取回上一条请先清空输入框，或用 /tree", "warning");
		return;
	}

	ctx.ui.setEditorText(text);
	ctx.ui.notify(reason, "info");
}

export default function (pi: ExtensionAPI) {
	// ESC 中断后：pi 已经把排队消息放回输入框，这里补上刚发出去的那条正文
	pi.on("agent_settled", (event, ctx) => {
		if (!event?.aborted) return;
		recallIntoEditor(ctx, "已中断，消息已放回输入框，改完回车重发");
	});

	pi.registerCommand("recall", {
		description: "把上一条用户消息放回输入框（不中断当前任务）",
		handler: async (_args, ctx) => {
			recallIntoEditor(ctx, "已把上一条消息放回输入框");
		},
	});
}
