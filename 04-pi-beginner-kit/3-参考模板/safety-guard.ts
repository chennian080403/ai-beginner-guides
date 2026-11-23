/**
 * 安全底线两档扩展（防止默认「裸奔」误删，又允许老手按需放开）
 *
 * 两档模式（状态持久保存在 ~/.pi/agent/safety-mode.json）：
 *   - safe（默认，推荐新手）：
 *     1. 执行 bash / powershell 高危命令（rm -rf、Remove-Item -Recurse -Force、sudo、chmod 777、git reset --hard、git push --force、git clean -fd 等）前弹窗确认；
 *     2. 阻止 write / edit 误改敏感路径（.env、.git/、auth.json、node_modules/、私钥文件）。
 *   - relaxed（老手放手顺滑档）：
 *     放行常规操作与文件修改，少弹窗、干活顺滑；务必先确保做好 Git 与 BK 快照兜底！
 *
 * 命令：
 *   /safety          查看当前安全档位
 *   /safety safe     切回新手保护档
 *   /safety relaxed  切为放手顺滑档（会提醒先做好 Git 与 BK 兜底）
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";

type SafetyMode = "safe" | "relaxed";

const STATE_FILE = resolve(homedir(), ".pi/agent/safety-mode.json");

const DANGEROUS_CMD_PATTERNS: Array<{ re: RegExp; label: string }> = [
	{ re: /\brm\s+(?:-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r|--recursive\b)/i, label: "递归强制删除 (rm -rf)" },
	{ re: /\bRemove-Item\b(?=.*(?:-Recurse|-Force))/i, label: "PowerShell 递归/强制删除 (Remove-Item)" },
	{ re: /\bsudo\b/i, label: "提权命令 (sudo)" },
	{ re: /\b(?:chmod|chown)\b.*\b777\b/i, label: "777 开放权限" },
	{ re: /\bgit\s+reset\s+--hard\b/i, label: "丢弃全部本地修改 (git reset --hard)" },
	{ re: /\bgit\s+push\b.*(?:\s--force\b|\s-f\b|--force-with-lease\b)/i, label: "强制推送远程分支 (git push --force)" },
	{ re: /\bgit\s+clean\b.*-[a-zA-Z]*f/i, label: "清理未跟踪文件 (git clean -f)" },
	{ re: /\b(?:mkfs|dd\s+if=)\b/i, label: "磁盘底层写入命令" },
];

function isProtectedPath(rawPath: string): boolean {
	const norm = rawPath.replace(/\\/g, "/");
	const base = norm.split("/").pop() || "";
	if (base === ".env" || base.startsWith(".env.")) return true;
	if (base === "auth.json" || base === "id_rsa" || base === "id_ed25519") return true;
	if (norm === ".git" || norm.startsWith(".git/") || norm.includes("/.git/")) return true;
	if (norm.startsWith("node_modules/") || norm.includes("/node_modules/")) return true;
	return false;
}

function loadMode(): SafetyMode {
	try {
		if (existsSync(STATE_FILE)) {
			const data = JSON.parse(readFileSync(STATE_FILE, "utf8")) as { mode?: string };
			if (data.mode === "relaxed") return "relaxed";
		}
	} catch {
		/* 读取失败则回退默认安全档 */
	}
	return "safe";
}

function saveMode(mode: SafetyMode): void {
	mkdirSync(dirname(STATE_FILE), { recursive: true });
	writeFileSync(STATE_FILE, JSON.stringify({ mode }, null, 2) + "\n", "utf8");
}

export default function (pi: ExtensionAPI) {
	let mode: SafetyMode = loadMode();

	pi.registerCommand("safety", {
		description: "切换安全档位（/safety safe 新手保护 | relaxed 放手顺滑 | status 查看）",
		handler: async (args, ctx) => {
			const arg = (args || "").trim().toLowerCase();
			if (!arg || arg === "status") {
				ctx.ui.notify(
					mode === "safe"
						? "当前：新手保护档 (safe) — 拦截高危命令与敏感文件误改；输入 /safety relaxed 可放开"
						: "当前：放手顺滑档 (relaxed) — 常规操作不弹窗，请务必配合 Git 与 BK 快照兜底；输入 /safety safe 可恢复保护",
					"info",
				);
				return;
			}
			if (arg === "safe") {
				mode = "safe";
				saveMode(mode);
				ctx.ui.notify("已切回【新手保护档 (safe)】：高危删除/强推将弹窗确认，敏感文件受保护", "info");
				return;
			}
			if (arg === "relaxed") {
				mode = "relaxed";
				saveMode(mode);
				ctx.ui.notify(
					"已切为【放手顺滑档 (relaxed)】：不再拦常规命令。重要提醒：请确保已配好 Git 和 BK 快照兜底，误删才救得回来！",
					"warning",
				);
				return;
			}
			ctx.ui.notify("用法：/safety [safe|relaxed|status]", "warning");
		},
	});

	pi.on("tool_call", async (event, ctx) => {
		if (mode === "relaxed") return undefined;

		if (event.toolName === "bash" || event.toolName === "powershell") {
			const command = String((event.input as { command?: unknown })?.command ?? "");
			const hit = DANGEROUS_CMD_PATTERNS.find((p) => p.re.test(command));
			if (!hit) return undefined;

			if (!ctx.hasUI) {
				return { block: true, reason: `安全保护档已拦截高危命令（${hit.label}），非交互模式默认不放行` };
			}
			const choice = await ctx.ui.select(
				`⚠️ 安全提醒：检测到【${hit.label}】\n\n  ${command}\n\n确认允许执行吗？（嫌繁琐可先配好 Git+BK 后用 /safety relaxed 放开）`,
				["拦下，先不执行", "允许这一次"],
			);
			if (choice !== "允许这一次") {
				return { block: true, reason: `用户已取消执行（${hit.label}）` };
			}
			return undefined;
		}

		if (event.toolName === "write" || event.toolName === "edit") {
			const path = String((event.input as { path?: unknown })?.path ?? "");
			if (isProtectedPath(path)) {
				if (ctx.hasUI) {
					ctx.ui.notify(`安全保护档已拦下敏感路径写入：${path}（需要放开请用 /safety relaxed）`, "warning");
				}
				return { block: true, reason: `路径 "${path}" 受新手保护档锁定，防止误改凭证或版本库` };
			}
		}

		return undefined;
	});
}
