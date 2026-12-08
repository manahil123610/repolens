import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Boxes, ArrowUpRight, ArrowDownLeft } from "lucide-react";
import { api } from "../api.js";
import Architecture3D from "./Architecture3D.jsx";

export default function ArchitectureView({ repoId, onAskAboutModule }) {
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setError("");
    api
      .getModules(repoId)
      .then((res) => {
        if (!active) return;
        setData(res);
        if (res.modules?.length && !selected) {
          setSelected(res.modules[0].name);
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
    if (!selected) {
      setDetail(null);
      return;
    }
    let active = true;
    api
      .getModuleDetail(repoId, selected)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [repoId, selected]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
    >
      {error && <div className="error-banner">{error}</div>}

      {data?.modules?.length > 0 && (
        <Architecture3D
          modules={data.modules}
          edges={data.edges || []}
          selectedModule={selected}
          onSelectModule={setSelected}
        />
      )}

      <div className="split-grid">
        <div className="card">
          <h3 style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <Boxes size={18} color="#6f9fd8" />
            Modules ({data?.modules?.length || 0}) · {data?.edges?.length || 0} Dependency Edge(s)
          </h3>
          <div className="modules-grid">
            {(data?.modules || []).map((mod) => {
              const outCount = (data?.edges || []).filter((e) => e.source === mod.name).length;
              const inCount = (data?.edges || []).filter((e) => e.target === mod.name).length;
              return (
                <div
                  key={mod.name}
                  className={`module-card ${selected === mod.name ? "selected" : ""}`}
                  onClick={() => setSelected(mod.name)}
                >
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>{mod.name}</div>
                  <div className="muted">{mod.file_count} file(s)</div>
                  <div className="muted" style={{ marginTop: 6 }}>
                    <span style={{ color: "#6f9fd8" }}>→ {outCount} deps</span> ·{" "}
                    <span style={{ color: "#6fbf9b" }}>← {inCount} callers</span>
                  </div>
                </div>
              );
            })}
          </div>

          {(data?.edges || []).length > 0 && (
            <div style={{ marginTop: 16 }}>
              <h4>Detected Dependency Edges</h4>
              <table className="table">
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>Target</th>
                    <th>Weight</th>
                  </tr>
                </thead>
                <tbody>
                  {data.edges.map((e) => (
                    <tr key={`${e.source}-${e.target}`}>
                      <td>{e.source}</td>
                      <td style={{ color: "#6f9fd8" }}>{e.target}</td>
                      <td>{e.weight}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Module Inspector</h3>
          {detail ? (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <h4 style={{ margin: 0 }}>{detail.name}</h4>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => onAskAboutModule(detail.name)}
                >
                  Ask Chat
                </button>
              </div>
              <div style={{ margin: "10px 0" }}>
                <span
                  className={`badge ${
                    detail.responsibility_source === "ai" ? "badge-teal" : "badge-amber"
                  }`}
                >
                  {detail.responsibility_source === "ai"
                    ? "AI Summary"
                    : "Fallback Summary (AI assistant configuration required)"}
                </span>
                <p style={{ marginTop: 8 }}>{detail.responsibility}</p>
              </div>

              <h4 style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <ArrowUpRight size={15} color="#6f9fd8" /> Depends On ({detail.depends_on.length})
              </h4>
              {detail.depends_on.length ? (
                <ul>
                  {detail.depends_on.map((d) => (
                    <li key={d.module}>
                      <strong>{d.module}</strong> ({d.weight} import{d.weight > 1 ? "s" : ""})
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="muted">No outgoing internal dependencies.</div>
              )}

              <h4 style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <ArrowDownLeft size={15} color="#6fbf9b" /> Depended By ({detail.depended_by.length})
              </h4>
              {detail.depended_by.length ? (
                <ul>
                  {detail.depended_by.map((d) => (
                    <li key={d.module}>
                      <strong>{d.module}</strong> ({d.weight} import{d.weight > 1 ? "s" : ""})
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="muted">No incoming internal dependencies.</div>
              )}

              <h4>Files ({detail.file_count})</h4>
              <div className="scroll-list" style={{ maxHeight: 220 }}>
                {detail.files.map((f) => (
                  <div key={f} style={{ fontFamily: "monospace", fontSize: "0.84rem", padding: "2px 0" }}>
                    {f}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="muted">Select a module to inspect its dependencies and files.</div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
