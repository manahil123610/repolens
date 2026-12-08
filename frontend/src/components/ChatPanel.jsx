import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Bot, Send, AlertTriangle, FileCode, GitCommit } from "lucide-react";
import { api } from "../api.js";

function renderFormattedMessage(text) {
  const parts = String(text || "").split(/(```[\s\S]*?```)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("```") && part.endsWith("```")) {
      const inner = part.replace(/^```[^\n]*\n?/, "").replace(/```$/, "");
      return (
        <pre key={idx} className="chat-code">
          <code>{inner}</code>
        </pre>
      );
    }
    return (
      <div key={idx} style={{ whiteSpace: "pre-wrap" }}>
        {part}
      </div>
    );
  });
}

export default function ChatPanel({
  repoId,
  initialScope,
  onJumpToCommit,
  aiAvailable = true,
  modules = [],
}) {
  const [scopeType, setScopeType] = useState(initialScope?.type || "unscoped");
  const [sha, setSha] = useState(initialScope?.sha || "");
  const [fromSha, setFromSha] = useState(initialScope?.from_sha || "");
  const [toSha, setToSha] = useState(initialScope?.to_sha || "");
  const [moduleName, setModuleName] = useState(initialScope?.module || "");
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastFailedQuestion, setLastFailedQuestion] = useState("");

  useEffect(() => {
    if (!initialScope) return;
    setScopeType(initialScope.type || "unscoped");
    setSha(initialScope.sha || "");
    setFromSha(initialScope.from_sha || "");
    setToSha(initialScope.to_sha || "");
    setModuleName(initialScope.module || "");
  }, [initialScope]);

  const suggestedQuestions = [
    "Which files changed most recently?",
    "Summarize the latest commits and authors.",
    modules[0]?.name
      ? `What is the ${modules[0].name} module responsible for?`
      : "Which modules exist in this repository?",
    "Why was the database engine chosen? (tests insufficient-info guard)",
  ];

  async function submitQuestion(textToAsk) {
    const q = (textToAsk ?? question).trim();
    if (!q || loading) return;
    setLoading(true);
    setError("");
    setLastFailedQuestion("");

    const scope = { type: scopeType };
    if (scopeType === "commit") scope.sha = sha;
    if (scopeType === "range") {
      scope.from_sha = fromSha || null;
      scope.to_sha = toSha;
    }
    if (scopeType === "module") scope.module = moduleName;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);

    try {
      const res = await api.askChat(repoId, q, scope, { signal: controller.signal });
      setHistory((prev) => [{ q, scopeType, res }, ...prev]);
      if (!textToAsk) setQuestion("");
    } catch (err) {
      setLastFailedQuestion(q);
      if (err.name === "AbortError") {
        setError("Request timed out after 60 s. You can retry below.");
      } else {
        setError(err.message || "Chat request failed.");
      }
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  }

  function handleAsk(e) {
    e.preventDefault();
    submitQuestion();
  }

  return (
    <motion.div
      className="chat-workspace"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
    >
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <Bot size={20} color="#6f9fd8" /> Grounded Repository Intelligence
          </h3>
          {!aiAvailable && (
            <span className="badge badge-amber">
              <AlertTriangle size={12} /> AI assistant configuration required
            </span>
          )}
        </div>
        <p className="muted" style={{ marginTop: 6 }}>
          Answers are strictly grounded in indexed commits, diffs, and files. Non-existent SHAs or file paths are automatically dropped.
        </p>

        {!aiAvailable && (
          <div className="pre-box" style={{ marginBottom: 14, borderColor: "rgba(245,158,11,0.4)" }}>
            <strong>AI assistant configuration required:</strong> Configure <code>GEMINI_API_KEY</code> on the backend to enable LLM synthesis. Deterministic grounded search remains active below.
          </div>
        )}

        {error && (
          <div className="error-banner" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <span>{error}</span>
            {lastFailedQuestion && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => submitQuestion(lastFailedQuestion)}
              >
                Retry
              </button>
            )}
          </div>
        )}

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          {suggestedQuestions.map((sq) => (
            <button
              key={sq}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => submitQuestion(sq)}
              disabled={loading}
            >
              {sq}
            </button>
          ))}
        </div>

        <form onSubmit={handleAsk}>
          <div className="filters-row">
            <select
              className="select"
              value={scopeType}
              onChange={(e) => setScopeType(e.target.value)}
            >
              <option value="unscoped">Unscoped (search whole repo)</option>
              <option value="commit">Commit scope</option>
              <option value="range">Range scope</option>
              <option value="module">Module scope</option>
            </select>

            {scopeType === "commit" && (
              <input
                className="input"
                placeholder="Commit SHA…"
                value={sha}
                onChange={(e) => setSha(e.target.value)}
              />
            )}
            {scopeType === "range" && (
              <>
                <input
                  className="input"
                  placeholder="From SHA (optional)"
                  value={fromSha}
                  onChange={(e) => setFromSha(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="To SHA…"
                  value={toSha}
                  onChange={(e) => setToSha(e.target.value)}
                />
              </>
            )}
            {scopeType === "module" && (
              <input
                className="input"
                placeholder="Module name…"
                value={moduleName}
                onChange={(e) => setModuleName(e.target.value)}
              />
            )}
          </div>

          <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
            <input
              className="input"
              placeholder="Ask a question about this repository…"
              value={question}
              disabled={loading}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <button className="btn" type="submit" disabled={loading || !question.trim()}>
              <Send size={15} />
              {loading ? "Analyzing…" : "Ask"}
            </button>
          </div>
        </form>

        {loading && (
          <div style={{ marginBottom: 14 }}>
            <div className="ai-loader">
              <span className="ai-loader-dot" />
              <span className="ai-loader-dot" />
              <span className="ai-loader-dot" />
              <span>Retrieving grounded repository evidence…</span>
            </div>
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <AnimatePresence>
            {history.map((item, idx) => (
              <motion.div
                key={`${item.q}-${history.length - idx}`}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24 }}
                style={{ display: "flex", flexDirection: "column", gap: 8 }}
              >
                <div className="chat-bubble chat-bubble-user">
                  <div style={{ fontWeight: 600 }}>{item.q}</div>
                  <div className="muted" style={{ fontSize: "0.74rem", marginTop: 2 }}>
                    Scope: {item.scopeType}
                  </div>
                </div>

                <div className="chat-bubble">
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                    <span className="badge badge-cyan">Grounded Response</span>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {item.res.provider && (
                        <span className={`badge ${item.res.provider === "openrouter" ? "badge-amber" : "badge-teal"}`}>
                          {item.res.provider === "openrouter" ? "OpenRouter fallback" : "Gemini"}
                        </span>
                      )}
                      {item.res.insufficient && (
                        <span className="badge badge-red">Insufficient evidence</span>
                      )}
                      {item.res.label && (
                        <span className="badge badge-amber">{item.res.label}</span>
                      )}
                    </div>
                  </div>
                  {item.res.llm_error && (
                    <div
                      className="badge badge-amber"
                      style={{ display: "inline-flex", marginBottom: 10, padding: "8px 12px", fontSize: "0.82rem" }}
                    >
                      {item.res.llm_error.message}
                    </div>
                  )}
                  <div className="pre-box">{renderFormattedMessage(item.res.answer)}</div>
                  {item.res.references?.length > 0 && (
                    <div style={{ marginTop: 10, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <span className="muted">Verified citations:</span>
                      {item.res.references.map((r, rIdx) =>
                        r.type === "commit" ? (
                          <button
                            key={rIdx}
                            className="sha-pill"
                            style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}
                            onClick={() => onJumpToCommit(r.value)}
                          >
                            <GitCommit size={12} /> {r.label}
                          </button>
                        ) : (
                          <span key={rIdx} className="badge badge-teal">
                            <FileCode size={12} /> {r.label}
                          </span>
                        )
                      )}
                    </div>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
}
