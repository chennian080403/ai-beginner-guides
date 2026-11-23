# 发给你的 AI：照着你自己的机器核一遍这份终端快捷键速查

> **你的头号任务：动手帮用户把电脑改到「满血」，不是只把文档念给他听。** 满血 = 下面 7 个键在他电脑上按了都有反应：`⌘D` 右分屏、`` ⌘` `` 切窗口、`⌘T` 开标签、`⌘W` 关一块、`⌘N` 开窗口、`⌘1～⌘8` 跳标签、`⌘↑↓` 换标签。其中两个不改设置就用不了，必须你来改：
>
> | 键 | 要改什么 | 谁来改 |
> |---|---|---|
> | `⌘↑` `⌘↓` 换标签 | Ghostty 配置文件追加下面第 2 节的 4 行（出厂时这俩键是跳命令提示符） | 你直接改文件，改前先备份 |
> | `` ⌘` `` 切窗口 | ① 同样那 4 行；② macOS 系统快捷键「将焦点移到下一个窗口」必须是 `` ⌘` `` | ① 你改；② 先用 `defaults read com.apple.symbolichotkeys AppleSymbolicHotKeys` 查第 27 项，被改过就带用户去「系统设置 → 键盘 → 键盘快捷键 → 键盘」改回，或征得同意后你改 |
>
> 改完让用户按 `⌘⇧,` 重载，再把 7 个键逐个实按一遍，全部有反应才算交差。

改完以后，再在他自己的电脑上核出一份**真实可用**的 Ghostty 快捷键表，把速查表交给他。别照抄任何来历不明的按键表——终端软件换版本、用户改过配置，按键就会对不上。

## 1）先查清对方电脑

逐条问或逐条跑，弄不清的就直接问用户：

| 要弄清的事 | 怎么查 |
|---|---|
| 装没装 Ghostty、哪个版本 | `ghostty --version`（macOS 在 `/Applications/Ghostty.app`） |
| 是什么系统 | macOS / Linux；macOS 上 `⌘` 是 super，Linux 上 super 通常是 Win 键 |
| 配置文件在哪 | macOS 新装的在 `~/Library/Application Support/com.mitchellh.ghostty/config.ghostty`（首次启动自动生成，只有注释）；也可能是 `~/.config/ghostty/config`。在 Ghostty 里按 `⌘,` 打开的就是它在用的那份 |
| 有没有改过配置 | 上面那份文件里有不带 `#` 的行就是改过 |
| 用户平时怎么用 | 是不是同时开好几个 AI 对话（Claude Code / Kimi Code / Pi 这类），是不是在系统 Terminal 里堆了一屏 |

## 2）核心原理（复刻时不能丢）

- **三层结构**：窗口 → 标签页 → 分屏。快捷键分属三层，混在一起讲会让用户按错。
- **关闭的层次最坑**：Ghostty 的 `⌘W` 只关一块分屏，不是关窗口。系统 Terminal 的 `⌘W` 是关窗口。从 Terminal 迁过来的人一定会误关，速查表里必须单独提醒。
- **分屏继承工作目录**：新分屏默认沿用当前分屏的目录（`split-inherit-working-directory`）。所以「先 cd 再分屏」是标准动作，能省掉重复 cd，这点比快捷键本身更值钱。
- **推荐配置补上两个最顺手的键**：默认表里 `⌘↑/⌘↓` 是「跳到上一条/下一条命令提示符」，不是切标签；`` ⌘` `` 切窗口靠的是 macOS 系统快捷键，系统那边被改过就失效。所以给用户加这 4 行，跟系统 Terminal、VS Code 的习惯一致：

  ```
  keybind = cmd+grave_accent=goto_window:next
  keybind = cmd+shift+grave_accent=goto_window:previous
  keybind = cmd+arrow_up=previous_tab
  keybind = cmd+arrow_down=next_tab
  ```

  跳命令提示符的功能不会丢，`⌘⇧↑/⌘⇧↓` 默认也绑着它。
- **可选：粗体上色**：Ghostty 的粗体默认只加粗不变色，中文粗体几乎看不出来，AI 回复里标粗的重点等于没标。问用户要不要，要就再追加一行（Ghostty 1.2 起才有这个设置，旧版先升级；颜色按用户喜好换）：

  ```
  bold-color = #ffb86c
  ```

  它对 Ghostty 里所有程序的粗体都生效，不只 AI 助手；不想要删掉这行重载即可。
- **搭配 Pi 满血补丁（若用户用 Pi，核自 Pi 官方终端兼容文档）**：
  1. 追加一行修 `Option+Backspace` 整词删除：
     ```
     keybind = alt+backspace=text:\x1b\x7f
     ```
  2. 检查配置文件里有没有老版 Claude Code 遗留的 `keybind = shift+enter=text:\n`——如果有，征得用户同意后删掉或注释掉（否则会把 `Shift+Enter` 发成原始换行符，导致 Pi 误认成 `Ctrl+J`）。
- **默认绑定不等于实际绑定**：用户配置里可能覆盖。权威来源永远是 `ghostty +list-keybinds`（带 `--default` 是内置默认值）。

## 3）流程

```
加 4 行推荐配置 → ⌘⇧, 重载              → 让用户开两个标签页、两个窗口实按 ⌘↑↓、⌘`
跑 ghostty +list-keybinds --default      → 拿到内置默认表
跑 ghostty +list-keybinds                → 拿到这台机器的实际表（含用户覆盖）
两张表对比                               → 有差异就用实际表，并在表里注明「你改过」
按「窗口 / 标签页 / 分屏 / 关闭 / 搜索 / 配置」分组
                                        → 挑出使用者最常用的十几个，放在最前
生成单文件 HTML（暗色屏幕版，内置白底打印样式）
                                        → 浏览器打印预览看一遍 A4 排版
```

## 4）关键格式

- 导出的一行长这样：`keybind = super+d=new_split:right`。`super` 在 macOS 上就是 `⌘`，`alt` 是 `⌥`，`ctrl` 是 `⌃`，`shift` 是 `⇧`。
- 展示给用户时统一写成按键符号连排：`⌘D`、`⌘⇧D`、`⌘⌥W`。同时保留一份纯文字写法（`Cmd+D`）给不习惯符号的人。
- 动作名（`new_split:right`、`goto_split:next`、`close_tab:this`）可以直接列给用户，他要在配置文件里改键位时用得上，配合 `ghostty +list-actions` 查全部动作。
- 单文件 HTML：CSS 全写进 `<style>`，不引任何外部字体或脚本。

## 5）实现细节（实测会踩的坑）

- **改配置前先备份**：在配置文件同目录拷一份 `config.bak-<日期时间>`（Ghostty 不会读这个名字），再往原文件末尾追加，别整份覆盖。4 行里已经原样存在的就跳过，别重复追加；同一个键绑了别的动作，先问用户留哪个。
- **改完要重载**：命令行（`+list-keybinds`、`+validate-config`）每次都重新读文件，改完立刻能看到；已经开着的 Ghostty 窗口要 `⌘⇧,` 或菜单 Ghostty → Reload Configuration 才生效，没生效就 `⌘Q` 重开。用命令行找进程时 `pgrep -x ghostty` 可能找不到，用 `ps aux | grep -i ghostty`。
- **核对配置是否生效**：先跑 `ghostty +validate-config`，没输出就是语法对。再看 `ghostty +list-keybinds`（不带 `--default`）：改前 `super+arrow_up` 对应 `jump_to_prompt:-1`，改后变成 `super+arrow_up=previous_tab`，并多出 `super+backquote=goto_window:next`（`` ` `` 的显示名是 `backquote`）。最后让用户在窗口里实按确认。
- **测试时别靠改 HOME 隔离**：macOS 上的 Ghostty 读 `~/Library/Application Support/…` 时不看 `HOME` 环境变量，假 HOME 下跑 `+list-keybinds` 看到的仍是真实配置。要在不动用户配置的前提下试，就先备份，或者直接看文件内容。
- **`` ⌘` `` 在所有 App 里都不灵**：是系统快捷键被改了。系统设置 → 键盘 → 键盘快捷键 → 键盘 →「将焦点移到下一个窗口」改回 `` ⌘` ``；中文输入法下 \` 会打成「·」，先切英文再试。
- **`⌘9` 不是第 9 个标签页**，是「回到上一个用过的标签页」（`last_tab`）。别写成 goto_tab:9。
- **笔记本没有 PageUp / PageDown 键**，滚动要写 `⌘Fn↑` / `⌘Fn↓`。
- **全屏和「分屏占满窗口」是两件事**：`⌘Enter` 是全屏（或 `⌘⌃F`），`⌘⇧Enter` 只是把当前分屏放大，其他分屏还在跑。写给用户时别合并。
- **打印版必须单独设计**：暗色背景直接打印会糊成一片黑，要在 CSS 里写 `@media print` 切成白底黑字、缩小字号、两栏排版，并加 `break-inside: avoid` 防止一张卡片被切到两页。
- **多栏打印别用 grid**：用 grid 分两栏时，短卡片会被同行高卡片撑出大片空白，容易出现半页空白；改用 `column-count: 2` 让卡片自然流下去。
- **`⌘W` 的警示要一直留着**，这是这份资料唯一会让人丢工作的点。

## 6）落地顺序

1. 先加 4 行推荐配置，让用户当场试日常最常用的 7 个：`⌘D` 右分屏、`` ⌘` `` 切窗口、`⌘T` 开标签、`⌘W` 关一块、`⌘N` 开窗口、`⌘1～⌘8` 跳标签、`⌘↑↓` 换标签。速查表最上面单独放这 7 个，分类完整表放后面。
2. 只做「分屏 + 标签页 + 关闭」三节，交用户试用一天。
3. 他要顺手了，再补滚动、搜索、配置三节。
4. 最后按他自己的使用习惯调整分组顺序，并把「一个项目一个标签页、一个标签页里分屏并排」的动线写在最前面——快捷键是手段，不是目的。
