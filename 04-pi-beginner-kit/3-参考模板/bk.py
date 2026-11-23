#!/usr/bin/env python3
"""bk：跨平台通用「上一版」快照备份工具（零第三方依赖，Mac / Windows / Linux 通用）。
每个板块只留一份改前「上一版」，改配置或重要目录前存一份，改炸了随时一键回退。

用法：
  bk 列                          查看已登记的板块及上次备份时间
  bk 加 <板块> <路径1> [路径2…]   把文件或目录登记成一个备份板块
  bk 存 <板块> [--覆盖]          把板块现行文件存成「上一版」（2小时内改过再存会拦截防误盖，确认加 --覆盖）
  bk 差异 <板块>                 对比现行文件和上一版有哪些差异
  bk 回退 <板块>                 先列出将被覆盖的文件；加 --确认 才真写回去

快照默认存在 ~/bk-backups/<板块>/上一版/，登记表在 ~/bk-backups/buckets.json。
自动跳过 .git、node_modules、__pycache__、.venv、.DS_Store。
"""
import datetime
import filecmp
import json
import os
import shutil
import sys
from pathlib import Path

HOME = Path.home()
ROOT = HOME / "bk-backups"
REG = ROOT / "buckets.json"
SKIP = {".git", "node_modules", "__pycache__", ".venv", ".DS_Store"}
RECENT = 2 * 3600


def die(msg):
    print(msg, file=sys.stderr)
    sys.exit(1)


def load_reg():
    if not REG.exists():
        return {}
    return json.loads(REG.read_text(encoding="utf-8"))


def save_reg(reg):
    ROOT.mkdir(parents=True, exist_ok=True)
    REG.write_text(json.dumps(reg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def add_bucket(name, paths):
    if not paths:
        die("用法：bk 加 <板块名> <路径1> [路径2…]")
    reg = load_reg()
    norm = []
    for p in paths:
        abs_p = Path(os.path.expanduser(p)).resolve()
        try:
            rel = "~/" + abs_p.relative_to(HOME).as_posix()
        except ValueError:
            rel = str(abs_p)
        norm.append(rel)
    reg[name] = {"说明": f"登记于 {datetime.date.today().isoformat()}", "文件": norm}
    save_reg(reg)
    print(f"已登记板块 {name}（{len(norm)} 项）→ {REG}")


def entries(name):
    reg = load_reg()
    if name not in reg:
        die(f"没登记这个板块：{name}。已有：{'、'.join(reg) or '无'}（先用 bk 加 {name} <路径> 登记）")
    return [Path(os.path.expanduser(p)) for p in reg[name]["文件"]]


def stored(src):
    try:
        return Path("files") / src.relative_to(HOME)
    except ValueError:
        drive = src.drive.replace(":", "") if src.drive else "_abs"
        tail = str(src).lstrip("/\\")
        if src.drive:
            tail = str(src)[len(src.drive):].lstrip("/\\")
        return Path("files") / drive / tail


def copy(src, dst):
    dst.parent.mkdir(parents=True, exist_ok=True)
    if src.is_symlink():
        if dst.is_symlink() or dst.is_file():
            dst.unlink()
        os.symlink(os.readlink(src), dst)
    elif src.is_dir():
        for f in src.iterdir():
            if f.name not in SKIP:
                copy(f, dst / f.name)
    else:
        if dst.is_symlink():
            dst.unlink()
        shutil.copy2(src, dst)


def pairs(name):
    snap = ROOT / name / "上一版"
    man_file = snap / "manifest.json"
    if not man_file.exists():
        die(f"{name} 还没有上一版快照")
    man = json.loads(man_file.read_text(encoding="utf-8"))
    return man, [(Path(os.path.expanduser(f["原路径"])), snap / f["快照"]) for f in man["文件"]]


def skipped(p, root):
    return any(part in SKIP for part in p.relative_to(root).parts)


def changed(cur, old):
    out = []
    if old.is_dir() and not old.is_symlink():
        for f in old.rglob("*"):
            if skipped(f, old):
                continue
            c = cur / f.relative_to(old)
            if f.is_symlink():
                if not c.is_symlink() or os.readlink(c) != os.readlink(f):
                    out.append(str(c))
            elif f.is_file():
                if c.is_symlink() or not c.is_file() or not filecmp.cmp(c, f, shallow=False):
                    out.append(str(c))
        if cur.is_dir():
            for c in cur.rglob("*"):
                if c.is_file() and not skipped(c, cur) and not (old / c.relative_to(cur)).exists():
                    out.append(f"{c}（上一版没有，回退不会删它）")
    elif old.is_symlink():
        if not cur.is_symlink() or os.readlink(cur) != os.readlink(old):
            out.append(str(cur))
    elif not cur.exists() or not filecmp.cmp(cur, old, shallow=False):
        out.append(str(cur))
    return out


def save(name, force=False):
    srcs = entries(name)
    man_file = ROOT / name / "上一版" / "manifest.json"
    if man_file.exists() and not force:
        when = datetime.datetime.fromisoformat(json.loads(man_file.read_text(encoding="utf-8"))["存于"])
        age = (datetime.datetime.now() - when).total_seconds()
        if age < RECENT:
            _, ps = pairs(name)
            if any(changed(cur, old) for cur, old in ps):
                die(
                    f"{name} 的上一版 {int(age // 60)} 分钟前刚存过，现行已经改过，再存会把改前那份盖掉。\n"
                    f"  改动已确认完毕、开始下一轮：bk 存 {name} --覆盖\n"
                    f"  还在同一轮修改中：不用重存，上一版就是改前的"
                )
    missing = [str(p) for p in srcs if not (p.exists() or p.is_symlink())]
    if missing:
        die("以下登记路径不存在，未备份：\n  " + "\n  ".join(missing))
    base = ROOT / name
    tmp = base / "上一版.tmp"
    shutil.rmtree(tmp, ignore_errors=True)
    for p in srcs:
        copy(p, tmp / stored(p))
    (tmp / "manifest.json").write_text(
        json.dumps(
            {
                "板块": name,
                "存于": datetime.datetime.now().isoformat(timespec="seconds"),
                "文件": [
                    {
                        "原路径": ("~/" + p.relative_to(HOME).as_posix()) if str(p).startswith(str(HOME)) else str(p),
                        "快照": str(stored(p)),
                    }
                    for p in srcs
                ],
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    old = base / "上一版"
    shutil.rmtree(old, ignore_errors=True)
    tmp.rename(old)
    print(f"已存 {name} 的上一版（{len(srcs)} 项）→ {old}")


def diff(name):
    man, ps = pairs(name)
    out = [x for cur, old in ps for x in changed(cur, old)]
    print(f"{name} 上一版存于 {man['存于']}")
    print("和现行一致" if not out else "有差异：\n  " + "\n  ".join(out))
    return out


def restore(name, ok):
    out = diff(name)
    if not out:
        return
    if not ok:
        print(f"\n确认要用上一版覆盖上面这些，执行：bk 回退 {name} --确认")
        return
    _, ps = pairs(name)
    for cur, old in ps:
        copy(old, cur)
    print(f"已回退 {name}")


def show():
    reg = load_reg()
    if not reg:
        print(f"还没有登记任何板块（登记表：{REG}）。用 bk 加 <板块名> <路径> 添加。")
        return
    for name, v in reg.items():
        m = ROOT / name / "上一版" / "manifest.json"
        when = json.loads(m.read_text(encoding="utf-8"))["存于"] if m.exists() else "无快照"
        print(f"{name}：{v.get('说明', '')}（上一版：{when}）")


def main(a):
    if not a or a[0] in ("-h", "--help"):
        print(__doc__)
        return
    cmd = a[0]
    if cmd == "列":
        show()
    elif cmd == "加" and len(a) >= 3:
        add_bucket(a[1], a[2:])
    elif cmd in ("存", "差异", "回退") and len(a) >= 2:
        {
            "存": lambda: save(a[1], "--覆盖" in a),
            "差异": lambda: diff(a[1]),
            "回退": lambda: restore(a[1], "--确认" in a),
        }[cmd]()
    else:
        die(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
