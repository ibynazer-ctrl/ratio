// Check that every quote in the brief really appears in the opinion.
// Ported from the original Case Briefer (exact match first, then a fuzzy window match).

const PUNCT = { "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u2013": "-", "\u2014": "-", "\u00a0": " ", "\u00ad": "" };

export function normalize(text) {
  return String(text || "")
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u201c\u201d\u2013\u2014\u00a0\u00ad]/g, (c) => PUNCT[c])
    .replace(/-\s*\n\s*/g, "") // words broken across lines in PDFs
    .replace(/\[\*?\d+\]|\*\d+/g, " ") // star-paging markers like *437 or [*437]
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export const MIN_QUOTE_WORDS = 6;

// Ratcliff/Obershelp similarity, the same measure Python's difflib.SequenceMatcher.ratio() uses.
export function similarity(a, b) {
  if (!a.length && !b.length) return 1;
  const matches = (aLo, aHi, bLo, bHi) => {
    let best = 0, bi = 0, bj = 0;
    let prev = new Map();
    for (let i = aLo; i < aHi; i++) {
      const cur = new Map();
      for (let j = bLo; j < bHi; j++) {
        if (a[i] === b[j]) {
          const k = (prev.get(j - 1) || 0) + 1;
          cur.set(j, k);
          if (k > best) { best = k; bi = i - k + 1; bj = j - k + 1; }
        }
      }
      prev = cur;
    }
    if (!best) return 0;
    return best + matches(aLo, bi, bLo, bj) + matches(bi + best, aHi, bj + best, bHi);
  };
  return (2 * matches(0, a.length, 0, b.length)) / (a.length + b.length);
}

export function checkQuote(quote, sourceNorm) {
  const q = normalize(quote).replace(/^[\s"']+|[\s"']+$/g, "");
  if (!q) return { status: "not_found", score: 0 };
  if (q.split(" ").length < MIN_QUOTE_WORDS) return { status: "too_short", score: 0 };
  if (sourceNorm.includes(q)) return { status: "verified", score: 1 };
  const words = q.split(" ");
  const anchor = words.slice(0, Math.min(4, words.length)).join(" ");
  let best = 0;
  let start = sourceNorm.indexOf(anchor);
  for (let tries = 0; start !== -1 && tries < 50; tries++) {
    const window = sourceNorm.slice(start, start + q.length);
    best = Math.max(best, similarity(q, window));
    start = sourceNorm.indexOf(anchor, start + 1);
  }
  return best >= 0.9 ? { status: "close", score: best } : { status: "not_found", score: best };
}

export function verifyBrief(brief, sourceText, sectionKeys) {
  const sourceNorm = normalize(sourceText);
  const counts = { verified: 0, close: 0, too_short: 0, not_found: 0 };
  const checks = {};
  for (const key of sectionKeys) {
    checks[key] = (brief[key]?.quotes || []).map((quote) => {
      const { status, score } = checkQuote(quote, sourceNorm);
      counts[status]++;
      return { quote, status, score: Math.round(score * 100) / 100 };
    });
  }
  return { checks, counts };
}
