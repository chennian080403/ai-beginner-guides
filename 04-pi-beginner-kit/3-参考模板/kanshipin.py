#!/usr/bin/env python3
"""kanshipin（看视频 CLI）：把本地视频交给支持多模态视频理解的 OpenAI 兼容接口，用文字回答画面与声音内容。

用法：
  python3 kanshipin.py <视频文件> "<问题>" [--从 00:01:10] [--到 00:02:00] [--帧 6] [--model <模型id>]
  （安装为 kanshipin / 看视频 命令后可直接调用）

功能特点：
  1. .mov 等格式先无损转封装为 mp4；超过 18MB 自动阶梯压缩（保原分辨率优先，护住屏幕小字），还超则自动分段并汇总；
  2. 另附最多 6 张原分辨率关键帧截图（若本机装有 Pillow），问题中提及的时间点（如 01:31）必截原图附上；
  3. 只做内容理解，不剪辑；剪辑照常用 ffmpeg。

接口配置方式（二选一）：
  方式 A（推荐，环境变量）：
    KANSHIPIN_BASE_URL  OpenAI 兼容接口地址，例如 https://你的接口/v1
    KANSHIPIN_API_KEY   对应的 API 密钥
    KANSHIPIN_MODEL     支持视频理解的模型 ID（默认：gemini-2.5-flash）
  方式 B（复用 Pi 的 ~/.pi/agent/models.json）：
    KANSHIPIN_PROVIDER  填你在 models.json 里配好的提供商名（自动读取它的 baseUrl 和 apiKey）
"""
import argparse, base64, io, json, math, os, re, shutil, subprocess, sys, tempfile, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor

DEFAULT_MODEL = os.environ.get("KANSHIPIN_MODEL", "gemini-2.5-flash")
LIMIT = 18 * 1024 * 1024
DEFAULT_Q = "按时间点（mm:ss）描述这段视频：画面里发生了什么、有哪些文字、人说了什么。"


def endpoint():
    """返回 (chat/completions 完整地址, 密钥)。"""
    base = os.environ.get("KANSHIPIN_BASE_URL")
    key = os.environ.get("KANSHIPIN_API_KEY")
    if not (base and key):
        name = os.environ.get("KANSHIPIN_PROVIDER")
        if not name:
            sys.exit(
                "看视频：未配置接口。请设置环境变量 KANSHIPIN_BASE_URL 和 KANSHIPIN_API_KEY，"
                "或设置 KANSHIPIN_PROVIDER 指向 ~/.pi/agent/models.json 里的提供商。"
            )
        try:
            with open(os.path.expanduser("~/.pi/agent/models.json"), encoding="utf-8") as f:
                prov = json.load(f)["providers"][name]
        except (OSError, KeyError, ValueError):
            sys.exit(f"看视频：在 ~/.pi/agent/models.json 里找不到提供商 {name}")
        base = base or prov.get("baseUrl")
        key = key or prov.get("apiKey")
    if not (base and key):
        sys.exit("看视频：baseUrl 或 apiKey 为空，请检查环境变量或 models.json。")
    return base.rstrip("/") + "/chat/completions", key


LADDER = [(None, 23, None), (None, 26, 10), (1080, 26, 10), (720, 28, 10), (480, 30, 10)]


def ffmpeg(src, dst, start, end, step=None):
    cmd = ["ffmpeg", "-y", "-loglevel", "error"]
    if start:
        cmd += ["-ss", start]
    if end:
        cmd += ["-to", end]
    cmd += ["-i", src, "-map", "0:v:0", "-map", "0:a:0?"]
    if step:
        height, crf, fps = step
        vf = f"scale=-2:'min({height},ih)'" if height else "scale=trunc(iw/2)*2:trunc(ih/2)*2"
        if fps:
            vf += f",fps='min({fps},source_fps)'"
        cmd += [
            "-vf", vf, "-c:v", "libx264", "-crf", str(crf), "-preset", "veryfast",
            "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "64k", "-ac", "1",
        ]
    else:
        cmd += ["-c:v", "copy", "-c:a", "aac", "-b:a", "128k"]
    cmd += ["-movflags", "+faststart", dst]
    subprocess.run(cmd, check=True)


class TooBig(Exception):
    def __init__(self, size):
        self.size = size


def secs(t):
    if not t:
        return 0.0
    v = 0.0
    for part in t.split(":"):
        v = v * 60 + float(part)
    return v


def mmss(x):
    return f"{int(x // 60):02d}:{x % 60:04.1f}"


def duration(src):
    if not shutil.which("ffprobe"):
        return 0.0
    try:
        return float(
            subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src],
                capture_output=True, text=True, check=True,
            ).stdout.strip()
        )
    except (subprocess.CalledProcessError, ValueError):
        return 0.0


def prepare(src, start, end, tmp, limit=LIMIT):
    if not (start or end) and os.path.getsize(src) <= limit and src.lower().endswith(".mp4"):
        return src
    if not shutil.which("ffmpeg"):
        sys.exit("看视频：需要安装 ffmpeg（Mac: brew install ffmpeg / Windows: winget install Gyan.FFmpeg）")
    steps = [None] + LADDER
    try:
        h, dur = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=height:format=duration", "-of", "csv=p=0:nk=1", src],
            capture_output=True, text=True, check=True,
        ).stdout.split()[:2]
        clip = (secs(end) if end else float(dur)) - secs(start)
        if int(h) > 1080 and clip > 0 and limit * 8 / clip < 4_000_000:
            steps = [None] + [x for x in LADDER if x[0]]
    except (subprocess.CalledProcessError, ValueError):
        pass
    size = 0
    for i, step in enumerate(steps):
        out = os.path.join(tmp, f"v{i}.mp4")
        try:
            ffmpeg(src, out, start, end, step)
        except subprocess.CalledProcessError:
            continue
        size = os.path.getsize(out)
        if size <= limit:
            if step:
                print(
                    f"看视频：已压缩（{'原分辨率' if not step[0] else f'{step[0]}p'}"
                    f"{'、' + str(step[2]) + 'fps' if step[2] else ''}，{size / 1048576:.1f}MB）",
                    file=sys.stderr,
                )
            return out
    raise TooBig(size)


def asked_times(q):
    out = []
    for m in re.finditer(r"(?<![\d:])(\d{1,2}(?::\d{2}){1,2})(?:\.\d+)?(?![\d:])", q):
        out.append(secs(m.group(1)))
    return out


def keyframes(src, start, end, n, tmp, budget, must=()):
    if n <= 0 and not must:
        return []
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        return []
    pre = (["-ss", start] if start else []) + (["-to", end] if end else [])
    dur = duration(src)
    clip = (secs(end) if end else dur) - secs(start)
    if clip <= 0:
        return []
    r = subprocess.run(
        ["ffmpeg", "-hide_banner", *pre, "-i", src, "-an", "-vf", "scale=480:-2,select='gt(scene,0.003)',showinfo", "-fps_mode", "vfr", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    changes = [float(x) for x in re.findall(r"pts_time:([\d.]+)", r.stderr)]
    picks = [0.0] if n > 0 else []
    for t in changes:
        t = min(t + 0.3, max(clip - 0.05, 0))
        if all(abs(t - q) >= max(clip / (n * 2), 0.5) for q in picks):
            picks.append(t)
    if len(picks) > n:
        picks = [picks[round(i * (len(picks) - 1) / (n - 1))] for i in range(n)] if n > 1 else picks[:1]
    else:
        for i in range(1, n):
            t = clip * i / n
            if len(picks) >= n:
                break
            if all(abs(t - q) >= clip / (n * 2) for q in picks):
                picks.append(t)
    try:
        from PIL import Image
    except ImportError:
        print("看视频：未安装 Pillow，跳过关键帧截图（可选安装：pip install pillow）", file=sys.stderr)
        return []
    out, used = [], 0
    if n <= 0:
        picks = []
    named = [min(max(t - secs(start), 0), max(clip - 0.05, 0)) for t in must if 0 <= t - secs(start) <= clip + 1]
    picks = [t for t in picks if all(abs(t - q) >= 1 for q in named)]
    for i, t in enumerate(named[:8] + sorted(picks)):
        png = os.path.join(tmp, f"k{i}.png")
        ss = secs(start) + t
        if subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{ss:.3f}", "-i", src, "-frames:v", "1", png]).returncode or not os.path.exists(png):
            continue
        im = Image.open(png).convert("RGB")
        if max(im.size) > 3840:
            im.thumbnail((3840, 3840), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        for q in (90, 85, 80):
            buf = io.BytesIO()
            im.save(buf, "WEBP", quality=q, method=4)
            if buf.tell() <= 400 * 1024:
                break
        if buf.tell() > 400 * 1024 and max(im.size) > 2560:
            im.thumbnail((2560, 2560), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            im.save(buf, "WEBP", quality=85, method=4)
        data = buf.getvalue()
        if used + len(data) > budget:
            break
        used += len(data)
        out.append((ss, "data:image/webp;base64," + base64.b64encode(data).decode()))
    return out


def ask(video, start, end, question, nframes, model, note=""):
    with tempfile.TemporaryDirectory() as tmp:
        must = asked_times(question) if nframes > 0 else []
        reserve = min(450 * 1024 * (nframes + len(must[:8])), 5 * 1024 * 1024) if nframes > 0 else 0
        path = prepare(video, start, end, tmp, LIMIT - reserve)
        with open(path, "rb") as f:
            b64 = base64.b64encode(f.read()).decode()
        frames = sorted(keyframes(video, start, end, nframes, tmp, LIMIT - os.path.getsize(path), must=must))
    q = question
    if start or end:
        q += f"\n（这段是原视频 {mmss(secs(start)) if start else '开头'} 到 {mmss(secs(end)) if end else '结尾'} 的片段，时间点请换算回原视频。）"
    if note:
        q += "\n" + note
    content = [
        {"type": "text", "text": q},
        {"type": "image_url", "image_url": {"url": f"data:video/mp4;base64,{b64}"}},
    ]
    if frames:
        content.append({
            "type": "text",
            "text": "下面附几张从这段视频原分辨率截下的关键帧（时间点按原视频）。视频里看不清的小字、数字、版本号以截图为准；截图里也看不清的就说看不清，不要猜。",
        })
        for t, url in frames:
            content += [{"type": "text", "text": f"截图 @ {mmss(t)}"}, {"type": "image_url", "image_url": {"url": url}}]
    body = {"model": model, "messages": [{"role": "user", "content": content}]}
    url, key = endpoint()
    req = urllib.request.Request(url, json.dumps(body).encode(), {
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    })
    try:
        with urllib.request.urlopen(req, timeout=600) as r:
            data = json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f"看视频：接口报错 {e.code} {e.read().decode(errors='ignore')[:500]}")
    except urllib.error.URLError as e:
        sys.exit(f"看视频：连不上接口 {url}（{e.reason}）")
    try:
        return data["choices"][0]["message"]["content"].strip()
    except (KeyError, IndexError, AttributeError):
        sys.exit(f"看视频：返回里没有答案 {json.dumps(data, ensure_ascii=False)[:500]}")


def segmented(a, n):
    t0 = secs(a.start)
    t1 = secs(a.end) if a.end else duration(a.video)
    step = (t1 - t0) / n
    print(f"看视频：视频太长，自动切成 {n} 段（每段约 {step / 60:.1f} 分钟）分别看", file=sys.stderr)
    note = "这是一整段长视频中的一段，只回答这一段里有的内容；问题问到的时间点不在这段就略过，不要编。"

    def one(i):
        s, e = t0 + i * step, min(t0 + (i + 1) * step, t1)
        try:
            text = ask(a.video, f"{s:.3f}", f"{e:.3f}", a.question, a.frames, a.model, note)
        except TooBig:
            text = "（这段压到 480p 还超过 18MB，没看成；用 --从/--到 把这段再切小）"
        return f"## 第 {i + 1}/{n} 段（{mmss(s)}–{mmss(e)}）\n\n{text}"

    with ThreadPoolExecutor(3) as pool:
        print("\n\n".join(pool.map(one, range(n))))


def main():
    p = argparse.ArgumentParser(description="让支持多模态视频的模型看一段本地视频并回答问题")
    p.add_argument("video")
    p.add_argument("question", nargs="?", default=DEFAULT_Q)
    p.add_argument("--从", dest="start")
    p.add_argument("--到", dest="end")
    p.add_argument("--model", default=DEFAULT_MODEL)
    p.add_argument("--帧", dest="frames", type=int, default=6, help="另附几张原分辨率关键帧截图，默认 6，0=不附")
    a = p.parse_intermixed_args()
    if not os.path.isfile(a.video):
        sys.exit(f"看视频：找不到文件 {a.video}")
    clip = (secs(a.end) if a.end else duration(a.video)) - secs(a.start)
    if clip > 0 and os.path.getsize(a.video) > LIMIT and (LIMIT - 5 * 1024 * 1024) * 8 / clip < 250_000:
        return segmented(a, math.ceil(clip * 500_000 / ((LIMIT - 5 * 1024 * 1024) * 8)))
    try:
        print(ask(a.video, a.start, a.end, a.question, a.frames, a.model))
    except TooBig as e:
        segmented(a, max(2, math.ceil(e.size / (LIMIT - 5 * 1024 * 1024) * 1.3)))


if __name__ == "__main__":
    main()
