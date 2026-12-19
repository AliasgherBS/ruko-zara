// Data contracts (spec §08). The provenance fields are load-bearing.

export type DecisionType =
  | "job_offer" | "rental" | "purchase" | "bill"
  | "message" | "subscription" | "other";

export const DECISION_TYPES: DecisionType[] = [
  "job_offer", "rental", "purchase", "bill", "message", "subscription", "other",
];

export const DECISION_LABELS: Record<DecisionType, string> = {
  job_offer: "Job offer",
  rental: "Rental agreement",
  purchase: "Purchase",
  bill: "Bill",
  message: "Message",
  subscription: "Subscription",
  other: "Document",
};

export type SourceKind = "pdf" | "image" | "text";

/** One page of normalised text. Offsets point into the source's full text. */
export type SourceText = { page: number; text: string; charStart: number; charEnd: number };

export type Source = {
  id: string;
  filename: string;
  kind: SourceKind;
  pageCount: number;
  pages: SourceText[];
  /** true when the text was read from an image by the model (OCR substitute). */
  transcribed?: boolean;
};

export type Evidence = {
  sourceId: string;
  quote: string;          // verbatim, as it appears in the stored source text
  page?: number;
  location?: string;
  charStart?: number;     // offsets into the stored source full text
  charEnd?: number;
  fuzzy?: boolean;
};

export type FactStatus = "present" | "not_stated" | "not_applicable" | "unreadable";

export type Fact = {
  id: string;
  analysisId: string;
  sourceId: string;
  key: string;
  label: string;
  valueRaw: string | null;
  valueNorm: unknown | null;   // parsed by code, never by the model
  status: FactStatus;
  derived: boolean;
  derivedFrom?: string[];
  formula?: string;
  confidence: number;
  evidence: Evidence | null;
  grounded: boolean;           // set by code, never by the model
  /** code found the term mentioned even though the model said not_stated */
  mentionedButUnclear?: string;
};

export type FindingCategory = "risk" | "missing_info" | "fact" | "contradiction" | "question";
export type Severity = "low" | "medium" | "high";
export type Verdict = "supported" | "overstated" | "unsupported" | "miscited";
export type FindingStatus = "needs_review" | "confirmed" | "dismissed" | "edited";

export type Finding = {
  id: string;
  analysisId: string;
  category: FindingCategory;
  title: string;
  explanation: string;
  severity: Severity;
  confidence: number;
  factIds: string[];
  evidence: Evidence[];
  verdict: Verdict | null;
  verdictReason: string | null;
  status: FindingStatus;
  editedText?: string;
  softened?: boolean;
};

export type AnalysisStatus = "queued" | "running" | "needs_input" | "done" | "failed";

export type RunLog = {
  stage: string;
  model: string;
  attempt: number;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  ok: boolean;
  error: string | null;
};

export type ReviewAction = {
  findingId: string;
  action: "confirm" | "edit" | "dismiss" | "undo";
  editedValue?: string;
  createdAt: string;
};

export type Analysis = {
  id: string;
  decisionType: DecisionType;
  title: string;
  verdictLine: string;
  status: AnalysisStatus;
  stage: string | null;
  error: string | null;
  failedStage?: string | null;
  createdAt: string;
  completedAt: string | null;
  userContext?: string;
  sources: Source[];
  facts: Fact[];
  findings: Finding[];
  reviewActions: ReviewAction[];
  runs: RunLog[];
  suspiciousInstructions: Evidence[];
  verifierRan: boolean;
};

export const STAGES = ["Ingest", "Normalise", "Extract", "Resolve", "Analyse", "Verify", "Report"] as const;
export type StageName = (typeof STAGES)[number];

export type StreamEvent =
  | { type: "stage"; stage: StageName; status: "running" | "done" | "failed"; detail?: string }
  | { type: "result"; analysis: Analysis }
  | { type: "error"; stage: StageName; message: string; analysis?: Analysis };
