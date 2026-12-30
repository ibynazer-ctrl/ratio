# Ratio

A web app that writes case briefs from U.S. court opinions and checks every supporting quote against the opinion text. Search for a case, paste an opinion, or upload a PDF.

**Live site:** https://ratio-briefs.vercel.app

The name comes from *ratio decidendi*, the reasoning a decision rests on. Ratio is the website version of my earlier [Case Briefer](https://github.com/ibynazer-ctrl/case-briefer).

## Quote verification

Language models can invent quotes. Ratio asks the model to support each section with exact quotes from the opinion, then checks each one in code:

| Mark | Meaning |
|---|---|
| ✓ Verified | The quote appears word for word in the opinion |
| ~ Close match | Nearly identical (90% or more), usually a formatting difference |
| ○ Too short | Under 6 words, too fragmentary to support the point |
| ✕ Not found | The quote isn't in the opinion. Treat that section with caution |

## Features

- **Input:** search case law by name or citation through the free [CourtListener](https://www.courtlistener.com) API, paste the opinion, or upload a PDF
- **Full cases:** pulls every opinion in a case (lead, concurrences, dissents) and briefs them together
- **Standard brief format:** Procedural History, Facts, Issue(s), Rule, Holding, Reasoning, Disposition, and Concurrences & Dissents, plus a one-line bottom line
- **Downloads:** Word (.docx) and Markdown
- **Usage limit:** 3 free briefs per visitor per day

## How it works

1. `/api/search` searches CourtListener and shows the most-cited match first.
2. `/api/brief` downloads every opinion in the case (or reads the pasted text or PDF), then asks Claude to write the brief through a structured tool call.
3. `lib/verify.js` checks every quote: an exact match after cleaning up punctuation, spacing and page markers, then a fuzzy match for near-misses.
4. The page shows the brief and builds the Word or Markdown file in the browser.

## Tech

Next.js (App Router) · React · Anthropic Claude API · CourtListener API · unpdf · docx · Vercel.

## Run it locally

```bash
npm install
cp .env.example .env.local   # add ANTHROPIC_API_KEY and COURTLISTENER_TOKEN
npm run dev                  # http://localhost:3000
npm test
```

## Deploy

Import the repo into Vercel (Next.js preset) and add two environment variables: `ANTHROPIC_API_KEY` and `COURTLISTENER_TOKEN`.

## Limitations

- A verified quote shows that the text is in the opinion, not that the brief interprets it correctly. Always read the opinion.
- PDFs must be 4 MB or smaller.
- Opinions over 400,000 characters are cut off at that length.
- For study and research only. Not legal advice.

## Author

Ibrahim Nazer, Indiana University Bloomington
