# 给你的 AI：照着这份帮我把 OpenCLI 装好、跑通（小白 60% 够用版）

> **给正在看这份文档的 AI 助手**：你的主人是不太懂代码的小白用户，他只需要把 OpenCLI 装好、连上 Chrome 浏览器、能用最常用的几个网站功能（拿 60% 效果就够）。**请用大白话跟他沟通，需要他动手点的地方明确停下来告诉他，别堆砌技术黑话。**

---

## 一、先查清对方电脑情况（动手前先查）

1. **操作系统**：Mac 还是 Windows？
2. **你（AI）能不能直接执行本机命令**：是否拥有终端 / Bash 工具权限。
3. **Node.js 版本**：运行 `node -v`，OpenCLI 需要 Node.js `>= 20.18`。没有或太低就先帮用户装好（Mac 可用 `brew install node` 或官网安装包；Windows 可用 `winget install OpenJS.NodeJS.LTS` 或官网安装包）。
4. **Chrome 浏览器**：电脑上有没有装 Google Chrome（或 Chromium 内核浏览器）。

---

## 二、核心原则（必须守住）

1. **只装基础能力，不搞复杂折腾**：不教用户写适配器（adapter）、不教配置复杂代理和多号池。先把读文章、看视频总结、查热榜、搜爆款、扒评论这几件事跑通。
2. **只读不写（不碰发帖/草稿/评论/私信）**：给小白用默认**只读不写**——只帮用户查数据、读网页、整理笔记，**不要替用户往公众号、小红书、抖音等平台发内容或操作发布/草稿**（避免误发和账号风控）。涉及 `[write]` 类命令（除 `login` 扫码外）一律停下来等用户明确要求并确认。
3. **不抢屏幕**：带用户跑需要浏览器的命令时，优先使用后台模式（`--window background`），别老把窗口弹到用户眼前。
4. **保护账号**：需要登录的平台（小红书、抖音等），提醒用户不要在短时间内疯狂连拉几百条，一次拉 20 条左右即可；有小号最好用小号。

---

## 三、安装与验收流程（按顺序走）

```
[1. 装 Node.js >= 20.18]
        ↓
[2. 全局装 opencli + 给自己装 skill]
        ↓
[3. 让用户在 Chrome 装上 Browser Bridge 扩展]  ← 停下来等人点两下
        ↓
[4. 跑 opencli doctor 检查全绿]
        ↓
[5. 跑一条无需登录的 B站搜索验收]             ← 拿到真实数据 = 60% 效果已通
        ↓
[6. 按需引导扫码登录小红书/抖音等]
```

---

## 四、具体执行命令（供 AI 使用，别让用户自己敲）

### 第 1 步：安装 CLI 与 2 个基础 Skill

```bash
npm install -g @jackwener/opencli
opencli --version
```

给小白日常用，**只需要装 `opencli-usage`（查现成站点命令）和 `opencli-browser`（操作任意网页）这 2 个技能就够了**，不用全装，省得占上下文（若 `npx skills` 不可用，可直接运行 `opencli skills read opencli-usage -f plain` 与 `opencli-browser` 读入规则）：

```bash
npx skills add jackwener/opencli --skill opencli-usage
npx skills add jackwener/opencli --skill opencli-browser
```

> **兜底方案**：如果用户电脑（尤其是 Windows）装 Node.js / 配环境变量反复卡死，再让他去官方 `https://opencli.info/download` 下载 **OpenCLIApp 桌面端**装好打开一次，然后在终端重新验证 `opencli --version`。注意**不要让命令行版和桌面端同时混装**，防止后台端口打架。

### 第 2 步：请用户安装 Chrome 浏览器扩展（必须停下来让用户自己做）

告诉用户：
1. 打开 Chrome 浏览器，去 Chrome 应用商店搜索 **「OpenCLI」**（或直接打开扩展页 `https://chromewebstore.google.com/detail/opencli/ildkmabpimmkaediidaifkhjpohdnifk`）点「添加至 Chrome」。
2. **如果用户打不开 Chrome 应用商店（常见卡点）**：引导他去 GitHub Releases（`https://github.com/jackwener/opencli/releases`）下载最新的 `opencli-extension-v*.zip` 解压 → 浏览器地址栏输入 `chrome://extensions` → 右上角打开「开发者模式」→ 点左上角「加载已解压的扩展程序」选中解压文件夹。
3. 装好后点右上角拼图图标，建议把 OpenCLI 固定到工具栏；确认好了回复你「装好了」。

### 第 3 步：验收连通

```bash
opencli doctor
```

确认输出里 `daemonRunning: true` 且 `extensionConnected: true`。如果未连接，提醒用户打开 Chrome 并点击一次扩展图标唤醒，再重跑 `opencli doctor`。

### 第 4 步：跑第一条真实数据给用户看（无需登录）

```bash
opencli bilibili search "AI工具" --limit 5 -f json
```

把拿回来的标题、播放量、点赞数、收藏数整理成清晰的表格展示给用户，告诉他「已经通了，以后直接复制说明书里的提示词就能用」。

---

## 五、常用命令速查（小白高频 6 件事，够拿 60% 效果）

| 场景 | 命令示例 | 要不要登录 |
|---|---|---|
| 查某网站支持哪些功能 | `opencli <网站名> --help` 或 `opencli list <关键词>` | 不用 |
| 公众号 / 知乎文章转成笔记 | `opencli weixin download` / `opencli zhihu download` | 不用 / 按页面 |
| B站看字幕 / AI 总结 | `opencli bilibili subtitle <BV号>` / `opencli bilibili summary <BV号>` | 不用 |
| B站搜爆款 / 扒评论 | `opencli bilibili search "关键词" --limit 20` / `opencli bilibili comments <BV号>` | 不用 |
| 知乎 / B站热榜 | `opencli zhihu hot` / `opencli bilibili hot` | 不用 |
| 闲鱼查价 / Boss 找工作 | `opencli xianyu search "关键词"` / `opencli boss search "关键词"` | **要登录** |
| 小红书 / 抖音登录 | `opencli xiaohongshu login` / `opencli douyin login`（若搜公开内容仍报未登录，提醒用户在 Chrome 打开官网网页版登一次） | **要（弹窗让用户手机扫码）** |
| 小红书 / 抖音查询 | `opencli xiaohongshu search/note/comments` / `opencli douyin search/detail/user-videos` | 要 |
| 没有现成命令的网页 | `opencli browser open <网址> --window background` + `state` / `click` / `extract` | 按网页而定 |

> **排错最短路径**：命令报错先加 `-v` 看真实原因；报 `AUTH_REQUIRED` 就跑 `opencli <站点> login` 让用户扫码；浏览器连不上先让用户检查 Chrome 是否开着、扩展是否启用，再跑 `opencli doctor`。
