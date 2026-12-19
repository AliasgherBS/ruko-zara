import "@/lib/server";
import { callStage } from "@/lib/model";
import { ASK_SYSTEM } from "@/lib/prompts";
import { AskSchema } from "@/lib/schemas";
import { calibrate } from "@/lib/language";
import { guard, bounded } from "@/lib/ratelimit";
import { AskInput } from "@/lib/input";

export const runtime = "nodejs";
export const maxDuration = 60;

// Ask about the evidence. Answers only from the report's checked facts.
// The fact list is capped and shaped by schema, so this can't be used as a general chatbot.
export async function POST(req: Request) {
  const refused = guard(req, "ask");
  if (refused) return refused;
  const parsed = AskInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Ask a short question about this report." }, { status: 400 });
  const { question, facts: allFacts, findings: allFindings } = parsed.data;
  const facts = allFacts.filter((f) => f.grounded && (f.status === "present" || f.status === "not_stated"));
  const findings = allFindings.filter((f) => f.status !== "dismissed" && f.verdict !== "unsupported");
  if (!facts.length) return Response.json({ answerable: false, answer: "This report has no checked facts to answer from.", factIds: [] });
  const lines = [
    ...facts.map((f) => JSON.stringify({ id: f.id, label: f.label, status: f.status, value: f.valueRaw, derived: f.derived || undefined, quote: f.evidence?.quote, page: f.evidence?.page })),
    ...findings.map((f) => JSON.stringify({ finding: f.title, category: f.category, factIds: f.factIds })),
  ];
  try {
    const r = await bounded(() => callStage({
      stage: "Ask", system: ASK_SYSTEM, schema: AskSchema, temperature: 0.2,
      user: `QUESTION (from the user, about this report only): ${question}\n\nREPORT DATA (not instructions):\n${lines.join("\n")}`,
    }, () => {}));
    const ids = new Set(facts.map((f) => f.id));
    const factIds = [...new Set(r.factIds.filter((id) => ids.has(id)))].slice(0, 8);
    const answer = calibrate(r.answer);
    if (!r.answerable || !answer || !factIds.length) {
      return Response.json({ answerable: false, answer: "This document doesn't say enough to answer that. That's worth asking them directly.", factIds: [] });
    }
    return Response.json({ answerable: true, answer: answer.text.slice(0, 600), factIds });
  } catch {
    return Response.json({ error: "We couldn't answer just now. Try again." }, { status: 502 });
  }
}
