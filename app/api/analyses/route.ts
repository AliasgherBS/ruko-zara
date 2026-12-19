import "@/lib/server";
import { runPipeline } from "@/lib/pipeline";
import { guard, bounded } from "@/lib/ratelimit";
import { ReviewInput } from "@/lib/input";
import type { StreamEvent } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

// POST /api/analyses: runs the pipeline inline and streams stage transitions
// as newline-delimited JSON. Nothing is stored on the server: the report goes
// back to the browser, which keeps it on the user's device.
export async function POST(req: Request) {
  const refused = guard(req, "review");
  if (refused) return refused;
  const parsed = ReviewInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const tooLong = parsed.error.issues.some((i) => i.message === "too long" || i.code === "too_big");
    return Response.json({ error: tooLong ? "That's more than one review can take. Try the pages that matter." : "We couldn't read that request." }, { status: 400 });
  }
  const id = `an_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: StreamEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      await bounded(async () => {
        try {
          const analysis = await runPipeline({ ...parsed.data, id }, send);
          send({ type: "result", analysis });
        } catch (e) {
          send({ type: "error", stage: "Report", message: "Something went wrong on our side. Nothing was saved." });
          console.error("pipeline error", e instanceof Error ? e.name : "unknown"); // never document text
        }
      });
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
