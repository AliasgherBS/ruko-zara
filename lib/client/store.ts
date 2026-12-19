"use client";
import type { Analysis } from "../types";

// Reports live on the user's device only. Nothing is kept on a server.
const KEY = "rz:analyses:v1";

type Index = { id: string; title: string; verdictLine: string; createdAt: string; decisionType: string; flags: number }[];

function readIndex(): Index {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}

export function listAnalyses(): Index {
  return readIndex();
}

export function getAnalysis(id: string): Analysis | null {
  try { return JSON.parse(localStorage.getItem(`${KEY}:${id}`) || "null"); } catch { return null; }
}

export function saveAnalysis(a: Analysis) {
  const flags = a.findings.filter((f) => (f.category === "risk" || f.category === "missing_info") && f.status !== "dismissed" && f.verdict !== "unsupported").length;
  const entry = { id: a.id, title: a.title, verdictLine: a.verdictLine, createdAt: a.createdAt, decisionType: a.decisionType, flags };
  const idx = readIndex().filter((x) => x.id !== a.id);
  idx.unshift(entry);
  try {
    localStorage.setItem(`${KEY}:${a.id}`, JSON.stringify(a));
    localStorage.setItem(KEY, JSON.stringify(idx.slice(0, 30)));
  } catch {
    // storage full: drop the oldest saved report and try once more
    const old = idx.pop();
    if (old) localStorage.removeItem(`${KEY}:${old.id}`);
    localStorage.setItem(`${KEY}:${a.id}`, JSON.stringify(a));
    localStorage.setItem(KEY, JSON.stringify(idx));
  }
}

export function deleteAnalysis(id: string) {
  localStorage.removeItem(`${KEY}:${id}`);
  localStorage.setItem(KEY, JSON.stringify(readIndex().filter((x) => x.id !== id)));
}
