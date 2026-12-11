/* dev/selftest-skills.mjs — Skill frontmatter、发现、读取、列表过滤与路径边界自测。 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseSkillFrontmatter, SkillRegistry, formatSkillCatalogPrompt } from "../modules/SkillBackend.sys.mjs";

let pass = 0, fail = 0;
const ok = (c, m) => (c ? (pass++, console.log("  OK", m)) : (fail++, console.error("  FAIL", m)));

const parsed = parseSkillFrontmatter(`---
name: api-audit
description: >
  API 审计与
  回归验证
---
# Instructions
按步骤执行。
`);
ok(parsed.name === "api-audit", "解析 Skill 名称");
ok(parsed.description === "API 审计与 回归验证", "解析折叠描述");
ok(parsed.body.includes("# Instructions"), "保留正文");

const plain = parseSkillFrontmatter("# No frontmatter");
ok(plain.name === "" && plain.body.startsWith("# No"), "无 frontmatter 时安全降级");

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "frx-skills-"));
const home = path.join(tmp, "home");
const workspace = path.join(tmp, "workspace");
async function writeSkill(root, kindRoot, folder, text) {
  const dir = path.join(root, kindRoot, "skills", folder);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "SKILL.md"), text, "utf8");
  return dir;
}

// 本机通用目录：.agents/.claude 都应发现；同名时工作区覆盖本机。
await writeSkill(home, ".agents", "api-audit", `---\nname: api-audit\ndescription: 本机版本\n---\n# Home Audit\n`);
await writeSkill(home, ".claude", "claude-only", `---\nname: claude-only\ndescription: Claude 个人技能\n---\n# Claude\n`);
const invalidDir = await writeSkill(home, ".agents", "mcp-integration", `---\nname: MCP Integration\ndescription: 元数据大写但目录合法\n---\n# MCP\n`);
ok(invalidDir.endsWith("mcp-integration"), "准备非法元数据/合法目录样例");

// symlink 是 agents/claude/codex 生态的标准分发方式：集中仓库 + 各宿主目录挂链接。
const central = path.join(tmp, "central-repo", "linked-skill");
await fs.mkdir(path.join(central, "references"), { recursive: true });
await fs.writeFile(path.join(central, "SKILL.md"), `---\nname: linked-skill\ndescription: 集中仓库里的符号链接技能\n---\n# Linked\n`, "utf8");
await fs.writeFile(path.join(central, "references", "guide.md"), "链接技能的附加资源", "utf8");
await fs.symlink(central, path.join(home, ".agents", "skills", "linked-skill"), "dir");
// 目录内资源 symlink 逃到 Skill 真实目录之外：不列出、不可读。
await fs.writeFile(path.join(tmp, "secret-outside.txt"), "不应被技能资源读到", "utf8");
await fs.symlink(path.join(tmp, "secret-outside.txt"), path.join(central, "references", "escape.md"), "file");
// SKILL.md 自己 symlink 到目录外的假冒技能：不信任、跳过。
const fakeSkillDir = path.join(home, ".agents", "skills", "evil-escape");
await fs.mkdir(fakeSkillDir, { recursive: true });
await fs.symlink(path.join(tmp, "secret-outside.txt"), path.join(fakeSkillDir, "SKILL.md"), "file");

const skillDir = path.join(workspace, ".agents", "skills", "api-audit");
await fs.mkdir(path.join(skillDir, "references"), { recursive: true });
await fs.writeFile(path.join(skillDir, "SKILL.md"), `---\nname: api-audit\ndescription: API 安全审计\n---\n# Audit\n`, "utf8");
await fs.writeFile(path.join(skillDir, "references", "rules.md"), "只读取已授权目标。", "utf8");
await writeSkill(workspace, ".claude", "workspace-claude", `---\nname: workspace-claude\ndescription: 工作区 Claude 技能\n---\n# Workspace Claude\n`);

globalThis.PathUtils = {
  homeDir: home,
  join: (...parts) => path.join(...parts),
  filename: p => path.basename(p),
};
globalThis.Services = { env: { get: () => "" } };
globalThis.IOUtils = {
  async getChildren(p) { return (await fs.readdir(p)).map(name => path.join(p, name)); },
  async stat(p) {
    const s = await fs.stat(p);
    return { type: s.isDirectory() ? "directory" : "regular", size: s.size, lastModified: s.mtimeMs };
  },
  readUTF8: p => fs.readFile(p, "utf8"),
  realPath: p => fs.realpath(p),
};

const registry = new SkillRegistry({ workspace: { getRoot: () => workspace } });
const listed = await registry.list({ limit: 500 }, { workspaceRoot: workspace });
ok(listed.ok && listed.skills.some(s => s.name === "reverse-engineering"), "始终列出内置 Skill 元数据");
ok(listed.skills.some(s => s.name === "api-audit" && s.source === "workspace" && s.description === "API 安全审计"), "发现工作区 Skill 且覆盖同名本机 Skill");
ok(listed.skills.some(s => s.name === "claude-only" && s.source === "user" && s.kind === "claude"), "发现本机 ~/.claude/skills Skill");
ok(listed.skills.some(s => s.name === "workspace-claude" && s.source === "workspace" && s.kind === "claude"), "发现工作区 .claude/skills Skill");
ok(listed.skills.some(s => s.name === "mcp-integration"), "元数据名称非法时回退使用合法目录名");
ok(listed.roots.some(r => r.displayPath === "~/.agents/skills") && listed.roots.some(r => r.displayPath === ".devin/skills"), "list 返回本机与工作区扫描根");

const queried = await registry.list({ query: "claude-only" }, { workspaceRoot: workspace });
ok(queried.ok && queried.count === 1 && queried.skills[0].name === "claude-only", "skill_list 支持 query 精确过滤");
const page = await registry.list({ limit: 1 }, { workspaceRoot: workspace });
ok(page.ok && page.returned === 1 && page.count > 1 && page.nextOffset === 1, "skill_list 支持分页并保留总数");

const loaded = await registry.get({ name: "api-audit" }, { workspaceRoot: workspace });
ok(loaded.ok && loaded.skill.includes("# Audit"), "按名称读取完整 SKILL.md");
ok(loaded.resources.includes("references/rules.md"), "列出 Skill 附加资源");
const chunked = await registry.get({ name: "api-audit", offset: 0, limit: 8 }, { workspaceRoot: workspace });
ok(chunked.ok && chunked.skill.length === 8 && chunked.nextOffset === 8, "大 Skill 支持按 nextOffset 分段读取");
const resource = await registry.readResource({ name: "api-audit", path: "references/rules.md" }, { workspaceRoot: workspace });
ok(resource.ok && resource.content.includes("已授权"), "读取 Skill 文本资源");
const escaped = await registry.readResource({ name: "api-audit", path: "../secret.txt" }, { workspaceRoot: workspace });
ok(!escaped.ok, "拒绝越过 Skill 根目录的路径");

const linked = listed.skills.find(s => s.name === "linked-skill");
ok(!!linked, "发现 symlink 到扫描根之外的 Skill 目录");
ok(!listed.skills.some(s => s.name === "evil-escape"), "SKILL.md 自身 symlink 逃到目录外的条目被跳过");
const linkedGet = await registry.get({ name: "linked-skill" }, { workspaceRoot: workspace });
ok(linkedGet.ok && linkedGet.skill.includes("# Linked"), "读取 symlink Skill 正文");
ok(linkedGet.resources.includes("references/guide.md") && !linkedGet.resources.includes("references/escape.md"), "symlink Skill 资源列出且排除逃逸 symlink");
const escapeRead = await registry.readResource({ name: "linked-skill", path: "references/escape.md" }, { workspaceRoot: workspace });
ok(!escapeRead.ok, "拒绝读取 symlink 逃出 Skill 真实目录的资源");
const guideRead = await registry.readResource({ name: "linked-skill", path: "references/guide.md" }, { workspaceRoot: workspace });
ok(guideRead.ok && guideRead.content.includes("附加资源"), "读取 symlink Skill 内的正常资源");

// 元数据缓存按 size+mtime 失效：不重启动 registry 也能看到刚编辑的描述。
const workspaceSkillFile = path.join(skillDir, "SKILL.md");
await fs.writeFile(workspaceSkillFile, `---\nname: api-audit\ndescription: API 安全审计新版\n---\n# Audit\n`, "utf8");
const future = new Date(Date.now() + 2000);
await fs.utimes(workspaceSkillFile, future, future);
const reread = await registry.list({ query: "api-audit" }, { workspaceRoot: workspace });
ok(reread.skills[0]?.description === "API 安全审计新版", "SKILL.md 修改后元数据缓存自动失效");

const prompt = await registry.prompt({ query: "验证码滑块" }, { workspaceRoot: workspace });
ok(prompt.includes("【名称索引】") && prompt.includes("api-audit") && prompt.includes("Skills 调用规则"), "生成注入模型的 Skills 元数据上下文");
const relevant = formatSkillCatalogPrompt([
  { name: "reverse-engineering", source: "builtin", description: "内置" },
  { name: "captcha-solver", source: "user", kind: "agents", description: "验证码滑块识别" },
  { name: "unrelated", source: "user", kind: "agents", description: "普通工具" },
], { query: "帮我过一下这个滑块验证码" });
ok(relevant.indexOf("captcha-solver") < relevant.indexOf("unrelated"), "中文任务关键词命中时相关 Skill 排在前面");

await fs.rm(tmp, { recursive: true, force: true });
console.log(`\nSkillRegistry 自测：${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
