/**
 * 终端路径与链接可点增强（跨平台通用版：macOS / Windows / Linux）
 * 效果：在支持的终端（Ghostty、iTerm2、WezTerm、Windows Terminal 等）中，
 * 让 AI 回复里的本地路径/链接以及 read/write/edit 工具头里的路径可以直接点击打开；
 * 若路径位于本机 Obsidian 仓库的 .md 文件，自动转为 obsidian:// 直达链接。
 */
import type { ExtensionAPI, MarkdownTransformContext, Theme, ToolRenderContext, ToolRenderers } from "@earendil-works/pi-coding-agent";
import { type Component, getCapabilities, hyperlink, Text } from "@earendil-works/pi-tui";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, extname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

type Vault = { root: string; name: string };
const home = homedir();
const isWin = process.platform === "win32";
const vaults = loadVaults();
const statCache = new Map<string, { at: number; exists: boolean }>();
const STAT_TTL = 10_000;
const STAT_LIMIT = 500;

function getObsidianConfigPath(): string {
	if (isWin) {
		const appData = process.env.APPDATA || resolve(home, "AppData/Roaming");
		return resolve(appData, "obsidian/obsidian.json");
	}
	if (process.platform === "darwin") {
		return resolve(home, "Library/Application Support/obsidian/obsidian.json");
	}
	return resolve(home, ".config/obsidian/obsidian.json");
}

function loadVaults(): Vault[] {
	const config = getObsidianConfigPath();
	try {
		const data = JSON.parse(readFileSync(config, "utf8")) as { vaults?: Record<string, { path?: string }> };
		const result = Object.values(data.vaults ?? []).flatMap((item) => {
			if (!item.path) return [];
			try {
				const root = realpathSync(item.path);
				return [{ root, name: basename(root) }];
			} catch {
				return [];
			}
		});
		if (result.length) return result;
	} catch {
		/* 未装 Obsidian 时静默跳过 */
	}
	const fallback = resolve(home, "Documents/Obsidian Vault");
	try {
		return [{ root: realpathSync(fallback), name: basename(fallback) }];
	} catch {
		return [];
	}
}

function existsCached(path: string, budget: { left: number }, refreshIfMissing = false): boolean {
	const now = Date.now();
	const old = statCache.get(path);
	if (old && now - old.at < STAT_TTL && (old.exists || !refreshIfMissing)) return old.exists;
	if (budget.left <= 0) return false;
	budget.left--;
	if (statCache.size >= STAT_LIMIT) statCache.delete(statCache.keys().next().value as string);
	let exists = false;
	try {
		statSync(path);
		exists = true;
	} catch {
		/* 不存在或无权限 */
	}
	statCache.set(path, { at: now, exists });
	return exists;
}

function inVault(path: string): string | undefined {
	if (!vaults.length) return undefined;
	let real: string;
	try {
		real = realpathSync(path);
	} catch {
		return undefined;
	}
	for (const vault of vaults) {
		const rel = relative(vault.root, real).replace(/\\/g, "/");
		if (rel && !rel.startsWith("../") && rel !== ".." && !isAbsolute(rel) && !/^[A-Za-z]:/.test(rel)) {
			return `${encodeURIComponent(vault.name)}&file=${encodeURIComponent(rel.replace(/\.md$/i, ""))}`;
		}
	}
	return undefined;
}

function expandHome(raw: string): string {
	if (raw === "~") return home;
	if (raw.startsWith("~/") || raw.startsWith("~\\")) return resolve(home, raw.slice(2));
	return raw;
}

function pathHref(path: string, budget: { left: number }, refreshIfMissing = false): string | undefined {
	if (/[\u0000-\u001f\u007f*?$<>|\r\n]/.test(path) || /\s--/.test(path)) return undefined;
	if (path.startsWith("/Volumes/")) return undefined;
	const expanded = expandHome(path);
	if (!isAbsolute(expanded) || !existsCached(expanded, budget, refreshIfMissing)) return undefined;
	if (extname(expanded).toLowerCase() === ".md") {
		const routed = inVault(expanded);
		if (routed) return `obsidian://open?vault=${routed}`;
	}
	return pathToFileURL(expanded).href;
}

function fileHref(raw: string, budget: { left: number }): string | undefined {
	try {
		const url = new URL(raw);
		if (url.protocol !== "file:" || (url.hostname && url.hostname !== "localhost")) return undefined;
		return pathHref(fileURLToPath(url), budget);
	} catch {
		return undefined;
	}
}

function encodeHref(href: string): string | undefined {
	if (/[\u0000-\u001f\u007f]/.test(href)) return undefined;
	return href.replace(/[() \t]/g, (char) =>
		char === "(" ? "%28" : char === ")" ? "%29" : char === " " ? "%20" : "%09"
	);
}

function labelText(value: string): string {
	return value.replace(/\\/g, "\\\\").replace(/[\[\]*_`~]/g, "\\$&");
}

function link(label: string, href: string): string {
	const safe = encodeHref(href);
	return safe ? `[${labelText(label)}](${safe})` : label;
}

function webHref(raw: string): string | undefined {
	try {
		const url = new URL(raw);
		if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
		return url.href;
	} catch {
		return undefined;
	}
}

function localAddress(raw: string): boolean {
	const match = /^(?:127\.0\.0\.1|localhost):(\d+)(?:[/?#][^\s<>`]*)?$/i.exec(raw);
	return !!match && Number(match[1]) >= 1 && Number(match[1]) <= 65535;
}

function codeTarget(value: string, budget: { left: number }): { label: string; href: string } | undefined {
	const text = value.trim();
	if (!text || /[\r\n]/.test(text)) return undefined;
	const web = webHref(text);
	if (web) return { label: text, href: web };
	if (/^obsidian:\/\/open\?[^\s<>`]+$/i.test(text)) return { label: text, href: text };
	if (localAddress(text)) return { label: text, href: `http://${text}` };
	if (/^file:\/\//i.test(text)) {
		const href = fileHref(text, budget);
		return href ? { label: text, href } : undefined;
	}
	if (text.startsWith("/") || text.startsWith("~/") || text.startsWith("~\\") || /^[A-Za-z]:[\\/]/.test(text)) {
		const href = pathHref(text, budget);
		return href ? { label: text, href } : undefined;
	}
	return undefined;
}

function trimPunctuation(raw: string): string {
	let value = raw;
	while (/[\u3002\uFF0C\uFF01\uFF1F\uFF1B\uFF1A\uFF09\u3011\u300B\u300D\u300F\u201D\u2019,.;!?\]}"']/.test(value.at(-1) ?? "")) {
		value = value.slice(0, -1);
	}
	while (value.endsWith(")") && (value.match(/\(/g) ?? []).length < (value.match(/\)/g) ?? []).length) value = value.slice(0, -1);
	return value;
}

function transformProse(text: string, streaming: boolean, budget: { left: number }): string {
	const stopCjk = "\\u3000-\\u303F\\uFF00-\\uFFEF\\u2018-\\u201F";
	const asciiUrl = `[^\\s<>\`${stopCjk}\\u4E00-\\u9FFF]*`;
	const fileUrl = `[^\\s<>\`${stopCjk}]*`;
	const pattern = new RegExp(
		`(?:https?:\\/\\/[^\\s<>\`${stopCjk}]+|obsidian:\\/\\/open\\?${asciiUrl}|file:\\/\\/\\/${fileUrl}|(?:127\\.0\\.0\\.1|localhost):\\d+(?:[/?#]${asciiUrl})?)`,
		"gi",
	);
	return text.replace(pattern, (matched, offset: number, whole: string) => {
		const value = trimPunctuation(matched);
		const before = whole.slice(0, offset);
		if (/[A-Za-z0-9._/@-]$/.test(before) || /:\/\/$/.test(before) || (streaming && offset + matched.length === whole.length && value === matched)) return matched;
		if (/^https?:/i.test(value)) return matched;
		const href = /^file:/i.test(value) ? fileHref(value, budget) : /^obsidian:/i.test(value) ? value : codeTarget(value, budget)?.href;
		return href ? link(value, href) + matched.slice(value.length) : matched;
	});
}

function transformSegment(segment: string, streaming: boolean, budget: { left: number }): string {
	let out = "";
	let pos = 0;
	const token = /(`+)([^`\r\n]*?)\1/g;
	let match: RegExpExecArray | null;
	while ((match = token.exec(segment))) {
		out += transformProse(segment.slice(pos, match.index), streaming, budget);
		const target = codeTarget(match[2], budget);
		out += target ? link(target.label, target.href) : match[0];
		pos = match.index + match[0].length;
	}
	return out + transformProse(segment.slice(pos), streaming, budget);
}

export function transformClickableLinks(markdown: string, ctx: Pick<MarkdownTransformContext, "messageType" | "isStreaming">): string {
	if (ctx.messageType !== "assistant" && ctx.messageType !== "user") return markdown;
	const budget = { left: 40 };
	const protectedPart = /(?:^|\n)[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t]*\1[ \t]*(?=\n|$)|$)|!?\[(?:\\.|[^\]\n])*\]\([^)\n]*\)|<https?:\/\/[^>\n]+>/g;
	let out = "";
	let pos = 0;
	let match: RegExpExecArray | null;
	while ((match = protectedPart.exec(markdown))) {
		out += transformSegment(markdown.slice(pos, match.index), ctx.isStreaming, budget);
		out += match[0];
		pos = match.index + match[0].length;
	}
	return out + transformSegment(markdown.slice(pos), ctx.isStreaming, budget);
}

const PATH_TOOLS = new Set(["read", "write", "edit"]);
const ANSI_STRIP = /\x1b\]8;[^;\x07\x1b]*;[^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-9;]*m/g;

type TextLike = Component & { text?: string; setText?: (text: string) => void };
type BoxLike = Component & { children?: Component[]; invalidateCache?: () => void };

function stripAnsi(value: string): string {
	return value.replace(ANSI_STRIP, "");
}

function extractToolPath(args: unknown): string | undefined {
	if (!args || typeof args !== "object") return undefined;
	const record = args as Record<string, unknown>;
	const raw = record.file_path ?? record.path;
	return typeof raw === "string" && raw.trim() ? raw : undefined;
}

function resolveToolPath(rawPath: string, cwd?: string): string {
	const trimmed = expandHome(rawPath.trim());
	if (isAbsolute(trimmed)) return resolve(trimmed);
	return cwd ? resolve(cwd, trimmed) : trimmed;
}

function parseLineNumber(value: unknown): number | undefined {
	const num = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
	return typeof num === "number" && Number.isFinite(num) ? num : undefined;
}

function formatReadLineRange(args: unknown): string {
	if (!args || typeof args !== "object") return "";
	const { offset, limit } = args as { offset?: unknown; limit?: unknown };
	if (offset == null && limit == null) return "";
	const start = offset == null ? 1 : parseLineNumber(offset);
	if (start === undefined) return "";
	if (limit == null) return `:${start}`;
	const count = parseLineNumber(limit);
	if (count === undefined) return "";
	const end = start + count - 1;
	return `:${start}${end ? `-${end}` : ""}`;
}

export function renderToolPathLink(
	rawPath: string,
	theme: Pick<Theme, "fg" | "underline">,
	options?: { cwd?: string; displayText?: string; refreshIfMissing?: boolean },
): string {
	const displayText = options?.displayText ?? rawPath;
	const expanded = resolveToolPath(rawPath, options?.cwd);
	const href = pathHref(expanded, { left: 4 }, options?.refreshIfMissing ?? false);
	if (!href) return theme.fg("muted", displayText);
	if (!getCapabilities().hyperlinks) return theme.fg("accent", displayText);
	return hyperlink(theme.fg("mdLink", theme.underline(displayText)), href);
}

function formatToolHeader(toolName: string, args: unknown, theme: Theme, cwd?: string, refreshIfMissing = false): string | undefined {
	const rawPath = extractToolPath(args);
	if (!rawPath) return undefined;
	const pathDisplay = renderToolPathLink(rawPath, theme, { cwd, refreshIfMissing });
	const range = toolName === "read" ? formatReadLineRange(args) : "";
	const styledRange = range ? theme.fg("warning", range) : "";
	return `${theme.fg("toolTitle", theme.bold(toolName))} ${pathDisplay}${styledRange}`;
}

function patchCompactReadHeader(text: string, rawPath: string, theme: Theme, cwd?: string, refreshIfMissing = false): string {
	const plain = stripAnsi(text);
	const match = /^(?:\[skill\] |read (?:docs|resource) )(.+?)(?::\d+(?:-\d+)?)? \([^)]* to expand\)$/.exec(plain);
	if (!match) return text;
	const label = match[1];
	const expanded = resolveToolPath(rawPath, cwd);
	const href = pathHref(expanded, { left: 4 }, refreshIfMissing);
	if (!href || !getCapabilities().hyperlinks) return text;
	const linked = hyperlink(theme.fg("mdLink", theme.underline(label)), href);
	const styledSkill = theme.fg("customMessageText", label);
	if (text.includes(styledSkill)) return text.replace(styledSkill, linked);
	const styledAccent = theme.fg("accent", label);
	if (text.includes(styledAccent)) return text.replace(styledAccent, linked);
	return text;
}

function patchEditHeader(component: unknown, args: unknown, theme: Theme, cwd?: string, refreshIfMissing = false): void {
	const header = formatToolHeader("edit", args, theme, cwd, refreshIfMissing);
	if (!header || !component || typeof component !== "object") return;
	const box = component as BoxLike;
	const first = box.children?.[0] as TextLike | undefined;
	if (first && typeof first.setText === "function") {
		first.setText(header);
		box.invalidateCache?.();
	}
}

export function createClickableToolRenderer(toolName: string, next: () => ToolRenderers | undefined): ToolRenderers | undefined {
	if (!PATH_TOOLS.has(toolName)) return next();
	const base = next();
	return {
		...base,
		renderCall(args: unknown, theme: Theme, context: ToolRenderContext) {
			const refreshIfMissing = !context.isPartial;
			if (!base?.renderCall) {
				const text = (context.lastComponent && typeof (context.lastComponent as TextLike).setText === "function"
					? context.lastComponent
					: new Text("", 0, 0)) as TextLike;
				const header = formatToolHeader(toolName, args, theme, context.cwd, refreshIfMissing)
					?? `${theme.fg("toolTitle", theme.bold(toolName))} ${theme.fg("toolOutput", "...")}`;
				text.setText?.(header);
				return text;
			}
			const component = base.renderCall(args, theme, context);
			const rawPath = extractToolPath(args);
			if (!rawPath) return component;
			if (toolName === "edit") {
				patchEditHeader(component, args, theme, context.cwd, refreshIfMissing);
				return component;
			}
			const textComp = component as TextLike;
			if (typeof textComp.text === "string" && typeof textComp.setText === "function") {
				if (toolName === "read") {
					const plain = stripAnsi(textComp.text);
					if (/^(?:\[skill\] |read (?:docs|resource) )/.test(plain)) {
						textComp.setText(patchCompactReadHeader(textComp.text, rawPath, theme, context.cwd, refreshIfMissing));
					} else {
						const header = formatToolHeader("read", args, theme, context.cwd, refreshIfMissing);
						if (header) textComp.setText(header);
					}
				} else if (toolName === "write") {
					const header = formatToolHeader("write", args, theme, context.cwd, refreshIfMissing);
					if (header) {
						const nl = textComp.text.indexOf("\n");
						const rest = nl === -1 ? "" : textComp.text.slice(nl);
						textComp.setText(`${header}${rest}`);
					}
				}
			}
			return component;
		},
		...(base?.renderResult
			? {
				renderResult(result, options, theme, context) {
					const component = base.renderResult!(result, options, theme, context);
					if (toolName === "edit" && context.state && typeof context.state === "object") {
						patchEditHeader((context.state as { callComponent?: unknown }).callComponent, context.args, theme, context.cwd, !context.isPartial);
					}
					return component;
				},
			}
			: {}),
	};
}

export default function (pi: ExtensionAPI) {
	pi.registerMarkdownTransformer((markdown, ctx) => transformClickableLinks(markdown, ctx));
	pi.registerToolRenderer((toolName, next) => createClickableToolRenderer(toolName, next));
}
