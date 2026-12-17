"use client";

import { useEffect, useRef, useState } from "react";
import { SECTION_HEADINGS, STATUS_LABEL, caption, toMarkdown, toDocx, download, fileSafe } from "../lib/export.js";

const GITHUB = "https://github.com/ibynazer-ctrl/ratio";
const PARTS = ["Procedural history", "Facts", "Issue(s)", "Rule", "Holding", "Reasoning", "Disposition", "Concurrences & dissents"];
const STEPS_CASE = ["Pulling every opinion from CourtListener", "Reading the majority, concurrences and dissents", "Writing the eight-part brief", "Checking every quote against the opinion"];
const STEPS_TEXT = ["Reading the opinion", "Writing the eight-part brief", "Checking every quote against the opinion"];
const BADGE = { verified: ["ok", "✓ Verified"], close: ["close", "~ Close match"], too_short: ["short", "○ Too short"], not_found: ["bad", "✕ Not found"] };
// Hero opinion page: [width %, kind]
const DOC = [[60, "h"], [100, ""], [96, ""], [99, ""], [88, "g"], [92, ""], [97, ""], [70, ""], [100, ""], [74, "g"], [94, ""], [85, ""], [98, ""], [60, ""]];

function Logo({ height = 12 }) {
  return <img src="/n4zer.png" alt="N4ZER" style={{ height, width: "auto" }} />;
}

export default function Home() {
  const [tab, setTab] = useState("search");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(null); // { steps, label }
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const heroRef = useRef(null);
  const resultsRef = useRef(null);
  const fileRef = useRef(null);

  // Move through the progress steps while the brief is being written.
  useEffect(() => {
    if (!loading) return;
    setStep(0);
    const t = setInterval(() => setStep((s) => Math.min(s + 1, loading.steps.length - 1)), 9000);
    return () => clearInterval(t);
  }, [loading]);

  function tilt(e) {
    const el = heroRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--rx", `${((e.clientX - r.left) / r.width - 0.5) * 12}deg`);
    el.style.setProperty("--ry", `${((e.clientY - r.top) / r.height - 0.5) * -10}deg`);
  }
  function untilt() {
    heroRef.current?.style.setProperty("--rx", "0deg");
    heroRef.current?.style.setProperty("--ry", "0deg");
  }

  async function search(e) {
    e?.preventDefault();
    setError("");
    const q = query.trim();
    if (q.length < 2) return setError("Type a case name or citation, like Miranda v. Arizona or 384 U.S. 436.");
    setSearching(true);
    setResults(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      const data = await res.json().catch(() => ({ error: "Search failed. Please try again." }));
      if (!res.ok || data.error) throw new Error(data.error || "Search failed. Please try again.");
      setResults(data.results);
    } catch (err) {
      setError(err.message);
    } finally {
      setSearching(false);
    }
  }

  async function runBrief(init, label, steps) {
    setError("");
    setResult(null);
    setLoading({ steps, label });
    try {
      const res = await fetch("/api/brief", { method: "POST", ...init });
      const raw = await res.text();
      let data;
      try { data = JSON.parse(raw); } catch { data = { error: res.status === 504 ? "That opinion took too long to brief. Try again, or paste a shorter excerpt." : "Something went wrong. Please try again." }; }
      if (!res.ok || data.error) throw new Error(data.error || "Something went wrong. Please try again.");
      setResult(data);
      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(null);
    }
  }

  function briefCase(r) {
    runBrief({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(r) }, r.case_name, STEPS_CASE);
  }
  function briefText() {
    if (text.trim().length < 1000) return setError("Paste the full opinion: at least 1,000 characters.");
    runBrief({ headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) }, "your opinion", STEPS_TEXT);
  }
  function briefPdf() {
    if (!file) return setError("Choose a PDF first.");
    const form = new FormData();
    form.append("file", file);
    runBrief({ body: form }, file.name, STEPS_TEXT);
  }
  function pickFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) return setError("That isn't a PDF.");
    setError("");
    setFile(f);
  }

  async function exportWord() {
    download(await toDocx(result), `${fileSafe(result.source.case_name)}-brief.docx`);
  }
  function exportMd() {
    download(new Blob([toMarkdown(result)], { type: "text/markdown" }), `${fileSafe(result.source.case_name)}-brief.md`);
  }

  const counts = result?.counts;
  const totalQuotes = counts ? counts.verified + counts.close + counts.too_short + counts.not_found : 0;

  return (
    <main>
      <header className="nav wrap">
        <a href="#top" className="brand">
          <span className="brand-name">Ratio</span>
          <span className="by">BY</span>
          <Logo />
        </a>
        <nav className="links">
          <a href="#how">How it works</a>
          <a href="#brief">The brief</a>
          <a href="#verify">Verification</a>
          <a href="#top" className="pill">Brief a case</a>
        </nav>
      </header>

      <section id="top" className="hero wrap" ref={heroRef} onMouseMove={tilt} onMouseLeave={untilt}>
        <div className="hero-copy">
          <p className="kicker">AI case briefer</p>
          <h1>Find the reason the court decided.</h1>
          <p className="lede">
            Search any U.S. court opinion, paste one, or upload a PDF. Ratio writes a full case brief and backs every
            section with quotes it checks against the opinion.
          </p>

          <div className="tool">
            <div className="tabs" role="tablist" aria-label="How to add a case">
              {[["search", "Search case law"], ["paste", "Paste opinion"], ["pdf", "Upload PDF"]].map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "tab on" : "tab"} onClick={() => { setTab(k); setError(""); }}>
                  {l}
                </button>
              ))}
            </div>

            {tab === "search" && (
              <form className="searchbox" onSubmit={search}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8A939C" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
                <label htmlFor="q" className="sr-only">Case name or citation</label>
                <input id="q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Miranda v. Arizona, or 384 U.S. 436" autoComplete="off" />
                <button type="submit" className="btn primary sm" disabled={searching || !!loading}>{searching ? "Searching…" : "Search"}</button>
              </form>
            )}
            {tab === "search" && results && (
              <ul className="results-list">
                {results.length === 0 && <li className="muted pad">No cases found. Try the full case name or a citation.</li>}
                {results.map((r) => (
                  <li key={r.cluster_id}>
                    <button className="result" onClick={() => briefCase(r)} disabled={!!loading}>
                      <span className="r-name">{r.case_name}</span>
                      <span className="r-meta">{[r.citation, r.court, r.date_filed.slice(0, 4)].filter(Boolean).join(" · ")}{r.cite_count ? ` · cited ${r.cite_count.toLocaleString("en-US")}×` : ""}</span>
                      <span className="r-go">Brief it →</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {tab === "paste" && (
              <div className="pane">
                <label htmlFor="op" className="label">Paste the full opinion</label>
                <textarea id="op" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the court's opinion here…" />
                <div className="row">
                  <span className="count">{text.length.toLocaleString("en-US")} characters</span>
                  <button className="btn primary sm" onClick={briefText} disabled={!!loading}>Write the brief</button>
                </div>
              </div>
            )}

            {tab === "pdf" && (
              <div className="pane">
                <input ref={fileRef} id="pdf" type="file" accept="application/pdf,.pdf" onChange={pickFile} className="sr-only" />
                <label htmlFor="pdf" className="drop">
                  {file ? <><strong>{file.name}</strong><span className="muted">{(file.size / 1024).toFixed(0)} KB · click to change</span></> : <><strong>Choose a PDF of the opinion</strong><span className="muted">Text-based PDFs up to 4 MB</span></>}
                </label>
                <div className="row">
                  <span />
                  <button className="btn primary sm" onClick={briefPdf} disabled={!!loading || !file}>Write the brief</button>
                </div>
              </div>
            )}

            {loading && (
              <div className="loading" role="status">
                <p className="load-title">Briefing {loading.label}…</p>
                <ol className="steps">
                  {loading.steps.map((s, i) => (
                    <li key={s} className={i < step ? "done" : i === step ? "now" : ""}>{s}</li>
                  ))}
                </ol>
                <div className="bar" />
                <p className="muted small">Long opinions can take a minute or two.</p>
              </div>
            )}
            {error && <p className="error" role="alert">{error}</p>}
          </div>
          <p className="fine">3 free briefs a day. What you paste or upload isn't stored. It's sent to Anthropic's Claude to write the brief. For study and research, not legal advice.</p>
        </div>

        <div className="stack-scroll" aria-hidden="true">
          <div className="stack-tilt">
            <div className="sheet s3" />
            <div className="sheet s2" />
            <div className="paper">
              {DOC.map(([w, k], i) => (
                <span key={i} className={k} style={{ width: `${w}%`, "--i": i }} />
              ))}
            </div>
          </div>
        </div>
      </section>

      {result && (
        <section ref={resultsRef} className="wrap results" aria-live="polite">
          <div className="res-head">
            <div>
              <p className="kicker">Case brief</p>
              <h2><i>{result.source.case_name || result.brief.case_name || "Your opinion"}</i></h2>
              {caption(result) && <p className="muted">{caption(result)}</p>}
              {result.source.opinions.length > 1 && <p className="muted small">Briefed from {result.source.opinions.length} opinions: {result.source.opinions.map((o) => o.label).join(", ")}</p>}
            </div>
            {totalQuotes > 0 && (
              <div className="score">
                <p className="big">{counts.verified}/{totalQuotes}</p>
                <p className="muted">quotes verified word for word</p>
              </div>
            )}
          </div>

          <div className="tally">
            {Object.entries(BADGE).map(([k, [cls, label]]) => (
              <span key={k} className={`badge ${cls}`}>{label}: {counts[k]}</span>
            ))}
          </div>
          {counts.not_found > 0 && <p className="flag-note">{counts.not_found} {counts.not_found === 1 ? "quote wasn't" : "quotes weren't"} found in the opinion. Treat the {counts.not_found === 1 ? "section it supports" : "sections they support"} with caution.</p>}
          {result.truncated && <p className="flag-note">This opinion was very long, so only the first part was briefed.</p>}

          {result.brief.bottom_line && (
            <div className="bottom">
              <p className="kicker muted-k">Bottom line</p>
              <p>{result.brief.bottom_line}</p>
              {result.brief.parties && <p className="muted small">Parties: {result.brief.parties}</p>}
            </div>
          )}

          <div className="sections">
            {SECTION_HEADINGS.map(([key, heading], i) => (
              <article key={key} className={key === "holding" ? "sec key" : "sec"} style={{ "--d": `${i * 70}ms` }}>
                <p className="sec-n">0{i + 1}</p>
                <h3>{heading}</h3>
                <p className="sec-body">{result.brief[key]?.summary}</p>
                {(result.checks[key] || []).map((c, j) => (
                  <figure key={j} className="q">
                    <blockquote>{c.quote}</blockquote>
                    <figcaption className={`badge ${BADGE[c.status][0]}`}>{BADGE[c.status][1]}</figcaption>
                  </figure>
                ))}
              </article>
            ))}
          </div>

          <div className="res-foot">
            <div className="exports">
              <button className="btn primary" onClick={exportWord}>Download Word</button>
              <button className="btn ghost" onClick={exportMd}>Download Markdown</button>
              {result.source.url && <a className="btn ghost" href={result.source.url} target="_blank" rel="noreferrer">Read the opinion</a>}
            </div>
            <p className="muted small">AI-generated brief for study and research. Not legal advice. Check every statement against the full opinion.</p>
          </div>
        </section>
      )}

      <section id="brief" className="wrap parts">
        <p className="kicker reveal">01 · The brief</p>
        <h2 className="reveal">Named for the ratio decidendi: the reasoning a decision rests on.</h2>
        <div className="part-grid">
          {PARTS.map((p, i) => (
            <div key={p} className={p === "Holding" ? "part fly key" : "part fly"}>
              <p>0{i + 1}</p>
              <h3>{p}</h3>
            </div>
          ))}
        </div>
      </section>

      <section id="verify" className="verify">
        <div className="sample stackin">
          <div className="res-head">
            <div>
              <p className="kicker">02 · Tested on a landmark case</p>
              <h2><i>Miranda v. Arizona</i></h2>
              <p className="muted">384 U.S. 436 (1966) · majority and dissents briefed together</p>
            </div>
            <div className="score">
              <p className="big pop">22/22</p>
              <p className="muted">quotes verified word for word</p>
            </div>
          </div>
          <div className="sample-body">
            <p className="kicker muted-k">Bottom line</p>
            <p className="bl">Statements from a custodial interrogation can't be used unless the suspect was first warned of their rights.</p>
            <div className="tally">
              <span className="badge ok">✓ Verified</span>
              <span className="badge close">~ Close match</span>
              <span className="badge short">○ Too short</span>
              <span className="badge bad">✕ Not found</span>
            </div>
          </div>
        </div>
      </section>

      <section id="how" className="wrap how">
        <p className="kicker reveal">03 · How it works</p>
        <div className="how-grid">
          {[
            ["Find the case", "Search millions of U.S. opinions by name or citation through CourtListener, paste the text, or upload a PDF.", "a"],
            ["Read every opinion", "The lead opinion, concurrences and dissents are briefed together, in the standard eight-part format.", "b"],
            ["Check every quote", "Each supporting quote is matched to the opinion, then the brief downloads as Word or Markdown.", "c"],
          ].map(([t, d, c]) => (
            <div key={t} className="reveal">
              <div className={`ink ${c}`} />
              <h3>{t}</h3>
              <p>{d}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="foot">
        <span className="foot-left">
          <Logo height={10} />
          RATIO · CASE DATA FROM COURTLISTENER · NOT LEGAL ADVICE
        </span>
        <span className="foot-right">
          <a href={GITHUB} target="_blank" rel="noreferrer">GITHUB</a>
          <span>BUILT BY IBRAHIM NAZER</span>
        </span>
      </footer>
    </main>
  );
}
