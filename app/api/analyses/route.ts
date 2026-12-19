import "@/lib/server";
import { runPipeline, type PipelineInput } from "@/lib/pipeline";
import { allow, clientKey, underDailyCap } from "@/lib/ratelimit";
import type { StreamEvent } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

// POST /api/analyses — runs the pipeline inline and streams stage transitions
// as newline-delimited JSON. Nothing is stored on the server: the report comes
// back to the browser, which keeps it on the user's device.
export async function POST(req: Request) {
  if (!underDailyCap(1)) return Response.json({ error: "Ruko Zara has reached today's limit of reviews. Please try again tomorrow." }, { status: 429 });
  if (!allow(clientKey(req), 12, 60 * 60 * 1000)) {
    return Response.json({ error: "You've run a lot of reviews in the last hour. Try again a little later." }, { status: 429 });
  }
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 1_500_000) return Response.json({ error: "That document is too large." }, { status: 413 });
  let body: PipelineInput;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Bad request." }, { status: 400 });
  }
  if (!Array.isArray(body?.sources)) return Response.json({ error: "No document." }, { status: 400 });
  const id = `an_${crypto.randomUUID().slice(0, 12)}`;
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: StreamEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      try {
        const analysis = await runPipeline({ ...body, id }, send);
        send({ type: "result", analysis });
      } catch (e) {
        send({ type: "error", stage: "Report", message: "Something went wrong on our side. Nothing was saved." });
        console.error("pipeline error", e instanceof Error ? e.name : "unknown"); // no document content in logs
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
