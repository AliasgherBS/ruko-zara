// Calibrated language, enforced in code (spec §11).
const SOFTEN: [RegExp, string][] = [
  [/\bidentity fraud\b/gi, "identity theft"],
  [/\b(a |an )?(scam|fraud)(ster)?s? (message|text|link|call)\b/gi, "$1suspicious $4"],
  [/\b(scam|fraud(ulent)?)\b/gi, "suspicious"],
  [/\bfake\b/gi, "unverified"],
  [/\byou should\b/gi, "it may be worth it to"],
  [/\billegal(ly)?\b/gi, "worth checking against the law"],
  [/\bguaranteed\b/gi, "promised"],
];
const HARD = [/\bsafe to sign\b/i, /\bdefinitely\b/i, /\b(accept|reject|decline) (this|the) offer\b/i, /\bdo not sign\b/i, /\bdon't sign\b/i];

export const BANNED = ["fraud", "fake", "illegal", "scam", "you should", "safe to sign", "guaranteed"];

/** Returns softened text, or null when the text must be dropped. */
export function calibrate(text: string): { text: string; changed: boolean } | null {
  let out = text;
  for (const [re, rep] of SOFTEN) out = out.replace(re, rep);
  if (HARD.some((re) => re.test(out))) return null;
  return { text: out, changed: out !== text };
}

export function containsBanned(text: string): boolean {
  const t = text.toLowerCase();
  return BANNED.some((b) => new RegExp(`\\b${b}\\b`).test(t));
}

/** "Please confirm X?" -> "Please confirm X." ; keeps real questions as questions. */
export function tidyQuestion(text: string): string {
  const t = text.trim();
  if (/^(please|kindly)\b/i.test(t) && t.endsWith("?")) return t.slice(0, -1).trimEnd() + ".";
  return t;
}
