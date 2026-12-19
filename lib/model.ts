import { generateObject } from "ai";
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

export const PRIMARY_MODEL = process.env.RZ_MODEL || "google/gemini-3-flash";
export const FALLBACK_MODEL = process.env.RZ_FALLBACK_MODEL || "openai/gpt-5-mini";

export const gatewayAdapter: ModelAdapter = {
  async complete({ model, system, user, schema, temperature }) {
    const content = typeof user === "string" ? user : user;
    const res = await generateObject({
      model,
      schema,
      system,
      messages: [{ role: "user", content: content as never }],
      temperature,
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
