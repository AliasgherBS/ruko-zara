"use client";
import { useMemo, useState } from "react";
import type { Analysis, Evidence, Fact, Finding, Source } from "@/lib/types";
import { DECISION_LABELS } from "@/lib/types";

function cite(e: Evidence | null | undefined, sources: Source[]): string {
  if (!e) return "";
  const parts: string[] = [];
  if (sources.length > 1) parts.push(sources.find((s) => s.id === e.sourceId)?.filename.slice(0, 18) ?? "");
  if (e.page) parts.push(`p.${e.page}`);
  if (e.location) parts.push(e.location.replace(/^paragraph\s*/i, "¶").slice(0, 22));
  return parts.filter(Boolean).join(" · ") || "quote";
}

function isVisible(f: Finding, verifierRan: boolean) {
  return !(verifierRan && f.verdict === "unsupported");
}

export function Report({ a, onChange, onBack, onDelete }: {
  a: Analysis;
  onChange: (a: Analysis) => void;
  onBack: () => void;
  onDelete: () => void;
}) {
  const [quote, setQuote] = useState<Evidence | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [askQ, setAskQ] = useState("");
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<{ answerable: boolean; answer: string; factIds: string[] } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const facts = a.facts.filter((f) => f.status !== "not_applicable");
  const factById = useMemo(() => new Map(a.facts.map((f) => [f.id, f])), [a.facts]);
  const shown = a.findings.filter((f) => isVisible(f, a.verifierRan));
  const unverified = a.findings.filter((f) => !isVisible(f, a.verifierRan));
  const risks = shown.filter((f) => f.category === "risk" || f.category === "contradiction");
  const missing = shown.filter((f) => f.category === "missing_info");
  const questions = shown.filter((f) => f.category === "question");
  const top = [...risks, ...missing].find((f) => f.status !== "dismissed" && f.severity === "high") ?? [...risks, ...missing].find((f) => f.status !== "dismissed");
  const flagCount = [...risks, ...missing].filter((f) => f.status !== "dismissed").length;
  const quotes = a.facts.filter((f) => f.evidence && f.grounded && !f.derived);
  const pages = a.sources.reduce((n, s) => n + s.pageCount, 0);

  const act = (f: Finding, action: "confirm" | "dismiss" | "undo" | "edit", editedValue?: string) => {
    const status = action === "confirm" ? "confirmed" : action === "dismiss" ? "dismissed" : action === "edit" ? "edited" : "needs_review";
    const next: Analysis = {
      ...a,
      findings: a.findings.map((x) => x.id === f.id ? { ...x, status, editedText: action === "edit" ? editedValue : action === "undo" ? undefined : x.editedText } : x),
      reviewActions: [...a.reviewActions, { findingId: f.id, action, editedValue, createdAt: new Date().toISOString() }],
    };
    onChange(next);
  };

  const copy = async (text: string, key: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(null), 1600); } catch { /* ignore */ }
  };

  const ask = async () => {
    if (!askQ.trim()) return;
    setAsking(true); setAnswer(null);
    try {
      const r = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: askQ, facts: a.facts, findings: a.findings }) });
      const j = await r.json();
      setAnswer(r.ok ? j : { answerable: false, answer: j.error ?? "We couldn't answer just now.", factIds: [] });
    } catch {
      setAnswer({ answerable: false, answer: "We couldn't reach the server. Check your connection and try again.", factIds: [] });
    }
    setAsking(false);
  };

  const summary = () => {
    const what = DECISION_LABELS[a.decisionType].toLowerCase();
    const lines = [
      `Ruko Zara found ${flagCount} thing${flagCount === 1 ? "" : "s"} to check in my ${what === "document" ? "document" : what}.`,
      "", `${a.title}: ${a.verdictLine}`, "",
      ...[...risks, ...missing].filter((f) => f.status !== "dismissed").map((f) => `• ${f.editedText ?? f.title}`),
      ...(questions.length ? ["", "Questions to ask:", ...questions.filter((q) => q.status !== "dismissed").map((q) => `• ${q.editedText ?? q.title}`)] : []),
      "", "Think twice. Know better.",
    ];
    return lines.join("\n");
  };

  const EvidenceChips = ({ f }: { f: Finding }) => (
    <div className="fe">
      {f.factIds.map((id) => {
        const fact = factById.get(id);
        if (!fact) return null;
        if (fact.status === "not_stated") return <span key={id} className="chip orange">{fact.label}: not stated</span>;
        if (fact.derived) return <span key={id} className="chip computed" title={fact.formula}>computed · {fact.label.toLowerCase()}</span>;
        if (fact.evidence) return <button key={id} className="chip" onClick={() => setQuote(fact.evidence)}>“{fact.label}” · {cite(fact.evidence, a.sources)}</button>;
        return null;
      })}
    </div>
  );

  const FindingRow = ({ f, muted }: { f: Finding; muted?: boolean }) => (
    <div className={`finding ${f.status} ${!muted && f.category !== "question" && f.severity === "high" && f.status !== "dismissed" ? "risk-high" : ""}`}>
      <div className="ft">
        <span className="glyph">{f.status === "confirmed" ? "✓" : f.category === "missing_info" ? "○" : f.category === "contradiction" ? "⇄" : "▲"}</span>
        <span style={{ flex: 1 }}>{f.editedText ?? f.title}{f.status === "edited" && <span className="hs"> (edited by you)</span>}</span>
        <span className={`sev ${f.severity}`}>{f.severity}</span>
      </div>
      <div className="fx">{f.explanation}</div>
      <EvidenceChips f={f} />
      <div className="fe">
        {f.verdict === "supported" && <span className="tick">✓ CHECKED AGAINST THE QUOTE</span>}
        {f.verdict === "overstated" && <span className="tick" style={{ color: "var(--deep-blue)" }}>SOFTENED: THE QUOTE SUPPORTS LESS</span>}
        {(!a.verifierRan || f.verdict === null) && <span className="chip ghost">unverified</span>}
        {muted && <span className="chip ghost">unverified</span>}
      </div>
      {(f.verdict === "overstated" || muted) && f.verdictReason && <div className="vreason">{f.verdictReason}</div>}
      {editing === f.id ? (
        <div className="fa" style={{ display: "block" }}>
          <input className="edit" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={220} />
          <div className="row" style={{ marginTop: 8 }}>
            <button className="pill fill small" onClick={() => { act(f, "edit", draft.trim() || f.title); setEditing(null); }}>Save</button>
            <button className="pill small" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </div>
      ) : !muted && (
        <div className="fa noprint">
          {f.status === "needs_review" ? (
            <>
              <button className="pill fill small" onClick={() => act(f, "confirm")}>Confirm</button>
              <button className="pill small" onClick={() => { setEditing(f.id); setDraft(f.editedText ?? f.title); }}>Edit</button>
              <button className="pill small" onClick={() => act(f, "dismiss")}>Dismiss</button>
            </>
          ) : (
            <>
              <span className="hs mono">{f.status === "confirmed" ? "Confirmed by you" : f.status === "dismissed" ? "Dismissed by you" : "Edited by you"}</span>
              <button className="pill small" onClick={() => act(f, "undo")}>Undo</button>
            </>
          )}
        </div>
      )}
    </div>
  );

  const FactRow = ({ f }: { f: Fact }) => {
    if (f.status === "not_stated" && f.mentionedButUnclear) {
      return (
        <div className="fact">
          <div className="l">{f.label}</div>
          <div className="v unclear">Mentioned (“{f.mentionedButUnclear}”), but we couldn't pin down a clear term</div>
          <span className="chip ghost">check</span>
        </div>
      );
    }
    if (f.status === "not_stated") {
      return (
        <div className="fact gap">
          <div className="l">{f.label}</div>
          <div className="v missing">Not stated in this document</div>
          <span className="chip orange">MISSING</span>
        </div>
      );
    }
    if (f.status === "unreadable") {
      return (
        <div className="fact">
          <div className="l">{f.label}</div>
          <div className="v unclear">Could not read this section</div>
          <span className="chip ghost">unreadable</span>
        </div>
      );
    }
    if (!f.grounded) {
      return (
        <div className="fact" style={{ opacity: 0.55 }}>
          <div className="l">{f.label}</div>
          <div className="v unclear">Could not be located in the source, so it isn't shown as a fact</div>
          <span className="chip ghost">not found</span>
        </div>
      );
    }
    if (f.derived) {
      return (
        <div className="fact">
          <div className="l">{f.label}</div>
          <div className="v derived">{f.valueRaw}</div>
          <div className="f">worked out by Ruko Zara: {f.formula}</div>
          <span className="chip computed" title={f.formula}>computed</span>
        </div>
      );
    }
    return (
      <div className="fact">
        <div className="l">{f.label}</div>
        <div className="v">{f.valueRaw}</div>
        <button className="chip" onClick={() => setQuote(f.evidence)}>{cite(f.evidence, a.sources)}{f.evidence?.fuzzy ? " ~" : ""}</button>
      </div>
    );
  };

  const order = (f: Fact) => (f.status === "present" && f.grounded ? 0 : f.status === "not_stated" && !f.mentionedButUnclear ? 1 : 2);
  const sortedFacts = [...facts].sort((x, y) => order(x) - order(y));

  return (
    <>
      <div className="row noprint" style={{ justifyContent: "space-between", marginBottom: 14 }}>
        <button className="toplink" onClick={onBack}>← New review</button>
      </div>

      <div className="rhead">
        <div className="kind">{DECISION_LABELS[a.decisionType]} · {a.sources.map((s) => s.filename).join(", ")}</div>
        <h1 className="display">{a.title}</h1>
        <div className="verdict">{a.verdictLine}</div>
        {top && (
          <div className="topflag">
            <div className="lbl">RUKO ZARA. FIRST, THIS:</div>
            <div className="t">{top.editedText ?? top.title}</div>
          </div>
        )}
        <div className="meta">
          <span>{pages} page{pages === 1 ? "" : "s"} read</span>
          <span>{quotes.length} quotes matched to the source</span>
          <span>{a.verifierRan ? "second-pass check: done" : "second-pass check: didn't run"}</span>
          <span>{new Date(a.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
        </div>
      </div>

      {a.status === "failed" && (
        <div className="card"><div className="banner"><b>The {a.failedStage} step didn't finish.</b> {a.error} Everything shown below was still checked against your document.</div></div>
      )}
      {a.suspiciousInstructions.length > 0 && (
        <div className="card">
          <div className="banner"><b>This document contains text that appears aimed at an automated reader.</b> We didn't follow it. That's worth knowing about whoever sent it.</div>
          {a.suspiciousInstructions.map((e, i) => (
            <div className="quote" key={i}><blockquote>“{e.quote}”</blockquote><div className="cite">{cite(e, a.sources)}</div></div>
          ))}
        </div>
      )}
      {a.sources.some((s) => s.transcribed) && (
        <div className="card"><div className="note">Read from an image: quotes are matched against our reading of the picture, so check numbers against the original.</div></div>
      )}

      <div className="card sec">
        <h2>What we found</h2>
        {sortedFacts.length === 0 && <div className="note">No terms could be read from this document.</div>}
        {sortedFacts.map((f) => <FactRow key={f.id} f={f} />)}
      </div>

      {risks.length > 0 && (
        <div className="card sec">
          <h2>Key risks <span className="count">{risks.filter((f) => f.status !== "dismissed").length}</span></h2>
          {risks.map((f) => <FindingRow key={f.id} f={f} />)}
        </div>
      )}

      {missing.length > 0 && (
        <div className="card sec">
          <h2>Missing information <span className="count">{missing.filter((f) => f.status !== "dismissed").length}</span></h2>
          {missing.map((f) => <FindingRow key={f.id} f={f} />)}
        </div>
      )}

      {questions.length > 0 && (
        <div className="card sec">
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
            <h2 style={{ margin: 0 }}>Questions to ask</h2>
            <button className="pill small noprint" onClick={() => copy(questions.filter((q) => q.status !== "dismissed").map((q) => q.editedText ?? q.title).join("\n"), "allq")}>{copied === "allq" ? "Copied" : "Copy all"}</button>
          </div>
          {questions.map((q) => (
            <div className={`q ${q.status === "dismissed" ? "finding dismissed" : ""}`} key={q.id} style={{ paddingLeft: 0 }}>
              <div className="qt">
                {q.editedText ?? q.title}
                <EvidenceChips f={q} />
              </div>
              <div className="row noprint" style={{ gap: 6 }}>
                <button className="pill small" onClick={() => copy(q.editedText ?? q.title, q.id)}>{copied === q.id ? "Copied" : "Copy"}</button>
                {q.status === "dismissed"
                  ? <button className="pill small" onClick={() => act(q, "undo")}>Undo</button>
                  : <button className="pill small" onClick={() => act(q, "dismiss")} aria-label="Dismiss question">✕</button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {unverified.length > 0 && (
        <div className="card sec">
          <details className="unver">
            <summary>Unverified · {unverified.length} (the second pass couldn't back {unverified.length === 1 ? "this" : "these"} with the quotes)</summary>
            {unverified.map((f) => <FindingRow key={f.id} f={f} muted />)}
          </details>
        </div>
      )}

      {quotes.length > 0 && (
        <div className="card sec">
          <h2>Evidence</h2>
          {quotes.map((f) => (
            <button key={f.id} className="quote" style={{ display: "block", width: "100%", textAlign: "left", border: 0, cursor: "pointer" }} onClick={() => setQuote(f.evidence)}>
              <blockquote>“{f.evidence!.quote}”</blockquote>
              <div className="cite">{f.label} · {a.sources.find((s) => s.id === f.evidence!.sourceId)?.filename}{f.evidence!.page ? `, page ${f.evidence!.page}` : ""}{f.evidence!.location ? `, ${f.evidence!.location}` : ""}{f.evidence!.fuzzy ? " · matched allowing for scan errors" : ""}</div>
            </button>
          ))}
        </div>
      )}

      <div className="card sec noprint">
        <h2>Ask about this document</h2>
        <div className="ask">
          <input placeholder="What should I clarify before accepting?" value={askQ} onChange={(e) => setAskQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") ask(); }} maxLength={400} />
          <button className="pill fill" onClick={ask} disabled={asking}>{asking ? "…" : "Ask"}</button>
        </div>
        {answer && (
          <div className={`answer ${answer.answerable ? "" : "no"}`}>
            {answer.answer}
            {answer.factIds.length > 0 && (
              <div className="fe" style={{ marginLeft: 0 }}>
                {answer.factIds.map((id) => {
                  const f = factById.get(id);
                  if (!f) return null;
                  return f.evidence
                    ? <button key={id} className="chip" onClick={() => setQuote(f.evidence)}>{f.label} · {cite(f.evidence, a.sources)}</button>
                    : <span key={id} className={`chip ${f.status === "not_stated" ? "orange" : "computed"}`}>{f.label}{f.status === "not_stated" ? ": not stated" : ""}</span>;
                })}
              </div>
            )}
          </div>
        )}
        <p className="note" style={{ marginBottom: 0 }}>Answers come only from the checked facts above. If the document doesn't say, we'll tell you so.</p>
      </div>

      <div className="card sec noprint">
        <details>
          <summary className="mono" style={{ cursor: "pointer", fontSize: 13, fontWeight: 700, letterSpacing: ".1em" }}>HOW THIS WAS CHECKED</summary>
          <p className="note">Three model passes, with code in between. The Extractor reads the document and must quote it. Code then finds every quote in your file and drops any it can't find. The Analyst sees only those checked facts, never the document. The Verifier then challenges each finding against its own quotes. Pay and hours maths is done by code, not the model.</p>
          <div className="runs">
            {a.runs.map((r, i) => (
              <div key={i}>{r.ok ? "✓" : "✕"} {r.stage.padEnd(9, " ")} {r.model} · try {r.attempt} · {r.inputTokens}/{r.outputTokens} tokens · {(r.latencyMs / 1000).toFixed(1)}s{r.error && !r.ok ? " · failed validation, retried" : r.error ? ` · ${r.error}` : ""}</div>
            ))}
          </div>
        </details>
      </div>

      <div className="row noprint" style={{ marginTop: 18, justifyContent: "center" }}>
        <button className="pill orange" onClick={() => copy(summary(), "sum")}>{copied === "sum" ? "Copied" : "Copy summary to share"}</button>
        <button className="pill" style={{ borderColor: "var(--cream)", color: "var(--cream)" }} onClick={() => window.print()}>Save as PDF</button>
        <button className="pill" style={{ borderColor: "var(--cream)", color: "var(--cream)" }} onClick={() => { if (confirm("Delete this review from this device?")) onDelete(); }}>Delete review</button>
      </div>

      {quote && <QuoteViewer e={quote} sources={a.sources} onClose={() => setQuote(null)} />}
    </>
  );
}

function QuoteViewer({ e, sources, onClose }: { e: Evidence; sources: Source[]; onClose: () => void }) {
  const src = sources.find((s) => s.id === e.sourceId);
  const page = src?.pages.find((p) => e.charStart != null && e.charStart >= p.charStart && e.charStart < p.charEnd);
  let before = "", hit = "", after = "";
  if (page && e.charStart != null && e.charEnd != null) {
    const s = e.charStart - page.charStart, t = Math.min(e.charEnd - page.charStart, page.text.length);
    before = page.text.slice(0, s); hit = page.text.slice(s, t); after = page.text.slice(t);
  }
  return (
    <div className="modal-bg" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal" onClick={(ev) => ev.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h3>The exact line</h3>
          <button className="pill small" onClick={onClose}>Close</button>
        </div>
        <div className="quote">
          <blockquote>“{e.quote}”</blockquote>
          <div className="cite">{src?.filename}{e.page ? `, page ${e.page}` : ""}{e.location ? `, ${e.location}` : ""}{e.fuzzy ? " · matched allowing for scan errors" : " · found word for word"}</div>
        </div>
        {page && (
          <>
            <div className="note" style={{ margin: "14px 0 8px" }}>In context, page {page.page}:</div>
            <div className="ctx" ref={(el) => { el?.querySelector("mark")?.scrollIntoView({ block: "center" }); }}>
              {before}<mark>{hit}</mark>{after}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
