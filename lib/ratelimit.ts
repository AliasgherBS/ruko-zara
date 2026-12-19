// Guardrails for every model-backed endpoint.
//
// These limits live in the server instance's memory, so they reset when Vercel
// starts a fresh instance. They stop casual abuse and runaway loops; the hard
// backstop is the monthly budget set on the model provider's own dashboard.

type Bucket = number[];
const hits = new Map<string, Bucket>();

function take(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= max) { hits.set(key, arr); return false; }
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 10_000) hits.clear();
  return true;
}

export function clientKey(req: Request): string {
  return (req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
}

// A whole-app daily ceiling, so a shared link can't drain a small API balance.
let day = "";
let used = 0;
function underDailyCap(cost: number): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; used = 0; }
  const cap = Number(process.env.RZ_DAILY_LIMIT || 40);
  if (used + cost > cap) return false;
  used += cost;
  return true;
}

let inFlight = 0;

export type GuardKind = "review" | "ask" | "read" | "voice";
const LIMITS: Record<GuardKind, { perMinute: number; perHour: number; cost: number; maxBytes: number }> = {
  review: { perMinute: 2, perHour: 8, cost: 1, maxBytes: 400_000 },
  read: { perMinute: 4, perHour: 16, cost: 0.5, maxBytes: 9_000_000 },
  voice: { perMinute: 4, perHour: 20, cost: 0.1, maxBytes: 6_000_000 },
  ask: { perMinute: 6, perHour: 30, cost: 0.1, maxBytes: 120_000 },
};

const json = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** Same-site check: browsers send Origin on POST; scripts calling from elsewhere are refused. */
function sameSite(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}

/** Returns a refusal Response, or null when the request may go ahead. */
export function guard(req: Request, kind: GuardKind): Response | null {
  const L = LIMITS[kind];
  if (!sameSite(req)) return json(403, "Requests must come from the Ruko Zara app.");
  const len = Number(req.headers.get("content-length") ?? 0);
  if (!len || len > L.maxBytes) return json(413, "That's more than one review can take. Try the pages that matter.");
  const ip = clientKey(req);
  if (!take(`${kind}:m:${ip}`, L.perMinute, 60_000)) return json(429, "Easy, one at a time. Try again in a minute.");
  if (!take(`${kind}:h:${ip}`, L.perHour, 3_600_000)) return json(429, "You've hit this hour's limit. Try again a little later.");
  if (inFlight >= 6) return json(503, "Ruko Zara is busy right now. Try again in a moment.");
  if (!underDailyCap(L.cost)) return json(429, "Ruko Zara has reached today's limit. It resets at midnight UTC.");
  return null;
}

/** Wraps work so concurrent model-backed requests per instance stay bounded. */
export async function bounded<T>(fn: () => Promise<T>): Promise<T> {
  inFlight++;
  try { return await fn(); } finally { inFlight--; }
}
