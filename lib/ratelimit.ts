// A small per-instance limiter: keeps one visitor from running up model costs.
const hits = new Map<string, number[]>();
export function allow(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= max) { hits.set(key, arr); return false; }
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 5000) hits.clear();
  return true;
}
export function clientKey(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
}

// A whole-app daily ceiling, so a shared link can't drain a small API balance.
let day = "";
let used = 0;
export function underDailyCap(cost = 1): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; used = 0; }
  const cap = Number(process.env.RZ_DAILY_LIMIT || 60);
  if (used + cost > cap) return false;
  used += cost;
  return true;
}
