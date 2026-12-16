import { optionalEnv } from "./env";

// Reads a photo/PDF of a vendor invoice or delivery challan with Claude's
// vision and returns the fields Inward needs. Nothing here is trusted: the form
// shows the result for the team to check before anything is registered.
// (Same approach as the QC tool's label reader — one vision call, JSON back.)

export interface ScannedLine {
  description: string;
  quantity: number | null;
  unit: "kg" | "g" | "pcs" | null;
}

export interface ScannedInvoice {
  vendorName: string | null;
  invoiceNo: string | null;
  poRef: string | null;
  /** YYYY-MM-DD */
  invoiceDate: string | null;
  lines: ScannedLine[];
}

const MODEL = "claude-sonnet-5-5";

export function isScanConfigured(): boolean {
  return Boolean(optionalEnv("ANTHROPIC_API_KEY") ?? optionalEnv("ANTHROPIC_QC_KEY"));
}

const PROMPT = `You read photos of vendor invoices and delivery challans (DC) for a food company's goods-inward desk.
Return ONLY valid JSON, no markdown, in exactly this shape:
{
  "vendorName": string | null,      // the seller / supplier, not the buyer (Snackible)
  "invoiceNo": string | null,       // invoice or challan number
  "poRef": string | null,           // purchase order reference if printed
  "invoiceDate": string | null,     // YYYY-MM-DD
  "lines": [ { "description": string, "quantity": number | null, "unit": "kg" | "g" | "pcs" | null } ]
}
Rules: one entry in "lines" per goods line (skip tax, freight and totals rows). Use "pcs" for nos/units/pieces/boxes counted by number, "kg" or "g" for weights. If a value is unreadable use null — never guess.`;

export async function scanInvoice(bytes: Buffer, mime: string): Promise<ScannedInvoice> {
  const key = optionalEnv("ANTHROPIC_API_KEY") ?? optionalEnv("ANTHROPIC_QC_KEY");
  if (!key) throw new Error("Invoice scanning isn't set up (missing ANTHROPIC_API_KEY).");

  const data = bytes.toString("base64");
  const source =
    mime === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: mime, data } }
      : { type: "image", source: { type: "base64", media_type: mime, data } };

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 2000,
      messages: [{ role: "user", content: [source, { type: "text", text: PROMPT }] }],
    }),
  });
  if (!res.ok) throw new Error(`Couldn't read the document (${res.status})`);
  const json = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = json.content?.find((c) => c.type === "text")?.text ?? "";
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("Couldn't read anything from that photo — try a clearer one.");

  let raw: Partial<ScannedInvoice>;
  try {
    raw = JSON.parse(match[0]);
  } catch {
    throw new Error("Couldn't read anything from that photo — try a clearer one.");
  }
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const lines = Array.isArray(raw.lines) ? raw.lines : [];
  return {
    vendorName: str(raw.vendorName),
    invoiceNo: str(raw.invoiceNo),
    poRef: str(raw.poRef),
    invoiceDate: /^\d{4}-\d{2}-\d{2}$/.test(raw.invoiceDate ?? "") ? (raw.invoiceDate as string) : null,
    lines: lines
      .map((l) => ({
        description: str(l?.description) ?? "",
        quantity: typeof l?.quantity === "number" && l.quantity > 0 ? l.quantity : null,
        unit: l?.unit === "kg" || l?.unit === "g" || l?.unit === "pcs" ? l.unit : null,
      }))
      .filter((l) => l.description),
  };
}
