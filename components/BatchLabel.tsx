"use client";

import { useRef } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { DownloadSimple, Printer } from "@phosphor-icons/react";

// A sticker-sized label for a bulk lot: QR code encoding the batch code, plus
// the same code and product name in plain text. Printed and stuck on the
// physical bin/bag at Inward; scanned back at Pack checkout (PackForm) with a
// barcode-scanner gun or the camera scanner, so the floor never retypes a
// batch code. The QR payload is just the bare batch code, not a URL — scanner
// guns and the camera reader both hand it back as plain text either way.
//
// "Save as image" composites QR + text onto a canvas (no html2canvas needed)
// so the label can be shared or re-printed without a browser print dialog.

const LABEL_PX = 360; // square canvas, matches the printed sticker's 1:1 shape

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
  const qrRef = useRef<HTMLCanvasElement>(null);

  function saveAsImage() {
    const qr = qrRef.current;
    if (!qr) return;
    const canvas = document.createElement("canvas");
    canvas.width = LABEL_PX;
    canvas.height = LABEL_PX;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, LABEL_PX, LABEL_PX);
    ctx.drawImage(qr, (LABEL_PX - 176) / 2, 24, 176, 176);

    ctx.fillStyle = "#000000";
    ctx.textAlign = "center";
    ctx.font = "bold 26px monospace";
    ctx.fillText(batchCode, LABEL_PX / 2, 240);
    ctx.font = "600 15px sans-serif";
    ctx.fillText(productName, LABEL_PX / 2, 268);
    ctx.fillStyle = "#525252";
    ctx.font = "12px sans-serif";
    ctx.fillText(`${flavourCode} · ${vendorCode} · arr ${arrivalDate}`, LABEL_PX / 2, 290);

    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `${batchCode}-label.png`;
    a.click();
  }

  return (
    <div className="flex flex-col items-center gap-6 bg-[var(--app-bg)] p-6 print:block print:bg-white print:p-0">
      <div className="flex w-full max-w-sm items-center justify-between print:hidden">
        <h1 className="text-lg font-semibold tracking-tight">Lot label</h1>
        <div className="flex gap-2">
          <button type="button" onClick={saveAsImage} className="btn btn-ghost px-3 py-2">
            <DownloadSimple size={16} />
            Save image
          </button>
          <button type="button" onClick={() => window.print()} className="btn btn-primary px-4 py-2">
            <Printer size={16} />
            Print
          </button>
        </div>
      </div>

      <div className="label-sticker flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border border-[var(--panel-border)] bg-white p-5 text-center text-black print:w-[9.4cm] print:max-w-none print:border-0 print:p-[0.3cm] print:shadow-none">
        <QRCodeCanvas ref={qrRef} value={batchCode} size={176} level="M" />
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
