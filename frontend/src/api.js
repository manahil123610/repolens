const BASE = "/api";

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  health: () => request("/health"),
  healthLlm: () => request("/health/llm"),
  listRepos: () => request("/repos"),
  ingestRepo: (url) =>
    request("/repos", { method: "POST", body: JSON.stringify({ url }) }),
  getRepo: (repoId) => request(`/repos/${repoId}`),
  getGraph: (repoId, params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, v);
    });
    const q = qs.toString();
    return request(`/repos/${repoId}/graph${q ? `?${q}` : ""}`);
  },
  getCommit: (repoId, sha) => request(`/repos/${repoId}/commits/${sha}`),
  explainCommit: (repoId, sha) =>
    request(`/repos/${repoId}/commits/${sha}/explain`, { method: "POST" }),
  explainRange: (repoId, payload) =>
    request(`/repos/${repoId}/range/explain`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getModules: (repoId) => request(`/repos/${repoId}/modules`),
  getModuleDetail: (repoId, name) =>
    request(`/repos/${repoId}/modules/${encodeURIComponent(name)}`),
  askChat: (repoId, question, scope, options = {}) =>
    request(`/repos/${repoId}/chat`, {
      method: "POST",
      body: JSON.stringify({ question, scope }),
      signal: options.signal,
    }),
  getHotspots: (repoId) => request(`/repos/${repoId}/hotspots`),
  getCoChange: (repoId) => request(`/repos/${repoId}/co-change`),
  getOwnership: (repoId) => request(`/repos/${repoId}/ownership`),
  getLearningPath: (repoId) => request(`/repos/${repoId}/learning-path`),
  getOverview: (repoId) => request(`/repos/${repoId}/overview`),
  getContribute: (repoId) => request(`/repos/${repoId}/contribute`),
};

export function subscribeProgress(repoId, onUpdate, onError) {
  const es = new EventSource(`${BASE}/repos/${repoId}/progress`);
  es.addEventListener("progress", (ev) => {
    try {
      const data = JSON.parse(ev.data);
      onUpdate(data);
      if (data.status === "done" || data.status === "error") {
        es.close();
      }
    } catch {
      // ignore malformed SSE chunk
    }
  });
  es.onerror = () => {
    es.close();
    if (onError) onError();
  };
  return () => es.close();
}
