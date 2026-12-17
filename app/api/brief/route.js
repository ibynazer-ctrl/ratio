import { NextResponse } from "next/server";
import { fetchCase, fullText } from "../../../lib/courtlistener.js";
import { generateBrief, SECTION_KEYS } from "../../../lib/brief.js";
import { verifyBrief } from "../../../lib/verify.js";
import { pdfToText } from "../../../lib/pdf.js";
import { UserFacingError } from "../../../lib/errors.js";
import { allow, refund, visitorIp } from "../../../lib/limits.js";

export const runtime = "nodejs";
export const maxDuration = 300; // the most the free Vercel plan allows; long opinions take a while

const LIMIT = Number(process.env.BRIEFS_PER_DAY_PER_IP || 3);
const MIN_CHARS = 1000;
const MAX_PASTE = 600_000;
const MAX_PDF_BYTES = 4 * 1024 * 1024;

export async function POST(req) {
  const ip = visitorIp(req);
  let counted = false;
  try {
    let source; // { case_name, citation, court, date_filed, url, opinions: [{label,text}] }
    const type = req.headers.get("content-type") || "";
    if (type.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!file || typeof file === "string") throw new UserFacingError("Choose a PDF to upload.");
      if (file.size > MAX_PDF_BYTES) throw new UserFacingError("That PDF is over 4 MB. Try a smaller file, or paste the opinion.");
      if (!allow("brief", ip, LIMIT)) throw new UserFacingError(`You've used today's ${LIMIT} free briefs. Come back tomorrow.`, 429);
      counted = true;
      source = { case_name: "", opinions: [{ label: "Opinion", text: await pdfToText(await file.arrayBuffer()) }] };
    } else {
      const body = await req.json().catch(() => ({}));
      if (body.cluster_id) {
        if (!allow("brief", ip, LIMIT)) throw new UserFacingError(`You've used today's ${LIMIT} free briefs. Come back tomorrow.`, 429);
        counted = true;
        source = await fetchCase(body, { token: process.env.COURTLISTENER_TOKEN });
      } else {
        const text = typeof body.text === "string" ? body.text.trim() : "";
        if (text.length < MIN_CHARS) throw new UserFacingError(`Paste the full opinion: at least ${MIN_CHARS.toLocaleString("en-US")} characters.`);
        if (text.length > MAX_PASTE) throw new UserFacingError("That's longer than we can brief at once. Paste just the opinion.");
        if (!allow("brief", ip, LIMIT)) throw new UserFacingError(`You've used today's ${LIMIT} free briefs. Come back tomorrow.`, 429);
        counted = true;
        source = { case_name: "", opinions: [{ label: "Opinion", text }] };
      }
    }

    const text = fullText(source.opinions);
    const known = { "Case name": source.case_name, Citation: source.citation, Court: source.court, "Date filed": source.date_filed };
    const { brief, truncated } = await generateBrief(text, { apiKey: process.env.ANTHROPIC_API_KEY, known });
    const { checks, counts } = verifyBrief(brief, text, SECTION_KEYS);
    return NextResponse.json({
      brief,
      checks,
      counts,
      truncated,
      source: {
        case_name: source.case_name || brief.case_name,
        citation: source.citation || brief.citation,
        court: source.court || brief.court,
        date_filed: source.date_filed || brief.year,
        url: source.url || "",
        opinions: source.opinions.map((o) => ({ label: o.label, chars: o.text.length })),
      },
    });
  } catch (e) {
    const known = e instanceof UserFacingError;
    if (counted && (!known || e.status >= 500)) refund("brief", ip);
    if (!known) console.error("[api/brief]", e);
    return NextResponse.json({ error: known ? e.message : "Something went wrong. Please try again." }, { status: known ? e.status : 500 });
  }
}
