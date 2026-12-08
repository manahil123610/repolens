import React, { Suspense, useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Boxes,
  ArrowUpRight,
  ArrowDownLeft,
  Folder,
  FileText,
  ShieldAlert,
  GitFork,
  Copy,
  Check,
  Cpu,
  Layers,
  Workflow,
  Map as MapIcon,
} from "lucide-react";
import { api } from "../api.js";
import { REPOLENS_FEATURE_LANES } from "../data/features.ts";

const Architecture3D = React.lazy(() => import("./Architecture3D.jsx"));

const SUB_TABS = [
  { id: "details", label: "Repo Details", icon: FileText },
  { id: "architecture", label: "Architecture", icon: Layers },
  { id: "features", label: "Feature Map", icon: MapIcon },
  { id: "how", label: "How RepoLens Works", icon: Workflow },
  { id: "fork", label: "Fork & Clone", icon: GitFork },
];

export default function ArchitecturePage({ repoId, onAskAboutModule, onNavigateTab }) {
  const [subTab, setSubTab] = useState("architecture");
  const [modulesData, setModulesData] = useState(null);
  const [overview, setOverview] = useState(null);
  const [contribute, setContribute] = useState(null);
  const [selectedModule, setSelectedModule] = useState(null);
  const [moduleDetail, setModuleDetail] = useState(null);
  const [show3D, setShow3D] = useState(false);
  const [selectedFeatureNode, setSelectedFeatureNode] = useState(null);
  const [openFolders, setOpenFolders] = useState({});
  const [copiedCmd, setCopiedCmd] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setError("");
    Promise.all([
      api.getModules(repoId),
      api.getOverview(repoId),
      api.getContribute(repoId),
    ])
      .then(([mods, ov, contrib]) => {
        if (!active) return;
        setModulesData(mods);
        setOverview(ov);
        setContribute(contrib);
        if (mods.modules?.length && !selectedModule) {
          setSelectedModule(mods.modules[0].name);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [repoId]);

  useEffect(() => {
    if (!selectedModule) {
      setModuleDetail(null);
      return;
    }
    let active = true;
    api
      .getModuleDetail(repoId, selectedModule)
      .then((res) => {
        if (active) setModuleDetail(res);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [repoId, selectedModule]);

  function copyText(text) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedCmd(text);
    setTimeout(() => setCopiedCmd(""), 1800);
  }

  const tooManyNodesFor3D = (overview?.commit_count || 0) > 1200 || (modulesData?.file_count || 0) > 1200;
  const blastList = (selectedModule && overview?.blast_radius?.[selectedModule]) || [];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
    >
      {error && <div className="error-banner">{error}</div>}

      <div className="tabs" style={{ marginBottom: 16 }}>
        {SUB_TABS.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              className={`tab ${active ? "active" : ""}`}
              onClick={() => setSubTab(t.id)}
            >
              {active && (
                <motion.span
                  layoutId="archSubTab"
                  className="tab-indicator"
                  transition={{ type: "spring", stiffness: 360, damping: 30 }}
                />
              )}
              <Icon size={14} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* 1. REPO DETAILS TAB */}
      {subTab === "details" && overview && (
        <div className="split-grid">
          <div className="card">
            <h3 style={{ marginTop: 0 }}>
              {overview.owner}/{overview.name}
            </h3>
            <p className="muted">{overview.readme_summary}</p>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
              <span className="badge badge-blue">Branch: {overview.default_branch}</span>
              <span className="badge">HEAD: {overview.head_sha?.slice(0, 7)}</span>
              <span className="badge">{overview.size_mb} MB</span>
              <span className="badge badge-teal">{overview.license?.name}</span>
            </div>

            <div className="stats-grid" style={{ marginBottom: 14 }}>
              <div className="stat-card">
                <div className="stat-label">Commits</div>
                <div className="stat-value">{overview.commit_count}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Branches</div>
                <div className="stat-value">{overview.branch_count}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Contributors</div>
                <div className="stat-value">{overview.contributor_count}</div>
              </div>
            </div>

            <div className="muted" style={{ marginBottom: 14 }}>
              First commit: {overview.first_commit_date?.slice(0, 10) || "—"} · Last commit:{" "}
              {overview.last_commit_date?.slice(0, 10) || "—"}
            </div>

            <h4>Languages by File Extension</h4>
            {(overview.languages || []).map((lang) => (
              <div key={lang.name} style={{ marginBottom: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem" }}>
                  <span>{lang.name}</span>
                  <span className="muted">
                    {lang.count} files ({lang.percent}%)
                  </span>
                </div>
                <div className="progress-bar-track" style={{ height: 6 }}>
                  <div className="progress-bar-fill" style={{ width: `${lang.percent}%` }} />
                </div>
              </div>
            ))}
          </div>

          <div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Detected Stack &amp; Entry Points</h3>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
                {(overview.detected_stack || []).length ? (
                  overview.detected_stack.map((s) => (
                    <span key={s} className="badge badge-purple">
                      {s}
                    </span>
                  ))
                ) : (
                  <span className="muted">No standard stack manifests detected.</span>
                )}
              </div>

              <h4>Entry Points</h4>
              {(overview.entry_points || []).length ? (
                <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                  {overview.entry_points.map((ep) => (
                    <li key={ep} style={{ fontFamily: "monospace", fontSize: "0.83rem" }}>
                      {ep}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="muted">No standard entry files detected.</div>
              )}
            </div>

            <div className="card">
              <h3 style={{ marginTop: 0 }}>Top-Level Folder Tree</h3>
              {(overview.folder_tree || []).map((folder) => {
                const isOpen = !!openFolders[folder.name];
                return (
                  <div key={folder.name} style={{ marginBottom: 6 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ width: "100%", justifyContent: "space-between" }}
                      onClick={() =>
                        setOpenFolders((prev) => ({ ...prev, [folder.name]: !isOpen }))
                      }
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Folder size={13} /> {folder.name}
                      </span>
                      <span className="muted">{folder.file_count} files</span>
                    </button>
                    {isOpen && (
                      <div style={{ padding: "6px 12px", fontFamily: "monospace", fontSize: "0.78rem" }}>
                        {folder.files.map((f) => (
                          <div key={f}>{f}</div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 2. ARCHITECTURE & BLAST RADIUS TAB */}
      {subTab === "architecture" && (
        <div>
          <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div>
              <strong>Layered Dependency Architecture</strong>
              <span className="muted" style={{ marginLeft: 8 }}>
                Top layers have no incoming dependencies; bottom layers are shared foundations.
              </span>
            </div>
            <button
              className={`btn btn-sm ${show3D ? "" : "btn-secondary"}`}
              disabled={tooManyNodesFor3D}
              onClick={() => setShow3D((v) => !v)}
              title={tooManyNodesFor3D ? "3D view disabled for repos > 1,200 nodes" : "Toggle 3D dependency map"}
            >
              <Cpu size={14} /> {show3D ? "Hide 3D View" : "3D View"}
            </button>
          </div>

          {show3D && !tooManyNodesFor3D && modulesData?.modules?.length > 0 && (
            <Suspense fallback={<div className="card skeleton-line" style={{ height: 320 }} />}>
              <Architecture3D
                modules={modulesData.modules}
                edges={modulesData.edges || []}
                selectedModule={selectedModule}
                onSelectModule={setSelectedModule}
              />
            </Suspense>
          )}

          <div className="split-grid">
            <div className="card">
              <h3 style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 8 }}>
                <Boxes size={18} color="#6f9fd8" /> Dependency Layers
              </h3>

              <div className="arch-layers-3d">
                {(overview?.layers || []).map((layer) => (
                  <div key={layer.layer} className="arch-layer-row">
                    <div className="muted" style={{ fontSize: "0.75rem", marginBottom: 6 }}>
                      Layer {layer.layer + 1}
                    </div>
                    <div className="modules-grid">
                      {layer.modules.map((m) => (
                        <div
                          key={m.name}
                          className={`module-card ${selectedModule === m.name ? "selected" : ""}`}
                          onClick={() => setSelectedModule(m.name)}
                        >
                          <div style={{ fontWeight: 700 }}>{m.name}</div>
                          <div className="muted">{m.file_count} file(s)</div>
                          <div className="muted" style={{ fontSize: "0.76rem", marginTop: 4 }}>
                            → {m.depends_on.length} deps · ← {m.depended_by.length} callers
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <h3 style={{ marginTop: 0 }}>Module Inspector &amp; Blast Radius</h3>
              {moduleDetail ? (
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <h4 style={{ margin: 0 }}>{moduleDetail.name}</h4>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => onAskAboutModule(moduleDetail.name)}
                    >
                      Ask Chat
                    </button>
                  </div>
                  <div style={{ margin: "10px 0" }}>
                    <span
                      className={`badge ${
                        moduleDetail.responsibility_source === "ai" ? "badge-teal" : "badge-amber"
                      }`}
                    >
                      {moduleDetail.responsibility_source === "ai"
                        ? "AI Summary"
                        : "Fallback Summary"}
                    </span>
                    {moduleDetail.responsibility_provider === "openrouter" && (
                      <span className="badge badge-amber" style={{ marginLeft: 6 }}>
                        OpenRouter fallback
                      </span>
                    )}
                    <p style={{ marginTop: 8 }}>{moduleDetail.responsibility}</p>
                  </div>

                  <div className="pre-box" style={{ marginBottom: 12 }}>
                    <strong>Blast Radius ({blastList.length} affected module(s)):</strong>{" "}
                    {blastList.length ? blastList.join(", ") : "No downstream callers"}
                  </div>

                  <h4 style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <ArrowUpRight size={15} color="#6f9fd8" /> Depends On ({moduleDetail.depends_on.length})
                  </h4>
                  {moduleDetail.depends_on.length ? (
                    <ul>
                      {moduleDetail.depends_on.map((d) => (
                        <li key={d.module}>
                          <strong>{d.module}</strong> ({d.weight} import{d.weight > 1 ? "s" : ""})
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="muted">No outgoing internal dependencies.</div>
                  )}

                  <h4 style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <ArrowDownLeft size={15} color="#6fbf9b" /> Depended By ({moduleDetail.depended_by.length})
                  </h4>
                  {moduleDetail.depended_by.length ? (
                    <ul>
                      {moduleDetail.depended_by.map((d) => (
                        <li key={d.module}>
                          <strong>{d.module}</strong> ({d.weight} import{d.weight > 1 ? "s" : ""})
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="muted">No incoming internal dependencies.</div>
                  )}

                  <h4>Files ({moduleDetail.file_count})</h4>
                  <div className="scroll-list" style={{ maxHeight: 200 }}>
                    {moduleDetail.files.map((f) => (
                      <div key={f} style={{ fontFamily: "monospace", fontSize: "0.82rem", padding: "2px 0" }}>
                        {f}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="muted">Select a module to inspect dependencies and blast radius.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. FEATURE MAP TAB */}
      {subTab === "features" && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>RepoLens Feature Map</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            Six horizontal lanes describing RepoLens itself: Blue (feature), Yellow (capability), Red (error/edge-case handled). Click any node for details.
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {REPOLENS_FEATURE_LANES.map((lane, lIdx) => (
              <motion.div
                key={lane.id}
                initial={{ opacity: 0, x: -18 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: lIdx * 0.06, duration: 0.3 }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                  padding: "10px 12px",
                  background: "var(--elevated)",
                  borderRadius: 12,
                  border: "1px solid var(--border)",
                }}
              >
                {lane.nodes.map((node, nIdx) => {
                  const cls =
                    node.kind === "blue"
                      ? "badge-blue"
                      : node.kind === "yellow"
                      ? "badge-yellow"
                      : "badge-red";
                  return (
                    <React.Fragment key={node.id}>
                      {nIdx > 0 && <span className="muted">→</span>}
                      <button
                        type="button"
                        className={`badge ${cls}`}
                        style={{ cursor: "pointer", padding: "5px 11px", fontSize: "0.8rem" }}
                        onClick={() => setSelectedFeatureNode(node)}
                      >
                        {node.label}
                      </button>
                    </React.Fragment>
                  );
                })}
                <span style={{ flex: 1, borderBottom: "1px dotted var(--muted)", minWidth: 24 }} />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onNavigateTab(lane.targetTab)}
                >
                  Open {lane.targetLabel} →
                </button>
              </motion.div>
            ))}
          </div>

          {selectedFeatureNode && (
            <div className="pre-box" style={{ marginTop: 14 }}>
              <strong>{selectedFeatureNode.label}:</strong> {selectedFeatureNode.description}
            </div>
          )}
        </div>
      )}

      {/* 4. HOW REPOLENS WORKS TAB */}
      {subTab === "how" && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>How RepoLens Works</h3>
          <p className="muted">
            Deterministic git &amp; AST pipelines run locally first; AI is strictly grounded on indexed evidence with SQLite caching.
          </p>
          <svg width="100%" viewBox="0 0 920 170" style={{ marginTop: 10 }}>
            {[
              { x: 20, label: "React UI", sub: "3D + DAG + Chat" },
              { x: 205, label: "FastAPI", sub: "REST + SSE" },
              { x: 390, label: "Git Bare Clone", sub: "Commits + AST" },
              { x: 575, label: "SQLite Cache", sub: "Repos + Prompts" },
              { x: 760, label: "Gemini / OpenRouter", sub: "Grounded JSON" },
            ].map((box, idx, arr) => (
              <g key={box.label}>
                <rect
                  x={box.x}
                  y={42}
                  width={145}
                  height={76}
                  rx={12}
                  fill="rgba(255,255,255,0.045)"
                  stroke="rgba(139,123,216,0.45)"
                  strokeWidth={1.5}
                />
                <text x={box.x + 72} y={76} textAnchor="middle" fill="#ece9f7" fontSize="13" fontWeight="700">
                  {box.label}
                </text>
                <text x={box.x + 72} y={96} textAnchor="middle" fill="#a7a3bd" fontSize="10.5">
                  {box.sub}
                </text>
                {idx < arr.length - 1 && (
                  <g>
                    <line
                      x1={box.x + 145}
                      y1={80}
                      x2={arr[idx + 1].x}
                      y2={80}
                      stroke="#6f9fd8"
                      strokeWidth={2}
                      strokeDasharray="6 4"
                      className="flow-pulse-line"
                    />
                    <circle cy={80} r={4} fill="#dcc27a">
                      <animate
                        attributeName="cx"
                        from={box.x + 148}
                        to={arr[idx + 1].x - 3}
                        dur="1.8s"
                        repeatCount="indefinite"
                      />
                    </circle>
                  </g>
                )}
              </g>
            ))}
          </svg>
        </div>
      )}

      {/* 5. FORK & CLONE TAB */}
      {subTab === "fork" && contribute && (
        <div className="split-grid">
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Clone, Fork &amp; Run</h3>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}>
              <code className="pre-box" style={{ flex: 1, padding: "8px 10px" }}>
                {contribute.clone_command}
              </code>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => copyText(contribute.clone_command)}
              >
                {copiedCmd === contribute.clone_command ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>

            <h4>Fork &amp; Branch Steps</h4>
            <div className="pre-box" style={{ marginBottom: 12 }}>
              {(contribute.fork_steps || []).join("\n")}
            </div>

            <h4>Detected Run Commands</h4>
            <div className="pre-box" style={{ marginBottom: 12 }}>
              {(contribute.run_commands || []).join("\n")}
            </div>

            <h4>License Notice</h4>
            <div className="pre-box">
              <div>
                <strong>{contribute.license_notice?.name}:</strong>{" "}
                {contribute.license_notice?.obligations}
              </div>
              <div className="muted" style={{ marginTop: 6, fontSize: "0.78rem" }}>
                {contribute.license_notice?.disclaimer}
              </div>
            </div>
          </div>

          <div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Files to Extract / Reuse</h3>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
                {(contribute.files_to_reuse || []).map((g) => (
                  <span key={g.path} className="badge badge-teal">
                    {g.path} ({g.count})
                  </span>
                ))}
              </div>

              <h4>
                <ShieldAlert size={15} style={{ verticalAlign: "text-bottom", marginRight: 6 }} />
                Needs the Author&apos;s Approval
              </h4>
              <div className="scroll-list" style={{ maxHeight: 190, marginBottom: 12 }}>
                {(contribute.needs_approval || []).length ? (
                  contribute.needs_approval.map((item, i) => (
                    <div key={i} style={{ fontSize: "0.82rem", padding: "3px 0" }}>
                      <code>{item.path}</code> — <span className="muted">{item.reason}</span>
                    </div>
                  ))
                ) : (
                  <div className="muted">No protected governance files detected.</div>
                )}
              </div>

              <h4>Never Commit</h4>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
                {(contribute.never_commit || []).map((nc) => (
                  <span key={nc} className="badge badge-red">
                    {nc}
                  </span>
                ))}
              </div>

              <h4>Contribution Checklist</h4>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {(contribute.contribution_checklist || []).map((step, idx) => (
                  <li key={idx} style={{ fontSize: "0.85rem", marginBottom: 4 }}>
                    {step}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
