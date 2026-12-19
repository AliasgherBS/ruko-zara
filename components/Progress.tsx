import { STAGES, type StageName } from "@/lib/types";
import { Clock } from "./Clock";

export type StageState = { status: "pending" | "running" | "done" | "failed"; detail?: string };

export function Progress({ states, filename }: { states: Record<StageName, StageState>; filename: string }) {
  return (
    <div className="card">
      <div className="progress">
        <Clock />
        <div>
          <div className="mono" style={{ fontSize: 12, letterSpacing: ".12em", color: "var(--deep-blue)", marginBottom: 6 }}>READING CAREFULLY</div>
          <div className="display" style={{ fontSize: 26, marginBottom: 18, wordBreak: "break-word" }}>{filename}</div>
          <ol className="stages" aria-live="polite">
            {STAGES.map((s) => {
              const st = states[s];
              return (
                <li key={s} className={`stage ${st.status}`}>
                  <span className="i">{st.status === "done" ? "✓" : st.status === "failed" ? "!" : st.status === "running" ? <span className="spin">◐</span> : "·"}</span>
                  <span className="s">{s}</span>
                  <span className="d">{st.detail ?? ""}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}
