import test from "node:test";
import assert from "node:assert/strict";
import { normalize, checkQuote, similarity, verifyBrief } from "../lib/verify.js";
import { htmlToText, mainCitation, opinionLabel, dedupeCombined, searchCases, fetchCase } from "../lib/courtlistener.js";
import { normalizeBrief, generateBrief, SECTION_KEYS } from "../lib/brief.js";

const OPINION = `The prosecution may not use statements, whether exculpatory or inculpatory, stemming from custodial interrogation of the defendant unless it demonstrates the use of procedural safeguards effective to secure the privilege against self-incrimination. *445 By custodial interrogation, we mean questioning initiated by law enforcement officers after a person has been taken into custody.`;
const SRC = normalize(OPINION);

test("normalize removes star paging and smart punctuation", () => {
  assert.equal(normalize("the “privilege” — *445 against"), `the "privilege" - against`);
});

test("quote statuses: verified, close, too short, not found", () => {
  assert.equal(checkQuote("unless it demonstrates the use of procedural safeguards effective to secure the privilege", SRC).status, "verified");
  assert.equal(checkQuote("By custodial interrogation, we mean questioning initiated by law enforcement officer after a person has been taken into custody.", SRC).status, "close");
  assert.equal(checkQuote("custodial interrogation of the", SRC).status, "too_short");
  assert.equal(checkQuote("The defendant must always be released immediately upon any arrest whatsoever.", SRC).status, "not_found");
});

test("similarity matches difflib on simple cases", () => {
  assert.equal(similarity("abcd", "abcd"), 1);
  assert.equal(similarity("abcd", "bcde"), 0.75);
});

test("verifyBrief counts every status", () => {
  const brief = { holding: { summary: "x", quotes: ["unless it demonstrates the use of procedural safeguards effective", "made up words that are not in it at all"] }, facts: { summary: "y", quotes: [] } };
  const { counts, checks } = verifyBrief(brief, OPINION, ["holding", "facts"]);
  assert.deepEqual(counts, { verified: 1, close: 0, too_short: 0, not_found: 1 });
  assert.equal(checks.facts.length, 0);
});

test("CourtListener helpers", () => {
  assert.equal(htmlToText("<p>Held:&nbsp;the&amp;court</p><p>Next</p>"), "Held: the&court\n\nNext");
  assert.equal(mainCitation(["1966 U.S. LEXIS 2817", "86 S. Ct. 1602", "384 U.S. 436"]), "384 U.S. 436");
  assert.equal(opinionLabel("040dissent", "Harlan"), "Dissent (Harlan)");
  const ops = [{ label: "Combined opinion", text: "x".repeat(100) }, { label: "Dissent", text: "y".repeat(50) }];
  assert.equal(dedupeCombined(ops).length, 1);
});

test("search sorts the most-cited case first and builds a citation query", async () => {
  let url;
  const fetchImpl = async (u) => { url = u; return new Response(JSON.stringify({ results: [
    { cluster_id: 1, caseName: "Minor case", citation: ["1 F.3d 1"], citeCount: 3, dateFiled: "1990-01-01", court: "Ct" },
    { cluster_id: 2, caseName: "Miranda v. Arizona", citation: ["384 U.S. 436"], citeCount: 9000, dateFiled: "1966-06-13", court: "Supreme Court" },
  ] }), { status: 200 }); };
  const r = await searchCases("384 U.S. 436", { fetchImpl, wait: async () => {} });
  assert.equal(r[0].case_name, "Miranda v. Arizona");
  assert.equal(new URL(url).searchParams.get("q"), `citation:("384 U.S. 436")`);
});

test("fetchCase pulls every opinion, majority first", async () => {
  const API = "https://www.courtlistener.com/api/rest/v4";
  const fetchImpl = async (u) => {
    if (u.includes("/clusters/")) return new Response(JSON.stringify({ case_name: "X v. Y", sub_opinions: [`${API}/opinions/2/`, `${API}/opinions/1/`] }), { status: 200 });
    if (u.includes("/opinions/2/")) return new Response(JSON.stringify({ type: "040dissent", author_str: "Harlan", html: "<p>I dissent.</p>" }), { status: 200 });
    return new Response(JSON.stringify({ type: "020lead", plain_text: "The judgment is reversed." }), { status: 200 });
  };
  const c = await fetchCase({ cluster_id: 5, case_name: "X v. Y" }, { fetchImpl, wait: async () => {} });
  assert.deepEqual(c.opinions.map((o) => o.label), ["Majority / lead opinion", "Dissent (Harlan)"]);
});

test("normalizeBrief handles flat fields, JSON strings and leaked markup", () => {
  const b = normalizeBrief({
    case_name: "Miranda v. Arizona",
    facts: "Some facts.", facts_quotes: '["a quote here that is long enough"]',
    holding: { summary: "Held.", quotes: ["q"] },
    rule: 'The rule.<parameter name="bottom_line">Warnings required.</parameter>',
  });
  assert.equal(b.facts.quotes.length, 1);
  assert.equal(b.holding.summary, "Held.");
  assert.equal(b.rule.summary, "The rule.");
  assert.equal(b.bottom_line, "Warnings required.");
  assert.equal(b.disposition.summary, "Not provided.");
  for (const k of SECTION_KEYS) assert.ok(b[k]);
});

test("generateBrief asks again if the model answers in plain text", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    const content = calls === 1 ? [{ type: "text", text: "Here is the brief..." }] : [{ type: "tool_use", name: "write_case_brief", input: { case_name: "X", holding: "Held." } }];
    return new Response(JSON.stringify({ content }), { status: 200 });
  };
  const { brief } = await generateBrief("opinion text", { apiKey: "k", fetchImpl, wait: async () => {} });
  assert.equal(calls, 2);
  assert.equal(brief.holding.summary, "Held.");
});
