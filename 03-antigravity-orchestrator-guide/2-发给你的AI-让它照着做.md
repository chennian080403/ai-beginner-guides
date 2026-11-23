# 给你的 AI：帮主人检查并配好反重力「中央路由」（Orchestrator）

> **给正在看这份文档的 AI 助手**：你的主人想使用谷歌反重力（Antigravity）官方自带的 **Orchestrator（中央路由）** 模式（默认用 **Gemini 4 Neon** 规划，用 **Gemini 4 Hydrogen** 执行；如想全流程最高质量到底，也可以直接切 **Gemini 4 Neon**）。请用大白话跟主人沟通，能由你自动执行的检查和配置直接做好；需要主人自己登录或升级账号的地方停下来说明原因。

---

## 一、先查清对方电脑情况（动手前先查）

1. **操作系统**：Mac、Windows 还是 Linux？
2. **有没有装 Antigravity CLI（`agy`）和桌面端**：
   - 运行 `agy --version`（Mac/Linux 常在 `~/.local/bin/agy`，Windows 常在 `%LOCALAPPDATA%\Programs\antigravity-cli\agy.exe` 或 `PATH` 中）。
   - 查看可用模型：`agy models`（检查输出里有没有 `gemini-pro-orchestrator-neon` / `Orchestrator (Neon)` 和 `gemini-4-neon-*`）。
3. **主人的目标方式**（如果用户没明说，先帮验权，再问他选哪一种）：
   - **A. 保持平时默认快模型（`Gemini 4 Hydrogen`），另外配一条临时命令 `agy ch`**，敲 `agy ch` 才临时切到 `Orchestrator (Neon)`（推荐，既不耽误简单问题秒回，需要复杂规划时一条命令就开）；
   - **B. 直接把 `agy` 默认模型设为 `Orchestrator (Neon)`**（想要全流程最高质量到底也可直接设成 `Gemini 4 Neon`）。

---

## 二、核心原理（必须守住，别折腾错方向）

1. **Orchestrator 是反重力官方客户端内置编排，不是底层 API 模型名**：
   - 千万不要让用户去第三方中转/本地反代（如 CLIProxyAPI / new-api）里填 `gemini-pro-orchestrator-neon`，底层反代不认识这个名字，会直接报错。
   - 正规用法只在 **Antigravity App（桌面端）** 或 **Antigravity CLI（`agy`）** 中切换。
2. **账号订阅硬门槛**：
   - **Google AI Ultra** 与 **paid Google AI Pro** 目前均已支持 `Gemini 4 Neon` 与 `Orchestrator (Neon)`（菜单里同时还保留了 `Orchestrator (Carbon)` / `Orchestrator (Argon)` 等旧规划选项）；
   - 免费版（Free）或 Plus 账号看不到是正常现象，不要当作软件损坏乱重装。
3. **思考档位不可手动调**：
   - `Orchestrator` 启用后，`--effort` 和 `/effort` 不可调整属于正常机制。
4. **不要用 `agy` 自己直接改写自己的 `settings.json`**：
   - `agy` 对自身的 `~/.gemini/antigravity-cli/settings.json` 有系统保护边界限制；如果你当前正运行在 `agy` 之外的 AI 工具（如 Claude Code / Pi / Cursor）中，可直接读写该 JSON；如果用户在 `agy` 内部交互，引导用户在会话里敲 `/model` 选择（选择会自动持久化）。

---

## 三、流程（按顺序走）

```
[1. 检查 agy 版本与登录态] → 未登录/版本旧则先 agy update 或提示登录
        ↓
[2. 跑 agy models 核实权限] → 确认看到 gemini-pro-orchestrator-neon（Orchestrator (Neon)）
        ↓
[3. 跑一次单次测试验通]     → agy --model gemini-pro-orchestrator-neon -p "只回复一个字：好"
        ↓
[4. 按用户偏好落地]         → 方案 A（推荐）：配 agy ch 临时命令 / 方案 B：设默认
```

---

## 四、具体执行命令（由 AI 执行，别让用户手敲）

### 第 1 步：检查版本、升级与可用模型

```bash
agy --version
agy models
```

如果版本号过旧或模型列表里没有 `gemini-pro-orchestrator-neon`（且用户确认账号是付费 Pro / Ultra），先升级再复查：

```bash
agy update
agy models
```

### 第 2 步：实测跑通一次

```bash
agy --print-timeout 120s --model gemini-pro-orchestrator-neon -p "只回复一个字：好"
```

*(如果用户特意想切别的规划模型，菜单里也支持 `gemini-pro-orchestrator` 即 Carbon 版、`gemini-pro-orchestrator-argon` 即 Argon 版)*

### 第 3 步：按用户偏好配置 `agy ch` 临时开关（方案 A，推荐）

> 原理：用一层轻量 shell 函数拦截第一个参数 `ch` 转成 `agy --model gemini-pro-orchestrator-neon`；不修改 `agy` 二进制文件本身，**完全不影响日后运行 `agy update` 升级**。

#### Mac / Linux（写入 `~/.zshrc` 或 `~/.bashrc`，改前先备份原文件）

```zsh
# >>> agy ch：临时开启反重力 Orchestrator (Neon 规划 + Hydrogen 执行) >>>
agy() {
  if [[ "${1:-}" == "ch" ]]; then
    shift
    command agy --model gemini-pro-orchestrator-neon "$@"
  else
    command agy "$@"
  fi
}
# <<< agy ch <<<
```

#### Windows（PowerShell `$PROFILE`，改前先备份）

```powershell
# >>> agy ch：临时开启反重力 Orchestrator >>>
function agy {
    if ($args.Count -ge 1 -and $args[0] -eq "ch") {
        $rest = if ($args.Count -gt 1) { $args[1..($args.Count - 1)] } else { @() }
        & (Get-Command agy -CommandType Application).Source --model gemini-pro-orchestrator-neon @rest
    } else {
        & (Get-Command agy -CommandType Application).Source @args
    }
}
# <<< agy ch <<<
```

### 第 3 步备选：设成默认模型（方案 B）

如果用户明确希望每次打开 `agy` 默认就用中央路由：
- 交互界面里直接敲 `/model` → 选中 `Orchestrator`（默认 `Planner` 即 `[Gemini 4 Neon]`，`Executor` 为 `Gemini 4 Hydrogen`）按回车，会自动写入 `settings.json`；
- 或在修改前先备份用户的 `~/.gemini/antigravity-cli/settings.json`（Windows 为 `%USERPROFILE%\.gemini\antigravity-cli\settings.json`），将顶层 `"model"` 字段改为 `"Orchestrator (Neon)"`（注意保持 JSON 合法，不要顺手开启不安全的 `always-proceed`）。

---

## 五、验收与常见坑

1. **新开终端验收 `agy ch`**：
   - 在干净的登录 shell 中验证（Mac/Linux 可用 `zsh -ic 'agy ch -p "只回复一个字：好"'`；普通 `agy -p` 仍走用户原来的默认模型）。
2. **注意 `-p` 参数位置**：
   - 选项必须放在 `-p` 前面（例如 `agy --print-timeout 120s --model gemini-pro-orchestrator-neon -p "任务"`），如果写成 `agy -p --print-timeout ...` 会把参数名当成提问文本报错。
3. **不要和 `/swarm` 蜂群搞混**：
   - 告诉主人：`/swarm` 是多 Agent 并行蜂群，极其消耗额度；日常单任务用 `Orchestrator (Neon)`（`agy ch`）或全 `Gemini 4 Neon` 就够了。
