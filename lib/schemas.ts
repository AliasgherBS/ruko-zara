import { z } from "zod";

export const ClassifySchema = z.object({
  decisionType: z.enum(["job_offer", "rental", "purchase", "bill", "message", "subscription", "other"]),
  title: z.string(),
});

export const ExtractSchema = z.object({
  facts: z.array(z.object({
    key: z.string(),
    label: z.string(),
    status: z.enum(["present", "not_stated", "unreadable"]),
    valueRaw: z.string().nullable(),
    quote: z.string().nullable(),
    page: z.number().int().nullable(),
    location: z.string().nullable(),
    confidence: z.number().min(0).max(1),
  })),
});

export const AnalyseSchema = z.object({
  verdictLine: z.string(),
  findings: z.array(z.object({
    category: z.enum(["risk", "missing_info", "contradiction", "question"]),
    title: z.string(),
    explanation: z.string(),
    severity: z.enum(["low", "medium", "high"]),
    confidence: z.number().min(0).max(1),
    factIds: z.array(z.string()).min(1),
  })),
});

export const VerifySchema = z.object({
  verdicts: z.array(z.object({
    findingId: z.string(),
    verdict: z.enum(["supported", "overstated", "unsupported", "miscited"]),
    reason: z.string(),
  })),
});

export const AskSchema = z.object({
  answerable: z.boolean(),
  answer: z.string(),
  factIds: z.array(z.string()),
});

export const TranscribeSchema = z.object({
  readable: z.boolean(),
  text: z.string(),
});
