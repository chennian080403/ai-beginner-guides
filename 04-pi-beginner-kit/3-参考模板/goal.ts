/**
 * /goal 目标模式：给 Pi 一个「必须变成真的结果」，它每轮收工前检查做完没有，
 * 没做完就自动再推一轮，直到它自己报「完成 / 卡住 / 暂停」或者到轮数上限。
 *
 * 命令：
 *   /goal <目标>        开始一个目标（已有目标在跑就排到后面）
 *   /goal next <目标>   排队，当前目标结束后自动开始
 *   /goal               看当前目标、已推几轮、排队情况
 *   /goal clear         停掉当前目标（排队的也清掉）；/goal stop 同义
 *   /goal max <N>       改轮数上限（默认 10，只管本会话）
 *
 * 判断靠回答最后一行的标记：【目标：完成】【目标：卡住】【目标：暂停】。
 * 按 Esc 打断、或请求报错，当前目标自动暂停，不会自己再推。
 * 没有目标时什么都不做：不注册工具、不改系统提示，不加重平时对话。
 */
import { appendFileSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const MARK = /【目标[:：]\s*(完成|卡住|暂停)】/;

export default function (pi: ExtensionAPI) {
	let goal: string | null = null;
	let rounds = 0;
	let maxRounds = Number(process.env.GOAL_MAX_ROUNDS) || 10;
	const queue: string[] = [];

	const rule = () =>
		`做完时回答最后一行单独写【目标：完成】；需要我拍板或缺资料、权限而做不下去时写【目标：卡住】并说明卡在哪；要我先看一眼再继续时写【目标：暂停】。没写标记就当没做完，会自动让你接着做。`;

	const startPrompt = (g: string) => `【目标模式】目标：${g}\n\n一直推进到这个结果变成真的、并且自己验证过。${rule()}`;

	const reset = () => {
		goal = null;
		rounds = 0;
	};

	const status = () =>
		goal
			? `目标进行中（第 ${rounds}/${maxRounds} 轮）：${goal}${queue.length ? `\n排队 ${queue.length} 个：${queue.join(" ｜ ")}` : ""}`
			: queue.length
				? `没有进行中的目标，排队 ${queue.length} 个`
				: "没有目标";

	pi.on("session_start", async () => {
		reset();
		queue.length = 0;
	});

	pi.registerCommand("goal", {
		description: "目标模式：没做完就自动再推一轮（/goal <目标>｜next <目标>｜clear｜max N）",
		handler: async (args, ctx) => {
			const a = (args || "").trim();
			const say = (m: string) => (ctx.hasUI ? ctx.ui.notify(m, "info") : console.error(`[goal] ${m}`));
			if (!a) return say(status());
			if (a === "stop" || a === "clear") {
				const had = goal;
				reset();
				queue.length = 0;
				return say(had ? `已停掉目标：${had}` : "本来就没有目标");
			}
			const mm = a.match(/^max\s+(\d+)$/);
			if (mm) {
				maxRounds = Math.max(1, Number(mm[1]));
				return say(`轮数上限改为 ${maxRounds}`);
			}
			const nx = a.match(/^next\s+([\s\S]+)$/);
			const text = nx ? nx[1].trim() : a;
			if (goal) {
				queue.push(text);
				return say(`已排队（前面还有 ${queue.length - 1} 个 + 当前目标）：${text}`);
			}
			goal = text;
			rounds = 1;
			say(`开始目标（上限 ${maxRounds} 轮）：${text}`);
			if (ctx.isIdle()) pi.sendUserMessage(startPrompt(text));
			else pi.sendUserMessage(startPrompt(text), { deliverAs: "followUp" });
			if (!ctx.hasUI) {
				await new Promise((r) => setTimeout(r, 50));
				await ctx.waitForIdle();
			}
		},
	});

	pi.on("agent_before_settle", async (event, ctx) => {
		if (process.env.GOAL_DEBUG) {
			appendFileSync(
				process.env.GOAL_DEBUG,
				JSON.stringify({ goal, rounds, outcome: event.outcome, canContinue: event.context.canContinue, n: event.context.llmMessages.length }) + "\n",
			);
		}
		if (!goal) return;
		const say = (m: string) => (ctx.hasUI ? ctx.ui.notify(m, "info") : console.error(`[goal] ${m}`));

		if (event.outcome !== "completed") {
			say(`目标已暂停（${event.outcome === "aborted" ? "被打断" : "请求出错"}），/goal clear 结束，或直接说话接着做`);
			rounds = 0;
			return;
		}

		const msgs = event.context.llmMessages as any[];
		let last = "";
		for (let i = msgs.length - 1; i >= 0; i--) {
			if (msgs[i].role !== "assistant") continue;
			const c = msgs[i].content;
			last = typeof c === "string" ? c : (c || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n");
			if (last.trim()) break;
		}
		const tail = last.trim().split("\n").slice(-3).join("\n");
		const m = tail.match(MARK);

		if (m) {
			const done = goal;
			const state = m[1];
			if (state !== "完成") {
				rounds = 0;
				say(`目标${state}，等你回话：${done}（/goal clear 可结束）`);
				return;
			}
			reset();
			if (queue.length) {
				const nextGoal = queue.shift()!;
				goal = nextGoal;
				rounds = 1;
				say(`目标完成：${done}\n开始下一个：${nextGoal}`);
				return {
					entries: [{ type: "custom_message", customType: "goal", content: startPrompt(nextGoal), display: true }],
					continue: true,
				};
			}
			say(`目标完成：${done}`);
			return;
		}

		if (rounds === 0) rounds = 1;
		if (rounds >= maxRounds) {
			const g = goal;
			reset();
			say(`目标到了 ${maxRounds} 轮上限还没报完成，已停：${g}`);
			return;
		}

		rounds++;
		return {
			entries: [
				{
					type: "custom_message",
					customType: "goal",
					content: `【目标模式 · 第 ${rounds}/${maxRounds} 轮】目标还没完成：${goal}\n\n接着推进，先核对上一轮做到哪了。${rule()}`,
					display: true,
				},
			],
			continue: true,
		};
	});
}
