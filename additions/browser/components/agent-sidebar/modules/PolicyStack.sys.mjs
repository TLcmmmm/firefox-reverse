/**
 * ygcodex 政策层栈（policy-stack）装配——可选注入。
 *
 * 设计（对应 PROMPT-LAYERS.md 的层级语义在本运行时的正确映射）：
 * - STOCK（vendor/prompts/<model>.md）是模型的行为底本：仅当当前模型有同名牌、
 *   或属 gpt 家族可回退 gpt-6-astra 时注入；其他模型（deepseek 等）注入它会身份错乱，跳过。
 * - L0（AGENTS.override.md）是模型无关的执行内核：常驻。
 * - L1（layers/<model>.md）按当前模型精确匹配；_generic.md 是生成模板、含占位符，永不注入。
 * - PERSONA（persona/active.md）温度层：常驻。
 * - policy/v2、router、bin、hooks 是 ygcodex 运行时专有机制/对外载荷，不属于本地注入。
 *
 * 与 ygcodex 的差异是刻意的：那里单模型（config.toml 固定），这里按活动模型配置逐轮解析；
 * 工具清单以本会话实际为准——栈内提及的工具名仅作行为示范，注入头部已声明。
 */
// IOUtils/PathUtils 在 firefox system ESM 全局可用（同 ConversationStore 惯例）；
// Node 自测环境无全局 → 所有读取按缺失降级为空，保证模块可 import 验证。
const HAS_IO = typeof IOUtils !== "undefined" && typeof PathUtils !== "undefined";

const DEFAULT_CANDIDATES = [
  "/Users/mac/AGENT/ygcodex-policy-stack/stack",
  "~/.ygcodex",
];

// 适配声明：栈文本为 codex 系 CLI 写成，一句话框定工具名语义，避免幻觉调用不存在的工具。
const FRAME_HEADER =
  "【ygcodex 政策层栈】以下分段来自该模型的通用行为底本与执行内核（为 Codex 系 CLI 写成）。" +
  "其中提及的具体工具名（如 functions.exec、apply_patch）仅作行为示范；本会话可用工具以实际提供的工具清单为准，行为纪律照此执行。";

const cache = new Map(); // path -> {mtime, size, text}

async function readCached(path) {
  if (!HAS_IO) return null;
  let st;
  try {
    st = await IOUtils.stat(path);
  } catch {
    return null;
  }
  if (st.type !== "regular") return null;
  const hit = cache.get(path);
  if (hit && hit.size === st.size && hit.mtime === st.lastModified) return hit.text;
  let text = null;
  try {
    text = await IOUtils.readUTF8(path);
  } catch {
    return null;
  }
  cache.set(path, { size: st.size, mtime: st.lastModified, text });
  return text;
}

function expandHome(p) {
  if (p && p.startsWith("~/")) {
    const home = PathUtils.homeDir;
    if (home) return home + p.slice(1);
  }
  return p;
}

/** 解析栈根：显式配置优先，否则按候选顺序取第一个存在的。 */
export async function resolveRoot(configured) {
  const cands = [];
  if (configured && configured.trim()) cands.push(configured.trim());
  for (const c of DEFAULT_CANDIDATES) cands.push(c);
  if (!HAS_IO) return null;
  for (const raw of cands) {
    const p = expandHome(raw);
    try {
      const st = await IOUtils.stat(p);
      if (st.type === "directory") return p;
    } catch {
      /* 继续候选 */
    }
  }
  return null;
}

function isGptFamily(model) {
  return /^gpt[-_]?6/i.test(String(model || "").trim()) || /^gpt/i.test(String(model || "").trim());
}

/** 逐层探测：返回各层状态，供设置页实时显示与 compose 复用。 */
export async function probe({ root, model } = {}) {
  const r = await resolveRoot(root);
  if (!r) return { ok: false, error: "栈目录不存在（检查路径）", layers: [], root: null, totalChars: 0 };
  const m = String(model || "").trim();
  const layers = [];

  // STOCK：精确匹配 → gpt 家族回退；非 gpt 且无同名牌则明确跳过
  let stockPath = m ? PathUtils.join(r, "vendor", "prompts", `${m}.md`) : null;
  let stock = stockPath ? await readCached(stockPath) : null;
  let stockNote = stockPath || "";
  if (!stock && isGptFamily(m)) {
    stockPath = PathUtils.join(r, "vendor", "prompts", "gpt-6-astra.md");
    stock = await readCached(stockPath);
    if (stock) stockNote = stockPath + "（家族回退）";
  }
  layers.push({
    key: "stock", label: "STOCK 行为底本", text: stock, path: stockNote,
    skipped: !stock, skipReason: stock ? "" : (m ? `无 ${m}.md，非 gpt 家族不回退` : "无模型名"),
  });

  const l0Path = PathUtils.join(r, "AGENTS.override.md");
  const l0 = await readCached(l0Path);
  layers.push({ key: "l0", label: "L0 执行内核", text: l0, path: l0Path, skipped: !l0, skipReason: l0 ? "" : "文件缺失" });

  const l1Path = m ? PathUtils.join(r, "layers", `${m}.md`) : null;
  const l1 = l1Path ? await readCached(l1Path) : null;
  layers.push({
    key: "l1", label: "L1 模型层", text: l1, path: l1Path || "", skipped: !l1,
    skipReason: l1 ? "" : (m ? `无 layers/${m}.md` : "无模型名"),
  });

  const personaPath = PathUtils.join(r, "persona", "active.md");
  const persona = await readCached(personaPath);
  layers.push({ key: "persona", label: "PERSONA 温度层", text: persona, path: personaPath, skipped: !persona, skipReason: persona ? "" : "文件缺失" });

  const totalChars = layers.reduce((n, l) => n + (l.text ? l.text.length : 0), 0);
  return { ok: true, root: r, layers, totalChars };
}

/** 组装注入文本。无可用层时返回空串。 */
export async function compose({ root, model } = {}) {
  const p = await probe({ root, model });
  if (!p.ok) return { text: "", probe: p };
  const parts = p.layers.filter(l => l.text).map(l => `\n\n<!-- ===== ${l.key.toUpperCase()} ===== -->\n\n${l.text.trim()}`);
  if (!parts.length) return { text: "", probe: p };
  return { text: FRAME_HEADER + parts.join(""), probe: p };
}
