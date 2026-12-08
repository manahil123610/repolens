import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Flame, Users, Compass, GitCompare, Activity } from "lucide-react";
import { api } from "../api.js";

export default function InsightsView({ repoId, commits = [] }) {
  const [hotspots, setHotspots] = useState([]);
  const [pairs, setPairs] = useState([]);
  const [ownership, setOwnership] = useState({ modules: [], contributors: [] });
  const [learning, setLearning] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setError("");
    Promise.all([
      api.getHotspots(repoId),
      api.getCoChange(repoId),
      api.getOwnership(repoId),
      api.getLearningPath(repoId),
    ])
      .then(([hs, cc, own, lp]) => {
        if (!active) return;
        setHotspots(hs.hotspots || []);
        setPairs(cc.pairs || []);
        setOwnership(own);
        setLearning(lp.steps || []);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [repoId]);

  const activitySeries = useMemo(() => {
    const counts = {};
    commits.forEach((c) => {
      const day = (c.date || "").slice(0, 10);
      if (day) counts[day] = (counts[day] || 0) + 1;
    });
    const entries = Object.entries(counts)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14);
    const max = Math.max(1, ...entries.map(([, v]) => v));
    return { entries, max };
  }, [commits]);

  const maxHotspotCommits = Math.max(1, ...hotspots.map((h) => h.commits || 1));
  const maxContributorCommits = Math.max(
    1,
    ...(ownership.contributors || []).map((c) => c.commits || 1)
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
    >
      {error && <div className="error-banner">{error}</div>}
      <div className="insights-grid">
        <div className="card">
          <h3 style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <Activity size={18} color="#6f9fd8" /> Repository Activity
          </h3>
          {activitySeries.entries.length ? (
            <svg width="100%" height="150" viewBox="0 0 420 150">
              {activitySeries.entries.map(([day, count], idx) => {
                const barW = Math.max(14, Math.floor(390 / activitySeries.entries.length) - 6);
                const x = 15 + idx * (barW + 6);
                const h = Math.max(8, Math.round((count / activitySeries.max) * 100));
                const y = 122 - h;
                return (
                  <g key={day}>
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={h}
                      rx={4}
                      fill="url(#barGrad)"
                    />
                    <text x={x + barW / 2} y={y - 4} textAnchor="middle" fill="#ece9f7" fontSize="10">
                      {count}
                    </text>
                    <text x={x + barW / 2} y={140} textAnchor="middle" fill="#a7a3bd" fontSize="9">
                      {day.slice(5)}
                    </text>
                  </g>
                );
              })}
              <defs>
                <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6f9fd8" />
                  <stop offset="100%" stopColor="#8b7bd8" />
                </linearGradient>
              </defs>
            </svg>
          ) : (
            <div className="muted">No commit activity available.</div>
          )}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <Users size={18} color="#6fbf9b" /> Contributor Activity
          </h3>
          {(ownership.contributors || []).slice(0, 8).map((c) => {
            const pct = Math.round((c.commits / maxContributorCommits) * 100);
            return (
              <div key={c.email || c.author} style={{ marginBottom: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.84rem" }}>
                  <span>{c.author}</span>
                  <span className="muted">
                    {c.commits} commits · {c.files_touched} files
                  </span>
                </div>
                <div className="progress-bar-track" style={{ height: 6 }}>
                  <div
                    className="progress-bar-fill"
                    style={{ width: `${pct}%`, background: "linear-gradient(90deg, #8b7bd8, #6fbf9b)" }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <Flame size={18} color="#a98bd6" /> Change Hotspots
          </h3>
          {hotspots.slice(0, 10).map((h) => {
            const pct = Math.round((h.commits / maxHotspotCommits) * 100);
            return (
              <div key={h.path} style={{ marginBottom: 9 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", gap: 8 }}>
                  <span style={{ fontFamily: "monospace", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {h.path}
                  </span>
                  <span className="muted" style={{ whiteSpace: "nowrap" }}>
                    {h.commits}x · {h.churn} churn
                  </span>
                </div>
                <div className="progress-bar-track" style={{ height: 6 }}>
                  <div
                    className="progress-bar-fill"
                    style={{ width: `${pct}%`, background: "linear-gradient(90deg, #a98bd6, #6f9fd8)" }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <Compass size={18} color="#6f9fd8" /> Onboarding Learning Path
          </h3>
          {learning.map((step) => (
            <div
              key={step.module}
              style={{
                padding: "9px 0",
                borderBottom: "1px solid var(--border)",
              }}
            >
              <div>
                <strong>
                  {step.order}. {step.module}
                </strong>{" "}
                <span className="muted">({step.file_count} files)</span>
              </div>
              <div className="muted">{step.reason}</div>
              {step.entry_files?.length > 0 && (
                <div style={{ fontFamily: "monospace", fontSize: "0.79rem", color: "#6fbf9b", marginTop: 3 }}>
                  Start with: {step.entry_files.join(", ")}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="card" style={{ gridColumn: "1 / -1" }}>
          <h3 style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <GitCompare size={18} color="#6fbf9b" /> Co-Change Coupling &amp; Module Ownership
          </h3>
          <div className="split-grid">
            <div>
              {pairs.length ? (
                <table className="table">
                  <thead>
                    <tr>
                      <th>File A</th>
                      <th>File B</th>
                      <th>Co-Changes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pairs.slice(0, 10).map((p, idx) => (
                      <tr key={idx}>
                        <td style={{ fontFamily: "monospace" }}>{p.file_a}</td>
                        <td style={{ fontFamily: "monospace" }}>{p.file_b}</td>
                        <td>{p.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="muted">No repeated co-change pairs found yet.</div>
              )}
            </div>
            <div>
              <table className="table">
                <thead>
                  <tr>
                    <th>Module</th>
                    <th>Top Author</th>
                    <th>Commits</th>
                  </tr>
                </thead>
                <tbody>
                  {(ownership.modules || []).map((m) => (
                    <tr key={m.module}>
                      <td>{m.module}</td>
                      <td>{m.top_author || "—"}</td>
                      <td>{m.total_commits}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
