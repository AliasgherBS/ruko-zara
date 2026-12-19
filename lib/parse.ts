// Dates, currency, durations and arithmetic are code, never the model (spec §06).

export type Money = { amount: number; currency: string; period: "hour" | "day" | "week" | "month" | "year" | "once" };

const CURRENCIES: [RegExp, string][] = [
  [/\bPKR\b|\bRs\.?(?=\s|\d)|₨/i, "PKR"],
  [/\bINR\b|₹/i, "INR"],
  [/\bAED\b|\bDhs?\.?\b/i, "AED"],
  [/\bSAR\b/i, "SAR"],
  [/\bUSD\b|US\$|\$/i, "USD"],
  [/\bGBP\b|£/i, "GBP"],
  [/\bEUR\b|€/i, "EUR"],
];

const WORD_NUM: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, fifteen: 15, thirty: 30, sixty: 60, ninety: 90, a: 1, an: 1,
};

export function parseMoney(raw: string | null | undefined): Money | null {
  if (!raw) return null;
  const s = raw.replace(/\u00A0/g, " ");
  let currency = "";
  for (const [re, code] of CURRENCIES) if (re.test(s)) { currency = code; break; }
  // amount: 150,000 | 1,50,000 | 150000.50 | 150k | 1.5 lakh
  const m = s.match(/(\d{1,3}(?:[,\s]\d{2,3})+|\d+(?:\.\d+)?)\s*(k|thousand|lakh|lac|lakhs|m|million|mn)?\b/i);
  if (!m) return null;
  let amount = parseFloat(m[1].replace(/[,\s]/g, ""));
  const mult = (m[2] || "").toLowerCase();
  if (mult === "k" || mult === "thousand") amount *= 1_000;
  else if (mult.startsWith("lak") || mult === "lac") amount *= 100_000;
  else if (mult === "m" || mult === "million" || mult === "mn") amount *= 1_000_000;
  if (!isFinite(amount) || amount <= 0) return null;
  const lower = s.toLowerCase();
  let period: Money["period"] = "once";
  if (/per\s*hour|\/\s*h(ou)?r|hourly|an hour/.test(lower)) period = "hour";
  else if (/per\s*day|\/\s*day|daily|a day/.test(lower)) period = "day";
  else if (/per\s*week|\/\s*w(ee)?k|weekly|a week/.test(lower)) period = "week";
  else if (/per\s*month|\/\s*mo(nth)?|monthly|p\.?m\.?\b|a month|per mensem/.test(lower)) period = "month";
  else if (/per\s*(annum|year)|\/\s*y(ea)?r|annual|yearly|p\.?a\.?\b|a year/.test(lower)) period = "year";
  return { amount, currency: currency || "", period };
}

export function formatMoney(m: { amount: number; currency: string }): string {
  const loc = m.currency === "PKR" || m.currency === "INR" ? "en-US" : "en-US";
  const n = Math.round(m.amount).toLocaleString(loc);
  return m.currency ? `${m.currency} ${n}` : n;
}

export function annualise(m: Money): { amount: number; formula: string } | null {
  switch (m.period) {
    case "month": return { amount: m.amount * 12, formula: "monthly × 12" };
    case "week": return { amount: m.amount * 52, formula: "weekly × 52" };
    default: return null;
  }
}

// ---------- Schedules ----------

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const DAY_RE = "(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)";

function dayIndex(tok: string): number {
  const t = tok.toLowerCase().slice(0, 3);
  return DAYS.findIndex((d) => d.startsWith(t));
}

export type Schedule = { days: string[]; startMin: number; endMin: number; hoursPerDay: number; weeklyHours: number };

function parseClock(tok: string): number | null {
  const m = tok.trim().toLowerCase().replace(/\./g, "").match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a m|p m)?$/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  const ap = m[3]?.replace(" ", "");
  if (h > 24 || min > 59) return null;
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  return h * 60 + min;
}

export function parseSchedule(raw: string | null | undefined): Schedule | null {
  if (!raw) return null;
  const s = raw.replace(/[\u2010-\u2015]/g, "-").replace(/\u00A0/g, " ");
  // Days: a range ("Monday through Saturday", "Mon-Sat") or a count ("six days a week", "5 days")
  let days: string[] = [];
  const range = s.match(new RegExp(`${DAY_RE}\\s*(?:-|to|through|thru|till|until)\\s*${DAY_RE}`, "i"));
  if (range) {
    const a = dayIndex(range[1]), b = dayIndex(range[2]);
    if (a >= 0 && b >= 0) {
      for (let i = a; ; i = (i + 1) % 7) { days.push(DAYS[i]); if (i === b || days.length > 7) break; }
    }
  } else {
    const count = s.match(/\b(\d|one|two|three|four|five|six|seven)\s*(?:working\s*)?days?\b/i);
    if (count) {
      const n = /\d/.test(count[1]) ? parseInt(count[1], 10) : WORD_NUM[count[1].toLowerCase()];
      if (n >= 1 && n <= 7) days = DAYS.slice(0, n);
    }
  }
  // Times: "10:00 a.m. to 7:00 p.m.", "10am-7pm", "09:00–18:00"
  const T = "(\\d{1,2}(?::\\d{2})?\\s*(?:a\\.?\\s?m\\.?|p\\.?\\s?m\\.?)?)";
  const tm = s.match(new RegExp(`${T}\\s*(?:-|to|till|until)\\s*${T}`, "i"));
  if (!days.length || !tm) return null;
  let start = parseClock(tm[1]);
  let end = parseClock(tm[2]);
  if (start == null || end == null) return null;
  // "10 - 7" with no am/pm: assume the end is afternoon
  if (end <= start && !/[ap]\.?\s?m/i.test(tm[2]) && end + 720 > start) end += 720;
  if (end <= start) return null;
  const hoursPerDay = (end - start) / 60;
  if (hoursPerDay > 16) return null;
  return { days, startMin: start, endMin: end, hoursPerDay, weeklyHours: +(hoursPerDay * days.length).toFixed(2) };
}

// ---------- Durations ----------

export type Duration = { value: number; unit: "day" | "week" | "month" | "year"; days: number };

export function parseDuration(raw: string | null | undefined): Duration | null {
  if (!raw) return null;
  const m = raw.toLowerCase().match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|thirty|sixty|ninety|a|an)\s*(?:\(\d+\)\s*)?(calendar\s+|working\s+|business\s+)?(day|week|month|year)s?\b/);
  if (!m) return null;
  const value = /\d/.test(m[1]) ? parseInt(m[1], 10) : WORD_NUM[m[1]];
  if (!value) return null;
  const unit = m[3] as Duration["unit"];
  const per = { day: 1, week: 7, month: 30, year: 365 }[unit];
  return { value, unit, days: value * per };
}

export function minutesToClock(min: number): string {
  const h = Math.floor(min / 60), m = min % 60;
  const ap = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? ":" + String(m).padStart(2, "0") : ""} ${ap}`;
}
