// Generate a structured case brief with Claude. Ported from the original Case Briefer.
import { UserFacingError } from "./errors.js";

const API = process.env.ANTHROPIC_API_BASE || "https://api.anthropic.com/v1";
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
export const MAX_SOURCE_CHARS = 400_000; // roughly 100k tokens; long enough for nearly every opinion

export const SECTIONS = [
  ["procedural_history", "Procedural History", "How the case reached this court: lower court rulings, appeals, and what this court was asked to review."],
  ["facts", "Facts", "Only the legally relevant facts, in neutral language, in a few sentences."],
  ["issues", "Issue(s)", "The legal question(s) the court decided, each phrased as a yes/no question."],
  ["rule", "Rule", "The legal rule, test, statute or precedent the court applied."],
  ["holding", "Holding", "The court's answer to each issue, stated as a direct answer to the question."],
  ["reasoning", "Reasoning", "Why the court decided as it did: the key steps of its analysis and the policy reasons it gave."],
  ["disposition", "Disposition", "What the court did with the case (affirmed, reversed, remanded, vacated, etc.)."],
  ["separate_opinions", "Concurrences & Dissents", "Who wrote each concurrence or dissent and its main point. If there are none, say so."],
];
export const SECTION_KEYS = SECTIONS.map(([k]) => k);

const SYSTEM_PROMPT = `You are an experienced law clerk writing a case brief for an attorney.

Rules:
- Use ONLY the opinion text provided. Never add facts, citations or holdings from memory.
- Each section is its own plain-text field, with its quotes in the matching \`_quotes\` list. Never put markup, XML or other fields inside a text field.
- For every section, give 1-3 supporting quotes copied EXACTLY, word for word, from the opinion text (same spelling and punctuation; no ellipses inside a quote). Each quote must be a complete sentence or clause of 8-60 words that on its own supports the point; never a fragment. These quotes will be machine-checked against the opinion, so do not paraphrase inside them.
- If the opinion doesn't address something, say "Not stated in the opinion" and leave quotes empty.
- Write clearly and concisely, the way a careful junior associate would.
- Do not give legal advice.
- Always respond by calling the write_case_brief tool.`;

function toolSchema() {
  const props = {
    case_name: { type: "string", description: "Short case name, e.g. 'Miranda v. Arizona'." },
    citation: { type: "string", description: "Reporter citation if it appears in the text, else ''." },
    court: { type: "string", description: "Deciding court, if stated." },
    year: { type: "string", description: "Year decided, if stated." },
    parties: { type: "string", description: "Who sued whom and each party's role (e.g. petitioner/respondent)." },
    bottom_line: { type: "string", description: "One sentence an attorney could say in a hallway about why this case matters." },
  };
  for (const [key, heading, desc] of SECTIONS) {
    props[key] = { type: "string", description: `${heading}: ${desc} Plain text only.` };
    props[`${key}_quotes`] = { type: "array", items: { type: "string" }, maxItems: 3, description: `1-3 exact quotes from the opinion supporting the ${heading} section.` };
  }
  return {
    name: "write_case_brief",
    description: "Record the completed case brief. Every field is plain text or a list of plain-text quotes.",
    input_schema: { type: "object", properties: props, required: Object.keys(props) },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callClaude(body, apiKey, fetchImpl, wait) {
  let lastStatus = 0;
  for (const d of [0, 3000, 8000]) {
    if (d) await wait(d);
    const res = await fetchImpl(`${API}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify(body),
    });
    if (res.ok) return res.json();
    lastStatus = res.status;
    const text = await res.text().catch(() => "");
    console.error("[brief] Anthropic", res.status, text.slice(0, 300).replace(apiKey, "[REDACTED]"));
    if (res.status === 401) throw new UserFacingError("The site's Anthropic API key was rejected.", 502);
    if (/credit balance/i.test(text)) throw new UserFacingError("The site has run out of AI credits for now. Please try again later.", 503);
    if (res.status === 404 && /model/i.test(text)) throw new UserFacingError("The AI model name wasn't found. Check ANTHROPIC_MODEL.", 502);
    if (![429, 500, 502, 503, 529].includes(res.status)) break;
  }
  if ([429, 529, 503].includes(lastStatus)) throw new UserFacingError("The AI service is busy right now. Please try again in a minute.", 503);
  throw new UserFacingError("Something went wrong writing the brief. Please try again.", 502);
}

export async function generateBrief(opinionText, { apiKey, known = {}, fetchImpl = fetch, wait = sleep } = {}) {
  if (!apiKey) throw new UserFacingError("The site isn't set up yet (missing Anthropic key).", 500);
  const truncated = opinionText.length > MAX_SOURCE_CHARS;
  const text = opinionText.slice(0, MAX_SOURCE_CHARS);
  const lines = Object.entries(known).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
  const meta = lines.length ? `Known case details (from the court database):\n${lines.join("\n")}\n\n` : "";
  const messages = [{ role: "user", content: `${meta}<opinion>\n${text}\n</opinion>\n\nWrite the case brief by calling the write_case_brief tool.` }];
  // Newer models don't allow forcing a tool, so we let the model choose and ask once more if needed.
  for (let i = 0; i < 2; i++) {
    const data = await callClaude(
      { model: MODEL, max_tokens: 8000, system: SYSTEM_PROMPT, tools: [toolSchema()], tool_choice: { type: "auto" }, messages },
      apiKey, fetchImpl, wait
    );
    const block = (data.content || []).find((b) => b.type === "tool_use" && b.name === "write_case_brief");
    if (block) return { brief: normalizeBrief(block.input), truncated };
    messages.push({ role: "assistant", content: data.content || [] }, { role: "user", content: "Please record the brief by calling the write_case_brief tool now." });
  }
  throw new UserFacingError("The AI didn't return a brief. Please try again.", 502);
}

function maybeJson(v) {
  if (typeof v === "string" && /^[\s]*[[{]/.test(v)) {
    try { return JSON.parse(v); } catch { /* not JSON */ }
  }
  return v;
}

const PARAM_RE = /<parameter name="([^"]+)">([\s\S]*?)(?=<\/parameter>|<parameter name=|$)/g;
const stripMarkup = (s) => String(s).replace(/<\/?parameter[^>]*>/g, "").trim();

// Make every section {summary, quotes[]}, whatever shape the model returned.
export function normalizeBrief(raw) {
  let brief = maybeJson(raw);
  if (!brief || typeof brief !== "object" || Array.isArray(brief)) throw new UserFacingError("The AI returned the brief in an unexpected format. Please try again.", 502);
  brief = { ...brief };
  for (const [key, val] of Object.entries(brief)) {
    if (typeof val === "string" && val.includes("<parameter name=")) {
      const leaked = {};
      for (const m of val.matchAll(PARAM_RE)) if (!(m[1].trim() in leaked)) leaked[m[1].trim()] = maybeJson(m[2].trim());
      brief[key] = "summary" in leaked || "quotes" in leaked
        ? { summary: leaked.summary || "", quotes: leaked.quotes || [] }
        : val.split(/<parameter name=/)[0].trim();
      for (const [n, v] of Object.entries(leaked)) if (n !== "summary" && n !== "quotes" && !brief[n]) brief[n] = v;
    }
  }
  const out = {};
  for (const k of ["case_name", "citation", "court", "year", "parties", "bottom_line"]) {
    const v = brief[k];
    out[k] = typeof v === "string" ? v.trim() : v ? JSON.stringify(v) : "";
  }
  for (const key of SECTION_KEYS) {
    const sec = maybeJson(brief[key]);
    let quotes = maybeJson(brief[`${key}_quotes`] ?? []);
    let summary;
    if (sec && typeof sec === "object" && !Array.isArray(sec)) {
      summary = sec.summary || sec.text || "";
      if (!quotes || (Array.isArray(quotes) && !quotes.length)) quotes = maybeJson(sec.quotes || []);
    } else if (Array.isArray(sec)) summary = sec.join("\n");
    else summary = sec || "";
    if (typeof quotes === "string") quotes = quotes.trim() ? [quotes] : [];
    if (!Array.isArray(quotes)) quotes = [];
    out[key] = {
      summary: stripMarkup(typeof summary === "string" ? summary : String(summary)) || "Not provided.",
      quotes: quotes.map(stripMarkup).filter(Boolean).slice(0, 3),
    };
  }
  return out;
}
