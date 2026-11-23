/**
 * Git Checkpoint — 每轮自动留一个 git stash 检查点，/fork 回溯时可一并还原代码
 * 在非 Git 目录中静默跳过，不报错、不增加日常对话负担。
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
	const checkpoints = new Map<string, string>();
	let currentEntryId: string | undefined;

	pi.on("tool_result", async (_event, ctx) => {
		const leaf = ctx.sessionManager.getLeafEntry();
		if (leaf) currentEntryId = leaf.id;
	});

	pi.on("turn_start", async () => {
		try {
			const res = await pi.exec("git", ["stash", "create"]);
			const ref = (res.stdout || "").trim();
			if (res.code === 0 && ref && currentEntryId) {
				checkpoints.set(currentEntryId, ref);
			}
		} catch {
			/* 非 Git 仓库或未装 git 时静默跳过 */
		}
	});

	pi.on("session_before_fork", async (event, ctx) => {
		const ref = checkpoints.get(event.entryId);
		if (!ref || !ctx.hasUI) return;

		const choice = await ctx.ui.select("要把代码也一起还原到当时那个检查点吗？", [
			"是，还原代码到该检查点",
			"否，保留当前代码",
		]);
		if (choice?.startsWith("是")) {
			await pi.exec("git", ["stash", "apply", ref]);
			ctx.ui.notify("代码已还原到对应检查点", "info");
		}
	});

	pi.on("agent_settled", async () => {
		checkpoints.clear();
	});
}
