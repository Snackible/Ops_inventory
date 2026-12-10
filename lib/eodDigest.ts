// End-of-day email: what happened today across inward, packing, dispatch,
// wastage and manual stock entries — never logins/auth, which stay in the
// activity log only. Built from the same summary functions the admin
// dashboard uses, so the numbers always agree.

import { getAnalytics, getWastageAnalysis } from "./admin";
import { getManualInventoryEntriesBetween, type ManualInventoryEntry } from "./manualInventory";

function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function row(label: string, value: string): string {
  return `<tr><td style="padding:4px 12px 4px 0;color:#6b7280;">${esc(label)}</td><td style="padding:4px 0;font-weight:600;">${value}</td></tr>`;
}

function section(title: string, bodyHtml: string): string {
  return `
    <tr><td style="padding-top:20px;">
      <h2 style="margin:0 0 8px;font-size:14px;letter-spacing:.03em;text-transform:uppercase;color:#92400e;">${esc(title)}</h2>
      <table style="border-collapse:collapse;width:100%;font-size:14px;">${bodyHtml}</table>
    </td></tr>`;
}

export async function buildEodDigest(date: string): Promise<{ subject: string; html: string } | null> {
  const [summary, wastage, manual] = await Promise.all([
    getAnalytics(date, date),
    getWastageAnalysis(date, date),
    getManualInventoryEntriesBetween(`${date}T00:00:00`, `${date}T23:59:59.999`),
  ]);

  const nothingHappened =
    summary.inward.registered === 0 &&
    summary.packing.runs === 0 &&
    summary.dispatch.count === 0 &&
    wastage.totalLossKg === 0 &&
    manual.length === 0;
  if (nothingHappened) return null;

  const manualRows = manual
    .map((m: ManualInventoryEntry) => {
      const item = m.kind === "packed" ? m.sku : m.product_name ?? m.flavour_code;
      const unit = m.kind === "packed" ? "bags" : "kg";
      const voided = m.voided_at ? " (voided)" : "";
      return row(`${m.kind === "packed" ? "Packed" : "Raw"} · ${esc(item)}`, `${m.qty} ${unit} — ${esc(m.reason)}${voided}`);
    })
    .join("");

  const html = `
  <table style="max-width:560px;margin:0 auto;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#1f2937;">
    <tr><td>
      <h1 style="margin:0;font-size:18px;">Ops Inventory — end of day, ${esc(date)}</h1>
    </td></tr>
    ${section(
      "Inward",
      row("Lots registered", `${summary.inward.registered} (${summary.inward.kgReceived} kg)`) +
        row("Accepted / held / rejected", `${summary.inward.accepted} / ${summary.inward.held} / ${summary.inward.rejected}`),
    )}
    ${section(
      "Packing",
      row("Runs completed", String(summary.packing.runs)) +
        row("Bags filled", String(summary.packing.bagsFilled)) +
        row("Loss flagged", `${summary.packing.lossFlagged} run(s)`),
    )}
    ${section("Dispatch", row("Dispatches logged", String(summary.dispatch.count)))}
    ${section(
      "Wastage",
      row("Packing loss", `${wastage.totalLossKg.toFixed(1)} kg (${wastage.avgLossPct.toFixed(1)}%)`) +
        row("RTO packaging scrapped", String(wastage.rtoPackagingScrapped)),
    )}
    ${manual.length > 0 ? section("Manual inventory entries", manualRows) : ""}
    <tr><td style="padding-top:20px;font-size:12px;color:#9ca3af;">
      Automated daily summary — logins and other account activity are not included.
    </td></tr>
  </table>`;

  return { subject: `Ops Inventory — EOD ${date}`, html };
}
