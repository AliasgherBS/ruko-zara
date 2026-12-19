// Quote grounding (spec §06): a quote the model produced is worthless until
// code finds it in the source. Offsets returned are in the ORIGINAL text.

export type GroundResult =
  | { grounded: true; charStart: number; charEnd: number; fuzzy?: boolean; ratio?: number }
  | { grounded: false };

/** Normalise and keep a map from each normalised char back to its original index. */
export function normaliseWithMap(src: string): { text: string; map: number[] } {
  const out: string[] = [];
  const map: number[] = [];
  let prevSpace = true; // trims leading whitespace
  for (let i = 0; i < src.length; i++) {
    let c = src[i];
    if (c === "\u2018" || c === "\u2019" || c === "\u02BC" || c === "`") c = "'";
    else if (c === "\u201C" || c === "\u201D") c = '"';
    else if (/[\u2010-\u2015\u2212]/.test(c)) c = "-";
    if (/\s/.test(c) || c === "\u00A0") {
      if (prevSpace) continue;
      out.push(" ");
      map.push(i);
      prevSpace = true;
      continue;
    }
    prevSpace = false;
    out.push(c.toLowerCase());
    map.push(i);
  }
  while (out.length && out[out.length - 1] === " ") { out.pop(); map.pop(); }
  return { text: out.join(""), map };
}

export function norm(s: string): string {
  return normaliseWithMap(s).text;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = new Array(n + 1);
  let cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    const ai = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ai === b.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}

export function ratio(a: string, b: string): number {
  const len = Math.max(a.length, b.length);
  return len === 0 ? 1 : 1 - levenshtein(a, b) / len;
}

/** Best fuzzy window: anchored on short probes from the needle, so it stays fast on long documents. */
function bestWindow(hay: string, needle: string): { ratio: number; start: number; end: number } {
  let best = { ratio: 0, start: -1, end: -1 };
  const L = needle.length;
  if (L < 12 || L > 600) return best;
  const probe = Math.min(8, Math.floor(L / 3));
  const probes = [0, Math.floor(L / 2) - Math.floor(probe / 2), L - probe];
  const starts = new Set<number>();
  for (const p of probes) {
    const frag = needle.slice(p, p + probe);
    let at = hay.indexOf(frag);
    let guard = 0;
    while (at >= 0 && guard++ < 80) {
      starts.add(Math.max(0, at - p));
      at = hay.indexOf(frag, at + 1);
    }
  }
  const slack = Math.max(2, Math.floor(L * 0.08));
  for (const s0 of starts) {
    for (let ds = -slack; ds <= slack; ds += 1) {
      const s = s0 + ds;
      if (s < 0) continue;
      for (const len of [L - slack, L, L + slack]) {
        if (s + len > hay.length || len <= 0) continue;
        const r = ratio(hay.slice(s, s + len), needle);
        if (r > best.ratio) best = { ratio: r, start: s, end: s + len };
      }
    }
  }
  return best;
}

export function ground(quote: string, sourceText: string, threshold = 0.92): GroundResult {
  if (!quote || !quote.trim()) return { grounded: false };
  const H = normaliseWithMap(sourceText);
  const needle = norm(quote).replace(/^["']+|["']+$/g, "").replace(/\.\.\.|…/g, "").trim();
  if (needle.length < 3) return { grounded: false };
  const at = H.text.indexOf(needle);
  if (at >= 0) {
    return { grounded: true, charStart: H.map[at], charEnd: H.map[at + needle.length - 1] + 1 };
  }
  const best = bestWindow(H.text, needle);
  if (best.ratio >= threshold) {
    return {
      grounded: true, fuzzy: true, ratio: best.ratio,
      charStart: H.map[best.start], charEnd: H.map[best.end - 1] + 1,
    };
  }
  return { grounded: false };
}

/** Which page an offset falls on. */
export function pageForOffset(pages: { page: number; charStart: number; charEnd: number }[], off: number): number | undefined {
  for (const p of pages) if (off >= p.charStart && off < p.charEnd) return p.page;
  return pages.length ? pages[pages.length - 1].page : undefined;
}
