export interface FeatureNode {
  id: string;
  kind: "blue" | "yellow" | "red";
  label: string;
  description: string;
}

export interface FeatureLane {
  id: string;
  name: string;
  targetTab: "graph" | "architecture" | "chat" | "insights";
  targetLabel: string;
  nodes: FeatureNode[];
}

export const REPOLENS_FEATURE_LANES: FeatureLane[] = [
  {
    id: "repo-input",
    name: "Repository Input",
    targetTab: "graph",
    targetLabel: "Header & Graph",
    nodes: [
      {
        id: "ri-1",
        kind: "blue",
        label: "Repository Input",
        description: "Validates public GitHub URLs or local dev repositories and clones bare git history.",
      },
      {
        id: "ri-2",
        kind: "yellow",
        label: "Live progress over SSE",
        description: "Streams real-time ingestion stages (validating, cloning, commits, dependencies) via EventSource.",
      },
      {
        id: "ri-3",
        kind: "yellow",
        label: "SQLite repo cache",
        description: "Reuses already-ingested repositories immediately without re-cloning.",
      },
      {
        id: "ri-4",
        kind: "red",
        label: "Invalid URL rejected",
        description: "Returns clear HTTP 400 validation errors for malformed or unsupported URLs.",
      },
      {
        id: "ri-5",
        kind: "red",
        label: "Oversized repo rejected",
        description: "Enforces MAX_BRANCHES, MAX_COMMITS_PER_BRANCH, and MAX_REPO_MB evaluation limits.",
      },
    ],
  },
  {
    id: "commit-graph",
    name: "Commit & Branch Graph",
    targetTab: "graph",
    targetLabel: "Commit Graph",
    nodes: [
      {
        id: "cg-1",
        kind: "blue",
        label: "Commit & Branch Graph",
        description: "Builds a true parent-child commit DAG directly from Git history without AI.",
      },
      {
        id: "cg-2",
        kind: "yellow",
        label: "Filters by branch/author/date/file",
        description: "Combines branch, author, date range, file path, and commit-kind filter chips.",
      },
      {
        id: "cg-3",
        kind: "yellow",
        label: "Blue/Red/Yellow classification",
        description: "Deterministically classifies commits as new features, errors/fixes, or changes.",
      },
      {
        id: "cg-4",
        kind: "red",
        label: "Merge multi-parent edges",
        description: "Preserves and renders all parent edges on merge commits without dropping history.",
      },
    ],
  },
  {
    id: "change-explanations",
    name: "Change Explanations",
    targetTab: "graph",
    targetLabel: "Commit Inspector",
    nodes: [
      {
        id: "ce-1",
        kind: "blue",
        label: "Change Explanations",
        description: "Explains single commits or commit ranges using only real diffs and commit messages.",
      },
      {
        id: "ce-2",
        kind: "yellow",
        label: "Diff budget & truncation",
        description: "Caps diff size per file and reports unanalyzed files explicitly.",
      },
      {
        id: "ce-3",
        kind: "red",
        label: "AI unavailable fallback",
        description: "Falls back to deterministic git stat summaries when providers fail or keys are missing.",
      },
    ],
  },
  {
    id: "dependency-map",
    name: "Dependency Map",
    targetTab: "architecture",
    targetLabel: "Architecture",
    nodes: [
      {
        id: "dm-1",
        kind: "blue",
        label: "Dependency Map",
        description: "Parses Python AST, JS/TS imports, and Java packages to map real module edges.",
      },
      {
        id: "dm-2",
        kind: "yellow",
        label: "Layered & 3D blast radius",
        description: "Groups modules by dependency direction and calculates transitive callers.",
      },
      {
        id: "dm-3",
        kind: "red",
        label: "WebGL / >1200 node fallback",
        description: "Automatically falls back to 2D layered view if WebGL is unavailable or repo is huge.",
      },
    ],
  },
  {
    id: "repo-chatbot",
    name: "Ask-the-Repository Chatbot",
    targetTab: "chat",
    targetLabel: "Grounded Chat",
    nodes: [
      {
        id: "rc-1",
        kind: "blue",
        label: "Ask-the-Repository Chatbot",
        description: "Answers questions across commit, range, module, and unscoped repository evidence.",
      },
      {
        id: "rc-2",
        kind: "yellow",
        label: "Grounded answers & verified refs",
        description: "Validates every commit SHA and file path against SQLite, dropping hallucinations.",
      },
      {
        id: "rc-3",
        kind: "red",
        label: "Insufficient information answer",
        description: "Refuses to speculate on unstated 'why' questions with an exact insufficient-info message.",
      },
      {
        id: "rc-4",
        kind: "red",
        label: "Model 404 & rate-limit fallback",
        description: "Auto-tries GEMINI_MODEL_FALLBACKS, OpenRouter, and deterministic evidence fallback.",
      },
    ],
  },
  {
    id: "insights-extras",
    name: "Insights & Extras",
    targetTab: "insights",
    targetLabel: "Insights",
    nodes: [
      {
        id: "ie-1",
        kind: "blue",
        label: "Insights & Extras",
        description: "Computes activity timelines, hotspots, co-change pairs, ownership, and learning paths.",
      },
      {
        id: "ie-2",
        kind: "yellow",
        label: "Fork & Clone guidance",
        description: "Detects licenses, CODEOWNERS, lockfiles, and >80% single-author files.",
      },
      {
        id: "ie-3",
        kind: "red",
        label: "No-license default warning",
        description: "Warns when no LICENSE file is found and clarifies guidance is not legal advice.",
      },
    ],
  },
];
