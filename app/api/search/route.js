import { NextResponse } from "next/server";
import { searchCases } from "../../../lib/courtlistener.js";
import { UserFacingError } from "../../../lib/errors.js";
import { allow, visitorIp } from "../../../lib/limits.js";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req) {
  try {
    const q = (new URL(req.url).searchParams.get("q") || "").trim().slice(0, 200);
    if (q.length < 2) throw new UserFacingError("Type a case name or citation.");
    if (!allow("search", visitorIp(req), 60)) throw new UserFacingError("Too many searches today. Come back tomorrow.", 429);
    const results = await searchCases(q, { token: process.env.COURTLISTENER_TOKEN });
    return NextResponse.json({ results });
  } catch (e) {
    const known = e instanceof UserFacingError;
    if (!known) console.error("[api/search]", e);
    return NextResponse.json({ error: known ? e.message : "Search failed. Please try again." }, { status: known ? e.status : 500 });
  }
}
