"use client";
import { useEffect, useState } from "react";
import { STAGES, type StageName } from "@/lib/types";
import { Clock } from "./Clock";

export type StageState = { status: "pending" | "running" | "done" | "failed"; detail?: string };

const WHAT: Record<StageName, string> = {
  Ingest: "Taking it in",
  Normalise: "Reading every page",
  Extract: "Pulling out the terms that matter",
  Resolve: "Finding every quote in your file",
  Analyse: "Looking for gaps and catches",
  Verify: "Challenging each flag against its quote",
  Report: "Laying it out",
};

export function Progress({ states, filename, startedAt }: { states: Record<StageName, StageState>; filename: string; startedAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const secs = Math.max(0, Math.round((now - startedAt) / 1000));
  const done = STAGES.filter((s) => states[s].status === "done").length;
  const current = STAGES.find((s) => states[s].status === "running");
  return (
    <div className="card enter">
      <div className="progress">
        <Clock />
        <div style={{ width: "100%" }}>
          <div className="eyebrow" style={{ color: "var(--deep-blue)", opacity: 1 }}>Ruko zara · reading carefully</div>
          <div className="display" style={{ fontSize: 26, margin: "6px 0 18px", overflowWrap: "anywhere" }}>{filename}</div>
          <ol className="stages" aria-live="polite">
            {STAGES.map((s) => {
              const st = states[s];
              return (
                <li key={s} className={`stage ${st.status}`}>
                  <span className="i">{st.status === "done" ? "✓" : st.status === "failed" ? "!" : st.status === "running" ? <span className="spin">◐</span> : "·"}</span>
                  <span className="s">{s}</span>
                  <span className="d">{st.status === "running" ? st.detail ?? WHAT[s] : st.detail ?? ""}</span>
                </li>
              );
            })}
          </ol>
          <div className="bar" aria-hidden><i style={{ width: `${Math.max(4, (done / STAGES.length) * 100)}%` }} /></div>
          <div className="elapsed">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")} · {current ? WHAT[current].toLowerCase() : "starting"}{secs < 60 ? " · most reviews take about a minute" : secs < 120 ? " · almost there" : " · a long one, still going"}</div>
        </div>
      </div>
    </div>
  );
}
