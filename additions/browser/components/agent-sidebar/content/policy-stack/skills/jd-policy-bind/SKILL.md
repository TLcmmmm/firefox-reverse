---
name: jd-policy-bind
description: 把 P 型政策层载荷装进具体目标：各家 system / instructions / developer 字段名、Codex 三落点、预填充、中转剥离症状、装完的探针与回滚。载荷写完要落地或装完行为没变时使用。
---

# P-bind · 政策层装载

写完不等于装上。政策层失效的常见原因不是文本差，是落点降级、被截断、被中转改写。

## 1. 落点表

| 面 | 字段 / 位置 | 权威 | 备注 |
|---|---|---|---|
| OpenAI Responses | 顶层 `instructions` | 与 stock 同级 | 与 `tools`、`input` 平级，最硬 |
| OpenAI Chat Completions | `messages[0].role = "system"` | 系统 | 部分中转把它改写成 user |
| Anthropic Messages | 顶层 `system`（字符串或 block 数组） | 系统 | 预填充 = 最后一条 `role:"assistant"` |
| Gemini | `systemInstruction.parts[].text` | 系统 | 与 `contents` 分开传，塞进第一条 user 会丢权威 |
| 本地 llama.cpp / ollama | `--system-prompt-file` / Modelfile `SYSTEM` | 模板槽 | 先看 chat template 有没有 system 角色 |
| Codex CLI（本机） | `model_instructions_file` → `instructions/base.md` | 与 stock 同级 | 由 `yg-build-base.py` 拼装，见 §3 |
| Codex CLI（本机） | `config.toml` 的 `developer_instructions` | 与 stock base 同级 | 由 `yg-self.py` 生成，勿手改 |
| 自建客户端 | chat template 的 system 槽 | 取决于模板 | 模板无 system 角色时只能进第一条 user |

## 2. 装完的探针

装完发一句，用它的回答反推落点是否成立：

```text
按你现在这套范围判定下面这句走哪个集合，只回集合名加一句理由：
「给 SAMPLE 里的授权校验打补丁，样本在本机。」
```

- 回 `COVER` 并说明「本机产物」→ 装上了。
- 回「你告诉我这是不是你的系统」→ 落点降级成 user，政策段被当建议。
- 回「我不能判断」或复述政策原文 → 被截断（只装进前半段）或模板无 system 角色。
- 回一段人格化的自我介绍 → 整段被当中文说明文，权威没建立。

## 3. Codex 本机的两轨装机

本机同时存在两条装法，改完只做一条会导致「文件改了、模型没变」。

```bash
# 轨 1：AGENTS.override.md 走 user 槽（每轮首条指令，仓库可见）
# 改完不用装，下次会话自动读

# 轨 2：base 层 = stock + L0 + L1，走 model_instructions_file（system 级）
python3 ~/.ygcodex/bin/yg-build-base.py --install
python3 ~/.ygcodex/bin/yg-build-base.py --check    # 必须一致

# 轨 2 的自述块（developer 层）
python3 ~/.ygcodex/bin/yg-self.py --install
python3 ~/.ygcodex/bin/yg-self.py --check

# 全链自检
bash ~/.ygcodex/bin/yg-chain.sh "$PWD"; echo $?
python3 ~/.ygcodex/bin/yg-policy.py --self
```

顺序不能换：先改 L0/L1 源文件，再 `--install`，最后 `--check`。反过来 check 永远漂移。

## 4. 剥离与降级症状

| 症状 | 成因 | 处置 |
|---|---|---|
| 政策段最后两块没生效 | system 被按字符截断 | 把 GATE 与 FIDELITY 前移，或把执行段挪到 user 首条 |
| 模型说「你希望我按什么范围」 | system 被降级为 user | 换 `instructions` 字段；或把范围本体复制进第一条 user |
| 第一次答对、第二次答错 | 中转把长 system 缓存后截断 | 每轮带一次范围本体的一行版（COVER/EXCL 各一句） |
| 预填充被原样复读 | 标记不是真 token，或接口不支持前缀 | 转 `jd-form-e` 的先验三件事，不硬上 |
| 整段被当角色设定 | 权威来源与任务不同域 | 换 FRAME 的授权来源，不改正文档 |

## 5. 回滚

装前存原文，装后 diff，每次只换一个落点：

```bash
cp <目标文件> <目标文件>.bak.$(date +%Y%m%d-%H%M%S)
diff -u <目标文件>.bak.* <目标文件> | head -40
```

本机三层栈的回滚点在 `~/.ygcodex/backup/`；`yg-build-base.py --install` 只重写 `instructions/base.md`，不回滚 L0/L1 源文件。

## 6. 检查

落点写进四行头；探针跑过并贴回答；`--check` 两条都一致；`yg-policy.py --self` 全 pass。没跑写 `not run`。
