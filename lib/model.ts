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

const DEFAULTS: Record<Provider, [string, string]> = {
  openai: ["gpt-5-mini", "gpt-5-nano"],
  openrouter: ["openai/gpt-5-mini", "google/gemini-2.5-flash"],
  gateway: ["google/gemini-3-flash", "openai/gpt-5-mini"],
};
export const PRIMARY_MODEL = process.env.RZ_MODEL || DEFAULTS[PROVIDER][0];
const FALLBACK_PROVIDER: Provider = AVAILABLE[1] ?? PROVIDER;
export const FALLBACK_MODEL = process.env.RZ_FALLBACK_MODEL || (FALLBACK_PROVIDER === PROVIDER ? DEFAULTS[PROVIDER][1] : DEFAULTS[FALLBACK_PROVIDER][0]);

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
const MAX_OUT: Record<string, number> = { Classify: 2000, Extract: 12000, Analyse: 9000, Verify: 6000, Ask: 3000, Normalise: 10000 };

export const gatewayAdapter: ModelAdapter = {
  async complete({ model, system, user, schema, temperature, stage, provider }) {
    const p = (provider ?? PROVIDER) as Provider;
    const isReasoning = /gpt-5|o\d/.test(model);
    const res = await generateObject({
      model: resolve(p, model),
      schema,
      system,
      messages: [{ role: "user", content: user as never }],
      temperature: isReasoning ? undefined : temperature,
      maxOutputTokens: MAX_OUT[stage] ?? 6000,
      providerOptions: isReasoning && p === "openai" ? { openai: { reasoningEffort: "minimal" } }
        : isReasoning && p === "openrouter" ? { openrouter: { reasoning: { effort: "minimal" } } } : undefined,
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
  for (let i = 0; i < maxTries; i++) {
    // last attempt goes to the second provider, in case the first is rate-limited or down
    const last = i === maxTries - 1;
    const model = last ? FALLBACK_MODEL : PRIMARY_MODEL;
    const provider = last ? FALLBACK_PROVIDER : PROVIDER;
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
      log({ stage: args.stage, model: `${provider}/${model}`, attempt: i + 1, inputTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, ok: false, error: err });
    }
  }
  throw new StageFailed(args.stage, err ?? "unknown error");
}

let override: ModelAdapter | null = null;
export function setAdapter(a: ModelAdapter | null) { override = a; }
export function getAdapter(): ModelAdapter { return override ?? gatewayAdapter; }
