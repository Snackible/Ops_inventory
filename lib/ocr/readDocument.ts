import { paddleWords, type PaddleProgress } from "./paddleOcr";

// Reads a photo of a document in the browser — free, no key, nothing leaves the
// device. Returns its text one visual row at a time (words that share a line).

async function toCanvas(file: File, maxSide = 2000): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function readDocumentRows(
  file: File,
  onProgress?: (p: PaddleProgress) => void,
): Promise<string[]> {
  const canvas = await toCanvas(file);
  const words = (await paddleWords(canvas, onProgress)).filter((w) => w.text.trim());
  if (words.length === 0) return [];
  const heights = words.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b);
  const tol = (heights[Math.floor(heights.length / 2)] || 10) * 0.6;
  const byY = [...words].sort(
    (a, b) => (a.bbox.y0 + a.bbox.y1) / 2 - (b.bbox.y0 + b.bbox.y1) / 2,
  );
  const rows: (typeof words)[] = [];
  for (const w of byY) {
    const cy = (w.bbox.y0 + w.bbox.y1) / 2;
    const last = rows[rows.length - 1];
    if (last) {
      const lcy = last.reduce((n, x) => n + (x.bbox.y0 + x.bbox.y1) / 2, 0) / last.length;
      if (Math.abs(cy - lcy) <= tol) {
        last.push(w);
        continue;
      }
    }
    rows.push([w]);
  }
  return rows.map((r) =>
    r
      .sort((a, b) => a.bbox.x0 - b.bbox.x0)
      .map((w) => w.text.trim())
      .join(" "),
  );
}
