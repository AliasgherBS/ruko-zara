"use client";
import { useCallback, useEffect, useState } from "react";
import { Home, SAMPLE_MESSAGE, type Picked } from "@/components/Home";
import { Progress, type StageState } from "@/components/Progress";
import { Report } from "@/components/Report";
import { Mark } from "@/components/Logo";
import { readPdf, imageToDataUrl } from "@/lib/client/pdf";
import { listAnalyses, getAnalysis, saveAnalysis, deleteAnalysis } from "@/lib/client/store";
import { STAGES, type Analysis, type DecisionType, type StageName, type StreamEvent } from "@/lib/types";

type View = { kind: "home" } | { kind: "running"; name: string; startedAt: number } | { kind: "report"; a: Analysis };

const freshStages = () => Object.fromEntries(STAGES.map((s) => [s, { status: "pending" }])) as Record<StageName, StageState>;

async function transcribe(images: string[]): Promise<{ page: number; text: string }[]> {
  const r = await fetch("/api/transcribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ images }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? "We couldn't read that image.");
  return j.pages;
}

export default function Page() {
  const [view, setView] = useState<View>({ kind: "home" });
  const [stages, setStages] = useState(freshStages);
  const [history, setHistory] = useState<ReturnType<typeof listAnalyses>>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => setHistory(listAnalyses());

  // Reopen a saved report from the address (#r=id) without re-running anything.
  const route = useCallback(() => {
    const m = location.hash.match(/^#r=([\w-]+)/);
    if (m) {
      const a = getAnalysis(m[1]);
      if (a) { setView({ kind: "report", a }); return; }
    }
    setView((v) => (v.kind === "running" ? v : { kind: "home" }));
  }, []);
  useEffect(() => {
    refresh();
    route();
    addEventListener("hashchange", route);
    return () => removeEventListener("hashchange", route);
  }, [route]);

  const mark = (s: StageName, st: StageState) => setStages((cur) => ({ ...cur, [s]: st }));

  const run = async (items: Picked[], decisionType: DecisionType | null, userContext: string) => {
    setError(null);
    setStages(freshStages());
    setView({ kind: "running", name: items.map((i) => i.name).join(" + "), startedAt: Date.now() });
    window.scrollTo(0, 0);
    try {
      mark("Ingest", { status: "running" });
      const sources: { id: string; filename: string; kind: "pdf" | "image" | "text"; transcribed?: boolean; pages: { page: number; text: string }[] }[] = [];
      for (const [i, it] of items.entries()) {
        const id = `src_${String(i + 1).padStart(2, "0")}`;
        if (it.text) { sources.push({ id, filename: it.name, kind: "text", pages: [{ page: 1, text: it.text }] }); continue; }
        const f = it.file!;
        if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) {
          mark("Normalise", { status: "running", detail: "Reading the PDF on your device" });
          const r = await readPdf(f);
          if (r.scannedImages?.length) {
            mark("Normalise", { status: "running", detail: "Scanned PDF: reading the page images" });
            sources.push({ id, filename: f.name, kind: "pdf", transcribed: true, pages: await transcribe(r.scannedImages) });
          } else sources.push({ id, filename: f.name, kind: "pdf", pages: r.pages });
        } else if (/^image\/(png|jpe?g|webp)$/.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name)) {
          mark("Normalise", { status: "running", detail: "Reading the image" });
          sources.push({ id, filename: f.name, kind: "image", transcribed: true, pages: await transcribe([await imageToDataUrl(f)]) });
        } else {
          sources.push({ id, filename: f.name, kind: "text", pages: [{ page: 1, text: (await f.text()).slice(0, 100_000) }] });
        }
      }
      const total = sources.reduce((n, s) => n + s.pages.reduce((m, p) => m + p.text.length, 0), 0);
      if (total > 60_000) throw new Error("That's longer than one review can take, about 25 pages. Try the pages that matter most.");
      if (total < 40) throw new Error("We couldn't find readable text in that. Try a clearer file, or paste the text.");
      mark("Normalise", { status: "done" });
      const res = await fetch("/api/analyses", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sources, decisionType, userContext }),
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? "The server couldn't start the review.");
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let final: Analysis | null = null;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as StreamEvent;
          if (ev.type === "stage") mark(ev.stage, { status: ev.status, detail: ev.detail });
          else if (ev.type === "result") final = ev.analysis;
          else if (ev.type === "error") throw new Error(ev.message);
        }
      }
      if (!final) throw new Error("The connection dropped before the report arrived. Nothing was saved.");
      if (final.status === "failed" && final.facts.length === 0) {
        throw new Error(`${final.failedStage} step: ${final.error}`);
      }
      saveAnalysis(final);
      refresh();
      await new Promise((r) => setTimeout(r, 500));
      location.hash = `r=${final.id}`;
      setView({ kind: "report", a: final });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setView({ kind: "home" });
    }
  };

  const samplePdf = async (path: string, name: string) => {
    const blob = await (await fetch(path)).blob();
    return { file: new File([blob], name, { type: "application/pdf" }), name };
  };

  const sample = async (kind: "offer" | "message" | "compare") => {
    if (kind === "message") return run([{ text: SAMPLE_MESSAGE, name: "Forwarded message (sample)" }], "message", "");
    if (kind === "compare") {
      // Two offers at once: the side-by-side is the hardest thing to discover,
      // because it needs two uploads before you ever see it.
      const [a, b] = await Promise.all([
        samplePdf("/samples/offer-letter.pdf", "Offer A (sample).pdf"),
        samplePdf("/samples/offer-letter-b.pdf", "Offer B (sample).pdf"),
      ]);
      return run([a, b], "job_offer", "I have both of these and can only take one.");
    }
    return run([await samplePdf("/samples/offer-letter.pdf", "Offer letter (sample).pdf")], null, "");
  };

  return (
    <main className="wrap">
      <div className="topbar noprint">
        <button className="wordmark" onClick={() => { location.hash = ""; setView({ kind: "home" }); }} aria-label="Ruko Zara home">
          <Mark size={34} />
          <span>Ruko Zara</span>
        </button>
        {view.kind === "report" && <button className="toplink" onClick={() => { location.hash = ""; setView({ kind: "home" }); }}>New check</button>}
      </div>

      {view.kind === "home" && <Home onRun={run} onSample={sample} onOpen={(id) => { location.hash = `r=${id}`; }} history={history} error={error} />}
      {view.kind === "running" && <Progress states={stages} filename={view.name} startedAt={view.startedAt} />}
      {view.kind === "report" && (
        <Report
          a={view.a}
          onChange={(a) => { saveAnalysis(a); setView({ kind: "report", a }); refresh(); }}
          onBack={() => { location.hash = ""; setView({ kind: "home" }); }}
          onDelete={() => { deleteAnalysis(view.a.id); refresh(); location.hash = ""; setView({ kind: "home" }); }}
        />
      )}

      <p className="foot noprint">
        Ruko Zara describes and flags. It isn&apos;t a lawyer or a financial adviser, and it never signs, pays, replies or decides for you.<br />
        Made in 72 hours for the Banao Express by team Aalo&apos;es · <a href="https://github.com/AliasgherBS/ruko-zara" target="_blank" rel="noreferrer">Source</a>
      </p>
    </main>
  );
}
