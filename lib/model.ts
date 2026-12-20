import { generateObject, type LanguageModel } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import type { z } from "zod";
import type { RunLog } from "./types";

// The entire vendor surface the app is allowed to know about (spec §05).
// Calls go through the Vercel AI Gateway, so the provider is a config value.

export type ContentPart = { type: "text"; text: string } | { type: "image"; image: string; mediaType?: string };

export type CompleteArgs<T> = {
  stage: string;
  system: string;
  user: string | ContentPart[];
  schema: z.ZodType<T>;
  temperature?: number;
};

export interface ModelAdapter {
  complete<T>(args: CompleteArgs<T> & { model: string; provider?: string }): Promise<{ data: unknown; inputTokens: number; outputTokens: number }>;
}

// Providers: your own OpenAI key, an OpenRouter key, and the Vercel AI Gateway.
// Keys are read from the server environment only and never sent to the browser.
// The first two tries go to the first available provider; the last try goes to the
// next one, so one provider failing doesn't sink a review.
type Provider = "openai" | "openrouter" | "gateway";
const AVAILABLE: Provider[] = [
  ...(process.env.OPENAI_API_KEY ? (["openai"] as const) : []),
  ...(process.env.OPENROUTER_API_KEY ? (["openrouter"] as const) : []),
];
if (!AVAILABLE.length) AVAILABLE.push("gateway");
export const PROVIDER: Provider = AVAILABLE[0];

// gpt-5-mini and gpt-5-nano were retired by OpenAI on Dec 11, 2026. Their listed replacements:
// gpt-6.1-terra (for gpt-5-mini) and gpt-6-luna (for gpt-5-nano). To keep cost low, only the two
// steps that decide quality (pulling facts out, finding the catches) use terra; the rest use luna.
const OPENAI_BY_STAGE: Record<string, string> = { Extract: "gpt-6.1-terra", Analyse: "gpt-6.1-terra" };
// The last attempt of every stage goes here, so a wrong id silently costs the whole
// safety net. Both of these were confirmed by a real call on Dec 20: gemini-3.5-flash is
// served by Google, gpt-5-mini by Azure. Do not guess an id from another provider's
// catalogue — "google/gemini-2.5-flash" sat here for a few hours and OpenRouter answers
// it with "no longer available on OpenRouter: no provider serves this model", which made
// every fallback fail. Check against https://openrouter.ai/api/v1/models before editing.
const DEFAULTS: Record<Provider, [string, string]> = {
  openai: ["gpt-6-luna", "gpt-6-luna"],
  openrouter: ["google/gemini-3.5-flash", "openai/gpt-5-mini"],
  gateway: ["google/gemini-3-flash", "google/gemini-2.5-flash"],
};
const FALLBACK_PROVIDER: Provider = AVAILABLE[1] ?? PROVIDER;
/** RZ_MODEL / RZ_FALLBACK_MODEL in the environment override everything. */
export function modelFor(stage: string, last: boolean): { provider: Provider; model: string } {
  if (last) {
    const model = process.env.RZ_FALLBACK_MODEL
      || (FALLBACK_PROVIDER === PROVIDER ? (PROVIDER === "openai" ? "gpt-6-luna" : DEFAULTS[PROVIDER][1]) : DEFAULTS[FALLBACK_PROVIDER][0]);
    return { provider: FALLBACK_PROVIDER, model };
  }
  const model = process.env.RZ_MODEL || (PROVIDER === "openai" ? OPENAI_BY_STAGE[stage] ?? DEFAULTS.openai[0] : DEFAULTS[PROVIDER][0]);
  return { provider: PROVIDER, model };
}
export const PRIMARY_MODEL = modelFor("Extract", false).model;
export const FALLBACK_MODEL = modelFor("Extract", true).model;

let openai: ReturnType<typeof createOpenAI> | null = null;
let openrouter: ReturnType<typeof createOpenAI> | null = null;
function resolve(provider: Provider, model: string): LanguageModel {
  if (provider === "openai") return (openai ??= createOpenAI({ apiKey: process.env.OPENAI_API_KEY }))(model);
  if (provider === "openrouter") {
    return (openrouter ??= createOpenAI({ apiKey: process.env.OPENROUTER_API_KEY, baseURL: "https://openrouter.ai/api/v1", name: "openrouter" })).chat(model);
  }
  return model; // AI Gateway model id
}

// Output caps keep every call cheap even if a model rambles (reasoning tokens count too).
const MAX_OUT: Record<string, number> = { Classify: 1500, Extract: 8000, Analyse: 7000, Verify: 5000, Ask: 1500, Normalise: 8000 };

export const gatewayAdapter: ModelAdapter = {
  async complete({ model, system, user, schema, temperature, stage, provider }) {
    const p = (provider ?? PROVIDER) as Provider;
    const isReasoning = /gpt-[5-9]|(^|\/)o\d/.test(model);
    // gpt-6 family takes "none"; gpt-5 family took "minimal".
    const effort = /gpt-[6-9]/.test(model) ? "none" : "minimal";
    const sampling = !isReasoning || effort === "none";
    // NOTE: generateObject is deprecated in AI SDK v7 (replaced by generateText with
    // `output: Output.object({ schema })`). The swap was written and type-checked on
    // Dec 20, then reverted unshipped: the API keys live only in Vercel's Production
    // environment, so neither a preview deploy nor a local run could prove the new
    // call works against OpenAI and OpenRouter. Deprecated-but-working beat untested
    // during judging. Do it first after the hackathon, and test a real review.
    const res = await generateObject({
      model: resolve(p, model),
      schema,
      system,
      messages: [{ role: "user", content: user as never }],
      temperature: sampling ? temperature : undefined,
      maxOutputTokens: MAX_OUT[stage] ?? 6000,
      providerOptions: isReasoning && p === "openai" ? { openai: { reasoningEffort: effort } }
        : isReasoning && p === "openrouter" ? { openrouter: { reasoning: { effort } } } : undefined,
      maxRetries: 1,
    });
    return {
      data: res.object,
      inputTokens: res.usage?.inputTokens ?? 0,
      outputTokens: res.usage?.outputTokens ?? 0,
    };
  },
};

export class StageFailed extends Error {
  constructor(public stage: string, message: string) {
    super(message);
  }
}

export function scrub(s: string): string {
  return s.replace(/(sk|rk|pk)-[A-Za-z0-9_-]{8,}/g, "[key]").replace(/Bearer\s+\S+/gi, "Bearer [key]");
}

function formatIssues(err: unknown): string {
  if (err && typeof err === "object" && "issues" in err) {
    return JSON.stringify((err as { issues: unknown }).issues).slice(0, 800);
  }
  return scrub(String(err instanceof Error ? err.message : err)).slice(0, 800);
}

/** The validate-and-retry loop (spec §05). Every attempt is logged; failure is visible, never swallowed. */
export async function callStage<T>(
  args: CompleteArgs<T>,
  log: (r: RunLog) => void,
  adapter: ModelAdapter = getAdapter(),
  maxTries = 3,
): Promise<T> {
  let err: string | null = null;
  let skipToFallback = false;
  for (let i = 0; i < maxTries; i++) {
    // last attempt goes to the second provider, in case the first is rate-limited or down
    const last = i === maxTries - 1;
    const { model, provider } = modelFor(args.stage, last || skipToFallback);
    const user =
      err && typeof args.user === "string"
        ? `${args.user}\n\nPrevious reply failed validation:\n${err}\nJSON only.`
        : args.user;
    const t0 = Date.now();
    try {
      const { data, inputTokens, outputTokens } = await adapter.complete({ ...args, user, model, provider });
      const ok = args.schema.safeParse(data);
      log({ stage: args.stage, model: `${provider}/${model}`, attempt: i + 1, inputTokens, outputTokens, latencyMs: Date.now() - t0, ok: ok.success, error: ok.success ? null : formatIssues(ok.error) });
      if (ok.success) return ok.data;
      err = formatIssues(ok.error);
    } catch (e) {
      err = formatIssues(e);
      console.error(`[${args.stage}] ${provider}/${model} try ${i + 1}: ${err.slice(0, 300)}`); // provider error only, never document text
      // A retired or unknown model won't work on a second try: go straight to the backup.
      if (/deprecated|does not exist|model_not_found|not found|no longer available/i.test(err)) skipToFallback = true;
      log({ stage: args.stage, model: `${provider}/${model}`, attempt: i + 1, inputTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, ok: false, error: err });
    }
  }
  throw new StageFailed(args.stage, err ?? "unknown error");
}

let override: ModelAdapter | null = null;
export function setAdapter(a: ModelAdapter | null) { override = a; }
export function getAdapter(): ModelAdapter { return override ?? gatewayAdapter; }
