"use client";

import { QRCodeSVG } from "qrcode.react";

// A sticker-sized label for a bulk lot: QR code encoding the batch code, plus
// the same code and product name in plain text. Printed and stuck on the
// physical bin/bag at Inward; scanned back at Pack checkout (PackForm) with a
// barcode-scanner gun or the camera scanner, so the floor never retypes a
// batch code. The QR payload is just the bare batch code, not a URL — scanner
// guns and the camera reader both hand it back as plain text either way.

export default function BatchLabel({
  batchCode,
  productName,
  flavourCode,
  vendorCode,
  arrivalDate,
}: {
  batchCode: string;
  productName: string;
  flavourCode: string;
  vendorCode: string;
  arrivalDate: string;
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center gap-6 bg-[var(--app-bg)] p-6 print:p-0">
      <div className="flex w-full max-w-sm items-center justify-between print:hidden">
        <h1 className="text-lg font-semibold tracking-tight">Lot label</h1>
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)]"
        >
          Print
        </button>
      </div>

      <div className="label-sticker flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border border-[var(--panel-border)] bg-white p-5 text-center text-black print:border-0 print:shadow-none">
        <QRCodeSVG value={batchCode} size={176} level="M" />
        <div className="font-mono text-2xl font-bold tracking-wide">{batchCode}</div>
        <div className="text-sm font-medium">{productName}</div>
        <div className="text-xs text-neutral-600">
          {flavourCode} · {vendorCode} · arr {arrivalDate}
        </div>
      </div>

      <style>{`
        @media print {
          @page { size: 10cm 10cm; margin: 0.3cm; }
          body { background: white; }
        }
      `}</style>
    </div>
  );
}
