// Getting opinion text from CourtListener. Ported from the original Case Briefer.
import { UserFacingError } from "./errors.js";

const API = process.env.COURTLISTENER_API_BASE || "https://www.courtlistener.com/api/rest/v4";
const TIMEOUT_MS = 30_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const OPINION_LABELS = {
  combined: "Combined opinion",
  unanimous: "Unanimous opinion",
  lead: "Majority / lead opinion",
  plurality: "Plurality opinion",
  concurrenceinpart: "Concurring in part / dissenting in part",
  concurrence: "Concurrence",
  dissent: "Dissent",
  addendum: "Addendum",
  remittitur: "Remittitur",
  rehearing: "Rehearing",
  onthemerits: "On the merits",
  onmotiontostrike: "On motion to strike",
};

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", sect: "§", para: "¶", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };

export function htmlToText(raw) {
  let s = String(raw || "");
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<\/(p|div|h\d|li|blockquote|tr)>/gi, "\n\n");
  s = s.replace(/<[^>]+>/g, "");
  s = s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
  s = s.replace(/[ \t\u00a0]+/g, " ");
  s = s.replace(/\n\s*\n\s*\n+/g, "\n\n");
  return s.trim();
}

export function opinionLabel(type, author = "") {
  const key = String(type || "").toLowerCase().replace(/^\d+/, "");
  const label = OPINION_LABELS[key] || "Opinion";
  return author ? `${label} (${author})` : label;
}

const REPORTER_PRIORITY = [/ U\.S\. /, / S\. ?Ct\. /, / L\. ?Ed\. /, / F\.(4th|3d|2d)? /, / F\. ?Supp\./, / P\.(3d|2d)? /, / N\.E\./, / N\.W\./, / S\.E\./, / S\.W\./, / A\.(3d|2d)? /, / So\./];

export function mainCitation(cites) {
  const list = (cites || []).filter((c) => c && !c.includes("LEXIS") && !c.includes(" WL "));
  for (const re of REPORTER_PRIORITY) {
    const hit = list.find((c) => re.test(` ${c} `));
    if (hit) return hit;
  }
  return list[0] || "";
}

async function get(url, token, params, fetchImpl, wait, retries = 4) {
  const u = new URL(url);
  for (const [k, v] of Object.entries(params || {})) u.searchParams.set(k, v);
  const headers = { "User-Agent": "ratio (N4ZER student portfolio project)" };
  if (token) headers.Authorization = `Token ${token}`;
  let res;
  let netFails = 0;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      res = await fetchImpl(u.toString(), { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      if (++netFails >= 3) throw new UserFacingError("CourtListener is responding slowly right now. Wait a moment and try again.", 503);
      await wait(2000);
      attempt--;
      continue;
    }
    if (res.status !== 429 || attempt === retries) break;
    const ra = Number(res.headers.get("retry-after"));
    await wait(Math.min(Number.isFinite(ra) && ra > 0 ? ra * 1000 : 2 ** attempt * 2000, 30_000));
  }
  if (res.status === 401 || res.status === 403) throw new UserFacingError("CourtListener refused the request. The site's CourtListener token may be missing or wrong.", 502);
  if (res.status === 429) throw new UserFacingError("CourtListener is asking us to slow down. Wait a minute and try again.", 503);
  if (!res.ok) throw new UserFacingError(`CourtListener returned an error (${res.status}).`, 502);
  return res.json();
}

export async function searchCases(query, { token, fetchImpl = fetch, wait = sleep, limit = 8 } = {}) {
  const q0 = String(query || "").trim();
  if (!q0) return [];
  const q = /^\d+\s+[A-Za-z0-9.\s]+?\s+\d+$/.test(q0) ? `citation:("${q0}")` : q0;
  const data = await get(`${API}/search/`, token, { q, type: "o", order_by: "score desc" }, fetchImpl, wait);
  const results = (data.results || []).slice(0, limit).map((it) => ({
    cluster_id: it.cluster_id,
    case_name: it.caseName || "Unknown case",
    citation: mainCitation(it.citation || []),
    cite_count: it.citeCount || 0,
    court: it.court || "",
    date_filed: String(it.dateFiled || "").slice(0, 10),
    url: it.absolute_url ? `https://www.courtlistener.com${it.absolute_url}` : "",
  }));
  results.sort((a, b) => b.cite_count - a.cite_count);
  return results;
}

export function dedupeCombined(opinions) {
  const combined = opinions.filter((o) => o.label.startsWith("Combined opinion"));
  const separate = opinions.filter((o) => !o.label.startsWith("Combined opinion"));
  if (!combined.length || !separate.length) return opinions;
  const len = (xs) => xs.reduce((n, o) => n + o.text.length, 0);
  return len(combined) >= 0.9 * len(separate) ? combined : separate;
}

const order = (label) => {
  const l = label.toLowerCase();
  if (l.includes("dissent") && !l.includes("concurring")) return 3;
  if (l.includes("concur")) return 2;
  return 1;
};

export async function fetchCase(result, { token, fetchImpl = fetch, wait = sleep } = {}) {
  const id = Number(result?.cluster_id);
  if (!Number.isInteger(id) || id <= 0) throw new UserFacingError("Pick a case from the search results first.");
  const cluster = await get(`${API}/clusters/${id}/`, token, { fields: "case_name,date_filed,sub_opinions" }, fetchImpl, wait);
  const fields = "type,author_str,html_with_citations,html_columbia,html_lawbox,xml_harvard,html,plain_text";
  let opinions = [];
  const subs = (cluster.sub_opinions || []).filter((u) => typeof u === "string" && u.startsWith(API)).slice(0, 12);
  for (let i = 0; i < subs.length; i++) {
    if (i) await wait(500); // space out requests so we don't trip the rate limit
    const op = await get(subs[i], token, { fields }, fetchImpl, wait);
    let text = "";
    for (const f of ["html_with_citations", "html_columbia", "html_lawbox", "xml_harvard", "html"]) {
      if (op[f]) { text = htmlToText(op[f]); break; }
    }
    if (!text) text = String(op.plain_text || "").trim();
    if (text) opinions.push({ label: opinionLabel(op.type, op.author_str), text });
  }
  if (!opinions.length) throw new UserFacingError("CourtListener has no opinion text for this case. Try pasting it instead.", 404);
  opinions = dedupeCombined(opinions).sort((a, b) => order(a.label) - order(b.label));
  return {
    case_name: String(result.case_name || cluster.case_name || "Unknown case").slice(0, 300),
    citation: String(result.citation || "").slice(0, 100),
    court: String(result.court || "").slice(0, 100),
    date_filed: String(result.date_filed || cluster.date_filed || "").slice(0, 10),
    url: `https://www.courtlistener.com/opinion/${id}/x/`,
    opinions,
  };
}

export const fullText = (opinions) => opinions.map((o) => `===== ${o.label.toUpperCase()} =====\n${o.text.trim()}`).join("\n\n");
