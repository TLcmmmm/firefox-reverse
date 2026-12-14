/* SkillBackend.sys.mjs — 通用 SkillRegistry。
 *
 * 来源（后者同名覆盖前者）：
 * 1. 浏览器内置 reverse-engineering Skill；
 * 2. 本机通用 Skill 目录：~/.agents/skills、~/.claude/skills、~/.codex/skills、~/.firefox-reverse/skills；
 * 3. 工作区通用 Skill 目录：.agents/skills、.claude/skills、.codex/skills、.devin/skills、.firefox-reverse/skills。
 *
 * 兼容：skill_get 不传 name 时仍返回原来的内置逆向方法论，并释放模板。
 */

import { configStore } from "./ConfigStore.sys.mjs";

const BUILTIN_NAME = "reverse-engineering";
const BUILTIN_URL = "chrome://browser/content/agent-sidebar/skill-reverse.md";
const MAX_SKILL_CHARS = 1024 * 1024;
const MAX_RESOURCE_CHARS = 2 * 1024 * 1024;
const TEMPLATES = [
  "node-env-loader.js",
  "wasm-signer-loader.js",
  "request-template.js",
  "webpack-chunk-loader.js",
  "jsvmp-const-harvest.js",
  "wasm-call-logger.js",
];

// 通用 Agent Skills 在本机已经形成几套事实标准目录。跨工具通用的 .agents 优先于单个宿主
// 兼容性镜像；firefox-reverse 自己的目录放在最后，使同名 Skill 中浏览器专用版本优先。工作区整体又排在本机之后。
const USER_SKILL_DIRS = [
  { kind: "codex", label: "Codex", parts: [".codex", "skills"] },
  { kind: "claude", label: "Claude", parts: [".claude", "skills"] },
  { kind: "agents", label: "Agents", parts: [".agents", "skills"] },
  { kind: "firefox-reverse", label: "Firefox Reverse", parts: [".firefox-reverse", "skills"] },
];
const WORKSPACE_SKILL_DIRS = [
  { kind: "codex", label: "Codex", parts: [".codex", "skills"] },
  { kind: "claude", label: "Claude", parts: [".claude", "skills"] },
  { kind: "devin", label: "Devin", parts: [".devin", "skills"] },
  { kind: "agents", label: "Agents", parts: [".agents", "skills"] },
  { kind: "firefox-reverse", label: "Firefox Reverse", parts: [".firefox-reverse", "skills"] },
];
const MAX_SKILLS_PER_ROOT = 500;
const DEFAULT_LIST_LIMIT = 200;
const MAX_LIST_LIMIT = 500;
const PROMPT_SKILL_LIMIT = 24;

function stripQuotes(value) {
  const s = String(value || "").trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

/** 只解析 Agent Skills 发现所需的 name/description，正文保持原样交给模型。 */
export function parseSkillFrontmatter(text) {
  const src = String(text || "").replace(/^\uFEFF/, "");
  if (!src.startsWith("---\n") && !src.startsWith("---\r\n")) {
    return { name: "", description: "", body: src };
  }
  const match = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) {
    return { name: "", description: "", body: src };
  }
  const lines = match[1].split(/\r?\n/);
  const meta = {};
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    let value = m[2];
    if (value === "|" || value === ">") {
      const folded = value === ">";
      const parts = [];
      while (i + 1 < lines.length && /^\s+/.test(lines[i + 1])) {
        parts.push(lines[++i].trim());
      }
      value = parts.join(folded ? " " : "\n");
    }
    meta[key] = stripQuotes(value);
  }
  return {
    name: String(meta.name || "").trim(),
    description: String(meta.description || "").trim().slice(0, 500),
    body: src.slice(match[0].length),
  };
}

function validSkillName(name) {
  return /^[a-z0-9][a-z0-9-]{0,63}$/.test(String(name || ""));
}

function safeRelativePath(value) {
  const raw = String(value || "").replace(/\\/g, "/").trim();
  const parts = raw.split("/").filter(Boolean);
  if (!raw || raw.startsWith("/") || /^[A-Za-z]:\//.test(raw) || parts.some(p => p === "." || p === "..")) {
    throw new Error("resource path 必须是 Skill 目录内的安全相对路径");
  }
  return parts;
}

function chunkText(text, params = {}) {
  const hasRange = params.offset != null || params.limit != null;
  if (!hasRange) return { text, totalChars: text.length, offset: 0, nextOffset: null, truncated: false };
  const offset = Math.max(0, Math.floor(Number(params.offset) || 0));
  const limit = Math.min(16000, Math.max(1, Math.floor(Number(params.limit) || 12000)));
  const value = text.slice(offset, offset + limit);
  const nextOffset = offset + value.length < text.length ? offset + value.length : null;
  return { text: value, totalChars: text.length, offset, nextOffset, truncated: nextOffset != null };
}

function pathInside(root, candidate) {
  const normalize = value => {
    let p = String(value || "").replace(/[\\/]+/g, "/").replace(/\/$/, "");
    if (/^[A-Za-z]:\//.test(p)) p = p.toLowerCase();
    return p;
  };
  const r = normalize(root);
  const c = normalize(candidate);
  return c === r || c.startsWith(r + "/");
}

function compactText(value, maxChars = 170) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  return text.length > maxChars ? text.slice(0, Math.max(1, maxChars - 1)) + "…" : text;
}

function skillSourceLabel(skill) {
  if (!skill || skill.source === "builtin") return "内置";
  const scope = skill.source === "user" ? "本机" : skill.source === "workspace" ? "工作区" : skill.source || "本地";
  return skill.kind ? `${scope} · ${skill.kind}` : scope;
}

function publicSkill(skill) {
  const { root, path, url, ...rest } = skill; // eslint-disable-line no-unused-vars
  return rest;
}

function uniquePush(list, value) {
  if (value && !list.includes(value)) list.push(value);
  return list;
}

function asciiTokens(query) {
  const out = [];
  for (const match of String(query || "").toLowerCase().matchAll(/[a-z0-9][a-z0-9_-]{1,40}/g)) {
    uniquePush(out, match[0]);
  }
  return out.slice(0, 40);
}

function cjkNGrams(query, size) {
  const out = [];
  const runs = String(query || "").match(/[\u3400-\u9fff]{2,}/g) || [];
  for (const run of runs) {
    for (let i = 0; i <= run.length - size; i++) {
      uniquePush(out, run.slice(i, i + size));
    }
  }
  return out.slice(0, 100);
}

function scoreSkillForQuery(skill, query) {
  const q = String(query || "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!q) return 0;
  const name = String(skill.name || "").toLowerCase();
  const haystack = `${name}\n${String(skill.description || "").toLowerCase()}`;
  let score = 0;
  if (name && q.includes(name)) score += 30;
  if (q.length >= 4 && q.length <= 80 && haystack.includes(q)) score += 12;
  for (const token of asciiTokens(q)) {
    if (name.includes(token)) score += 8;
    else if (haystack.includes(token)) score += 4;
  }
  // 中文没有词边界。分别匹配 4/3/2 字 n-gram，长命中权重更高：
  // “验证码”这种术语命中会比“分析/这个”一类泛化二字 fragment 更靠前。
  let cjkScore = 0;
  for (const size of [4, 3, 2]) {
    const grams = cjkNGrams(q, size);
    const hits = grams.filter(g => haystack.includes(g)).length;
    cjkScore += hits * size * 1.2;
  }
  score += Math.min(14, cjkScore);
  return score;
}

function compareSkillNames(a, b) {
  return String(a.name || "").localeCompare(String(b.name || ""));
}

function selectSkillsForPrompt(skills, limit, query) {
  const sorted = [...skills].sort(compareSkillNames);
  const scored = sorted.map(skill => ({ skill, score: scoreSkillForQuery(skill, query) }));
  const related = scored
    .filter(x => x.score >= 6)
    .sort((a, b) => b.score - a.score || compareSkillNames(a.skill, b.skill));
  const picked = [];
  const add = skill => {
    if (skill && picked.length < limit && !picked.some(x => x.name === skill.name)) {
      picked.push(skill);
    }
  };
  add(sorted.find(s => s.source === "builtin"));
  for (const x of related) add(x.skill);
  for (const skill of sorted) add(skill);
  return picked;
}

/**
 * 给每条用户消息注入的 Skill 索引。只放元数据，正文仍由 skill_get 按需读取；
 * 名称索引全量保留，长描述摘要按当前任务相关性截断，避免上百个 Skill 把上下文挤爆。
 */
export function formatSkillCatalogPrompt(skills, { limit = PROMPT_SKILL_LIMIT, query = "" } = {}) {
  const list = (Array.isArray(skills) ? skills : []).filter(s => s && validSkillName(s.name));
  if (!list.length) return "";
  const max = Math.max(4, Math.min(80, Math.floor(Number(limit) || PROMPT_SKILL_LIMIT)));
  const selected = selectSkillsForPrompt(list, max, query);
  const names = list.map(s => s.name).sort((a, b) => a.localeCompare(b));
  const lines = selected.map(s => `- ${s.name}（${skillSourceLabel(s)}）：${compactText(s.description || "无描述")}`);
  const hidden = list.length - selected.length;
  return [
    `【当前可用 Skills】共 ${list.length} 个。完整名称索引如下；摘要按本轮任务相关性最多展示 ${max} 个。`,
    `【名称索引】${names.join("、")}`,
    `【摘要】\n${lines.join("\n")}${hidden > 0 ? `\n…另有 ${hidden} 个未展开` : ""}`,
    "【Skills 调用规则】任务命中任一 Skill 的描述/触发词，或用户点名某个 Skill 时，必须先 `skill_get({name})` 读取全文并按其执行；" +
      "摘要未覆盖、但任务涉及验证码/签名/APP/固件/渗透/UI/数据等专门领域时，先用 `skill_list({query:\"任务关键词\"})` 检索；" +
      "需要 references/assets 时再 `skill_read_resource`。Skill 是方法与约束，不是可绕过工具确认的自动执行代码。",
  ].join("\n\n");
}

export class SkillRegistry {
  constructor({ workspace } = {}) {
    this._builtinCache = null;
    this._workspace = workspace || null;
    this._metaCache = new Map(); // skillPath -> { size, lastModified, meta }；避免每个用户回合重读上百份 SKILL.md
  }

  async _readChrome(url) {
    const { NetUtil } = ChromeUtils.importESModule("resource://gre/modules/NetUtil.sys.mjs");
    return new Promise((resolve, reject) => {
      try {
        NetUtil.asyncFetch({ uri: url, loadUsingSystemPrincipal: true }, (inputStream, status) => {
          if (!Components.isSuccessCode(status)) {
            reject(new Error("读资源失败 status=" + status + " " + url));
            return;
          }
          try {
            resolve(NetUtil.readInputStreamToString(inputStream, inputStream.available(), { charset: "UTF-8" }));
          } catch (e) {
            reject(e);
          }
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  _homeDir() {
    try {
      return Services.env.get("HOME") || Services.env.get("USERPROFILE") || PathUtils.homeDir || "";
    } catch {
      try {
        return PathUtils.homeDir || "";
      } catch {
        return "";
      }
    }
  }

  _workspaceRoot(ctx) {
    return (
      (ctx && ctx.workspaceRoot) ||
      (this._workspace && this._workspace.getRoot && this._workspace.getRoot(ctx)) ||
      ""
    );
  }

  _roots(ctx) {
    const roots = [];
    // ygcodex 政策层栈的 L2 技能（opt-in）：最低优先级——放最前，被本机/工作区同名覆盖。
    try {
      if (configStore.getPolicyStackEnabled && configStore.getPolicyStackEnabled()) {
        const configured = configStore.getPolicyStackRoot ? configStore.getPolicyStackRoot() : "";
        const candidates = [];
        if (configured && configured.trim()) candidates.push(configured.trim());
        candidates.push("/Users/mac/AGENT/ygcodex-policy-stack/stack");
        const home0 = this._homeDir();
        if (home0) candidates.push(PathUtils.join(home0, ".ygcodex"));
        for (const base of candidates) {
          const root = PathUtils.join(base.replace(/^~(?=\/)/, home0 || "~"), "skills");
          if (!roots.some(r => r.root === root)) {
            roots.push({ source: "user", kind: "ygpolicy", label: "政策层栈", root, displayRoot: root });
          }
          break; // 只取第一个候选，存在与否交给扫描器判
        }
      }
    } catch {
      /* 可选 */
    }
    const home = this._homeDir();
    if (home) {
      for (const def of USER_SKILL_DIRS) {
        roots.push({
          source: "user",
          kind: def.kind,
          label: def.label,
          root: PathUtils.join(home, ...def.parts),
          displayRoot: "~/" + def.parts.join("/"),
        });
      }
    }
    const workspace = this._workspaceRoot(ctx);
    if (workspace) {
      for (const def of WORKSPACE_SKILL_DIRS) {
        roots.push({
          source: "workspace",
          kind: def.kind,
          label: def.label,
          root: PathUtils.join(workspace, ...def.parts),
          displayRoot: def.parts.join("/"),
        });
      }
    }
    return roots;
  }

  async _readLocal(path, maxChars) {
    const st = await IOUtils.stat(path);
    if (st.type !== "regular") throw new Error("不是普通文件: " + path);
    if (st.size > maxChars) throw new Error(`文件超过限制（${Math.floor(maxChars / 1024)}KB）`);
    return IOUtils.readUTF8(path);
  }

  async _scanRoot(entry, { refresh = false } = {}) {
    let children;
    try {
      children = await IOUtils.getChildren(entry.root);
    } catch {
      return [];
    }
    const found = [];
    for (const dir of children.slice(0, MAX_SKILLS_PER_ROOT)) {
      try {
        const stat = await IOUtils.stat(dir);
        if (stat.type !== "directory") continue;
        const skillPath = PathUtils.join(dir, "SKILL.md");
        let realDir = null;
        let realSkill = null;
        if (typeof IOUtils.realPath === "function") {
          [realDir, realSkill] = await Promise.all([IOUtils.realPath(dir), IOUtils.realPath(skillPath)]);
          // 整个 Skill 目录是 symlink 是 agents/claude/codex 生态的标准分发方式
          //（集中仓库 + 各宿主目录挂链接），必须跟随；真正的安全边界在资源读取：
          // readResource/_listResources 以 Skill 真实目录为锚做 containment。
          // 但 SKILL.md 自己再 symlink 到目录外则不信任，避免整包克隆的恶意 Skill
          // 把任意外部文件注入模型上下文。
          if (!pathInside(realDir, realSkill)) continue;
        }

        // 目录可能有一百多个 Skill；frontmatter 很小但逐个重读仍会拖慢每轮动态上下文。
        // 用 size+mtime 做元数据缓存，编辑后自动失效；UI 的“刷新”则绕过缓存重读一次。
        const fileStat = await IOUtils.stat(skillPath);
        if (fileStat.type !== "regular") continue;
        const rawMtime = fileStat.lastModified ?? fileStat.mtime ?? fileStat.modificationTime;
        const lastModified = rawMtime instanceof Date ? rawMtime.getTime() : Number(rawMtime);
        const cacheKey = realSkill || skillPath;
        const cached = this._metaCache.get(cacheKey);
        let meta = null;
        if (!refresh && cached && cached.size === fileStat.size && cached.lastModified === lastModified) {
          meta = cached.meta;
        }
        if (!meta) {
          const text = await this._readLocal(skillPath, MAX_SKILL_CHARS);
          meta = parseSkillFrontmatter(text);
          if (Number.isFinite(lastModified)) {
            this._metaCache.set(cacheKey, { size: fileStat.size, lastModified, meta });
          }
        }

        const folderName = PathUtils.filename(dir);
        const metadataName = validSkillName(meta.name) ? meta.name : "";
        const folderSkillName = validSkillName(folderName) ? folderName : "";
        const name = metadataName || folderSkillName;
        if (!name) continue;
        found.push({
          name,
          description: meta.description || `本地 Skill：${name}`,
          source: entry.source,
          kind: entry.kind || "",
          label: entry.label || "",
          displayPath: `${entry.displayRoot || entry.root}/${folderName}`,
          root: dir,
          path: skillPath,
        });
      } catch {
        /* 单个 Skill 损坏不影响其它条目 */
      }
    }
    return found;
  }

  async _catalog(ctx, { refresh = false } = {}) {
    const map = new Map();
    map.set(BUILTIN_NAME, {
      name: BUILTIN_NAME,
      description: "Firefox Reverse 内置的 JS 逆向、签名定位、补环境与实打验证方法论",
      source: "builtin",
      kind: "builtin",
      label: "内置",
      displayPath: "内置 reverse-engineering",
      url: BUILTIN_URL,
    });
    if (typeof IOUtils !== "undefined" && typeof PathUtils !== "undefined") {
      for (const root of this._roots(ctx)) {
        for (const skill of await this._scanRoot(root, { refresh })) {
          const previous = map.get(skill.name);
          if (previous) {
            // 同名后者覆盖前者，但把被覆盖来源留下来，UI/排错时能看到为什么读到的不是另一份。
            skill.overridden = [
              ...(previous.overridden || []),
              {
                source: previous.source,
                kind: previous.kind || "",
                displayPath: previous.displayPath || (previous.source === "builtin" ? "内置 reverse-engineering" : ""),
              },
            ];
          }
          map.set(skill.name, skill);
        }
      }
    }
    return [...map.values()].sort((a, b) => {
      if (a.source === "builtin" && b.source !== "builtin") return -1;
      if (b.source === "builtin" && a.source !== "builtin") return 1;
      return compareSkillNames(a, b);
    });
  }

  async list(params = {}, ctx = {}) {
    try {
      const needle = String(params.query || "").trim().toLowerCase();
      const all = (await this._catalog(ctx, { refresh: params.refresh === true })).map(publicSkill);
      const filtered = needle
        ? all.filter(s =>
            [s.name, s.description, s.source, s.kind, s.label, s.displayPath]
              .some(v => String(v || "").toLowerCase().includes(needle))
          )
        : all;
      const rawLimit = Number(params.limit);
      const limit = Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(MAX_LIST_LIMIT, Math.floor(rawLimit))
        : DEFAULT_LIST_LIMIT;
      const offset = Math.max(0, Math.floor(Number(params.offset) || 0));
      const page = filtered.slice(offset, offset + limit);
      const nextOffset = offset + page.length < filtered.length ? offset + page.length : null;
      return {
        ok: true,
        count: filtered.length, // 兼容旧契约：count=过滤后的总数，不是本页长度
        returned: page.length,
        offset,
        nextOffset,
        truncated: nextOffset != null,
        query: needle || undefined,
        skills: page,
        roots:
          typeof PathUtils !== "undefined"
            ? this._roots(ctx).map(x => ({
                source: x.source,
                kind: x.kind,
                label: x.label,
                path: x.root,
                displayPath: x.displayRoot,
              }))
            : [],
      };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  /** 生成注入到当前用户消息里的 Skills 元数据上下文。失败时返回空串，不阻断普通对话。 */
  async prompt(params = {}, ctx = {}) {
    try {
      return formatSkillCatalogPrompt(await this._catalog(ctx), params);
    } catch {
      return "";
    }
  }

  async _readBuiltin() {
    if (!this._builtinCache) this._builtinCache = await this._readChrome(BUILTIN_URL);
    return this._builtinCache;
  }

  async _releaseTemplates(ctx) {
    const root = this._workspaceRoot(ctx);
    if (!root) return [];
    const dir = PathUtils.join(root, ".agent-tools", "templates");
    await IOUtils.makeDirectory(dir, { ignoreExisting: true, createAncestors: true });
    const rels = [];
    for (const name of TEMPLATES) {
      const dest = PathUtils.join(dir, name);
      const rel = ".agent-tools/templates/" + name;
      rels.push(rel);
      try {
        if ((await IOUtils.stat(dest)).size > 0) continue;
      } catch {}
      try {
        const text = await this._readChrome("chrome://browser/content/agent-sidebar/templates/" + name);
        await IOUtils.writeUTF8(dest, text);
      } catch {
        /* 单个模板失败不影响 Skill 正文 */
      }
    }
    return rels;
  }

  async _listResources(root, dir = root, prefix = "", depth = 0, out = []) {
    if (depth > 3 || out.length >= 100) return out;
    let children = [];
    try {
      children = await IOUtils.getChildren(dir);
    } catch {
      return out;
    }
    for (const child of children) {
      if (out.length >= 100) break;
      const name = PathUtils.filename(child);
      if (!prefix && name === "SKILL.md") continue;
      try {
        if (typeof IOUtils.realPath === "function") {
          const [realRoot, realChild] = await Promise.all([IOUtils.realPath(root), IOUtils.realPath(child)]);
          if (!pathInside(realRoot, realChild)) continue;
        }
        const st = await IOUtils.stat(child);
        const rel = prefix ? prefix + "/" + name : name;
        if (st.type === "directory") await this._listResources(root, child, rel, depth + 1, out);
        else if (st.type === "regular") out.push(rel);
      } catch {}
    }
    return out;
  }

  /** 无 name 时兼容旧 skill_get；传 name 时读取任意已发现的 Skill。 */
  async get(params = {}, ctx = {}) {
    try {
      const legacyDefault = !params.name;
      let name = String(params.name || BUILTIN_NAME).trim();
      const builtinAlias = ["reverse", "skill-reverse", "builtin"].includes(name);
      if (builtinAlias) name = BUILTIN_NAME;
      const catalog = await this._catalog(ctx);
      // 无参数是公开兼容契约：即使本地存在同名 Skill，也必须返回原内置方法论。
      const descriptor = legacyDefault || builtinAlias
        ? {
            name: BUILTIN_NAME,
            description: "Firefox Reverse 内置的 JS 逆向、签名定位、补环境与实打验证方法论",
            source: "builtin",
            url: BUILTIN_URL,
          }
        : catalog.find(s => s.name === name);
      if (!descriptor) {
        return { ok: false, error: `未找到 Skill "${name}"；先调用 skill_list 查看可用名称` };
      }
      if (descriptor.source === "builtin") {
        const fullSkill = await this._readBuiltin();
        const chunk = chunkText(fullSkill, params);
        let templates = [];
        try { templates = await this._releaseTemplates(ctx); } catch {}
        return {
          ok: true,
          name: descriptor.name,
          description: descriptor.description,
          source: descriptor.source,
          skill: chunk.text,
          totalChars: chunk.totalChars,
          offset: chunk.offset,
          nextOffset: chunk.nextOffset,
          truncated: chunk.truncated,
          templates,
          resources: [],
          note: templates.length
            ? `已释放脚手架：${templates.join("、")}`
            : "设置工作目录后再次读取，可自动释放逆向脚手架。",
        };
      }
      const fullSkill = await this._readLocal(descriptor.path, MAX_SKILL_CHARS);
      const chunk = chunkText(fullSkill, params);
      return {
        ok: true,
        name: descriptor.name,
        description: descriptor.description,
        source: descriptor.source,
        skill: chunk.text,
        totalChars: chunk.totalChars,
        offset: chunk.offset,
        nextOffset: chunk.nextOffset,
        truncated: chunk.truncated,
        resources: await this._listResources(descriptor.root),
      };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  async readResource(params = {}, ctx = {}) {
    try {
      const name = String(params.name || "").trim();
      const parts = safeRelativePath(params.path);
      const descriptor = (await this._catalog(ctx)).find(s => s.name === name);
      if (!descriptor) throw new Error(`未找到 Skill "${name}"`);
      if (descriptor.source === "builtin") throw new Error("内置 Skill 没有可直接读取的附加资源");
      const path = PathUtils.join(descriptor.root, ...parts);

      // 支持时用真实路径再校验一次，阻止目录内符号链接逃逸到 Skill 根之外。
      if (typeof IOUtils.realPath === "function") {
        const [realRoot, realPath] = await Promise.all([IOUtils.realPath(descriptor.root), IOUtils.realPath(path)]);
        if (!pathInside(realRoot, realPath)) throw new Error("资源路径越过 Skill 目录");
      }
      const fullContent = await this._readLocal(path, MAX_RESOURCE_CHARS);
      const chunk = chunkText(fullContent, params);
      return {
        ok: true,
        name,
        path: parts.join("/"),
        content: chunk.text,
        totalChars: chunk.totalChars,
        offset: chunk.offset,
        nextOffset: chunk.nextOffset,
        truncated: chunk.truncated,
      };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }
}

/** 旧类名保留，避免 Backends/外部补丁导入路径失效。 */
export class SkillBackend extends SkillRegistry {}
