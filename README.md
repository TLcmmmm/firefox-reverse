<div align="center">

<img src="logo.png" width="120" alt="Firefox-Reverse logo">

# Firefox‑Reverse

**一个内置 AI 逆向 Agent 与指纹环境管理器的 Firefox**

既能把网页里的加密 / 签名 / 风控参数从「黑盒」做成可独立运行的 Node.js / Python 算法，也能用独立 profile、独立进程管理隔离的浏览器指纹环境。

<br>

![Firefox](https://img.shields.io/badge/Firefox-153.0a1-FF7139?style=for-the-badge&logo=firefoxbrowser&logoColor=white)
![Windows](https://img.shields.io/badge/Windows-0078D6?style=for-the-badge&logo=windows&logoColor=white)
![macOS](https://img.shields.io/badge/macOS-000000?style=for-the-badge&logo=apple&logoColor=white)
![Linux](https://img.shields.io/badge/Linux-FCC624?style=for-the-badge&logo=linux&logoColor=black)

![AI](https://img.shields.io/badge/AI-DeepSeek_·_GLM_·_Kimi_·_MiniMax_·_Qwen_·_Claude_·_OpenAI-412991?style=for-the-badge&logo=openai&logoColor=white)
![Engine](https://img.shields.io/badge/hooks-SpiderMonkey_C++-8957E5?style=for-the-badge)
![License](https://img.shields.io/badge/license-AGPL_3.0-2EA043?style=for-the-badge)

<br>

[**🚀 本 Fork 优化**](#fork-opts)　·　[快速开始](#-快速开始5-步)　·　[指纹环境](#-使用指纹环境可选)　·　[工具大全](#-工具大全76)　·　[从源码构建](#-从源码构建)

</div>

---

## 概述

很多网站发请求时会带一个**加密参数**——签名 `sign`、令牌 `token`、风控指纹等。想在浏览器之外（你自己的 Node / Python 脚本里）复现这个请求，就得搞清楚这个参数**是怎么算出来的**。这就是 **JS 逆向**，而它通常很难：逻辑被**混淆**、塞进 **JSVMP（JS 虚拟机保护）**、或编译成 **WASM**，还深度依赖一堆**浏览器环境指纹**。传统做法要在 DevTools 里手动下断点、补环境、反复试值，耗时且容易兜圈。

**Firefox‑Reverse 把这套活儿交给一个内置的 AI Agent。** 它住在浏览器侧边栏里，能像一名专业逆向工程师那样**自己**抓包、读代码、在**引擎 C++ 内核层**观测、补环境、写脚本、实打接口验证——目标是把一个加密参数还原成**你能在 Node.js / Python 里独立运行的算法**。

除了逆向 Agent，浏览器还内置了**指纹环境管理**：每个环境使用独立 profile、独立 Firefox 进程和独立 Marionette 端口，可在侧边栏完成新建、导入、编辑、打开、关闭与删除；环境配置在进程启动时交给 C++ 配置层读取。

> 与「AI + 普通浏览器自动化」最大的不同：关键观测工具（签名器入参追踪 / JSVMP 逐指令 trace / WASM import 边界 / 引擎级分支差分）深入 **SpiderMonkey/Gecko 的 C++ 引擎**，不依赖页面内 monkey patch，页面 JS 很难通过常规反射干扰这些观测点。

---

## 功能预览

### 内置 AI Agent

<img src="docs/agent-sidebar-guide-20260715.png" width="100%" alt="Firefox-Reverse 内置 AI Agent 侧边栏、星光入口和环境管理入口指引">

- Agent 常驻浏览器侧边栏，当前精确注册 **76 个工具**，覆盖页面操作、网络抓包与离线回放、固定随机数、代码搜索、Cookie、WebAPI trace、JSVMP、WASM、文件读写、Skills、扩展与环境管理及 Node/Python 实打验证。
- 支持**全自动**与**AI辅助**两种工作方式：既可以让 worker 独立推进，也可以由人或外部 MCP director 分阶段领航。
- 工作目录、会话、阶段结论与生成脚本均落在本地；切换标签页或收起侧边栏不会中断正在运行的父进程 Agent。
- 历史抽屉支持导出当前会话（`.frx-chat.json`）或全部会话（`.frx-chats.json`，一个文件），换电脑后用「导入」一次导回，导入过的不会重复导入；导入会创建静止的新会话，不会自动执行历史任务，也不会携带 API Key、工作目录和环境绑定。
- 输入框可以直接粘贴截图或拖入图片（一条消息最多8张），发给能看图的模型；图片在本机缩到长边2000px以内再发，存在本地profile里，导出会话时一起导出。
- 模型设置支持命名配置，同一渠道可以保存多组账号、端点、模型与思考等级，后续直接从历史配置切换；每个配置可以设置模型能不能看图。
- 侧栏设置支持编辑全局附加 system 提示词，保存在本机浏览器 prefs，同一 profile 的所有模型配置与会话共享；点击“保存并使用”后从下一轮对话生效，留空使用内置提示词。
- 手动停止会留下明确的取消边界，下一条消息默认按新任务处理；只有明确要求继续时才恢复上一项任务。
- 长任务压缩上下文时保留用户说过的话和已确认的结论；模型反复做已经做过、结果相同的查询时先提醒，提醒后还在重复就停下这一轮，并在侧栏里说明原因。
- 支持从用户目录和工作区发现通用 `SKILL.md`，用户说“使用某个 Skill”后，Agent 会按需读取方法与附加资源。
- 支持搜索 AMO 扩展、查看已安装状态，并经 Firefox 原生 AddonManager 安装、启停、卸载和打开配置页；配置页可继续用现有页面工具自动填写。

### 指纹环境管理

<img src="docs/environment-manager-guide-20260715.png" width="100%" alt="Firefox-Reverse 指纹浏览器环境新建、运行状态和指纹导入操作指引">

- 一个环境对应一个**独立 Firefox profile + 独立浏览器进程 + 独立 Marionette 端口**，Cookie、历史记录、LocalStorage、缓存和配置互不混用。
- 在侧边栏中可新建、重命名、打开、关闭、删除和导入环境，并查看运行状态、端口、profile 与当前主进程指纹。
- 新建环境只生成与当前 Gecko 内核一致的 Firefox 指纹，浏览器版本和系统跟随实际构建；默认中国大陆简体中文，也可编辑语言、地区与时区。
- 支持粘贴导入 `fingerprint.json`，非 Firefox 采集结果会规范化为 Firefox 身份；也可修改当前主进程指纹并一键还原默认，配置在进程启动时由 C++ 层读取。
- 当前 C++ 配置覆盖面包括 Navigator、Screen、DPR、语言/时区、UA 与 Accept-Language，以及 WebGL unmasked vendor/renderer 等字段。
- 环境能力同时暴露为内置 `env_*` 工具；`frx-director-mcp` 通过对应的 `frx_env_*` MCP 工具查询、创建、导入和启动指定环境。

> 当前采用**环境级隔离**，不是标签页级切换。新建和重新生成不再产出 Chrome-like 指纹，避免浏览器声明与 Gecko 内核能力不一致；历史环境不会被自动迁移或重写。指纹配置按进程启动读取，修改运行中环境后需关闭并重新打开才会完整生效。

---

## 🚀 快速开始（5 步）

**① 构建或安装**
本 Fork **不提供现成安装包**：按下方「[从源码构建](#-从源码构建)」一节自行编译；只想直接使用的，可到 [原作者仓库 Releases](https://github.com/WhiteNightShadow/firefox-reverse/releases) 下载原版安装包（**不含本 Fork 的优化**）。

**② 打开 AI 侧边栏**
启动浏览器 → 点击浏览器**右上角的 Firefox‑Reverse 星光图标**，打开 Agent 面板。若图标暂时不可见，先点地址栏左侧的侧栏按钮展开侧栏。

**③ 配置模型账号**（配置一次，后续直接切换）
点面板右上角 ⚙️ 设置 → 新建或选择一个命名配置，再填写供应商、API Key 和模型：
- 内置支持 **DeepSeek**、**智谱 GLM**、**Kimi（Moonshot）**、**MiniMax**、**通义千问（Qwen）**；自定义端点可选择 **OpenAI Chat Completions / OpenAI Responses / Anthropic Messages / Gemini GenerateContent**，接入 OpenAI、Claude、Gemini 或兼容服务。
- 同一个渠道可以保存多个账号，例如“GPT 工作账号”“GPT 个人账号”，选择后从下一轮对话开始生效。

> 💡 **模型选型建议**：简单 / 小站点用便宜模型（如 DeepSeek）即可上手；遇到复杂 / 大站点，弱模型在长链路里容易走弯路——这类目标建议用「自定义模型」端点接入 **Opus 4.8 或最新旗舰模型**，逆向推进更稳、少绕路。

**④ 新建会话 → 选模式**
点「新对话」，会弹出选择卡：
- **⚡ 全自动** —— 给它目标接口/参数，它一条龙自己搞定（适合放着跑）；
- **🧭 AI辅助** —— 它先出方案、每做完一个阶段就停下、给你方向选项，你来拍板、逐步推进（适合边看边学、复杂目标）。

**⑤ 把目标告诉它**
按下面这个格式把任务说清楚（信息越具体，AI 越少走弯路）：

```
【站点URL】https://example.com/list          # 能看到目标请求的页面
【接口URL】GET https://example.com/api/v1/list?page=1   # 你最终想复现的请求
【目标参数】请求头里的 X-Sign（签名）。若还有其他动态参数（时间戳 / 设备指纹 / token 等）一并列出
【输出目标】① 黑盒可用版：用 Node.js 还原参数生成算法，脱离浏览器独立把接口请求成功
　　　　　　② 白盒纯算版：进一步把它还原成不依赖原始混淆代码的纯 JS 实现（可选）
```

然后看它自己抓包、定位、补环境、实打验证。产物（脚本、还原代码、笔记）都会落到你为这个会话指定的**工作目录**里。

<details>
<summary><b>新手名词速查（点开看）</b></summary>

- **签名 / 加密参数**：请求里一段算出来的字符串（如 `sign` `token` `X-Bogus`），服务端用它校验请求是否合法。
- **补环境**：签名算法常依赖浏览器特有的东西（`navigator`、DOM、`crypto` 等）。在 Node 里把这些「假装」提供出来，让算法能跑，就叫补环境。
- **JSVMP**：把 JS 编译成自定义「字节码 + 解释器」，看不到原始逻辑、极难读，是常见的强保护。
- **WASM**：把算法编译成二进制模块，浏览器直接执行，源码不可见。
- **白盒纯算**：彻底搞懂算法、用普通代码重写，最终**不再需要原始的 JSVMP/WASM 二进制**。
- **工作目录**：你为一个会话指定的本地文件夹，Agent 的抓取脚本 / trace / 还原代码 / 进度笔记都存这里。

</details>

### 🪪 使用指纹环境（可选）

1. 打开 Agent 侧边栏，点击醒目的**环境管理**入口。
2. 点击**一键新建环境**，或把外部浏览器采集到的 JSON 粘贴导入；已建环境可继续重命名和编辑指纹配置。
3. 选择环境后打开。Firefox-Reverse 会为它分配独立 profile、独立进程和可用的 Marionette 端口；再次打开同一环境会继续使用原 profile 中的 Cookie、历史记录、收藏与站点存储。
4. 修改已运行环境的指纹后，先关闭该环境再重新打开。修改**当前主进程**指纹后，完整退出并重新启动 Firefox-Reverse。

环境数据默认保存在 `~/.firefox-reverse/environments`，其中 `manifest.json` 记录环境索引，每个环境目录保存 `env.json`、`fingerprint.json`、`proxy.json`、`profile/`、`traces/`、`control/`、`captures/` 和 `logs/`。删除环境会同时删除其独立 profile，请先确认不再需要其中的登录态和站点数据。

---

## ✨ 核心亮点

- **🧠 内置自主 Agent** —— 不是聊天框，是能连续调用 76 个工具、自己跑完「抓包→定位→验证→补环境→实打」全流程的逆向智能体。
- **🪪 指纹环境隔离** —— 一个环境一个 profile + 独立进程，支持环境 CRUD、指纹生成/导入、主进程指纹与 MCP 指定环境启动。
- **🔬 引擎层观测工具** —— 签名器入参、JSVMP 逐指令、WASM import 边界、浏览器真值 vs Node 复刻的分支差分深入 C++ 引擎，减少页面内 hook 和反调试对分析过程的干扰。
- **🎛 两种工作模式** —— 全自动一条龙 / AI辅助逐阶段（你领航），按会话持久化、随时切换。
- **🌐 站点无关** —— 面向**通用** JS / JSVMP / WASM / 签名逆向，不为任何特定网站定制；案例只是测试样例。
- **🔌 任意大模型** —— DeepSeek / 智谱GLM / Kimi / MiniMax / 通义千问，以及自定义 OpenAI Chat Completions、OpenAI Responses、Anthropic Messages 和 Gemini GenerateContent 端点；Key 保存在本地并直连所选服务。
- **🗂 会话与配置迁移** —— 单会话 JSON 导入/导出，模型账号按命名配置保存和切换；导出的会话文件不包含模型 API Key。
- **🧰 通用 Skills** —— 从 `~/.firefox-reverse/skills`、工作区 `.agents/skills` 和 `.firefox-reverse/skills` 发现 `SKILL.md`，按任务需要加载正文和 references。
- **🧩 Firefox 扩展管理** —— Agent 可搜索 AMO、查看安装状态、管理用户扩展生命周期并打开配置页；安装只接受 AMO 记录且继续经过 Firefox 哈希、兼容性、阻止列表与签名校验。
- **💾 跨会话记忆** —— 确认过的事实 / 踩过的坑沉淀进内置 SQLite，下次不再兜圈。
- **🧩 常驻引擎** —— 对话引擎跑在父进程系统模块，切换标签页或收起侧边栏不会中断，多窗口工作目录互相隔离。

---

## 🤖 两种工作模式

首次新建会话时选择，整条会话沿用（顶部模式标可随时切换）：

| | ⚡ 全自动 | 🧭 AI辅助 |
|---|---|---|
| **节奏** | 给目标 → 一条龙跑到底 | 先出方案 → 逐阶段停下 → 你选方向 |
| **打扰** | 中途不打扰，只在真需要你（登录态/验证码/纯业务决策）或完成时停 | 每做完一个阶段（入口定位 / 字节trace / DOM-API分析 / 构造实现）就停下汇报、给 2–3 个方向选项 |
| **适合** | 放着跑、目标清晰、信任模型 | 复杂目标、想边看边学、想自己把控方向 |
| **价值** | 省心 | 弱模型 + 人类领航 = 少走死路，复杂案例更稳 |

> **🧭 AI辅助模式的「领航」可以是人，也可以是另一个强模型 —— 两种玩法：**
>
> - **① 人工领航** —— 你读它每个阶段的结论、给方向修正，手把手把它从弯路里带出来。
> - **② MCP 自动领航（成本拆分）** —— 让一个**强模型 director**（Claude / GPT 等最新旗舰）通过 **MCP** 自动「**指挥**」浏览器里这个内置逆向 Agent：浏览器 Agent 由一个**便宜的 worker 模型**（如 DeepSeek / 通义千问 / GLM）在 **AI辅助模式**下实操、**磨所有工具活**；**director 只读阶段结论、做方向修正**，不亲自跑工具。贵模型的判断力 + 便宜模型不知疲倦地磨工具，按 token 成本拆分（贵模型每轮只花一点点，便宜模型付掉所有 grinding）。
>   配套 MCP 仓库 → **[frx-director-mcp](https://github.com/WhiteNightShadow/frx-director-mcp)**（**开箱即用**：接好 MCP 后，把它 README 里的「🟢 一键贴给你的 AI」那**一整段复制给你的 director**，它会自己自检环境、缺啥用一句话引导你补齐、然后自动建目录 / 选 AI辅助 / 新建会话 / 下任务 / 读结论 / 回怼方向、循环到出结果——你只需在它问的时候给**目标站**）。
>
>   💡 **worker 模型选型（重要）**：MCP 这种长工具循环里，worker 务必用**标准 / 快速档**，推荐 **`deepseek-v4-flash`** —— 实测零漂移、约 2–3 分钟/阶段、配合最顺。**切勿用推理档**（如 `deepseek-v4-pro`）：推理档在长循环里易退化成「只吐纯文本计划、不再调用工具」而中断，是 worker 的首要失败模式。可在浏览器 Agent ⚙️ 设置里把 worker 设为该档，或让 director 在 `agent_start({ model: "deepseek-v4-flash" })` 里临时指定（同一个 Key、无需改配置）。
>
>   **Windows 工具接入自检**：若外部 AI 的函数列表里只有 `open_url`，这是宿主自己的工具，表示 `frx-director-mcp` 没有完成初始化；升级到 MCP `v0.3.6+`。正常顶层工具应包含 `frx_status`、`agent_tools`、`agent_call_tool`；`notes_add`、`net_get`、`page_click`、`run_node`、`fs_*` 等浏览器内核工具通过 `agent_tools` 查询并由 `agent_call_tool` 直调。

---

## 🎯 二阶段：黑盒可用 → 白盒纯算

Agent 的推进遵循一条务实路线——**先拿到能用的，再追求吃透的**：

1. **黑盒可用版**：Node 补环境**跑原始 WASM/JSVMP**，以「**本地生成的签名实打目标接口、服务端返回有效数据**」为准。✅ JSVMP / WASM 两种载体都成熟。
2. **白盒纯算**：把内部算法**抠出来、纯代码重写**，彻底不依赖原始二进制。✅ JSVMP 工具链齐全且实战验证；WASM 提供反汇编（WAT）+ 引擎级分支诊断，可深入分析。

---

## 🧰 工具大全（76）

当前版本由 `Tools.sys.mjs` 精确注册 **76 个工具**，下表与代码声明一一对应：

| 类别 | 工具 | 说明 |
|---|---|---|
| **页面自动化（14）** | `page_navigate` `page_click` `page_scroll` `page_type` `page_eval` `page_screenshot` `page_elements` `page_info` `page_automation_scan` `page_frames` `page_snapshot` `page_find` `page_determinism` `page_console` | 导航、交互、执行 JS、截图、元素与自动化特征自检；语义定位、短引用、跨域嵌套 iframe；固定页面随机数，node复刻能拿到同一串值（[说明](docs/replay-and-determinism.md)）；读页面控制台消息和脚本错误 |
| **网络 / 入口定位（6）** | `net_capture` `net_list` `net_get` `net_replay` `hook_inject` `find_param_entry` | 抓包、读取请求详情与发起者调用栈、用录好的响应离线回放（可存取har）、document-start 注入 hook、定位动态参数入口 |
| **代码 / 脚本（4）** | `code_search` `scripts_list` `scripts_save` `scripts_capture_all` | 搜索页面语料和工作目录、枚举与落盘脚本 |
| **签名器 / 闭包追踪（3）** | `signer_trace` `closure_read` `debug_breakpoint` | 从引擎调试通道读取签名函数真实入参与闭包变量真值；按源码片段、行号或请求下快照断点，命中不暂停，抓实参、作用域变量和调用栈（[说明](docs/debug-tools.md)） |
| **WebAPI trace（2）** | `webapi_trace` `webapi_query` | 记录并查询页面读取过的 Navigator、DOM、Canvas 等 WebAPI |
| **JSVMP 白盒（5）** | `jsvmp_trace` `jsvmp_query` `jsvmp_status` `jsvmp_split_dispatcher` `jsvmp_disassemble` | 逐指令 trace、查询状态、拆分派发器、解码字节并反汇编 |
| **密码学识别（1）** | `crypto_scan` | 识别 RC4、XXTEA、MD5/SHA、AES、SM4 与自定义 Base64 等常量特征 |
| **WASM（2）** | `wasm_probe` `wasm_disasm` | 观测 WASM import 边界并把二进制反汇编为 WAT |
| **白盒诊断（1）** | `whitebox_diff` | 对比浏览器真值与 Node 复刻的覆盖率、分支路径差异 |
| **通用 JS trace（1）** | `js_trace` | AST 插桩配合 Node 执行，逐函数追踪普通 JavaScript |
| **执行 / 文件（8）** | `run_node` `run_python` `npm_install` `fs_read` `fs_write` `fs_list` `fs_copy` `fs_mkdir` | 在工作目录执行脚本、安装依赖与管理文件 |
| **Cookie / 站点数据（2）** | `cookies` `clear_site_data` | 通过引擎 Cookie 管理器列出、设置和删除 Cookie，包括 httpOnly Cookie，以及容器标签页、分区和隐私窗口里的 Cookie；按站点清 cookie、本地存储、缓存、权限和认证状态 |
| **Firefox 扩展（2）** | `addons_query` `addons_manage` | 搜索 AMO、列出已安装扩展，并安全执行安装、启停、卸载和打开配置页 |
| **Skills / 记忆（7）** | `skill_list` `skill_get` `skill_read_resource` `notes_add` `notes_get` `remember` `recall` | 发现并读取本机/工作区 Skill，兼容内置逆向方法论，记录会话笔记并维护跨会话记忆 |
| **指纹环境（18）** | `env_current` `env_current_process` `env_read_current_process_config` `env_write_current_process_config` `env_reset_current_process_default` `env_list` `env_status` `env_create` `env_update` `env_open` `env_close` `env_read_config` `env_write_config` `env_generate_fingerprint` `env_capture_fingerprint` `env_import_fingerprint` `env_import` `env_delete` | 查询当前环境和主进程，管理环境生命周期，读写/生成/采集/导入指纹配置 |

---

---

## 🏗 从源码构建

> 只想用的话可到 [原作者仓库 Releases](https://github.com/WhiteNightShadow/firefox-reverse/releases) 下载原版（不含本 Fork 的优化），无需自己编译。

本仓库是 **Firefox 的「补丁集」**（`additions/`），不含 Firefox 源码本身。构建流程：

```bash
# 1. 取得锁定的 Firefox 153.0a1 源码到 upstream/（首次）
bash scripts/bootstrap.sh

# 2. 应用补丁集：git 补丁、侧栏 bundle、additions 同步、指纹与 phase-b 源码补丁（可重复执行）
bash scripts/apply-patches.sh

# 3. 编译 + 打包
cd upstream && ./mach build && ./mach package
```

- 侧边栏与父进程后端：`additions/browser/components/agent-sidebar/`；React UI、Agent 引擎、76 个工具声明、`AddonBackend.sys.mjs` 和 `EnvironmentBackend.sys.mjs` 均在此维护，前端通过 `npm run build` 生成 bundle。
- 指纹配置层：`additions/dom/base/FrxFingerprintConfig.*`、`NavigatorUAData.*` 及 `scripts/apply-fingerprint-config.py` 写入的 Gecko / Necko 接入点。
- 引擎观测层：`additions/js/...` 的 SpiderMonkey trace 与 `additions/dom/bindings/...` 的 WebAPI trace。
- 环境数据不写进仓库或构建目录，运行时默认落在 `~/.firefox-reverse/environments`。
- 正式包由编译机上的 `scripts/release-build.sh` 出，编译机准备见 [docs/build-host.md](docs/build-host.md)，发布流程见 [docs/release-process.md](docs/release-process.md)；五个目标的编译选项在 `configs/mozconfig.*`。push / PR 时 `.github/workflows/ci.yml` 跑自测，并在锁定基线上把补丁流程跑两遍。

---

## 🏛 架构

```
┌─────────────────────────── Firefox‑Reverse ───────────────────────────┐
│                                                                          │
│  侧边栏 React UI (omni.ja)                                               │
│  ├ Agent 对话 / 模式选择 / 工作目录                                      │
│  ├ 指纹环境列表 / 配置编辑 / 主进程指纹                                  │
│  └ 订阅父进程快照，面板重载不丢 Agent 会话                               │
│                                                                          │
│  常驻引擎（父进程系统模块, .sys.mjs）                                     │
│  ├ AgentSession / AgentLoop   会话、工具循环、上下文压缩                  │
│  ├ ToolRouter / Tools         76 个工具的声明与路由                       │
│  ├ AddonBackend               AMO 搜索、扩展生命周期与配置页              │
│  ├ EnvironmentBackend         环境 CRUD、配置、进程与端口状态             │
│  └ ConfigStore / Memory       本地配置与 SQLite 跨会话记忆                │
│                                                                          │
│  环境运行时 (~/.firefox-reverse/environments)                            │
│  ├ manifest.json + 每环境 env/fingerprint/proxy/control/traces/logs      │
│  └ 每环境独立 profile + Firefox 进程 + Marionette 端口                    │
│                                                                          │
│  Gecko / SpiderMonkey C++                                                │
│  ├ FrxFingerprintConfig       启动读取，覆盖 Navigator/Screen/Intl/HTTP   │
│  │                            UA-CH/WebGL 等已接入字段                     │
│  ├ JSVMP 逐指令 trace         SpiderMonkey 解释器观测                     │
│  ├ WebAPI trace               DOM binding 边界观测                        │
│  └ whitebox_diff              覆盖率与分支差分                            │
└────────────────────────────────────────────────────────────────────────┘

输出一：隔离、可复用、可由 UI / Agent / MCP 管理的指纹浏览器环境
输出二：经过实打验证、可脱离浏览器运行的 Node.js / Python 算法
```

---

## ❓ FAQ

- **要不要懂编译 / 配环境？** 不用。用原作者仓库的安装包、或按「从源码构建」编译本 Fork，再配个大模型 Key 就能用。
- **支持哪些大模型？** 内置 DeepSeek / 智谱GLM / Kimi（Moonshot）/ MiniMax / 通义千问（Qwen）；自定义端点支持 OpenAI Chat Completions、OpenAI Responses、Anthropic Messages 和 Gemini GenerateContent。Key 只存本地。
- **我的 Key / 数据会上传吗？** Key 保存在本地并由 Firefox-Reverse 直连你选择的模型服务，不经过项目作者的中转服务器。Agent 工作时会按任务需要把提示词、页面片段、工具结果和你粘贴的图片发送给该模型服务；敏感任务请使用你信任或自托管的兼容端点。
- **环境之间真的隔离吗？** 每个环境拥有独立 profile、进程和 Marionette 端口，Cookie、历史记录、收藏、LocalStorage 与缓存分别持久化。它们仍运行在同一台操作系统上，不等同于虚拟机级隔离。
- **为什么保存指纹后页面没有立刻变化？** C++ 配置按进程启动读取。普通环境需要关闭后重新打开；当前主进程需要完整退出并重新启动 Firefox-Reverse。
- **还能新建 Chrome-like 环境吗？** 不再支持。新建、重新生成和采集导入都会收敛为与当前内核一致的 Firefox 身份；已经存在的历史环境文件保持原样，不会被自动改写。
- **可以由外部 AI 管理环境吗？** 可以。内置 Agent 具备 18 个 `env_*` 工具；配套 `frx-director-mcp` 提供 `frx_env_*` 工具用于列表、新建、打开、关闭、删除与导入，并可用 `FRX_ENV_ID` 绑定指定环境启动。
- **全自动和 AI辅助选哪个？** 目标清晰、信任模型 → 全自动；复杂 / 想把控方向 / 想学 → AI辅助。
- **能保证破解任何站点吗？** 不能。强保护（深度 JSVMP / 自带密钥的 WASM）依然很难；本工具是把分析效率拉满，不是银弹。

---

## ⚖️ 法律与授权声明

本项目是面向**安全研究、接口对接、授权测试**的逆向分析工具。使用者须对自己的行为负责：

- **仅在你拥有合法授权的目标上使用**（你自己的平台、获得授权的测试对象、CTF / 教学等）。
- **不得**用于未授权访问、绕过他人系统的安全机制、大规模抓取或任何违反目标方服务条款 / 当地法律的行为。
- 作者与贡献者不对任何滥用行为负责。下载即表示你已理解并同意上述条款。

---

<a id="fork-opts"></a>

# 本 Fork 的优化（TLcmmmm/firefox-reverse）

> 以上为原作者 README 正文（仅按本分支需要删除了「版本更新记录」「平台与下载」两节及 Releases 导航——本 Fork 不出安装包；其余内容未动）。本节记录本分支在原版基础上的增强，全部集中在 `additions/browser/components/agent-sidebar/`（Agent 侧边栏），不影响其他模块。

## 🧰 Skills 系统升级

- **多源发现**：除原版的 `~/.firefox-reverse/skills` 和工作区目录外，新增扫描本机 `~/.agents/skills`、`~/.claude/skills`、`~/.codex/skills`，以及工作区的 `.claude/.codex/.devin` skills 目录；同名时工作区覆盖本机、`.agents` 优先于单宿主镜像、`firefox-reverse` 专用目录最高，被覆盖来源记入 `overridden` 供排错。
- **支持 symlink 技能目录**（agents/claude/codex 生态的标准分发方式）；`SKILL.md` 自身逃逸的不信任，资源读取仍以技能真实目录为锚做 containment，`../` 与目录内逃逸 symlink 照常拒绝。
- **上下文友好的注入**：全量名称索引 + 按当前任务相关性排序的摘要（中文 n-gram 加权），上百个技能不再挤爆上下文；元数据按 size+mtime 缓存，编辑自动失效。
- **可见的技能面板**：侧边栏工作目录条新增「技能」按钮（或输入 `/skills`），展示名称/描述/来源徽标，支持搜索、刷新，点「使用」把技能调用意图写入草稿。
- `skill_list` 支持 `query`/`limit`/`offset`/`refresh` 检索分页。
- **输入框 `/` 斜杠补全**：输入 `/` 即弹出 Skill 自动补全（前缀/包含/描述三级匹配，↑↓ 选择、Enter/Tab 补全、Esc 关闭），选中后直接展开为明确的 Skill 调用草稿，不用再点开技能面板逐个找。

## 🌊 流式 LLM 健壮性

- **流内错误帧检测**：中转网关/上游在 SSE 流中段发 `{"error":...}` 时不再静默吞帧，抛出带服务端原文的明确错误（典型如裸 `Error in input stream`）。
- **流失败自动重试**：第一个内容/思考 delta 到达之前断流或流内报错，退避后整轮安全重发（工具调用在流末才执行，无副作用）；已产出半截内容时不重试避免重复，报清楚的错误。

## 💬 会话 UX 修复

- **编辑重试**：用户消息旁 ✎ 按钮，原内容（含原图引用）装回草稿，发送时原地截断重发。
- **失败「继续执行」**：错误横幅一键续跑——**不截断、不删任何已有记录**，追加继续指令让模型看着完整历史接着干，切换模型后也能接手（修掉了"重试=删掉几小时工作重来"的语义陷阱）。
- **取消边界修复**：手动取消后发「继续」「接着干」即可续跑原任务，不再被当成新任务。
- **草稿按会话隔离**：切换会话自动存/取各自草稿（含待发送图片），不再串味误发；新建首条会话的竞态做了防丢字保护。
- **右键菜单**：输入框剪切/复制/粘贴/全选（`navigator.clipboard` + XPCOM `nsIClipboard` 双通道）；消息区右键复制选中内容/复制整条消息。
- **思考过程对比度**修复（不再淡得看不清）；模型选择器显示**推理强度**；**工具确认默认开启**（设置里可关）。
- **ygcodex 政策层栈注入（opt-in）**：设置 → 全局提示词里开启后，按 PROMPT-LAYERS 语义把栈的 STOCK/L0/L1/PERSONA 组装进每轮 system——STOCK 仅 gpt 家族注入、L1 按当前模型精确匹配、`_generic` 模板与 `policy/v2` 对外载荷不注入；栈的 skills 目录同步并入技能扫描（最低优先级）。设置页实时显示当前模型的分层探测结果。栈内容内置于包内（`content/policy-stack/`），勾选即用、无外部路径依赖；运行时解压到 profile 供技能扫描。

## 📦 构建约定

与原版一致：`content/agent-sidebar.bundle.js` 与 `modules/PageAccessibility.sys.mjs` 为构建产物不入库，`scripts/apply-patches.sh` 会先 `npm run build` 现生成。本分支所有 JSX/模块改动均可通过 `npm --prefix additions/browser/components/agent-sidebar run build` 与 `dev/selftest-skills.mjs`（27 项）、`dev/selftest-panel-live.mjs`（9 项）验证。
