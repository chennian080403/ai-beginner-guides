/**
 * 图片无损感瘦身扩展（目标 ~300 KB WebP，保留原分辨率，跨平台兼容）
 *
 * 做法：
 * 1. 建议配合 settings.json 的 images.autoResize=false，保留原图分辨率（最高 3840px），
 *    在 tool_result（read / MCP 截图）和 input（粘贴图片 / @图）入口把 >250 KB 的图转成 WebP（q=90 起），
 *    省流量与上下文同时不改变历史前缀、保住提示词缓存。
 * 2. 兼容 Mac/Linux (python3) 与 Windows (python)；若本机未装 Python 或 Pillow，静默原样放行不报错。
 * 3. 兜底：极端对话累计超过 24 张图或图片 base64 超 30 MiB 时，分批把最老一半原图退成文字占位。
 * 4. 提供 /raw-img [next|on|off|status] 随时临时放行原图或查看节省体积。
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { spawn } from "node:child_process";

const SKIP_UNDER_BYTES = 250 * 1024;
const TARGET_BYTES = 320 * 1024;
const MAX_DIM = 3840;

const MAX_IMAGES_BEFORE_PRUNE = 24;
const MAX_IMAGE_BASE64_BEFORE_PRUNE = 30 * 1024 * 1024;

const PY_COMPRESS = `
import io, json, sys
from PIL import Image, ImageOps

MAX_DIM = ${MAX_DIM}
TARGET_BYTES = ${TARGET_BYTES}

raw = sys.stdin.buffer.read()
im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw)))
orig_w, orig_h = im.size
if im.mode not in ("RGB", "RGBA"):
    im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
elif im.mode == "RGBA":
    extrema = im.getextrema()
    if len(extrema) == 4 and extrema[3][0] == 255:
        im = im.convert("RGB")
if max(im.size) > MAX_DIM:
    im.thumbnail((MAX_DIM, MAX_DIM), Image.Resampling.LANCZOS)

best = None
for maxd in (None, 2560, 2048):
    cur = im
    if maxd and max(im.size) > maxd:
        cur = im.copy()
        cur.thumbnail((maxd, maxd), Image.Resampling.LANCZOS)
    for q in ((90, 85, 80) if maxd is None else (85, 80)):
        buf = io.BytesIO()
        cur.save(buf, "WEBP", quality=q, method=4)
        data = buf.getvalue()
        if best is None or len(data) < len(best[0]):
            best = (data, cur.size[0], cur.size[1], q)
        if len(data) <= TARGET_BYTES:
            best = (data, cur.size[0], cur.size[1], q)
            break
    if best and len(best[0]) <= TARGET_BYTES:
        break

import base64
out_bytes, w, h, q = best
meta = {"origW": orig_w, "origH": orig_h, "w": w, "h": h, "q": q, "bytes": len(out_bytes), "b64": base64.b64encode(out_bytes).decode("ascii")}
sys.stdout.write(json.dumps(meta))
`;

type CompressOut = {
	origW: number;
	origH: number;
	w: number;
	h: number;
	q: number;
	bytes: number;
	b64: string;
};

let resolvedPython: string | null | undefined;

function runPython(bin: string, rawBuf: Buffer): Promise<{ ok: boolean; out: CompressOut | null; missingBin?: boolean }> {
	return new Promise((resolve) => {
		const child = spawn(bin, ["-c", PY_COMPRESS], { stdio: ["pipe", "pipe", "pipe"] });
		const chunks: Buffer[] = [];
		let settled = false;
		const done = (res: { ok: boolean; out: CompressOut | null; missingBin?: boolean }) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolve(res);
		};
		const timer = setTimeout(() => {
			try {
				child.kill("SIGKILL");
			} catch {}
			done({ ok: false, out: null });
		}, 8000);
		child.stdout.on("data", (d) => chunks.push(d));
		child.on("error", (err: NodeJS.ErrnoException) => {
			done({ ok: false, out: null, missingBin: err.code === "ENOENT" });
		});
		child.on("close", (code) => {
			if (code !== 0) return done({ ok: false, out: null });
			try {
				const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as CompressOut;
				if (!parsed?.b64) return done({ ok: false, out: null });
				done({ ok: true, out: parsed });
			} catch {
				done({ ok: false, out: null });
			}
		});
		child.stdin.end(rawBuf);
	});
}

async function compressToWebp(rawBuf: Buffer): Promise<CompressOut | null> {
	if (resolvedPython === null) return null;
	if (resolvedPython) {
		const r = await runPython(resolvedPython, rawBuf);
		return r.out;
	}
	const candidates = process.platform === "win32" ? ["python", "python3"] : ["python3", "python"];
	for (const bin of candidates) {
		const r = await runPython(bin, rawBuf);
		if (r.ok && r.out) {
			resolvedPython = bin;
			return r.out;
		}
		if (!r.missingBin) {
			// 找到了 python 但缺 Pillow 等库，直接放行不反复试
			return null;
		}
	}
	resolvedPython = null;
	return null;
}

export default function (pi: ExtensionAPI) {
	let rawMode: "off" | "next" | "on" = "off";
	let compressedCount = 0;
	let savedBytes = 0;

	async function slimImageBlock(img: { type: "image"; data: string; mimeType: string }): Promise<{
		block: { type: "image"; data: string; mimeType: string };
		changed: boolean;
		note?: string;
	}> {
		if (!img?.data) return { block: img, changed: false };
		const rawBuf = Buffer.from(img.data, "base64");
		if (rawBuf.byteLength <= SKIP_UNDER_BYTES) {
			return { block: img, changed: false };
		}
		const res = await compressToWebp(rawBuf);
		if (!res || res.bytes >= rawBuf.byteLength * 0.9) {
			return { block: img, changed: false };
		}
		compressedCount += 1;
		savedBytes += rawBuf.byteLength - res.bytes;
		let note: string | undefined;
		if (res.w !== res.origW || res.h !== res.origH) {
			const scale = res.origW / res.w;
			note = `[Image: original ${res.origW}x${res.origH}, displayed at ${res.w}x${res.h}. Multiply coordinates by ${scale.toFixed(2)} to map to original image.]`;
		}
		return {
			block: { type: "image", data: res.b64, mimeType: "image/webp" },
			changed: true,
			note,
		};
	}

	pi.registerCommand("raw-img", {
		description: "切换图片原图直传（默认约300KB WebP保原分辨率；/raw-img next|on|off|status）",
		handler: async (args, ctx) => {
			const arg = (args || "").trim().toLowerCase();
			if (arg === "on") rawMode = "on";
			else if (arg === "off") rawMode = "off";
			else if (arg === "next") rawMode = "next";
			else if (!arg || arg === "status") {
				const mb = (savedBytes / 1024 / 1024).toFixed(2);
				ctx.ui.notify(
					`当前模式：${rawMode === "on" ? "原图直传" : rawMode === "next" ? "仅下一轮传原图" : "约300KB WebP（保原分辨率）"}｜本会话已压 ${compressedCount} 张，累计省 ${mb} MB`,
					"info",
				);
				return;
			} else {
				ctx.ui.notify("用法：/raw-img [next|on|off|status]", "warning");
				return;
			}
			ctx.ui.notify(
				rawMode === "on"
					? "已开启原图直传（不再压缩图片）"
					: rawMode === "next"
						? "下一轮读图/发图将传原图，之后自动恢复 ~300KB 压缩"
						: "已恢复 ~300KB WebP 压缩（保原分辨率）",
				"info",
			);
		},
	});

	pi.on("input", async (event: any) => {
		if (!Array.isArray(event?.images) || event.images.length === 0) {
			return { action: "continue" };
		}
		if (rawMode === "on") return { action: "continue" };
		if (rawMode === "next") {
			rawMode = "off";
			return { action: "continue" };
		}
		let anyChanged = false;
		const outImages = [];
		const notes: string[] = [];
		for (const im of event.images) {
			const r = await slimImageBlock(im);
			outImages.push(r.block);
			if (r.changed) anyChanged = true;
			if (r.note) notes.push(r.note);
		}
		if (!anyChanged) return { action: "continue" };
		const text = notes.length > 0 ? `${event.text}\n${notes.join("\n")}` : event.text;
		return { action: "transform", text, images: outImages };
	});

	pi.on("tool_result", async (event: any) => {
		if (!Array.isArray(event?.content)) return undefined;
		const hasImg = event.content.some((b: any) => b?.type === "image");
		if (!hasImg) return undefined;
		if (rawMode === "on") return undefined;
		if (rawMode === "next") {
			rawMode = "off";
			return undefined;
		}
		let anyChanged = false;
		const newContent: any[] = [];
		const extraNotes: string[] = [];
		for (const block of event.content) {
			if (block?.type === "image") {
				const r = await slimImageBlock(block);
				newContent.push(r.block);
				if (r.changed) anyChanged = true;
				if (r.note) extraNotes.push(r.note);
			} else if (block?.type === "text" && typeof block.text === "string") {
				newContent.push({ ...block });
			} else {
				newContent.push(block);
			}
		}
		if (!anyChanged) return undefined;
		for (const b of newContent) {
			if (b?.type === "text" && typeof b.text === "string") {
				b.text = b.text.replace(/^Read image file \[image\/[^\]]+\]/m, "Read image file [image/webp]");
				if (extraNotes.length > 0 && !b.text.includes("[Image: original ")) {
					b.text += `\n${extraNotes.join("\n")}`;
					extraNotes.length = 0;
				}
			}
		}
		if (extraNotes.length > 0) {
			newContent.push({ type: "text", text: extraNotes.join("\n") });
		}
		return { content: newContent };
	});

	pi.on("context", async (event: any) => {
		const msgs = event?.messages;
		if (!Array.isArray(msgs)) return undefined;
		const locs: Array<{ mi: number; bi: number; b64Len: number }> = [];
		let totalB64 = 0;
		for (let mi = 0; mi < msgs.length; mi++) {
			const c = msgs[mi]?.content;
			if (!Array.isArray(c)) continue;
			for (let bi = 0; bi < c.length; bi++) {
				const b = c[bi];
				if (b?.type === "image" && typeof b.data === "string") {
					locs.push({ mi, bi, b64Len: b.data.length });
					totalB64 += b.data.length;
				}
			}
		}
		if (locs.length <= MAX_IMAGES_BEFORE_PRUNE && totalB64 <= MAX_IMAGE_BASE64_BEFORE_PRUNE) {
			return undefined;
		}
		const dropCount = Math.max(Math.floor(locs.length / 2), locs.length - Math.floor(MAX_IMAGES_BEFORE_PRUNE / 2));
		const dropSet = new Set(locs.slice(0, dropCount).map((x) => `${x.mi}:${x.bi}`));
		const pruned = msgs.map((m: any, mi: number) => {
			if (!Array.isArray(m?.content)) return m;
			let touched = false;
			const nc = m.content.map((b: any, bi: number) => {
				if (dropSet.has(`${mi}:${bi}`)) {
					touched = true;
					return { type: "text", text: "[旧图片已省略以防请求超限；如仍需看细节请重新 read 原文件路径]" };
				}
				return b;
			});
			return touched ? { ...m, content: nc } : m;
		});
		return { messages: pruned };
	});

	pi.on("session_start", async () => {
		rawMode = "off";
		compressedCount = 0;
		savedBytes = 0;
	});
}
