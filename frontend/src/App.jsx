import React, { Suspense, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  GitBranch,
  GitCommit,
  Users,
  Boxes,
  Activity,
  MessageSquare,
  Sparkles,
  Compass,
} from "lucide-react";
import { api, subscribeProgress } from "./api.js";
import AnimatedNumber from "./components/AnimatedNumber.jsx";
import CommitGraph from "./components/CommitGraph.jsx";
import ArchitecturePage from "./components/ArchitecturePage.jsx";
import ChatPanel from "./components/ChatPanel.jsx";
import InsightsView from "./components/InsightsView.jsx";

const NeuralNetwork3D = React.lazy(() => import("./components/NeuralNetwork3D.jsx"));

const TABS = [
  { id: "graph", label: "Commit Graph", icon: GitCommit },
  { id: "architecture", label: "Architecture", icon: Boxes },
  { id: "chat", label: "Grounded Chat", icon: MessageSquare },
  { id: "insights", label: "Insights & Onboarding", icon: Compass },
];

export default function App() {
  const [urlInput, setUrlInput] = useState("");
  const [repos, setRepos] = useState([]);
  const [activeRepoId, setActiveRepoId] = useState("");
  const [selectedBranch, setSelectedBranch] = useState("");
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("graph");
  const [selectedSha, setSelectedSha] = useState("");
  const [chatScope, setChatScope] = useState(null);
  const [aiAvailable, setAiAvailable] = useState(true);
  const [llmHealth, setLlmHealth] = useState(null);
  const [overview, setOverview] = useState(null);
  const unsubRef = useRef(null);

  useEffect(() => {
    api.health().then((h) => setAiAvailable(Boolean(h.ai_available))).catch(() => {});
    const refreshLlmHealth = () => {
      api.healthLlm()
        .then((h) => setLlmHealth(h))
        .catch(() => setLlmHealth({
          gemini: "unreachable",
          openrouter: "unreachable",
          quota_exhausted: false,
          retry_after: null,
          last_provider: null,
        }));
    };
    refreshLlmHealth();
    const healthTimer = setInterval(refreshLlmHealth, 20000);
    refreshRepos();
    return () => {
      clearInterval(healthTimer);
      if (unsubRef.current) unsubRef.current();
    };
  }, []);

  useEffect(() => {
    if (!activeRepoId) {
      setOverview(null);
      return;
    }
    let active = true;
    Promise.all([
      api.getGraph(activeRepoId),
      api.getModules(activeRepoId),
      api.getOwnership(activeRepoId),
    ])
      .then(([g, m, o]) => {
        if (!active) return;
        const nodes = g.nodes || [];
        const latest = nodes.length ? nodes[nodes.length - 1].date.slice(0, 10) : "—";
        setOverview({
          commits: nodes.length,
          branches: (g.branches || []).length,
          branchList: g.branches || [],
          modules: (m.modules || []).length,
          moduleList: m.modules || [],
          contributors: (o.contributors || []).length,
          latestDate: latest,
          nodes,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeRepoId]);

  async function refreshRepos() {
    try {
      const res = await api.listRepos();
      const list = res.repos || [];
      setRepos(list);
      if (!activeRepoId) {
        const ready = list.find((r) => r.status === "ready");
        if (ready) setActiveRepoId(ready.id);
      }
    } catch {
      // ignore initial load error if backend isn't up yet
    }
  }

  async function handleIngest(e) {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setError("");
    if (unsubRef.current) {
      unsubRef.current();
      unsubRef.current = null;
    }

    try {
      const res = await api.ingestRepo(urlInput.trim());
      if (res.cached) {
        setActiveRepoId(res.repo_id);
        setSelectedBranch("");
        setProgress(null);
        refreshRepos();
        return;
      }
      setProgress({
        repo_id: res.repo_id,
        stage: "validating",
        percent: 5,
        message: "Starting ingestion…",
        status: "running",
      });
      unsubRef.current = subscribeProgress(
        res.repo_id,
        (data) => {
          setProgress(data);
          if (data.status === "done") {
            setActiveRepoId(res.repo_id);
            setSelectedSha("");
            setSelectedBranch("");
            refreshRepos();
          } else if (data.status === "error") {
            setError(data.error || "Ingestion failed.");
            refreshRepos();
          }
        },
        () => {
          setError("Lost connection to progress stream.");
        }
      );
    } catch (err) {
      setError(err.message);
    }
  }

  const activeRepo = repos.find((r) => r.id === activeRepoId);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-orb">
            <img src="/favicon.svg" alt="RepoLens logo" style={{ width: "100%", height: "100%" }} />
          </div>
          <div>
            <h1>
              Repo<span className="brand-lens">Lens</span>
            </h1>
            <p>
              <span className="pulse-dot" />
              <span>Explore • Understand • Build Better</span>
              {llmHealth && (() => {
                const quotaExhausted = Boolean(llmHealth.quota_exhausted);
                const retryAfter = Number(llmHealth.retry_after) || 0;
                const rateLimited = retryAfter > 0 && !quotaExhausted;
                const geminiStatus = llmHealth.gemini || "not_configured";
                const orStatus = llmHealth.openrouter || "not_configured";
                const geminiConfigured = geminiStatus !== "not_configured";
                const orConfigured = orStatus !== "not_configured";
                const anyConfigured = geminiConfigured || orConfigured;
                const orActive = llmHealth.last_provider === "openrouter";
                const cls = quotaExhausted || rateLimited ? "badge-amber" : anyConfigured ? "badge-teal" : "badge-red";
                let label;
                if (quotaExhausted) {
                  label = orActive
                    ? "Daily Gemini quota used up · OpenRouter active"
                    : "Daily Gemini quota used up, showing evidence-only answers";
                } else if (rateLimited) {
                  label = `Gemini rate limit reached, retry in ${retryAfter} seconds${orActive ? " · OpenRouter active" : ""}`;
                } else if (orActive) {
                  label = "LLM: OpenRouter active";
                } else if (anyConfigured) {
                  label = "LLM: Configured";
                } else {
                  label = "LLM: Offline";
                }
                const title = `Gemini: ${geminiStatus} | OpenRouter: ${orStatus}`;
                return (
                  <span className={`badge ${cls}`} title={title}>
                    {label}
                  </span>
                );
              })()}
              {!aiAvailable && (
                <span className="badge badge-amber">AI assistant configuration required</span>
              )}
            </p>
          </div>
        </div>

        <form className="ingest-form" onSubmit={handleIngest}>
          <input
            className="input"
            placeholder="https://github.com/owner/repo"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
          />
          <button className="btn" type="submit">
            <Sparkles size={15} /> Explore
          </button>
        </form>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {repos.length > 0 && (
            <select
              className="select"
              value={activeRepoId}
              onChange={(e) => {
                setActiveRepoId(e.target.value);
                setSelectedSha("");
                setSelectedBranch("");
              }}
            >
              <option value="">Select repository…</option>
              {repos
                .filter((r) => r.status === "ready")
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.owner}/{r.name} ({r.default_branch})
                  </option>
                ))}
            </select>
          )}

          {overview?.branchList?.length > 0 && (
            <select
              className="select"
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
            >
              <option value="">All branches</option>
              {overview.branchList.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </header>

      {error && <div className="error-banner">{error}</div>}

      {progress && progress.status === "running" && (
        <div className="progress-card">
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <strong>
              {progress.stage}: {progress.message}
            </strong>
            <span>{progress.percent}%</span>
          </div>
          <div className="progress-bar-track">
            <div className="progress-bar-fill" style={{ width: `${progress.percent}%` }} />
          </div>
        </div>
      )}

      <Suspense fallback={<div className="hero-3d-wrap skeleton-line" style={{ height: activeRepo ? 225 : 320 }} />}>
        <NeuralNetwork3D
          height={activeRepo ? 225 : 320}
          stats={overview ? { commits: overview.commits, modules: overview.modules } : null}
        />
      </Suspense>

      {activeRepo && overview && (
        <motion.div
          className="stats-grid"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          <div className="stat-card">
            <div className="stat-label">
              <GitCommit size={14} color="#6f9fd8" /> Total Commits
            </div>
            <div className="stat-value">
              <AnimatedNumber value={overview.commits} />
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">
              <GitBranch size={14} color="#8b7bd8" /> Total Branches
            </div>
            <div className="stat-value">
              <AnimatedNumber value={overview.branches} />
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">
              <Users size={14} color="#6fbf9b" /> Contributors
            </div>
            <div className="stat-value">
              <AnimatedNumber value={overview.contributors} />
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">
              <Boxes size={14} color="#a98bd6" /> Modules
            </div>
            <div className="stat-value">
              <AnimatedNumber value={overview.modules} />
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">
              <Activity size={14} color="#7f8ac0" /> Latest Activity
            </div>
            <div className="stat-value" style={{ fontSize: "1.2rem", paddingTop: 4 }}>
              {overview.latestDate}
            </div>
          </div>
        </motion.div>
      )}

      {activeRepo ? (
        <>
          <div className="tabs">
            {TABS.map((t) => {
              const Icon = t.icon;
              const isActive = tab === t.id;
              return (
                <button
                  key={t.id}
                  className={`tab ${isActive ? "active" : ""}`}
                  onClick={() => setTab(t.id)}
                >
                  {isActive && (
                    <motion.span
                      layoutId="activeTab"
                      className="tab-indicator"
                      transition={{ type: "spring", stiffness: 360, damping: 30 }}
                    />
                  )}
                  <Icon size={15} />
                  {t.label}
                </button>
              );
            })}
          </div>

          {tab === "graph" && (
            <CommitGraph
              repoId={activeRepo.id}
              selectedSha={selectedSha}
              onSelectSha={setSelectedSha}
              externalBranch={selectedBranch}
              aiAvailable={aiAvailable}
              onAskAboutCommit={(sha) => {
                setChatScope({ type: "commit", sha });
                setTab("chat");
              }}
              onAskAboutRange={(from_sha, to_sha) => {
                setChatScope({ type: "range", from_sha, to_sha });
                setTab("chat");
              }}
            />
          )}

          {tab === "architecture" && (
            <ArchitecturePage
              repoId={activeRepo.id}
              onNavigateTab={(target) => setTab(target)}
              onAskAboutModule={(module) => {
                setChatScope({ type: "module", module });
                setTab("chat");
              }}
            />
          )}

          {tab === "chat" && (
            <ChatPanel
              repoId={activeRepo.id}
              initialScope={chatScope}
              aiAvailable={aiAvailable}
              modules={overview?.moduleList || []}
              onJumpToCommit={(sha) => {
                setSelectedSha(sha);
                setTab("graph");
              }}
            />
          )}

          {tab === "insights" && (
            <InsightsView repoId={activeRepo.id} commits={overview?.nodes || []} />
          )}
        </>
      ) : (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Ready for Repository Intelligence</h3>
          <p className="muted">
            Paste any public GitHub repository URL above (within evaluation limits) to inspect its 3D module architecture, commit DAG, hotspots, and grounded Q&amp;A.
          </p>
        </div>
      )}
    </div>
  );
}
