"use client";
import { useEffect, useMemo, useState } from "react";
import type { Analysis, Evidence, Fact, Finding, Source } from "@/lib/types";
import { DECISION_LABELS } from "@/lib/types";
import { checklistFor } from "@/lib/checklists";

function shortLoc(loc?: string) {
  if (!loc) return "";
  const t = loc.replace(/^paragraph\s*/i, "¶").replace(/\s+section$/i, "").trim();
  const w = t.split(/\s+/);
  return w.length > 3 ? w.slice(0, 3).join(" ") + "…" : t;
}
function cite(e: Evidence | null | undefined, sources: Source[]): string {
  if (!e) return "";
  const parts: string[] = [];
  if (sources.length > 1) parts.push(String.fromCharCode(65 + Math.max(0, sources.findIndex((s) => s.id === e.sourceId))));
  if (e.page) parts.push(`p.${e.page}`);
  if (e.location) parts.push(shortLoc(e.location));
  return parts.filter(Boolean).join(" · ") || "quote";
}
const visible = (f: Finding, verifierRan: boolean) => !(verifierRan && f.verdict === "unsupported");

const ASK_SUGGEST: Record<string, string[]> = {
  job_offer: ["What should I clarify before accepting?", "What happens if I want to leave?", "How many hours am I signing up for?"],
  rental: ["What could cost me extra?", "How do I get my deposit back?", "What if I need to leave early?"],
  message: ["What is this asking me to do?", "What would I be sharing?", "What can't be verified here?"],
  bill: ["What am I paying for?", "What happens if I pay late?"],
  subscription: ["How do I cancel?", "When does it charge me?"],
  purchase: ["Can I return it?", "What's the full price?"],
  other: ["What should I clarify first?", "What does this commit me to?"],
};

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
  const [answer, setAnswer] = useState<{ answerable: boolean; answer: string; factIds: string[]; q: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 1800); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [a.id]);

  const factById = useMemo(() => new Map(a.facts.map((f) => [f.id, f])), [a.facts]);
  const checklistKeys = useMemo(() => new Set(checklistFor(a.decisionType).map((c) => c.key)), [a.decisionType]);
  const shown = a.findings.filter((f) => visible(f, a.verifierRan));
  const unverified = a.findings.filter((f) => !visible(f, a.verifierRan));
  const risks = shown.filter((f) => f.category === "risk" || f.category === "contradiction");
  const missing = shown.filter((f) => f.category === "missing_info");
  const questions = shown.filter((f) => f.category === "question");
  const live = (f: Finding) => f.status !== "dismissed";
  const top = [...risks, ...missing].filter(live).find((f) => f.severity === "high") ?? [...risks, ...missing].find(live);
  const quotes = a.facts.filter((f) => f.evidence && f.grounded && !f.derived);
  // One sentence often carries several facts (employer and role from the same line),
  // so show each line once and name every fact it backs.
  const receipts = Array.from(
    quotes.reduce((acc, f) => {
      const e = f.evidence!;
      const key = `${e.sourceId}|${e.page ?? ""}|${e.quote}`;
      const hit = acc.get(key);
      if (hit) hit.labels.push(f.label);
      else acc.set(key, { id: f.id, evidence: e, labels: [f.label] });
      return acc;
    }, new Map<string, { id: string; evidence: NonNullable<Fact["evidence"]>; labels: string[] }>()).values(),
  );
  const pages = a.sources.reduce((n, s) => n + s.pageCount, 0);
  const flagCount = [...risks, ...missing].filter(live).length;

  const rank = (f: Fact) => (f.status === "present" && f.grounded ? 0 : f.status === "not_stated" && !f.mentionedButUnclear ? 1 : 2);
  const isCore = (f: Fact) => checklistKeys.has(f.key) || (f.derived && checklistKeys.has(f.derivedFrom ? (factById.get(f.derivedFrom[0])?.key ?? "") : ""));
  const core = a.facts.filter((f) => f.status !== "not_applicable" && isCore(f)).sort((x, y) => rank(x) - rank(y));
  const extra = a.facts.filter((f) => f.status !== "not_applicable" && !isCore(f)).sort((x, y) => rank(x) - rank(y));

  const act = (f: Finding, action: "confirm" | "dismiss" | "undo" | "edit", editedValue?: string) => {
    const status = action === "confirm" ? "confirmed" : action === "dismiss" ? "dismissed" : action === "edit" ? "edited" : "needs_review";
    onChange({
      ...a,
      findings: a.findings.map((x) => x.id === f.id ? { ...x, status, editedText: action === "edit" ? editedValue : action === "undo" ? undefined : x.editedText } : x),
      reviewActions: [...a.reviewActions, { findingId: f.id, action, editedValue, createdAt: new Date().toISOString() }],
    });
  };

  const copy = async (text: string, msg = "Copied") => {
    try { await navigator.clipboard.writeText(text); setToast(msg); } catch { setToast("Couldn't copy. Select the text instead."); }
  };

  const ask = async (q?: string) => {
    const question = (q ?? askQ).trim();
    if (question.length < 2) return;
    setAskQ(question);
    setAsking(true); setAnswer(null);
    try {
      const r = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, facts: a.facts, findings: a.findings }) });
      const j = await r.json();
      setAnswer(r.ok ? { ...j, q: question } : { answerable: false, answer: j.error ?? "We couldn't answer just now.", factIds: [], q: question });
    } catch {
      setAnswer({ answerable: false, answer: "We couldn't reach Ruko Zara. Check your connection and try again.", factIds: [], q: question });
    }
    setAsking(false);
  };

  const what = DECISION_LABELS[a.decisionType].toLowerCase();
  const summary = () => [
    `Ruko Zara caught ${flagCount} thing${flagCount === 1 ? "" : "s"} in my ${what} before I said yes.`,
    "",
    ...[...risks, ...missing].filter(live).map((f) => `• ${f.editedText ?? f.title}`),
    ...(questions.filter(live).length ? ["", "What I'm asking them:", ...questions.filter(live).map((q) => `• ${q.editedText ?? q.title}`)] : []),
    "", `Read it before you say yes: ${location.origin}`,
  ].join("\n");

  const share = async () => {
    const text = summary();
    if (navigator.share) {
      try { await navigator.share({ title: "Ruko Zara", text }); return; } catch { /* cancelled */ }
    }
    copy(text, "Summary copied, ready to share");
  };

  const EvidenceChips = ({ f }: { f: Finding }) => (
    <div className="fe">
      {f.factIds.map((id) => {
        const fact = factById.get(id);
        if (!fact) return null;
        if (fact.status === "not_stated") return <span key={id} className="chip orange">{fact.label}: not stated</span>;
        if (fact.derived) return <span key={id} className="chip computed" title={fact.formula}>computed · {fact.label.toLowerCase()}</span>;
        if (fact.evidence) return <button key={id} className="chip" onClick={() => setQuote(fact.evidence)} title="See the exact line">“{fact.label}” · {cite(fact.evidence, a.sources)}</button>;
        return null;
      })}
    </div>
  );

  const FindingRow = ({ f, muted }: { f: Finding; muted?: boolean }) => (
    <div className={`finding ${f.status} ${!muted && f.severity === "high" && live(f) ? "risk-high" : ""}`}>
      <div className="ft">
        <span className="glyph" aria-hidden>{f.status === "confirmed" ? "✓" : f.category === "missing_info" ? "○" : f.category === "contradiction" ? "⇄" : "▲"}</span>
        <span>{f.editedText ?? f.title}{f.status === "edited" && <span className="hs"> · edited by you</span>}</span>
        <span className={`sev ${f.severity}`}>{f.severity}</span>
      </div>
      <div className="fx">{f.explanation}</div>
      <EvidenceChips f={f} />
      <div className="fe">
        {f.verdict === "supported" && <span className="tick">✓ CHECKED AGAINST THE QUOTE</span>}
        {f.verdict === "overstated" && <span className="tick" style={{ color: "var(--deep-blue)" }}>TONED DOWN · THE QUOTE SAYS LESS</span>}
        {(!a.verifierRan || f.verdict === null || muted) && <span className="chip ghost">unverified</span>}
      </div>
      {(f.verdict === "overstated" || muted) && f.verdictReason && <div className="vreason">{f.verdictReason}</div>}
      {editing === f.id ? (
        <div className="fa" style={{ display: "block" }}>
          <input className="edit" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={220} autoFocus onKeyDown={(e) => { if (e.key === "Enter") { act(f, "edit", draft.trim() || f.title); setEditing(null); } if (e.key === "Escape") setEditing(null); }} />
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
          <div className="v unclear">Mentioned (“{f.mentionedButUnclear}”), but no clear term</div>
          <span className="chip ghost">check</span>
        </div>
      );
    }
    if (f.status === "not_stated") {
      // With two documents open, "this document" is ambiguous: name the one it is missing from.
      const many = a.sources.length > 1;
      const which = many ? a.sources.findIndex((s) => s.id === f.sourceId) : -1;
      return (
        <div className="fact gap">
          <div className="l">{f.label}</div>
          <div className="v missing">
            {which >= 0
              ? `Not stated in ${String.fromCharCode(65 + which)} · ${a.sources[which].filename}`
              : "Not stated in this document"}
          </div>
          <span className="chip orange">MISSING</span>
        </div>
      );
    }
    if (f.status === "unreadable") {
      return (
        <div className="fact">
          <div className="l">{f.label}</div>
          <div className="v unclear">Couldn&apos;t read this part{f.evidence?.page ? ` (page ${f.evidence.page})` : ""}</div>
          <span className="chip ghost">unreadable</span>
        </div>
      );
    }
    if (!f.grounded) {
      return (
        <div className="fact" style={{ opacity: 0.55 }}>
          <div className="l">{f.label}</div>
          <div className="v unclear">Not found in your file, so it&apos;s not shown as a fact</div>
          <span className="chip ghost">dropped</span>
        </div>
      );
    }
    if (f.derived) {
      return (
        <div className="fact">
          <div className="l">{f.label}</div>
          <div className="v derived">{f.valueRaw}</div>
          <div className="f">worked out by Ruko Zara · {f.formula}</div>
          <span className="chip computed" title={f.formula}>computed</span>
        </div>
      );
    }
    return (
      <div className="fact">
        <div className="l">{f.label}</div>
        <div className="v">{f.valueRaw}</div>
        <button className="chip" onClick={() => setQuote(f.evidence)} title="See the exact line">{cite(f.evidence, a.sources)}{f.evidence?.fuzzy ? " ≈" : ""}</button>
      </div>
    );
  };

  // Side-by-side when two or more documents were checked together
  const compare = useMemo(() => {
    if (a.sources.length < 2) return null;
    const keys = checklistFor(a.decisionType).map((c) => c.key);
    const rows = keys.map((k) => {
      const cells = a.sources.map((s) => a.facts.find((f) => f.key === k && f.sourceId === s.id && !f.derived));
      const label = cells.find(Boolean)?.label;
      if (!label) return null;
      const vals = cells.map((c) => (c?.status === "present" && c.grounded ? c.valueRaw : null));
      const differ = new Set(vals.map((v) => (v ?? "").toLowerCase())).size > 1;
      return { k, label, cells, vals, differ };
    }).filter(Boolean) as { k: string; label: string; cells: (Fact | undefined)[]; vals: (string | null)[]; differ: boolean }[];
    return rows;
  }, [a]);

  const suggestions = ASK_SUGGEST[a.decisionType] ?? ASK_SUGGEST.other;

  return (
    <>
      <div className="rhead enter">
        <div className="kind">{DECISION_LABELS[a.decisionType]} · {a.sources.map((s) => s.filename).join(" + ")}</div>
        <h1 className="display">{a.title}</h1>
        <div className="verdict">{a.verdictLine}</div>
        {top && (
          <div className="topflag">
            <div className="lbl">Ruko zara! Look at this first</div>
            <div className="t">{top.editedText ?? top.title}</div>
          </div>
        )}
        <div className="tally">
          <div className="o"><b>{risks.filter(live).length}</b><span>Watch out</span></div>
          <div className="o"><b>{missing.filter(live).length}</b><span>Not stated</span></div>
          <div><b>{quotes.length}</b><span>Quotes matched</span></div>
        </div>
        <div className="meta">
          <span>{pages} page{pages === 1 ? "" : "s"} read</span>
          <span>{a.verifierRan ? "every flag double-checked" : "double-check didn't run"}</span>
          <span>{new Date(a.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
        </div>
      </div>

      {a.status === "failed" && (
        <div className="card"><div className="banner"><b>The {a.failedStage} step didn&apos;t finish.</b> {a.error} Everything below was still checked against your document.</div></div>
      )}
      {a.suspiciousInstructions.length > 0 && (
        <div className="card enter">
          <div className="banner"><b>Heads up: this document contains text aimed at an AI reader.</b> We didn&apos;t follow it. It&apos;s worth asking why it&apos;s there.</div>
          {a.suspiciousInstructions.map((e, i) => (
            <div className="quote" key={i}><blockquote>“{e.quote}”</blockquote><div className="cite">{cite(e, a.sources)}</div></div>
          ))}
        </div>
      )}
      {a.sources.some((s) => s.transcribed) && (
        <div className="card"><div className="note">Read from an image, so quotes are matched against our reading of the picture. Double-check numbers against the original.</div></div>
      )}

      {compare && compare.length > 0 && (
        <div className="card sec enter">
          <h2>Side by side</h2>
          <p className="sub">Rows that differ are highlighted. Gaps are in orange.</p>
          <div className="cmpwrap">
            <table className="cmp">
              <thead><tr><th></th>{a.sources.map((s, i) => <th key={s.id}>{String.fromCharCode(65 + i)} · {s.filename.slice(0, 28)}</th>)}</tr></thead>
              <tbody>
                {compare.map((r) => (
                  <tr key={r.k}>
                    <th>{r.label}</th>
                    {r.cells.map((c, i) => (
                      <td key={i} className={`${r.differ ? "diff" : ""} ${!r.vals[i] ? "miss" : ""}`}>
                        {r.vals[i] ?? "Not stated"}
                        {c?.evidence && <> <button className="chip" style={{ marginLeft: 4, padding: "2px 8px" }} onClick={() => setQuote(c.evidence)}>p.{c.evidence.page ?? "?"}</button></>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card sec enter" style={{ ["--i" as string]: 1 }}>
        <h2>What it says</h2>
        <p className="sub">Tap a page tag to see the exact line. Blue values were worked out by Ruko Zara.</p>
        {core.length === 0 && extra.length === 0 && <div className="note">No terms could be read from this document.</div>}
        {core.map((f) => <FactRow key={f.id} f={f} />)}
        {extra.length > 0 && (
          <details className="more">
            <summary>More from the document ({extra.length})</summary>
            {extra.map((f) => <FactRow key={f.id} f={f} />)}
          </details>
        )}
      </div>

      {risks.length > 0 && (
        <div className="card sec enter" style={{ ["--i" as string]: 2 }}>
          <h2>Watch out for <span className="count">{risks.filter(live).length}</span></h2>
          {risks.map((f) => <FindingRow key={f.id} f={f} />)}
        </div>
      )}

      {missing.length > 0 && (
        <div className="card sec enter" style={{ ["--i" as string]: 3 }}>
          <h2>What it doesn&apos;t say <span className="count">{missing.filter(live).length}</span></h2>
          {missing.map((f) => <FindingRow key={f.id} f={f} />)}
        </div>
      )}

      {questions.length > 0 && (
        <div className="card sec enter" style={{ ["--i" as string]: 4 }}>
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
            <h2 style={{ margin: 0 }}>Ask them this</h2>
            <button className="pill small noprint" onClick={() => copy(questions.filter(live).map((q, i) => `${i + 1}. ${q.editedText ?? q.title}`).join("\n"), "Questions copied")}>Copy all</button>
          </div>
          <p className="sub">Written so you can send them as they are.</p>
          {questions.map((q, i) => (
            <div className={`q ${live(q) ? "" : "dismissed"}`} key={q.id}>
              <span className="qn">{String(i + 1).padStart(2, "0")}</span>
              <div className="qt">
                {q.editedText ?? q.title}
                <EvidenceChips f={q} />
              </div>
              <div className="row noprint" style={{ gap: 6 }}>
                <button className="pill small" onClick={() => copy(q.editedText ?? q.title)}>Copy</button>
                {live(q)
                  ? <button className="pill small" onClick={() => act(q, "dismiss")} aria-label="Dismiss question">✕</button>
                  : <button className="pill small" onClick={() => act(q, "undo")}>Undo</button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {unverified.length > 0 && (
        <div className="card sec">
          <details className="unver">
            <summary>Unverified · {unverified.length} · the double-check couldn&apos;t back {unverified.length === 1 ? "this" : "these"} with a quote</summary>
            {unverified.map((f) => <FindingRow key={f.id} f={f} muted />)}
          </details>
        </div>
      )}

      <div className="card sec noprint enter" style={{ ["--i" as string]: 5 }}>
        <h2>Ask about this document</h2>
        <div className="ask">
          <label htmlFor="askq" className="sr">Your question</label>
          <input id="askq" placeholder={suggestions[0]} value={askQ} onChange={(e) => setAskQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") ask(); }} maxLength={300} />
          <button className="pill fill" onClick={() => ask()} disabled={asking}>{asking ? <span className="spin">◐</span> : "Ask"}</button>
        </div>
        {!answer && !asking && (
          <div className="suggest">{suggestions.map((s) => <button key={s} className="sample" onClick={() => ask(s)}>{s}</button>)}</div>
        )}
        {answer && (
          <div className={`answer ${answer.answerable ? "" : "no"}`} aria-live="polite">
            {answer.answer}
            {answer.factIds.length > 0 && (
              <div className="fe" style={{ margin: "10px 0 0" }}>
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
        <p className="note" style={{ marginBottom: 0 }}>Answers come only from the checked facts above. If the document doesn&apos;t say, we&apos;ll tell you so.</p>
      </div>

      {quotes.length > 0 && (
        <div className="card sec">
          <details className="more">
            <summary>The receipts · {receipts.length} lines behind {quotes.length} facts</summary>
            {receipts.map((r) => (
              <button key={r.id} className="quote" onClick={() => setQuote(r.evidence)}>
                <blockquote>“{r.evidence.quote}”</blockquote>
                <div className="cite">{r.labels.join(" · ")} · {a.sources.find((s) => s.id === r.evidence.sourceId)?.filename}{r.evidence.page ? `, page ${r.evidence.page}` : ""}{r.evidence.fuzzy ? " · matched allowing for scan errors" : ""}</div>
              </button>
            ))}
          </details>
        </div>
      )}

      <div className="card sec noprint">
        <details className="more">
          <summary>How this was checked</summary>
          <p className="note">Three AI passes with code in between. The first reads your document and has to quote it for every fact. Code then searches your file for each quote and throws out any it can&apos;t find. The second pass only sees those checked facts, never the document, so hidden instructions can&apos;t reach it. The third challenges every flag against its own quote. Pay and hours are calculated by code, not the AI.</p>
          <div className="runs">
            {a.runs.map((r, i) => (
              <div key={i}>{r.ok ? "✓" : "✕"} {r.stage.padEnd(9, " ")} {r.model} · try {r.attempt} · {r.inputTokens}→{r.outputTokens} tokens · {(r.latencyMs / 1000).toFixed(1)}s</div>
            ))}
          </div>
        </details>
      </div>

      <div className="actions noprint">
        <button className="pill orange big" onClick={share}>Share what it caught</button>
        <button className="pill cream" onClick={() => copy(summary(), "Summary copied")}>Copy summary</button>
        <button className="pill cream" onClick={() => window.print()}>Save as PDF</button>
        <button className="pill cream" onClick={onBack}>Check another</button>
        <button className="pill cream" onClick={() => { if (confirm("Delete this review from this device?")) onDelete(); }}>Delete</button>
      </div>

      {quote && <QuoteViewer e={quote} sources={a.sources} onClose={() => setQuote(null)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

function QuoteViewer({ e, sources, onClose }: { e: Evidence; sources: Source[]; onClose: () => void }) {
  useEffect(() => {
    const k = (ev: KeyboardEvent) => { if (ev.key === "Escape") onClose(); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  const src = sources.find((s) => s.id === e.sourceId);
  const page = src?.pages.find((p) => e.charStart != null && e.charStart >= p.charStart && e.charStart < p.charEnd);
  let before = "", hit = "", after = "";
  if (page && e.charStart != null && e.charEnd != null) {
    const s = e.charStart - page.charStart, t = Math.min(e.charEnd - page.charStart, page.text.length);
    before = page.text.slice(0, s); hit = page.text.slice(s, t); after = page.text.slice(t);
  }
  return (
    <div className="modal-bg" onClick={onClose} role="dialog" aria-modal="true" aria-label="The exact line">
      <div className="modal" onClick={(ev) => ev.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
          <h3>The exact line</h3>
          <button className="pill small" onClick={onClose} autoFocus>Close</button>
        </div>
        <div className="quote">
          <blockquote>“{e.quote}”</blockquote>
          <div className="cite">{src?.filename}{e.page ? `, page ${e.page}` : ""}{e.location ? `, ${e.location}` : ""}{e.fuzzy ? " · matched allowing for scan errors" : " · found word for word"}</div>
        </div>
        {page && (
          <>
            <div className="note" style={{ margin: "14px 0 8px" }}>Where it sits on page {page.page}:</div>
            <div className="ctx" ref={(el) => { el?.querySelector("mark")?.scrollIntoView({ block: "center" }); }}>
              {before}<mark>{hit}</mark>{after}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
