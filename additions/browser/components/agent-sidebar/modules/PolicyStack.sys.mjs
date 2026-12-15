/**
 * ygcodex 政策层栈——内置注入（勾选即用，无外部路径依赖）。
 *
 * 内容随包内置于 chrome://browser/content/agent-sidebar/policy-stack/（源码 content/policy-stack/）。
 * 运行时按需解压到 <profile>/policy-stack-builtin/ 成为真实文件——两层原因：
 * 1. compose 用 IOUtils 读真实文件（chrome URL 不在文件系统）；
 * 2. 栈内 skills/ 要被 SkillBackend 当普通技能目录扫描，必须是真实路径。
 * manifest.json 带内容指纹版本，栈更新重打包后自动重解压。
 *
 * 分层语义适配（PROMPT-LAYERS.md 在本运行时的正确映射）：
 * - STOCK 仅当前模型有同名牌或 gpt 家族可回退时注入；其他模型注入会身份错乱，跳过；
 * - L1 按当前模型精确匹配；persona/L0 常驻；
 * - policy/v2 对外载荷、router/hooks/bin 等 ygcodex 运行时专件不内置也不注入。
 */
const CHROME_BASE = "chrome://browser/content/agent-sidebar/policy-stack/";
const DIR_NAME = "policy-stack-builtin";

const FRAME_HEADER =
  "【ygcodex 政策层栈】以下分段来自该模型的通用行为底本与执行内核（为 Codex 系 CLI 写成）。" +
  "其中提及的具体工具名（如 functions.exec、apply_patch）仅作行为示范；本会话可用工具以实际提供的工具清单为准，行为纪律照此执行。";

const HAS_IO = typeof IOUtils !== "undefined" && typeof PathUtils !== "undefined";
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

async function fetchText(url) {
  // 与 SkillBackend._readChrome 同一机制：system principal 读 chrome 资源。
  try {
    const { NetUtil } = ChromeUtils.importESModule("resource://gre/modules/NetUtil.sys.mjs");
    return await new Promise(resolve => {
      try {
        NetUtil.asyncFetch({ uri: url, loadUsingSystemPrincipal: true }, (inputStream, status) => {
          if (!Components.isSuccessCode(status)) {
            resolve(null);
            return;
          }
          try {
            resolve(NetUtil.readInputStreamToString(inputStream, inputStream.available(), { charset: "UTF-8" }));
          } catch {
            resolve(null);
          }
        });
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

let extractPromise = null;

/** 解压内置栈到 profile（版本漂移自动重解压），返回真实根目录。 */
async function ensureExtracted() {
  if (!HAS_IO) return null;
  if (!extractPromise) {
    extractPromise = (async () => {
      const manifestText = await fetchText(CHROME_BASE + "manifest.json");
      if (!manifestText) return null;
      let manifest;
      try {
        manifest = JSON.parse(manifestText);
      } catch {
        return null;
      }
      const root = PathUtils.join(PathUtils.profileDir, DIR_NAME);
      const verPath = PathUtils.join(root, "manifest.json");
      const current = await readCached(verPath);
      if (current) {
        try {
          if (JSON.parse(current).version === manifest.version) return root;
        } catch {
          /* 损坏则重装 */
        }
      }
      await IOUtils.makeDirectory(root, { ignoreExisting: true });
      for (const rel of manifest.files || []) {
        const text = await fetchText(CHROME_BASE + rel.split("/").map(encodeURIComponent).join("/"));
        if (text == null) continue;
        const dest = PathUtils.join(root, ...rel.split("/"));
        await IOUtils.makeDirectory(PathUtils.parent(dest), { ignoreExisting: true });
        await IOUtils.writeUTF8(dest, text);
      }
      await IOUtils.writeUTF8(verPath, JSON.stringify({ version: manifest.version }));
      return root;
    })().catch(() => null);
  }
  return extractPromise;
}

/** 栈根：内置解压目录。保留导出签名，调用方无需感知来源。 */
export async function resolveRoot() {
  return ensureExtracted();
}

function isGptFamily(model) {
  return /^gpt/i.test(String(model || "").trim());
}

/** 逐层探测：返回各层状态，供设置页实时显示与 compose 复用。 */
export async function probe({ model } = {}) {
  const r = await resolveRoot();
  if (!r) return { ok: false, error: "内置栈解压失败", layers: [], root: null, totalChars: 0 };
  const m = String(model || "").trim();
  const layers = [];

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
export async function compose({ model } = {}) {
  const p = await probe({ model });
  if (!p.ok) return { text: "", probe: p };
  const parts = p.layers.filter(l => l.text).map(l => `\n\n<!-- ===== ${l.key.toUpperCase()} ===== -->\n\n${l.text.trim()}`);
  if (!parts.length) return { text: "", probe: p };
  return { text: FRAME_HEADER + parts.join(""), probe: p };
}
