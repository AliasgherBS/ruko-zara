import { z } from "zod";

export const MAX_TOTAL_CHARS = 60_000; // about 25 pages of an ordinary letter

export const ReviewInput = z.object({
  sources: z.array(z.object({
    id: z.string().regex(/^src_\d{2}$/),
    filename: z.string().min(1).max(200),
    kind: z.enum(["pdf", "image", "text"]),
    transcribed: z.boolean().optional(),
    pages: z.array(z.object({ page: z.number().int().min(1).max(200), text: z.string().max(MAX_TOTAL_CHARS) })).min(1).max(40),
  })).min(1).max(3),
  decisionType: z.enum(["job_offer", "rental", "purchase", "bill", "message", "subscription", "other"]).nullable().optional(),
  userContext: z.string().max(300).nullable().optional(),
}).refine((b) => b.sources.reduce((n, s) => n + s.pages.reduce((m, p) => m + p.text.length, 0), 0) <= MAX_TOTAL_CHARS, {
  message: "too long",
});

const FactIn = z.object({
  id: z.string().max(8), label: z.string().max(80), status: z.string().max(20),
  valueRaw: z.string().max(400).nullable(), derived: z.boolean().optional(), grounded: z.boolean(),
  evidence: z.object({ quote: z.string().max(600), page: z.number().optional() }).nullable().optional(),
});
const FindingIn = z.object({
  title: z.string().max(240), category: z.string().max(20), status: z.string().max(20),
  verdict: z.string().max(20).nullable().optional(), factIds: z.array(z.string().max(8)).max(10),
});
export const AskInput = z.object({
  question: z.string().min(2).max(300),
  facts: z.array(FactIn).max(60),
  findings: z.array(FindingIn).max(30),
});

export const ReadInput = z.object({
  images: z.array(z.string().regex(/^data:image\/(png|jpeg|webp);base64,/).max(2_800_000)).min(1).max(4),
});
