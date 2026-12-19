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
  complete<T>(args: CompleteArgs<T> & { model: string }): Promise<{ data: unknown; inputTokens: number; outputTokens: number }>;
}

// Provider order: your own OpenAI key, then an OpenRouter key, then the Vercel AI Gateway.
// Keys are read from the server environment only and never sent to the browser.
type Provider = "openai" | "openrouter" | "gateway";
export const PROVIDER: Provider = process.env.OPENAI_API_KEY ? "openai" : process.env.OPENROUTER_API_KEY ? "openrouter" : "gateway";

const DEFAULTS: Record<Provider, [string, string]> = {
  openai: ["gpt-5-mini", "gpt-5-nano"],
  openrouter: ["openai/gpt-5-mini", "google/gemini-2.5-flash"],
  gateway: ["google/gemini-3-flash", "openai/gpt-5-mini"],
};
export const PRIMARY_MODEL = process.env.RZ_MODEL || DEFAULTS[PROVIDER][0];
export const FALLBACK_MODEL = process.env.RZ_FALLBACK_MODEL || DEFAULTS[PROVIDER][1];

let openai: ReturnType<typeof createOpenAI> | null = null;
let openrouter: ReturnType<typeof createOpenAI> | null = null;
function resolve(model: string): LanguageModel {
  if (PROVIDER === "openai") return (openai ??= createOpenAI({ apiKey: process.env.OPENAI_API_KEY }))(model);
  if (PROVIDER === "openrouter") {
    return (openrouter ??= createOpenAI({ apiKey: process.env.OPENROUTER_API_KEY, baseURL: "https://openrouter.ai/api/v1", name: "openrouter" })).chat(model);
  }
  return model; // AI Gateway model id
}

// Output caps keep every call cheap even if a model rambles.
const MAX_OUT: Record<string, number> = { Classify: 300, Extract: 5000, Analyse: 3500, Verify: 2500, Ask: 800, Normalise: 6000 };

export const gatewayAdapter: ModelAdapter = {
  async complete({ model, system, user, schema, temperature, stage }) {
    const isReasoning = /gpt-5|o\d/.test(model);
    const res = await generateObject({
      model: resolve(model),
      schema,
      system,
      messages: [{ role: "user", content: user as never }],
      temperature: isReasoning ? undefined : temperature,
      maxOutputTokens: MAX_OUT[stage] ?? 3000,
      providerOptions: isReasoning && PROVIDER !== "gateway" ? { openai: { reasoningEffort: "minimal" } } : undefined,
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

function formatIssues(err: unknown): string {
  if (err && typeof err === "object" && "issues" in err) {
    return JSON.stringify((err as { issues: unknown }).issues).slice(0, 800);
  }
  return String(err instanceof Error ? err.message : err).slice(0, 800);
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
    const model = i === maxTries - 1 ? FALLBACK_MODEL : PRIMARY_MODEL;
    const user =
      err && typeof args.user === "string"
        ? `${args.user}\n\nPrevious reply failed validation:\n${err}\nJSON only.`
        : args.user;
    const t0 = Date.now();
    try {
      const { data, inputTokens, outputTokens } = await adapter.complete({ ...args, user, model });
      const ok = args.schema.safeParse(data);
      log({ stage: args.stage, model, attempt: i + 1, inputTokens, outputTokens, latencyMs: Date.now() - t0, ok: ok.success, error: ok.success ? null : formatIssues(ok.error) });
      if (ok.success) return ok.data;
      err = formatIssues(ok.error);
    } catch (e) {
      err = formatIssues(e);
      log({ stage: args.stage, model, attempt: i + 1, inputTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, ok: false, error: err });
    }
  }
  throw new StageFailed(args.stage, err ?? "unknown error");
}

let override: ModelAdapter | null = null;
export function setAdapter(a: ModelAdapter | null) { override = a; }
export function getAdapter(): ModelAdapter { return override ?? gatewayAdapter; }
