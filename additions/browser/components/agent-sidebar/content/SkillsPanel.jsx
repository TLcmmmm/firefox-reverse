import React, { useMemo, useState } from "react";

function sourceLabel(skill) {
  if (!skill || skill.source === "builtin") return "内置";
  const scope = skill.source === "user" ? "本机" : skill.source === "workspace" ? "工作区" : skill.source || "本地";
  const kind = skill.label || skill.kind;
  return kind ? `${scope} · ${kind}` : scope;
}

function matches(skill, query) {
  if (!query) return true;
  return [skill.name, skill.description, skill.source, skill.kind, skill.label, skill.displayPath]
    .some(value => String(value || "").toLowerCase().includes(query));
}

/** 侧栏里的 Skills 元数据面板：只列名称/描述/来源，正文仍由 Agent 按需 skill_get。 */
export default function SkillsPanel({ skills = [], roots = [], loading = false, error = "", onRefresh, onUse, onClose }) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = useMemo(
    () => skills.filter(skill => matches(skill, normalizedQuery)),
    [skills, normalizedQuery]
  );
  const userRootCount = roots.filter(r => r.source === "user").length;
  const workspaceRootCount = roots.filter(r => r.source === "workspace").length;
  const rootsTitle = roots.map(r => r.path || r.displayPath).filter(Boolean).join("\n");

  return (
    <section className="agent-skills" aria-label="可用 Skills">
      <div className="agent-skills__head">
        <span className="agent-skills__title">Skills（{filtered.length}/{skills.length}）</span>
        <input
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="搜索名称 / 描述 / 来源"
          aria-label="搜索 Skills"
        />
        <button type="button" onClick={onRefresh} disabled={loading} title="重新扫描本机和工作区 Skill 目录">
          {loading ? "扫描中…" : "刷新"}
        </button>
        <button type="button" className="agent-skills__close" onClick={onClose} title="关闭" aria-label="关闭 Skills 面板">×</button>
      </div>

      {error && <div className="agent-skills__error" role="alert">⚠ {error}</div>}

      <div className="agent-skills__list">
        {filtered.length === 0 ? (
          <div className="agent-skills__empty">
            {normalizedQuery ? "没有匹配的 Skill。" : "没有发现本机或工作区 Skill。"}
            <div className="agent-skills__emptyhint">
              把 <code>SKILL.md</code> 放到 <code>~/.agents/skills/&lt;name&gt;/</code>、<code>~/.claude/skills/&lt;name&gt;/</code>
              {" "}或工作区 <code>.agents/skills/&lt;name&gt;/</code> 后点刷新。
            </div>
          </div>
        ) : (
          filtered.map(skill => (
            <div className="agent-skills__item" key={`${skill.source}:${skill.kind || "builtin"}:${skill.name}`}>
              <div className="agent-skills__itemmain">
                <div className="agent-skills__namerow">
                  <span className="agent-skills__name" title={skill.name}>{skill.name}</span>
                  <span className={`agent-skills__badge is-${skill.source || "local"}`}>{sourceLabel(skill)}</span>
                  {Array.isArray(skill.overridden) && skill.overridden.length > 0 && (
                    <span
                      className="agent-skills__shadowed"
                      title={`同名条目被当前来源覆盖：\n${skill.overridden.map(x => x.displayPath || x.source).join("\n")}`}
                    >
                      覆盖 {skill.overridden.length} 个同名
                    </span>
                  )}
                </div>
                <div className="agent-skills__desc">{skill.description || "无描述"}</div>
                <div className="agent-skills__path" title={skill.displayPath || skill.name}>{skill.displayPath || (skill.source === "builtin" ? "浏览器内置" : "")}</div>
              </div>
              <button type="button" className="agent-skills__use" onClick={() => onUse(skill)} title={`把 ${skill.name} 写进输入框，补完任务后发送`}>
                使用
              </button>
            </div>
          ))
        )}
      </div>

      <div className="agent-skills__roots" title={rootsTitle}>
        扫描位置：本机 {userRootCount} 组{workspaceRootCount ? ` · 工作区 ${workspaceRootCount} 组` : ""}
        {loading ? " · 正在扫描…" : ""}
      </div>
    </section>
  );
}
