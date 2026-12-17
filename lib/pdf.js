// Read the text layer of a PDF. Scans have no text layer, so they come back almost empty.
import { UserFacingError } from "./errors.js";

export async function pdfToText(bytes) {
  let text = "";
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    ({ text } = await extractText(pdf, { mergePages: true }));
  } catch (e) {
    if (/password/i.test(String(e?.message))) throw new UserFacingError("This PDF is password-protected. Upload an unlocked copy.");
    throw new UserFacingError("Couldn't read that PDF. Try a different, text-based PDF, or paste the opinion.");
  }
  text = String(text || "").trim();
  if (text.length < 200)
    throw new UserFacingError("That PDF has almost no selectable text (it may be a scan). Try a text-based PDF or paste the opinion instead.");
  return text;
}
