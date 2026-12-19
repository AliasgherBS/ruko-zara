import "@/lib/server";
import { callStage } from "@/lib/model";
import { TRANSCRIBE_SYSTEM } from "@/lib/prompts";
import { TranscribeSchema } from "@/lib/schemas";
import { guard, bounded } from "@/lib/ratelimit";
import { ReadInput } from "@/lib/input";

export const runtime = "nodejs";
export const maxDuration = 120;

// Normalise for images: the multimodal model reads the picture into text,
// which then becomes the grounding substrate for every quote.
export async function POST(req: Request) {
  const refused = guard(req, "read");
  if (refused) return refused;
  const parsed = ReadInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Images must be PNG, JPEG or WebP, up to 4 at a time." }, { status: 400 });
  try {
    const pages = await bounded(() => Promise.all(parsed.data.images.map(async (img, i) => {
      const r = await callStage({
        stage: "Normalise", system: TRANSCRIBE_SYSTEM, schema: TranscribeSchema, temperature: 0,
        user: [{ type: "text", text: `Transcribe page ${i + 1}.` }, { type: "image", image: img }],
        // Counts only, never the page text: reading a picture is the priciest call
        // in the app and the only one whose cost scales with what the user sends.
      }, (log) => console.log(`[transcribe] page=${i + 1} model=${log.model} in=${log.inputTokens} out=${log.outputTokens} ms=${log.latencyMs} ok=${log.ok}`));
      return { page: i + 1, text: r.readable ? r.text.slice(0, 20_000) : "" };
    })));
    return Response.json({ pages });
  } catch {
    return Response.json({ error: "We couldn't read this image. Try a sharper photo, or paste the text." }, { status: 502 });
  }
}
