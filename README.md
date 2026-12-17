# Ratio

**Find the reason the court decided.** Search any U.S. court opinion, paste one, or upload a PDF. Ratio writes a full case brief and **checks every supporting quote against the opinion**, so you can see which parts of the brief are grounded in the court's own words.

Named for the *ratio decidendi*: the reasoning a decision rests on.

This is the website version of my [Case Briefer](https://github.com/ibynazer-ctrl/case-briefer). Built by Ibrahim Nazer under the N4ZER brand.

## Why quote verification?

The biggest risk in legal AI is invented quotes and cases. Ratio requires the model to back every section with exact quotes from the opinion, then checks each one in code:

| Mark | Meaning |
|---|---|
| ✓ Verified | The quote appears word for word in the opinion |
| ~ Close match | Nearly identical (90% or more), usually a formatting difference |
| ○ Too short | Under 6 words, too fragmentary to support the point |
| ✕ Not found | The quote isn't in the opinion. Treat that section with caution |

## Features

- **Three ways in:** search case law by name or citation through the free [CourtListener](https://www.courtlistener.com) API, paste the opinion, or upload a PDF
- **Full cases:** pulls every opinion in a case (lead, concurrences, dissents) and briefs them together
- **Standard brief format:** Procedural History, Facts, Issue(s), Rule, Holding, Reasoning, Disposition, and Concurrences & Dissents, plus a one-line bottom line
- **Downloads:** Word (.docx) and Markdown
- **Cost controls:** 3 free briefs per visitor per day

## How it works

1. `/api/search` searches CourtListener and shows the most-cited match first.
2. `/api/brief` downloads every opinion in the case (or reads the pasted text or PDF), then asks Claude to write the brief through a structured tool call.
3. `lib/verify.js` checks every quote: an exact match after cleaning up punctuation, spacing and page markers, then a fuzzy match for near-misses.
4. The page shows the brief and builds the Word or Markdown file in the browser.

## Tech

Next.js (App Router) · React · Anthropic Claude API · CourtListener API · unpdf · docx · Vercel.

## Run it yourself

```bash
npm install
cp .env.example .env.local   # add ANTHROPIC_API_KEY and COURTLISTENER_TOKEN
npm run dev                  # http://localhost:3000
npm test
```

## Deploy

Import the repo into Vercel (Next.js preset) and add two environment variables: `ANTHROPIC_API_KEY` and `COURTLISTENER_TOKEN`.

---

AI-generated briefs for study and research. Not legal advice. Always read the opinion itself.
