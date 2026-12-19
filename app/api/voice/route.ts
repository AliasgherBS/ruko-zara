import { guard, bounded } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const maxDuration = 60;

// Optional server transcription for voice notes, used only when GROQ_API_KEY is set.
// Without it, the app falls back to the browser's own speech recognition.
export async function GET() {
  return Response.json({ enabled: !!process.env.GROQ_API_KEY }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  if (!process.env.GROQ_API_KEY) return Response.json({ error: "Voice notes aren't switched on here." }, { status: 404 });
  const refused = guard(req, "voice");
  if (refused) return refused;
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || audio.size < 1000 || audio.size > 5_000_000 || !/^audio\//.test(audio.type)) {
    return Response.json({ error: "Send a voice note under two minutes." }, { status: 400 });
  }
  try {
    const out = new FormData();
    out.append("file", audio, "note.webm");
    out.append("model", process.env.RZ_STT_MODEL || "whisper-large-v3");
    out.append("response_format", "json");
    const r = await bounded(() => fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST", headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` }, body: out,
      signal: AbortSignal.timeout(45_000),
    }));
    if (!r.ok) throw new Error(String(r.status));
    const j = (await r.json()) as { text?: string };
    return Response.json({ text: String(j.text ?? "").slice(0, 8000) });
  } catch (e) {
    console.error("voice failed", e instanceof Error ? e.message.slice(0, 80) : "unknown");
    return Response.json({ error: "We couldn't make out that recording. Try again, or type it." }, { status: 502 });
  }
}
