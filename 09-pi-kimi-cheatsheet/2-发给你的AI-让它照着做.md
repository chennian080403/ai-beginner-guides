# 发给你的 AI：按对方电脑核对 Pi 与 Kimi Code 快捷键速查

收到这份压缩包后，你的任务是：先查清用户电脑上实际安装的 Pi 和 Kimi Code 版本与配置，对照 `3-发群的单文件/Pi与KimiCode-快捷键速查.html` 核对差异；若版本有变化、或用户要自定义 Pi 快捷键，帮他更新一份贴合他本机的速查表或配置文件。不要凭记忆编造快捷键，没测过的必须标「未核实」。

## 1）先查清对方电脑

逐条核实，查不到就问用户：

| 要弄清的事 | 怎么查 |
|---|---|
| 有没有装 Pi、什么版本 | `pi --version`（以及安装目录里的 `dist/core/keybindings.js`） |
| 有没有装 Kimi Code CLI、什么版本 | `kimi --version` |
| Pi 的模型和键位配置 | `~/.pi/agent/settings.json`（关注 `enabledModels`、默认思考档）、`~/.pi/agent/keybindings.json` |
| Kimi Code 的配置文件 | `~/.kimi-code/config.toml`（默认模型、`default_effort`） |
| 用户想解决什么问题 | 只是对照速查，还是要给 Pi 改顺手的 `keybindings.json`，或者觉得某模型首字慢想降思考档 |

## 2）核心原理（复刻或更新时不能丢）

- **`Shift+Tab` 的语义在两家完全不同**：Pi 里绑定 `app.thinking.cycle`（只对当前会话有效，按 `Ctrl+S` 可存默认）；Kimi Code 里被 Plan / Agent 模式切换占用，所以 Kimi Code 主界面没有切思考档快捷键。
- **Pi 是「主界面一键轮换 + 独立按键」**：`Ctrl+L` / `/model` 选模型、`Ctrl+P` / `Shift+Ctrl+P` 前后切模型、`Shift+Tab` 切思考档；`/model` 弹窗本身不支持 `←`/`→` 调档。只有 `enabledModels` 不止一个时，`Ctrl+P` 才会明显切出效果。
- **Kimi Code 是「斜杠命令主控 + 弹窗内调档」**：主界面无一键切模型或切档快捷键，靠 `/model`（列表内支持 `←`/`→` 调思考程度、`Alt+S` 仅当前会话生效）和 `/effort`（别名 `/thinking`）控制。
- **思考档位受限于客户端声明 + 上游/网关两层**：并不是所有模型都支持四档（比如部分模型上游始终思考、不支持 `off`，或网关会把 `medium` 抬回 `high`）；思考档越高通常首字延迟越长。

## 3）流程

```
查 pi --version / kimi --version 与两家配置文件
  → 核对 Pi 实际生效键位（dist/core/keybindings.js 与 /hotkeys）
  → 核对 Kimi Code 当前版本的斜杠命令与 /model 弹窗按键（/help 与实操）
  → 对比 3-发群的单文件/Pi与KimiCode-快捷键速查.html
      ├─ 若版本/模型列表与原 HTML 一致：直接交付原 HTML 即可
      └─ 若版本更新或模型配置不同：复制一份改好版本芯片、模型表与差异项，保留单文件零外网结构
  → 若用户要改 Pi 键位：先备份 ~/.pi/agent/keybindings.json，再写入并让用户在 Pi 里跑 /reload
```

## 4）关键格式

- **Pi `keybindings.json` 格式**：
  ```json
  {
    "$schema": "https://pi.dev/schemas/keybindings.schema.json",
    "app.model.cycleForward": "alt+m",
    "app.model.cycleBackward": "alt+shift+m",
    "app.thinking.cycle": "shift+tab"
  }
  ```
  - 写入的值会覆盖默认键位；写成 `[]` 表示禁用该动作。
  - `super+` 依赖终端支持 Kitty 键盘协议，普通终端可能失效。
- **单文件 HTML 约束**：全部 CSS 写进 `<style>`，不引用外部字体、CSS 或 JS，保留 `@media print` 白底打印样式。

## 5）实现细节（实测会踩的坑）

- **不要给 Kimi Code 硬造快捷键**：原样二进制内只挂了编辑器层 `tui.*` 动作，没有 `app.model.*` / `app.thinking.*` 可绑入口，改打包源码会在下次升级后失效，不建议折腾。
- **区分 `Ctrl+P` 的上下文**：在 Pi 会话列表选择器里 `Ctrl+P` 也是 `app.session.togglePath`，但在主编辑器界面按它就是切换下一个模型，两者按所在弹窗隔离，不冲突。
- **Kimi Code 对话中途降/升思考档**：已有上下文时切换可能弹确认提示（会使提示词缓存失效），这是预期行为。
- **如实标注「未核实」**：例如 Kimi Code 是否有展开思考块的快捷键、Pi `Ctrl+S` 在不同界面焦点下具体保存档位还是模型，没在你眼前实测过的别写死成确定结论。
- **改配置前先备份**：动 `~/.pi/agent/keybindings.json` 或 `~/.kimi-code/config.toml` 前，先备份带时间戳的原件（如 `config.toml.bak`），改完后用 `/reload` 或 `kimi doctor` 检验。

## 6）落地顺序

1. 先帮用户打开 `3-发群的单文件/Pi与KimiCode-快捷键速查.html`，确认他日常最容易按错的 `Shift+Tab`、`/model`、`/effort` 已经分清。
2. 查他本机的 Pi `enabledModels` 和 Kimi Code 默认模型配置，确认不是「只有一个可用模型导致 `Ctrl+P` 看似失效」。
3. 只有当他确实对 Pi 默认键位不顺手时，才帮他生成 `~/.pi/agent/keybindings.json` 并 `/reload` 验证。
4. 如果他的工具大版本已升、或网关模型清单与原表不同，再把 HTML 里的版本芯片与第 ⑤ ⑥ 节更新成他本机的实情。
