import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { GitCommit, GitMerge, ZoomIn, ZoomOut, RotateCcw, Sparkles, Info, Layers } from "lucide-react";
import { api } from "../api.js";

const LANE_COLORS = ["#7f8ac0", "#6fb0a6", "#a58fc9", "#8fa8c8", "#b49a86"];

const KIND_META = {
  feature: { color: "#dcc27a", label: "New feature", badgeClass: "badge-yellow" },
  error: { color: "#d9808a", label: "Error / fix", badgeClass: "badge-red" },
  change: { color: "#6f9fd8", label: "Change", badgeClass: "badge-blue" },
};

export default function CommitGraph({
  repoId,
  selectedSha,
  onSelectSha,
  onAskAboutCommit,
  onAskAboutRange,
  externalBranch = "",
  aiAvailable = true,
}) {
  const [graph, setGraph] = useState(null);
  const [filters, setFilters] = useState({
    branch: externalBranch || "",
    author: "",
    since: "",
    until: "",
    path: "",
  });
  const [kindFilter, setKindFilter] = useState("all");
  const [tilt3d, setTilt3d] = useState(false);

  const [detail, setDetail] = useState(null);
  const [explain, setExplain] = useState(null);
  const [explaining, setExplaining] = useState(false);

  const [rangeFrom, setRangeFrom] = useState("");
  const [rangeTo, setRangeTo] = useState("");
  const [rangeResult, setRangeResult] = useState(null);
  const [rangeLoading, setRangeLoading] = useState(false);
  const [error, setError] = useState("");

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 32, y: 36 });
  const [hoveredSha, setHoveredSha] = useState(null);
  const dragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    setFilters((prev) => ({ ...prev, branch: externalBranch || "" }));
  }, [externalBranch]);

  useEffect(() => {
    let active = true;
    setError("");
    api
      .getGraph(repoId, filters)
      .then((data) => {
        if (!active) return;
        setGraph(data);
        if (!selectedSha && data.nodes?.length) {
          onSelectSha(data.nodes[data.nodes.length - 1].sha);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [repoId, filters]);

  useEffect(() => {
    if (!selectedSha) {
      setDetail(null);
      setExplain(null);
      return;
    }
    let active = true;
    setExplain(null);
    api
      .getCommit(repoId, selectedSha)
      .then((data) => {
        if (active) setDetail(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [repoId, selectedSha]);

  const branchColors = useMemo(() => {
    const map = {};
    (graph?.branches || []).forEach((b, idx) => {
      map[b.name] = LANE_COLORS[idx % LANE_COLORS.length];
    });
    return map;
  }, [graph]);

  const branchLane = useMemo(() => {
    const map = {};
    (graph?.branches || []).forEach((b, idx) => {
      map[b.name] = idx;
    });
    return map;
  }, [graph]);

  const filteredNodes = useMemo(() => {
    const all = graph?.nodes || [];
    if (kindFilter === "all") return all;
    return all.filter((n) => (n.kind || "change") === kindFilter);
  }, [graph, kindFilter]);

  const orderedNodes = useMemo(() => [...filteredNodes].reverse(), [filteredNodes]);

  const kindStats = useMemo(() => {
    const counts = { feature: 0, error: 0, change: 0 };
    filteredNodes.forEach((n) => {
      const k = n.kind || "change";
      counts[k] = (counts[k] || 0) + 1;
    });
    const total = Math.max(1, filteredNodes.length);
    return {
      ...counts,
      total: filteredNodes.length,
      featurePct: Math.round((counts.feature / total) * 100),
      errorPct: Math.round((counts.error / total) * 100),
      changePct: Math.round((counts.change / total) * 100),
    };
  }, [filteredNodes]);

  const dagLayout = useMemo(() => {
    const nodes = filteredNodes;
    const nodeSet = new Set(nodes.map((n) => n.sha));
    const edges = (graph?.edges || []).filter(
      (e) => nodeSet.has(e.source) && nodeSet.has(e.target)
    );
    const pos = {};
    const stepX = 68;
    const stepY = 56;

    nodes.forEach((n, idx) => {
      const primary = n.branches[0];
      const lane = branchLane[primary] ?? 0;
      const meta = KIND_META[n.kind || "change"] || KIND_META.change;
      pos[n.sha] = {
        x: idx * stepX + 34,
        y: lane * stepY + 46,
        laneColor: branchColors[primary] || "#7f8ac0",
        dotColor: meta.color,
        node: n,
      };
    });

    return { pos, edges };
  }, [filteredNodes, graph, branchLane, branchColors]);

  async function handleExplainCommit() {
    if (!selectedSha) return;
    setExplaining(true);
    setError("");
    try {
      const res = await api.explainCommit(repoId, selectedSha);
      setExplain(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setExplaining(false);
    }
  }

  async function handleExplainRange(mergeSha = null) {
    setRangeLoading(true);
    setError("");
    try {
      const payload = mergeSha
        ? { branch_merge_sha: mergeSha }
        : { from_sha: rangeFrom || null, to_sha: rangeTo };
      const res = await api.explainRange(repoId, payload);
      setRangeResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setRangeLoading(false);
    }
  }

  function handleMouseDown(e) {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  }

  function handleMouseMove(e) {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  }

  function handleMouseUp() {
    dragRef.current.active = false;
  }

  const detailKind = KIND_META[detail?.kind || "change"] || KIND_META.change;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
    >
      {error && <div className="error-banner">{error}</div>}

      <div className="card">
        <div className="filters-row">
          <select
            className="select"
            value={filters.branch}
            onChange={(e) => setFilters({ ...filters, branch: e.target.value })}
          >
            <option value="">All branches</option>
            {(graph?.branches || []).map((b) => (
              <option key={b.name} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>
          <input
            className="input"
            placeholder="Filter author…"
            value={filters.author}
            onChange={(e) => setFilters({ ...filters, author: e.target.value })}
          />
          <input
            className="input"
            placeholder="Filter file path…"
            value={filters.path}
            onChange={(e) => setFilters({ ...filters, path: e.target.value })}
          />
          <input
            className="input"
            type="date"
            value={filters.since}
            onChange={(e) => setFilters({ ...filters, since: e.target.value })}
            title="Since date"
          />
          <input
            className="input"
            type="date"
            value={filters.until}
            onChange={(e) => setFilters({ ...filters, until: e.target.value })}
            title="Until date"
          />
        </div>

        {/* Kind Filter Chips + Legend + Stat Strip */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              { id: "all", label: `All (${graph?.nodes?.length || 0})` },
              { id: "feature", label: "New features", dot: KIND_META.feature.color },
              { id: "error", label: "Errors & fixes", dot: KIND_META.error.color },
              { id: "change", label: "Changes", dot: KIND_META.change.color },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                className={`btn btn-sm ${kindFilter === chip.id ? "" : "btn-secondary"}`}
                onClick={() => setKindFilter(chip.id)}
              >
                {chip.dot && (
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      background: chip.dot,
                      display: "inline-block",
                    }}
                  />
                )}
                {chip.label}
              </button>
            ))}
          </div>

          <div
            className="muted"
            style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", fontSize: "0.78rem" }}
            title="Classified from commit messages and file changes; heuristic, not AI"
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <span style={{ width: 9, height: 9, borderRadius: "50%", background: KIND_META.change.color }} />
              Blue: change / feature name
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <span style={{ width: 9, height: 9, borderRadius: "50%", background: KIND_META.error.color }} />
              Red: error or fix
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <span style={{ width: 9, height: 9, borderRadius: "50%", background: KIND_META.feature.color }} />
              Yellow: new feature
            </span>
            <Info size={13} />
          </div>
        </div>

        <div className="muted" style={{ marginTop: 10, fontSize: "0.8rem" }}>
          Showing {kindStats.total} commit(s) · Features: <strong>{kindStats.feature}</strong> ({kindStats.featurePct}%) · Errors/Fixes: <strong>{kindStats.error}</strong> ({kindStats.errorPct}%) · Changes: <strong>{kindStats.change}</strong> ({kindStats.changePct}%)
        </div>
      </div>

      {/* Interactive Pan/Zoom SVG Commit DAG */}
      <div
        className={`dag-canvas-wrap ${tilt3d ? "dag-tilt-3d" : ""}`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        style={{ cursor: "grab" }}
      >
        <div className="dag-toolbar">
          <button
            className={`btn btn-sm ${tilt3d ? "" : "btn-secondary"}`}
            onClick={() => setTilt3d((v) => !v)}
            title="Toggle 3D perspective tilt"
          >
            <Layers size={14} /> 3D Tilt
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.2).toFixed(2)))}
            title="Zoom in"
          >
            <ZoomIn size={14} />
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.2).toFixed(2)))}
            title="Zoom out"
          >
            <ZoomOut size={14} />
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setZoom(1);
              setPan({ x: 32, y: 36 });
            }}
            title="Reset view"
          >
            <RotateCcw size={14} />
          </button>
        </div>

        <svg width="100%" height="100%">
          <defs>
            <filter id="nodeGlow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {dagLayout.edges.map((e) => {
              const src = dagLayout.pos[e.source];
              const dst = dagLayout.pos[e.target];
              if (!src || !dst) return null;
              const mx = (src.x + dst.x) / 2;
              const d = `M ${src.x} ${src.y} C ${mx} ${src.y}, ${mx} ${dst.y}, ${dst.x} ${dst.y}`;
              const isHighlighted =
                hoveredSha === e.source ||
                hoveredSha === e.target ||
                selectedSha === e.source;
              return (
                <path
                  key={e.id}
                  d={d}
                  fill="none"
                  className={selectedSha === e.source ? "dag-edge-flow" : ""}
                  stroke={isHighlighted ? "#ece9f7" : src.laneColor}
                  strokeWidth={isHighlighted ? 2.4 : 1.5}
                  strokeOpacity={isHighlighted ? 0.9 : 0.45}
                />
              );
            })}

            {Object.values(dagLayout.pos).map(({ x, y, dotColor, node }) => {
              const isSel = selectedSha === node.sha;
              const isHov = hoveredSha === node.sha;
              return (
                <g
                  key={node.sha}
                  transform={`translate(${x}, ${y})`}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredSha(node.sha)}
                  onMouseLeave={() => setHoveredSha(null)}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    onSelectSha(node.sha);
                  }}
                >
                  {node.feature_group_start && node.feature_name && (
                    <g transform="translate(0, -24)">
                      <rect
                        x={-34}
                        y={-10}
                        width={68}
                        height={15}
                        rx={7}
                        fill="rgba(111, 159, 216, 0.22)"
                        stroke="rgba(111, 159, 216, 0.55)"
                        strokeWidth={0.9}
                      />
                      <text
                        y={1}
                        textAnchor="middle"
                        fill="#ece9f7"
                        fontSize="8.5"
                        fontWeight="600"
                      >
                        {node.feature_name.slice(0, 11)}
                      </text>
                    </g>
                  )}

                  {(isSel || isHov) && (
                    <circle
                      r={13}
                      fill={dotColor}
                      fillOpacity={0.2}
                      stroke={dotColor}
                      strokeWidth={1.2}
                    />
                  )}
                  <circle
                    r={node.is_merge ? 8 : 6.5}
                    fill={node.is_merge ? "var(--bg)" : dotColor}
                    stroke={isSel ? "var(--text)" : dotColor}
                    strokeWidth={node.is_merge ? 3 : 1.8}
                    filter="url(#nodeGlow)"
                  />
                  <text
                    y={20}
                    textAnchor="middle"
                    fill="var(--muted)"
                    fontSize="9.5"
                    fontFamily="monospace"
                  >
                    {node.short_sha}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <div className="split-grid">
        <div className="card">
          <h3 style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <GitCommit size={18} color="#8b7bd8" /> Commit Timeline
          </h3>
          <div className="scroll-list">
            {orderedNodes.map((node) => {
              const meta = KIND_META[node.kind || "change"] || KIND_META.change;
              return (
                <div
                  key={node.sha}
                  className={`commit-row ${selectedSha === node.sha ? "selected" : ""}`}
                  onClick={() => onSelectSha(node.sha)}
                  onMouseEnter={() => setHoveredSha(node.sha)}
                  onMouseLeave={() => setHoveredSha(null)}
                >
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: node.is_merge ? "var(--bg)" : meta.color,
                      border: `2px solid ${meta.color}`,
                      flexShrink: 0,
                    }}
                  />
                  <span className="sha-pill">{node.short_sha}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        fontWeight: 500,
                      }}
                    >
                      {node.message}
                    </div>
                    <div className="muted" style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <span>{node.author} · {node.date.slice(0, 10)}</span>
                      <span className={`badge ${meta.badgeClass}`}>{meta.label}</span>
                      {node.feature_name && (
                        <span className="badge badge-blue">{node.feature_name}</span>
                      )}
                      {node.is_merge && (
                        <span className="badge badge-purple">
                          <GitMerge size={11} /> merge
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {!orderedNodes.length && (
              <div className="muted">No commits match the current filters.</div>
            )}
          </div>
        </div>

        <div>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Commit Inspector</h3>
            {detail ? (
              <div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
                  <span className="sha-pill">{detail.sha.slice(0, 12)}</span>
                  <span className={`badge ${detailKind.badgeClass}`}>{detailKind.label}</span>
                  {detail.feature_name && (
                    <span className="badge badge-blue">{detail.feature_name}</span>
                  )}
                </div>
                <div className="muted" style={{ fontSize: "0.78rem", marginBottom: 6 }}>
                  {detail.author} · {detail.date.slice(0, 19).replace("T", " ")} · Rule: {detail.kind_reason}
                </div>
                <p style={{ fontWeight: 600, marginBottom: 8 }}>{detail.message}</p>
                <div className="muted" style={{ marginBottom: 10 }}>
                  Parents:{" "}
                  {detail.parents.length
                    ? detail.parents.map((p) => p.slice(0, 7)).join(", ")
                    : "(root commit)"}
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                  <button
                    className="btn btn-sm"
                    onClick={handleExplainCommit}
                    disabled={explaining}
                  >
                    <Sparkles size={13} />
                    {explaining ? "Explaining…" : "Explain Commit"}
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => setRangeFrom(detail.sha)}
                  >
                    Set Range From
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => setRangeTo(detail.sha)}
                  >
                    Set Range To
                  </button>
                  {detail.parents.length > 1 && (
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleExplainRange(detail.sha)}
                      disabled={rangeLoading}
                    >
                      Explain Merge
                    </button>
                  )}
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => onAskAboutCommit(detail.sha)}
                  >
                    Ask Chat
                  </button>
                </div>

                {!aiAvailable && !explain && (
                  <div className="muted" style={{ marginBottom: 10, fontSize: "0.78rem" }}>
                    AI assistant configuration required for LLM explanations; deterministic git summaries remain available.
                  </div>
                )}

                {explain && (
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ marginBottom: 6, display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <span
                        className={`badge ${
                          explain.source === "ai" ? "badge-teal" : "badge-amber"
                        }`}
                      >
                        {explain.source === "ai"
                          ? "AI Explanation"
                          : "AI assistant configuration required · Fallback"}
                      </span>
                      {explain.provider === "openrouter" && (
                        <span className="badge badge-amber">OpenRouter fallback</span>
                      )}
                    </div>
                    <div className="pre-box">{explain.explanation}</div>
                    {explain.not_analyzed?.length > 0 && (
                      <div className="muted" style={{ marginTop: 6 }}>
                        Not analyzed: {explain.not_analyzed.join(", ")}
                      </div>
                    )}
                  </div>
                )}

                <h4 style={{ marginBottom: 6 }}>
                  Changed Files ({detail.files.length}
                  {detail.files_truncated ? "+" : ""})
                </h4>
                <div className="scroll-list" style={{ maxHeight: 220 }}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Path</th>
                        <th>Status</th>
                        <th>+/-</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.files.map((f) => (
                        <tr key={f.path}>
                          <td style={{ fontFamily: "monospace" }}>{f.path}</td>
                          <td>{f.status}</td>
                          <td>
                            <span style={{ color: "var(--success)" }}>+{f.additions}</span>{" "}
                            <span style={{ color: "var(--error)" }}>-{f.deletions}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="muted">Select a commit from the timeline or DAG to inspect it.</div>
            )}
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Range Summary</h3>
            <div className="filters-row">
              <input
                className="input"
                placeholder="From SHA (optional)"
                value={rangeFrom}
                onChange={(e) => setRangeFrom(e.target.value)}
              />
              <input
                className="input"
                placeholder="To SHA"
                value={rangeTo}
                onChange={(e) => setRangeTo(e.target.value)}
              />
              <button
                className="btn btn-sm"
                disabled={!rangeTo || rangeLoading}
                onClick={() => handleExplainRange(null)}
              >
                {rangeLoading ? "Summarizing…" : "Explain Range"}
              </button>
              {rangeTo && (
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => onAskAboutRange(rangeFrom, rangeTo)}
                >
                  Ask Chat
                </button>
              )}
            </div>
            {rangeResult && (
              <div>
                <div style={{ marginBottom: 6 }}>
                  <span
                    className={`badge ${
                      rangeResult.source === "ai" ? "badge-teal" : "badge-amber"
                    }`}
                  >
                    {rangeResult.source === "ai"
                      ? "AI Summary"
                      : "AI assistant configuration required · Fallback"}
                  </span>
                  {rangeResult.provider === "openrouter" && (
                    <span className="badge badge-amber" style={{ marginLeft: 6 }}>
                      OpenRouter fallback
                    </span>
                  )}
                  <span className="muted" style={{ marginLeft: 8 }}>
                    {rangeResult.commits?.length || 0} commit(s)
                  </span>
                </div>
                <div className="pre-box">{rangeResult.summary}</div>
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
