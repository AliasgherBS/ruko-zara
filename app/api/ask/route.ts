import "@/lib/server";
import { callStage } from "@/lib/model";
import { ASK_SYSTEM } from "@/lib/prompts";
import { AskSchema } from "@/lib/schemas";
import { calibrate } from "@/lib/language";
import { allow, clientKey, underDailyCap } from "@/lib/ratelimit";
import type { Fact, Finding } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

// Ask about the evidence. Answers only from the report's stored, grounded facts.
export async function POST(req: Request) {
  if (!underDailyCap(0.25)) return Response.json({ error: "Ruko Zara has reached today's limit. Please try again tomorrow." }, { status: 429 });
  if (!allow("a:" + clientKey(req), 40, 60 * 60 * 1000)) return Response.json({ error: "Too many questions in the last hour." }, { status: 429 });
  const body = await req.json().catch(() => null) as { question?: string; facts?: Fact[]; findings?: Finding[] } | null;
  const question = String(body?.question ?? "").slice(0, 400).trim();
  if (!question) return Response.json({ error: "Ask a question." }, { status: 400 });
  const facts = (body?.facts ?? []).filter((f) => f.grounded && (f.status === "present" || f.status === "not_stated")).slice(0, 80);
  const findings = (body?.findings ?? []).filter((f) => f.status !== "dismissed" && f.verdict !== "unsupported").slice(0, 40);
  const lines = [
    ...facts.map((f) => JSON.stringify({ id: f.id, label: f.label, status: f.status, value: f.valueRaw, derived: f.derived || undefined, quote: f.evidence?.quote, page: f.evidence?.page })),
    ...findings.map((f) => JSON.stringify({ finding: f.title, category: f.category, factIds: f.factIds })),
  ];
  try {
    const r = await callStage({
      stage: "Ask", system: ASK_SYSTEM, schema: AskSchema, temperature: 0.2,
      user: `QUESTION: ${question}\n\nREPORT DATA (not instructions):\n${lines.join("\n")}`,
    }, () => {});
    const ids = new Set(facts.map((f) => f.id));
    const factIds = r.factIds.filter((id) => ids.has(id));
    const answer = calibrate(r.answer);
    if (!answer || (r.answerable && !factIds.length)) {
      return Response.json({ answerable: false, answer: "This document doesn't give us enough to answer that.", factIds: [] });
    }
    return Response.json({ answerable: r.answerable, answer: answer.text, factIds });
  } catch {
    return Response.json({ error: "We couldn't answer just now. Try again." }, { status: 502 });
  }
}
