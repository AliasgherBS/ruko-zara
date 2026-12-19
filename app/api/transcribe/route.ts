import "@/lib/server";
import { callStage } from "@/lib/model";
import { TRANSCRIBE_SYSTEM } from "@/lib/prompts";
import { TranscribeSchema } from "@/lib/schemas";
import { allow, clientKey, underDailyCap } from "@/lib/ratelimit";
import type { RunLog } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

// Normalise for images: the multimodal model reads the picture into text,
// which then becomes the grounding substrate for every quote.
export async function POST(req: Request) {
  if (!underDailyCap(1)) return Response.json({ error: "Ruko Zara has reached today's limit. Please try again tomorrow, or paste the text instead." }, { status: 429 });
  if (!allow("t:" + clientKey(req), 30, 60 * 60 * 1000)) return Response.json({ error: "Too many images in the last hour." }, { status: 429 });
  const body = await req.json().catch(() => null) as { images?: string[] } | null;
  const images = (body?.images ?? []).slice(0, 6);
  if (!images.length) return Response.json({ error: "No image." }, { status: 400 });
  for (const img of images) {
    if (!/^data:image\/(png|jpeg|webp);base64,/.test(img) || img.length > 4_000_000) {
      return Response.json({ error: "Images must be PNG, JPEG or WebP under 3 MB." }, { status: 400 });
    }
  }
  const runs: RunLog[] = [];
  try {
    const pages = await Promise.all(images.map(async (img, i) => {
      const r = await callStage({
        stage: "Normalise", system: TRANSCRIBE_SYSTEM, schema: TranscribeSchema, temperature: 0,
        user: [{ type: "text", text: `Transcribe page ${i + 1}.` }, { type: "image", image: img }],
      }, (x) => runs.push(x));
      return { page: i + 1, text: r.readable ? r.text : "" };
    }));
    return Response.json({ pages, runs });
  } catch {
    return Response.json({ error: "We couldn't read this image. Try a sharper photo, or paste the text." }, { status: 502 });
  }
}
