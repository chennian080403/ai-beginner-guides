# 给你的 AI：帮用户装好「轻量满血版 Pi」、接通模型、配齐兜底与顺手终端

收到这份文件夹（或压缩包）和用户的提示词后，你的任务是：**先查清用户电脑现状，再帮他装好 Pi（`@earendil-works/pi-coding-agent`）、接通手里的模型入口（官方订阅 / 官方 Key 或 Coding Plan / 第三方中转 / 本地反代或 Ollama），按需求装入精选轻量扩展（零常驻上下文负担）、配好 Git + BK 快照兜底，并把 Mac（Ghostty）或 Windows（Windows Terminal + PowerShell 7 / Git Bash）终端调到满血。**

只让用户做「非人不可的事」（选路线、给钥匙、浏览器登录授权、选安全档位或确认安装系统软件）；装依赖、写配置、跑验证全由你完成。

---

## 1. 先查清对方电脑（查不清就停下来问）

逐项检查，不要凭空猜测：

| 要弄清的事 | 怎么查 | 判定标准 |
|---|---|---|
| 操作系统与架构 | Mac/Linux 跑 `uname -a`；Windows 查 `$env:OS` / `cmd /c ver` | Windows 还要查有没有 Git Bash（`%ProgramFiles%\Git\bin\bash.exe`）、PowerShell 7（`pwsh --version`）和 Windows Terminal（`wt -v`） |
| Node.js 版本 | `node -v` | 官方 npm 安装要求 **Node.js >= 22.19.0**；Mac/Linux 也可用官方安装脚本 |
| Pi 装了没有 | `pi --version` 与 `which pi`（Windows `where pi`） | 已装就先记录版本，别盲目重装 |
| Git / Python / ffmpeg | `git --version`、`python3 --version`（Windows 查 `python --version`）、`ffmpeg -version` | 没装 Git 则不能留版本检查点；缺 Python/Pillow 时图片瘦身自动放行不报错；看视频需 `ffmpeg` |
| 现有 Pi 配置目录 | 检查 `~/.pi/agent/`（Windows 为 `%USERPROFILE%\.pi\agent\`）下有无 `settings.json`、`models.json`、`auth.json`、`AGENTS.md`、`extensions/` | **绝对不要直接覆盖用户已有文件**，修改前先做带时间戳备份；且不要把密钥明文打印到聊天窗口 |
| 用户准备接哪种模型 | 停下来问用户（见第 4 节 4 选 1） | 拿到用户选择与对应凭证后才继续配模型 |

---

## 2. 核心原理（不能丢的几条）

1. **所有全局配置都在 `<agent-dir>`（默认 `~/.pi/agent/`）**：
   - `auth.json`：`/login` 自动保存的 OAuth 凭证与 API Key（私密文件，不要提交到 Git 或贴进对话）。
   - `models.json`：第三方中转、本地反代、Ollama/vLLM 或覆盖内置服务商 `baseUrl` 的配置文件。
   - `settings.json`：默认提供商（`defaultProvider`）、默认模型（`defaultModel`）、思考档（`defaultThinkingLevel`）、轮换清单（`enabledModels`）、工具集（`defaultTools`）、终端复制手感（`fullscreenCopyOnSelect`）与图片策略（`images.autoResize`）。
   - `AGENTS.md`：全局提示词规矩，Pi 在任意目录启动都会自动读取。
   - `extensions/*.ts`：Pi 单文件 TypeScript 扩展目录，放进去后 `/reload` 或重启即生效。
2. **凭证读取优先级**：`--api-key` 参数 > `auth.json` > `models.json` 里的 `apiKey` > 环境变量。
3. **精选轻量、零负担原则**：本包只装解决真实痛点且**平时零常驻系统提示/工具开销**的轻量扩展；不装会首轮吃光上万 token 的重型全家桶，不拉来源不明脚本。

---

## 3. 安装 Pi 与接通模型（4 选 1 真值表，基于 Pi v1.4.0 实测）

### 3.1 安装 Pi

- **Mac / Linux 官方安装脚本**（官方锁定依赖，支持后续 `pi update`）：
  `curl -fsSL https://pi.dev/install.sh | sh`
- **Windows 官方安装脚本**：
  `powershell -c "irm https://pi.dev/install.ps1 | iex"`
- **npm 全局安装**（跨平台通用，要求 Node.js >= 22.19.0）：
  `npm install -g --ignore-scripts @earendil-works/pi-coding-agent`

### 3.2 路线 ①：官方订阅（无需单买 Key，在 Pi 内 `/login` 直连）

经核实 `@earendil-works/pi-coding-agent` v1.4.0 内置 OAuth 源码，支持以下官方订阅：

| 在 `/login` 中显示的名称 | 提供商 ID | 支持的账号 / 订阅类型 | 登录方式 |
|---|---|---|---|
| `Anthropic (Claude Pro/Max)` | `anthropic` | Claude Pro / Claude Max | 浏览器 OAuth / 授权码 |
| `OpenAI (ChatGPT subscription)` / `OpenAI (ChatGPT Plus/Pro)` | `openai` / `openai-codex` | ChatGPT Plus / Pro | 浏览器 OAuth / 设备码 |
| `GitHub Copilot` | `github-copilot` | GitHub Copilot | 设备码授权 |
| `Kimi Code (subscription)` | `kimi-coding` | Kimi Code 会员 | 浏览器/授权登录 |
| `xAI (Grok/X subscription)` | `xai` | SuperGrok / X Premium | OAuth 登录 |
| `Meta (Muse subscription)` | `meta` | Meta Muse | OAuth 登录 |
| `OpenRouter OAuth` | `openrouter` | OpenRouter 账户 | 浏览器 OAuth |
| `Radius` | `radius` | Pi 官方网关 | 浏览器 / 设备码 |

> **⚠️ 重要事实**：Pi 自 `0.71.0` 起**因谷歌风控封号主动移除了内置 `google-gemini-cli` 和 `google-antigravity` OAuth 登录**。如果用户手里是谷歌订阅/反重力号，**不能直接用 `/login`**，需通过兼容反代转成 OpenAI/Anthropic 兼容接口，按路线 ④ 写入 `models.json`。

### 3.3 路线 ②：官方 API Key 与国内 Coding Plan / Token Plan

| 类型 | 常见提供商 ID | 对应环境变量 |
|---|---|---|
| **官方 Coding / Token Plan** | `zai-coding-cn`（智谱国内）/ `zai`（国际） | `ZAI_CODING_CN_API_KEY` / `ZAI_API_KEY` |
| **官方 Coding / Token Plan** | `qwen-token-plan-cn`（百炼国内）/ `qwen-token-plan` | `QWEN_TOKEN_PLAN_CN_API_KEY` / `QWEN_TOKEN_PLAN_API_KEY` |
| **官方 Coding / Token Plan** | `xiaomi-token-plan-cn`（小米 MiMo 国内） | `XIAOMI_TOKEN_PLAN_CN_API_KEY` |
| **官方 Coding / Token Plan** | `kimi-coding`（Kimi For Coding） | `KIMI_API_KEY` |
| **主流官方按量 Key** | `deepseek`、`anthropic`、`openai`、`google`、`minimax-cn`、`moonshotai-cn`、`openrouter`、`xai` | `DEEPSEEK_API_KEY`、`ANTHROPIC_API_KEY`、`OPENAI_API_KEY`、`GEMINI_API_KEY`、`MINIMAX_CN_API_KEY`、`MOONSHOT_API_KEY`、`OPENROUTER_API_KEY`、`XAI_API_KEY` |

> 提示：`kimi-coding` 若在 `models.json` 覆盖 `baseUrl`，末尾必须包含 `/v1`（官方端点为 `https://api.kimi.com/coding/v1`）。

### 3.4 路线 ③ & ④：第三方中转 / 本地反代 / Ollama

参考 `3-参考模板/models-通用模板.json` 写入 `~/.pi/agent/models.json`（Mac/Linux 下建议 `chmod 600 ~/.pi/agent/models.json`）：

- OpenAI Chat Completions 兼容（绝大多数中转、反代、Ollama、vLLM）：`"openai-completions"`
- OpenAI Responses 兼容（新版 GPT/Codex 中转）：`"openai-responses"`
- Anthropic Messages 兼容（Claude 中转/反代）：`"anthropic-messages"`
- Google Generative AI 兼容：`"google-generative-ai"`
- 配合 `~/.pi/agent/settings.json` 设默认模型、轮换清单与推荐体验项：
  ```json
  {
    "defaultProvider": "my-proxy",
    "defaultModel": "你的模型ID",
    "defaultThinkingLevel": "medium",
    "enabledModels": ["my-proxy/你的模型ID"],
    "fullscreenCopyOnSelect": true,
    "images": { "autoResize": false }
  }
  ```
  - 说明：`fullscreenCopyOnSelect: true` 让全屏终端模式下拖选文字即复制；`images.autoResize: false` 配合 `image-slim.ts` 保留最高 3840px 原分辨率再无损压成 ~300KB WebP（如果不装 `image-slim.ts` 则保持默认 `true`）。

---

## 4. 精选轻量能力与兜底件安装清单（`3-参考模板/`）

先列出清单询问用户确认后，将对应扩展拷入 `~/.pi/agent/extensions/`，CLI 脚本装入系统 PATH（如 Mac/Linux 的 `~/.local/bin/`，Windows 的 `%USERPROFILE%\.local\bin\` 并加入用户 `PATH`）：

| 文件 | 装到哪 | 作用与关键说明 |
|---|---|---|
| `AGENTS-极简新手版.md` | 合并到 `~/.pi/agent/AGENTS.md` | 中文人话汇报、先查再改、改完验证、版本兜底纪律 + Windows 约束词（改前先备份原文件） |
| `safety-guard.ts` | `~/.pi/agent/extensions/` | **安全两档开关**：默认 `safe`（拦 `rm -rf`/`Remove-Item`/`sudo`/`git reset --hard`/`git push --force` 并保护 `.env`/`.git/`/`auth.json`）；老手配好 Git+BK 后可用 `/safety relaxed` 切为放手顺滑档（少点 Yes、干活顺，但误删难救） |
| `git-checkpoint.ts` | `~/.pi/agent/extensions/` | **Git 代码回滚检查点**：每轮自动 `git stash create`，用 `/fork` 回退对话时可选一并还原代码；非 Git 目录静默跳过 |
| `esc-recall.ts` | `~/.pi/agent/extensions/` | **ESC 中断回填**：按 `Esc` 打断时把刚发的话放回输入框（不覆盖草稿），另提供 `/recall` |
| `clickable-links.ts` | `~/.pi/agent/extensions/` | **路径/链接可点**：回复和工具头中的本地路径、`localhost` 可点击打开；Vault 内 `.md` 自动转 `obsidian://`（Mac/Win/Linux 通用） |
| `image-slim.ts` | `~/.pi/agent/extensions/` | **大图瘦身保缓存**：大于 250KB 的图在入口转为 ~300KB WebP（保原分辨率），并提供 `/raw-img [next\|on\|off\|status]`；需 Python + Pillow，缺环境自动放行 |
| `goal.ts` | `~/.pi/agent/extensions/` | **目标模式**：`/goal <目标>` 让 Pi 自推多轮直到完成并自验，支持 `next` 排队与 `clear` 停掉；平时不用零开销 |
| `notify.ts` | `~/.pi/agent/extensions/` | **干完活弹窗提醒**：任务彻底停稳时弹桌面通知（支持 Windows Terminal Toast、Ghostty/iTerm2/WezTerm、Kitty） |
| `kanshipin.py` | `~/.local/bin/kanshipin`（或 `看视频`） | **看视频 CLI**（可选，需 `ffmpeg` + 可选 `Pillow`）：视频超 18MB 自动阶梯压缩或分段，附关键帧截图读屏幕小字。用前需设环境变量 `KANSHIPIN_BASE_URL`、`KANSHIPIN_API_KEY`、`KANSHIPIN_MODEL`（或 `KANSHIPIN_PROVIDER` 复用 `models.json`） |
| `bk.py` | `~/.local/bin/bk`（Win 配 `bk.cmd` 包装） | **BK 通用快照工具**（纯 Python 标准库）：专门备份不在 Git 里的零散配置目录（如 `~/.pi/agent/`），支持 `bk 加`/`bk 存`/`bk 差异`/`bk 回退 --确认` |

---

## 5. Git + BK 兜底落地流程（防改炸救不回来）

> 配套 3 分钟概念视频（可发给用户先看懂原理）：`https://b23.tv/F8J0cx1`（《三分钟学会 git 和 github》）

1. **检查与安装 Git**：
   - Mac：`git --version`（未装则引导 `xcode-select --install` 或 `brew install git`）；
   - Windows：安装 [Git for Windows](https://git-scm.com/download/win)（同时解决 Pi 默认需要的 Git Bash）。
   - 若用户未配基础用户信息，提醒或帮设 `git config --global user.name` 与 `user.email`，并设 `git config --global core.pager cat`（或环境变量 `GIT_PAGER=cat`）防分页器卡死。
2. **安装通用版 `bk` 并存下第一份快照**：
   - 把 `3-参考模板/bk.py` 放到可执行目录：
     - Mac/Linux：拷到 `~/.local/bin/bk` 并 `chmod +x ~/.local/bin/bk`（确保 `~/.local/bin` 在 `PATH` 中）；
     - Windows：拷到 `%USERPROFILE%\.local\bin\bk.py`，并在同目录建 `bk.cmd`（`@echo off` + `python "%~dp0bk.py" %*`），把 `%USERPROFILE%\.local\bin` 加入用户 `PATH`。
   - 运行初始化命令把 Pi 配置目录纳入备份并存下第一份快照：
     - `bk 加 pi-config ~/.pi/agent`
     - `bk 存 pi-config`
   - 告诉用户：以后改爆任何配置，跑 `bk 差异 pi-config` 看改动，跑 `bk 回退 pi-config --确认` 一键恢复。
3. **防泄露提醒**：如果在有代码的项目里跑 `git init`，先确保 `.gitignore` 里排除了 `.env`、`.env.*`、`auth.json`、`node_modules/`。

---

## 6. 两端终端调到「满血」（看清平台再动手）

### 6.1 Mac 端首选：**Ghostty**（GPU 渲染输出快、观感最佳）

如果用户装了 Ghostty（`/Applications/Ghostty.app`），配置文件在 `~/Library/Application Support/com.mitchellh.ghostty/config.ghostty`（或 `~/.config/ghostty/config`）。**先备份原文件**，然后征得用户同意按下面补齐满血项（已有的行别重复写）：

```ini
# 1. 窗口与标签页切换（对齐 VS Code 与系统终端）
keybind = cmd+grave_accent=goto_window:next
keybind = cmd+shift+grave_accent=goto_window:previous
keybind = cmd+arrow_up=previous_tab
keybind = cmd+arrow_down=next_tab

# 2. 中文粗体橙黄色高亮（中文粗体只加粗看不出重点）
bold-color = #ffb86c

# 3. 搭配 Pi 满血补丁（修 Option+Backspace 整词删除失效）
keybind = alt+backspace=text:\x1b\x7f
```

- **必查删旧坑**：检查配置里有没有老版 Claude Code 留下的 `keybind = shift+enter=text:\n`——如果有，**必须删掉或注释**，否则 Pi 会把 `Shift+Enter` 误认成 `Ctrl+J`！
- **检查 `` ⌘` `` 切窗口系统键**：用 `defaults read com.apple.symbolichotkeys AppleSymbolicHotKeys` 查第 27 项，若被改过，提醒用户在「系统设置 → 键盘 → 键盘快捷键 → 键盘 → 将焦点移到下一个窗口」改回 `` ⌘` ``。
- 改完让用户在 Ghostty 按 `⌘⇧,` 重载配置；在 Ghostty 里还可以告诉用户：用 `⌘D` 右分屏、`⌘[`/`⌘]` 切分屏、配合 Pi `clickable-links.ts` 可按住 `⌘⇧` 点开路径。

### 6.2 Windows 端首选：**Windows Terminal** + 告别 PowerShell 5.1 死循环

原生蓝色 PowerShell 5.1 窗口和黑底 `cmd.exe` 不仅丑，而且在 AI 循环调用下极易出 `&&` 语法循环（实测可拖成 20～45 次重试烧 token）、中文 GBK 乱码、甚至 `curl` 别名下载慢十倍。按以下 3 步把 Windows 调到满血：

1. **安装/升级终端：Windows Terminal（建议 1.25+）**
   - 用 `winget install --id Microsoft.WindowsTerminal -e` 安装或升级到最新版；
   - 备份 `%LOCALAPPDATA%\Packages\Microsoft.WindowsTerminal_8wekyb3d8bbwe\LocalState\settings.json` 后优化配置：
     - 字体：若装了 `Maple Mono NF CN` 则设 `"font": { "face": "Maple Mono NF CN", "size": 12 }`，否则用系统自带 `"Cascadia Mono"`；
     - 选区与粘贴：`"copyOnSelect": true`、`multiLinePasteWarning: false`；
     - 配色主题：内置 `"One Half Dark"` 或 `"Campbell"` + 适度亚克力透明（`"useAcrylic": true, "opacity": 90`）；
     - 换行兼容：Windows Terminal 1.25+ 原生支持 `Shift+Enter` 换行；若版本低于 1.25，在 `actions` 数组追加：
       `{ "command": { "action": "sendInput", "input": "\u001b[13;2u" }, "keys": "shift+enter" }`
     - 默认启动工作目录设为常用项目盘（如 `D:\Projects`），别留在 C 盘用户目录。
2. **安装 PowerShell 7（避开商店版坑）+ Git for Windows**：
   - **重要避坑**：尽量用 **PowerShell 7 官方 `.msi` 安装包**（从 GitHub PowerShell Releases 下载对应 x64/arm64 `.msi`），装进标准路径 `C:\Program Files\PowerShell\7\pwsh.exe`；避免用 Microsoft Store/MSIX 版装进受限的 `WindowsApps` 目录导致部分工具调起报 `error 1920`。
   - 安装后在 Windows Terminal 将默认 Profile 改为 **PowerShell 7**；并在 `$PROFILE.CurrentUserAllHosts` 写入 UTF-8 兜底：
     ```powershell
     [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
     [Console]::InputEncoding  = [System.Text.UTF8Encoding]::new($false)
     $OutputEncoding           = [System.Text.UTF8Encoding]::new($false)
     $env:PYTHONIOENCODING     = 'utf-8'
     $env:GIT_PAGER            = 'cat'
     ```
3. **Pi 的 Windows Shell 路线（二选一，问用户喜好）**：
   - **路线 A · 省心兼容派（默认推荐）**：保持 Pi 默认的 **Git Bash** 跑工具（贴合大模型训练习惯，零语法摩擦），用户平时在 Windows Terminal 里用 **PowerShell 7** 敲命令；
   - **路线 B · 纯原生 PowerShell 派（不想让 AI 调 Bash）**：确认 `C:\Program Files\PowerShell\7\pwsh.exe` 存在后，在 `~/.pi/agent/settings.json` 写入 `"defaultTools": ["-bash", "+powershell"]`（Pi v1.4.0 内置支持，自动带 `-NoProfile -NonInteractive -ExecutionPolicy Bypass` 且优先调 `pwsh.exe`），并确保 `AGENTS-极简新手版.md` 里的「Windows 环境约束（5 条）」已合入 `~/.pi/agent/AGENTS.md`。

---

## 7. 实现细节（实测踩过的坑）

1. **`enabledModels` 里的模型必须在 `models.json` 或内置目录里找得到**：否则启动或切换时 Pi 会报错 `No models match pattern`。
2. **`baseUrl` 结尾到底要不要 `/v1`**：绝大多数 OpenAI 兼容中转、反代、Ollama 以及新版 `kimi-coding` 都需要写到 `/v1`；连不上先查报错 URL 是否拼成了 `/v1/v1` 或少了 `/v1`。
3. **`api` 协议别写错**：只提供 Anthropic 原生格式（`/v1/messages`）的中转，`api` 填 `"anthropic-messages"`，填 `"openai-completions"` 会 404 或字段报错。
4. **验证时别用交互模式卡死**：命令行用 `pi -p --no-session "只回复OK" </dev/null`（Windows 下用 `"只回复OK" | pi -p --no-session`）做单轮无状态实测。
5. **扩展与规矩热加载**：已打开的 Pi 里输入 `/reload` 即可重新加载新放入的扩展和 `AGENTS.md`，不用重启终端。
6. **Mac/Windows 终端贴图/文件**：Mac 在 Pi 里按 `Ctrl+V`（不是 `Cmd+V`）贴图片或访达文件；Windows/WSL 默认是 `Alt+V`，也可直接拖文件进终端。
7. **绝不泄露密钥**：配置完成后不要把 `apiKey`、`auth.json` 原文回显到聊天记录里；检查连通只输出模型名和回复结果。

---

## 8. 落地顺序（照这个顺序一步步做）

1. **查清电脑现状**：检查系统、Node、Pi、Git、Python/ffmpeg、终端软件与 `~/.pi/agent/` 现状，简短汇报。
2. **装好 Pi + 接通模型**：按用户所选 4 选 1 路线配好模型并 `pi -p --no-session "只回复OK"` 验证通过。
3. **装入极简规矩 + 精选轻量扩展**：备份原 `AGENTS.md` 后合入 `AGENTS-极简新手版.md`；征求用户确认后把选中的扩展放入 `~/.pi/agent/extensions/`，更新 `settings.json` 手感配置，告知可用 `/safety` 切换安全两档。
4. **装好 Git + BK 兜底**：确认 Git 可用，装好通用版 `bk`，将 `~/.pi/agent/` 登记并存好第一份快照 `bk 存 pi-config`。
5. **把终端调到满血**：Mac 配好 Ghostty 满血配置；Windows 配好 Windows Terminal + MSI 版 PowerShell 7（与可选纯 PowerShell 工具模式约束）。
6. **收尾汇报**：提醒用户开终端输入 `pi` 试聊，列出已装好扩展的常用命令（`/safety`、`/goal`、`/recall`、`/raw-img`、`/reload`）与常用快捷键，按 `## 🔴 给我看的` / `## 🔴 给我的建议` 汇报收工。
