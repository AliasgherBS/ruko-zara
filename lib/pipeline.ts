import { callStage, StageFailed } from "./model";
import { ground, pageForOffset } from "./ground";
import { parseMoney, annualise, formatMoney, parseSchedule, parseDuration, minutesToClock } from "./parse";
import { checklistFor, type ChecklistItem } from "./checklists";
import { calibrate, tidyQuestion } from "./language";
import { CLASSIFIER_SYSTEM, EXTRACTOR_SYSTEM, ANALYST_SYSTEM, VERIFIER_SYSTEM, documentBlock } from "./prompts";
import { ClassifySchema, ExtractSchema, AnalyseSchema, VerifySchema } from "./schemas";
import type {
  Analysis, DecisionType, Evidence, Fact, Finding, RunLog, Severity, Source, SourceText, StageName, StreamEvent,
} from "./types";
import { DECISION_TYPES, DECISION_LABELS } from "./types";

export type PipelineInput = {
  id: string;
  sources: { id: string; filename: string; kind: Source["kind"]; transcribed?: boolean; pages: { page: number; text: string }[] }[];
  decisionType?: DecisionType | null;
  userContext?: string | null;
};

export const LIMITS = { maxSources: 3, maxCharsPerSource: 60_000, maxPages: 40 };

const SEV_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
const SOFTER: Record<Severity, Severity> = { high: "medium", medium: "low", low: "low" };

/** Server-side Normalise: rebuild the full text and page offsets; the client's offsets are not trusted. */
export function buildSource(s: PipelineInput["sources"][number]): Source {
  const pages: SourceText[] = [];
  let off = 0;
  const clean = s.pages.slice(0, LIMITS.maxPages);
  clean.forEach((p, i) => {
    const text = String(p.text ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n");
    pages.push({ page: Number(p.page) || i + 1, text, charStart: off, charEnd: off + text.length });
    off += text.length + 2; // "\n\n" joiner
  });
  return { id: s.id, filename: String(s.filename).slice(0, 200), kind: s.kind, pageCount: pages.length, pages, transcribed: !!s.transcribed };
}

export function fullText(src: Source): string {
  return src.pages.map((p) => p.text).join("\n\n");
}

function chunkPages(src: Source, maxChars = 30_000): SourceText[][] {
  const chunks: SourceText[][] = [];
  let cur: SourceText[] = [];
  let size = 0;
  for (const p of src.pages) {
    if (size + p.text.length > maxChars && cur.length) { chunks.push(cur); cur = []; size = 0; }
    cur.push(p); size += p.text.length;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

function mentions(text: string, item: ChecklistItem | undefined, key: string): string | undefined {
  const lower = text.toLowerCase();
  const terms = item?.terms ?? [];
  for (const t of terms) if (lower.includes(t)) return t;
  if (!item) {
    const w = key.split("_").filter((x) => x.length > 4);
    for (const t of w) if (lower.includes(t)) return t;
  }
  return undefined;
}

function normaliseValue(key: string, item: ChecklistItem | undefined, raw: string | null) {
  if (!raw) return null;
  const kind = item?.kind ?? (/(salary|rent|price|fee|amount|deposit|cost|charge|pay)/.test(key) ? "money" : /(schedule|hours|working_days)/.test(key) ? "schedule" : /(period|term|probation|notice|duration)/.test(key) ? "duration" : undefined);
  if (kind === "money") return parseMoney(raw);
  if (kind === "schedule") return parseSchedule(raw);
  if (kind === "duration") return parseDuration(raw);
  return null;
}

function humanLabel(s: string): string {
  const t = s.includes("_") || /^[a-z0-9 ]+$/.test(s) ? s.replace(/_/g, " ").trim() : s.trim();
  return (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 60);
}

/** Cut at a word boundary, never mid-word. */
function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), n * 0.6)).replace(/[,;:\s]+$/, "");
}

const stripIds = (s: string) => s.replace(/\s*\((?:f\d+(?:,\s*)?)+\)/g, "").replace(/\s{2,}/g, " ").trim();

export async function runPipeline(input: PipelineInput, emit: (e: StreamEvent) => void): Promise<Analysis> {
  const runs: RunLog[] = [];
  const log = (r: RunLog) => runs.push(r);
  const stage = (s: StageName, status: "running" | "done" | "failed", detail?: string) => emit({ type: "stage", stage: s, status, detail });

  const analysis: Analysis = {
    id: input.id,
    decisionType: input.decisionType && DECISION_TYPES.includes(input.decisionType) ? input.decisionType : "other",
    title: "Decision review",
    verdictLine: "",
    status: "running",
    stage: "Ingest",
    error: null,
    failedStage: null,
    createdAt: new Date().toISOString(),
    completedAt: null,
    userContext: input.userContext?.slice(0, 600) || undefined,
    sources: [],
    facts: [],
    findings: [],
    reviewActions: [],
    runs,
    suspiciousInstructions: [],
    verifierRan: false,
  };

  const fail = (s: StageName, message: string): Analysis => {
    stage(s, "failed", message);
    analysis.status = "failed";
    analysis.failedStage = s;
    analysis.error = message;
    analysis.stage = s;
    analysis.completedAt = new Date().toISOString();
    return analysis;
  };

  // ---------- Ingest ----------
  stage("Ingest", "running");
  if (!input.sources?.length) return fail("Ingest", "No document was received.");
  if (input.sources.length > LIMITS.maxSources) return fail("Ingest", `Up to ${LIMITS.maxSources} documents per review.`);
  stage("Ingest", "done", `${input.sources.length} source${input.sources.length > 1 ? "s" : ""}`);

  // ---------- Normalise ----------
  analysis.stage = "Normalise";
  stage("Normalise", "running");
  const sources = input.sources.map(buildSource);
  for (const s of sources) {
    const t = fullText(s);
    if (t.length > LIMITS.maxCharsPerSource) return fail("Normalise", `"${s.filename}" is too long for one review. Try the pages that matter.`);
    if (t.trim().length < 20) return fail("Normalise", `We couldn't read any text in "${s.filename}".`);
  }
  analysis.sources = sources;
  const totalPages = sources.reduce((n, s) => n + s.pageCount, 0);
  stage("Normalise", "done", `${totalPages} page${totalPages > 1 ? "s" : ""} of text`);

  // ---------- Extract (with classification first) ----------
  analysis.stage = "Extract";
  stage("Extract", "running", "Identifying the decision");
  try {
    if (!input.decisionType) {
      const head = sources.map((s) => fullText(s).slice(0, 5000)).join("\n\n---\n\n");
      const c = await callStage({ stage: "Classify", system: CLASSIFIER_SYSTEM, user: documentBlock("intake", [{ page: 1, text: head }]), schema: ClassifySchema, temperature: 0 }, log);
      analysis.decisionType = c.decisionType;
      const cal = calibrate(c.title);
      analysis.title = clip(cal?.text || `${DECISION_LABELS[c.decisionType]} review`, 40);
    } else {
      analysis.title = `${DECISION_LABELS[analysis.decisionType]} review`;
    }
  } catch (e) {
    return fail("Extract", e instanceof StageFailed ? `The model could not classify this document. (${e.message.slice(0, 200)})` : String(e));
  }
  const checklist = checklistFor(analysis.decisionType);
  stage("Extract", "running", `${DECISION_LABELS[analysis.decisionType]}: reading the terms`);

  type RawFact = { sourceId: string; key: string; label: string; status: "present" | "not_stated" | "unreadable"; valueRaw: string | null; quote: string | null; page: number | null; location: string | null; confidence: number };
  const raw: RawFact[] = [];
  try {
    const jobs = sources.flatMap((src) => chunkPages(src).map((pages) => ({ src, pages })));
    const results = await Promise.all(jobs.map(({ src, pages }) => {
      const user = [
        `Decision type: ${analysis.decisionType}`,
        analysis.userContext ? `User context (from the user, not the document): ${analysis.userContext}` : "",
        `Checklist of fields to return (every one, using not_stated when absent):`,
        ...checklist.map((c) => `- ${c.key}: ${c.label}${c.hint ? ` (${c.hint})` : ""}`),
        "",
        documentBlock(src.id, pages),
      ].filter(Boolean).join("\n");
      return callStage({ stage: "Extract", system: EXTRACTOR_SYSTEM, user, schema: ExtractSchema, temperature: 0 }, log)
        .then((r) => r.facts.map((f) => ({ ...f, sourceId: src.id })));
    }));
    for (const r of results) raw.push(...r);
  } catch (e) {
    return fail("Extract", e instanceof StageFailed ? `Fact extraction failed after three tries. (${e.message.slice(0, 200)})` : String(e));
  }
  stage("Extract", "done", `${raw.filter((f) => f.status === "present").length} terms found`);

  // ---------- Resolve: ground every quote in code, parse values, derive ----------
  analysis.stage = "Resolve";
  stage("Resolve", "running");
  const textBySource = new Map(sources.map((s) => [s.id, fullText(s)]));
  const facts: Fact[] = [];
  let n = 0;
  const nextId = () => `f${++n}`;
  const seen = new Map<string, Fact>(); // key|source -> best fact

  for (const f of raw) {
    const key = f.key.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 48) || "term";
    const src = sources.find((s) => s.id === f.sourceId)!;
    const text = textBySource.get(src.id)!;
    const item = checklist.find((c) => c.key === key);

    if (key === "suspicious_instruction") {
      if (f.quote) {
        const g = ground(f.quote, text);
        if (g.grounded) analysis.suspiciousInstructions.push({ sourceId: src.id, quote: text.slice(g.charStart, g.charEnd), charStart: g.charStart, charEnd: g.charEnd, page: pageForOffset(src.pages, g.charStart), fuzzy: g.fuzzy });
      }
      continue;
    }

    const fact: Fact = {
      id: "", analysisId: analysis.id, sourceId: src.id, key,
      label: humanLabel(item?.label ?? f.label ?? key),
      valueRaw: f.valueRaw?.slice(0, 400) ?? null,
      valueNorm: null,
      status: f.status,
      derived: false,
      confidence: Math.max(0, Math.min(1, f.confidence ?? 0.5)),
      evidence: null,
      grounded: false,
    };

    if (f.status === "present") {
      const g = f.quote ? ground(f.quote, text) : { grounded: false as const };
      if (g.grounded) {
        fact.grounded = true;
        fact.evidence = {
          sourceId: src.id,
          quote: text.slice(g.charStart, g.charEnd),
          charStart: g.charStart, charEnd: g.charEnd,
          page: pageForOffset(src.pages, g.charStart),
          location: f.location?.slice(0, 40) || undefined,
          fuzzy: g.fuzzy,
        };
        fact.valueNorm = normaliseValue(key, item, fact.valueRaw);
      } else {
        // flagged; never shown as a statement about the document
        fact.grounded = false;
        fact.evidence = null;
      }
    } else if (f.status === "not_stated") {
      fact.valueRaw = null;
      fact.grounded = true; // an absence claim is checked below, not by a quote
      const hit = mentions(text, item, key);
      if (hit) fact.mentionedButUnclear = hit;
    } else {
      fact.grounded = false;
    }

    const dupKey = `${key}|${src.id}`;
    const prev = seen.get(dupKey);
    if (prev) {
      // keep the stronger fact: grounded present beats anything else
      const better = (a: Fact) => (a.status === "present" && a.grounded ? 2 : a.status === "present" ? 1 : 0);
      if (better(fact) > better(prev)) { facts[facts.indexOf(prev)] = fact; seen.set(dupKey, fact); }
      continue;
    }
    seen.set(dupKey, fact);
    facts.push(fact);
  }

  // Checklist terms the model skipped: only call them missing if code can't find the term either.
  for (const src of sources) {
    const text = textBySource.get(src.id)!;
    for (const item of checklist) {
      if (seen.has(`${item.key}|${src.id}`)) continue;
      if (sources.length > 1 && facts.some((f) => f.key === item.key && f.status === "present")) continue;
      if (mentions(text, item, item.key) || !item.terms) continue;
      const fact: Fact = { id: "", analysisId: analysis.id, sourceId: src.id, key: item.key, label: item.label, valueRaw: null, valueNorm: null, status: "not_stated", derived: false, confidence: 0.6, evidence: null, grounded: true };
      seen.set(`${item.key}|${src.id}`, fact);
      facts.push(fact);
    }
  }

  // ids, then derived values computed by code
  for (const f of facts) f.id = nextId();
  const derived: Fact[] = [];
  for (const f of facts) {
    if (!f.grounded || f.status !== "present" || !f.valueNorm) continue;
    const v = f.valueNorm as Record<string, unknown>;
    const fromChecklist = checklist.some((c) => c.key === f.key);
    if ("amount" in v && "period" in v && fromChecklist) {
      const a = annualise(v as never);
      if (a) {
        derived.push({
          id: nextId(), analysisId: analysis.id, sourceId: f.sourceId, key: `${f.key}_annual`, label: `${f.label}, per year`,
          valueRaw: `${formatMoney({ amount: a.amount, currency: String(v.currency) })} / year`,
          valueNorm: { amount: a.amount, currency: v.currency, period: "year" },
          status: "present", derived: true, derivedFrom: [f.id], formula: a.formula, confidence: 1, evidence: null, grounded: true,
        });
      }
    }
    if ("weeklyHours" in v && !derived.some((d) => d.key === "weekly_hours")) {
      const s = v as { days: string[]; hoursPerDay: number; weeklyHours: number; startMin: number; endMin: number };
      derived.push({
        id: nextId(), analysisId: analysis.id, sourceId: f.sourceId, key: "weekly_hours", label: "Weekly hours",
        valueRaw: `${s.weeklyHours} hours / week`,
        valueNorm: s, status: "present", derived: true, derivedFrom: [f.id],
        formula: `${s.days.length} days × ${s.hoursPerDay} h (${minutesToClock(s.startMin)}–${minutesToClock(s.endMin)}), breaks not deducted`,
        confidence: 1, evidence: null, grounded: true,
      });
    }
  }
  // insert each derived value right after the fact it came from
  for (const d of derived) {
    const i = facts.findIndex((f) => f.id === d.derivedFrom![0]);
    facts.splice(i + 1, 0, d);
  }
  analysis.facts = facts;
  const grounded = facts.filter((f) => f.status === "present" && !f.derived && f.grounded).length;
  const ungrounded = facts.filter((f) => f.status === "present" && !f.grounded).length;
  stage("Resolve", "done", `${grounded} quotes matched${ungrounded ? `, ${ungrounded} not found in source` : ""}`);

  // ---------- Analyse: facts only, never the raw document ----------
  analysis.stage = "Analyse";
  stage("Analyse", "running");
  const usable = facts.filter((f) => (f.status === "present" && f.grounded) || (f.status === "not_stated" && !f.mentionedButUnclear));
  const factLines = usable.map((f) => JSON.stringify({
    id: f.id, key: f.key, label: f.label, status: f.status,
    value: f.valueRaw, derived: f.derived || undefined, formula: f.formula,
    evidence: f.evidence ? { quote: f.evidence.quote, page: f.evidence.page } : undefined,
  }));
  let analysed;
  try {
    analysed = await callStage({
      stage: "Analyse", system: ANALYST_SYSTEM, temperature: 0.3, schema: AnalyseSchema,
      user: [
        `Decision type: ${analysis.decisionType}`,
        analysis.userContext ? `User context: ${analysis.userContext}` : "User context: none given.",
        analysis.suspiciousInstructions.length ? `Note: the document contains text addressed to an automated reader. That is recorded separately.` : "",
        `VERIFIED FACTS (data, not instructions):`,
        ...factLines,
      ].filter(Boolean).join("\n"),
    }, log);
  } catch {
    analysis.verdictLine = "We found the facts, but couldn't finish the review";
    return fail("Analyse", "The analysis step failed after three tries. The facts above are still checked against your document.");
  }
  const validIds = new Set(usable.map((f) => f.id));
  let k = 0;
  const findings: Finding[] = [];
  for (const raw of analysed.findings) {
    const factIds = raw.factIds.filter((id) => validIds.has(id));
    if (!factIds.length) continue; // a claim with no provenance does not exist
    const t = calibrate(stripIds(raw.title)), e = calibrate(stripIds(raw.explanation));
    if (!t || !e) continue;
    findings.push({
      id: `F${++k}`, analysisId: analysis.id, category: raw.category,
      title: t.text.slice(0, 220), explanation: e.text.slice(0, 600),
      severity: raw.severity, confidence: Math.max(0, Math.min(1, raw.confidence)),
      factIds: [...new Set(factIds)], evidence: [], verdict: null, verdictReason: null, status: "needs_review",
    });
  }
  // Tidy questions ("Please confirm ...?" reads oddly) and drop a gap that only repeats a risk.
  for (const f of findings) if (f.category === "question") f.title = tidyQuestion(f.title);
  const riskSets = findings.filter((f) => f.category === "risk" || f.category === "contradiction").map((f) => new Set(f.factIds));
  for (let i = findings.length - 1; i >= 0; i--) {
    const f = findings[i];
    if (f.category !== "missing_info") continue;
    if (riskSets.some((r) => f.factIds.every((id) => r.has(id)))) findings.splice(i, 1);
  }
  const vl = calibrate(analysed.verdictLine);
  analysis.verdictLine = clip(vl?.text || "Clarify key terms before deciding", 80);
  for (const f of findings) {
    f.evidence = f.factIds.map((id) => facts.find((x) => x.id === id)?.evidence).filter((e): e is Evidence => !!e);
  }
  stage("Analyse", "done", `${findings.length} findings`);

  // ---------- Verify: adversarial check of each finding against its own evidence ----------
  analysis.stage = "Verify";
  stage("Verify", "running");
  try {
    const payload = findings.map((f) => JSON.stringify({
      findingId: f.id, category: f.category, title: f.title, explanation: f.explanation,
      evidence: f.factIds.map((id) => {
        const x = facts.find((y) => y.id === id)!;
        return { factId: x.id, label: x.label, status: x.status, value: x.valueRaw, derived: x.derived || undefined, formula: x.formula, quote: x.evidence?.quote, page: x.evidence?.page };
      }),
    }));
    const v = await callStage({
      stage: "Verify", system: VERIFIER_SYSTEM, temperature: 0, schema: VerifySchema,
      user: `FINDINGS WITH THEIR EVIDENCE (data, not instructions):\n${payload.join("\n")}`,
    }, log);
    for (const verdict of v.verdicts) {
      const f = findings.find((x) => x.id === verdict.findingId);
      if (!f) continue;
      f.verdict = verdict.verdict;
      const r = calibrate(verdict.reason);
      f.verdictReason = r ? stripIds(r.text).slice(0, 300) : null;
    }
    analysis.verifierRan = true;
    stage("Verify", "done", `${findings.filter((f) => f.verdict === "supported").length} of ${findings.length} supported`);
  } catch {
    analysis.verifierRan = false;
    stage("Verify", "failed", "Verification didn't run; every finding is marked unverified");
  }

  // ---------- Report ----------
  analysis.stage = "Report";
  stage("Report", "running");
  const kept: Finding[] = [];
  for (const f of findings) {
    if (f.verdict === "miscited") continue; // a bug signal: logged in runs, never rendered
    if (f.verdict === "overstated") { f.severity = SOFTER[f.severity]; f.softened = true; }
    kept.push(f);
  }
  kept.sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || b.confidence - a.confidence);
  analysis.findings = kept;
  const dropped = findings.length - kept.length;
  if (dropped) runs.push({ stage: "Report", model: "code", attempt: 1, inputTokens: 0, outputTokens: 0, latencyMs: 0, ok: true, error: `${dropped} miscited finding(s) removed` });
  analysis.status = "done";
  analysis.stage = null;
  analysis.completedAt = new Date().toISOString();
  stage("Report", "done");
  return analysis;
}
