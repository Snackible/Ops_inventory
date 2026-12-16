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

function rotate(src: HTMLCanvasElement, quarterTurns: 1 | 2 | 3): HTMLCanvasElement {
  const swap = quarterTurns !== 2;
  const out = document.createElement("canvas");
  out.width = swap ? src.height : src.width;
  out.height = swap ? src.width : src.height;
  const ctx = out.getContext("2d")!;
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((quarterTurns * Math.PI) / 2);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return out;
}

type Word = Awaited<ReturnType<typeof paddleWords>>[number];

/** How much of what was read looks like real words — a sideways or upside-down
 *  page comes out as scattered fragments, so this drops sharply. */
function readability(words: Word[]): number {
  return words.filter((w) => /^[A-Za-z]{4,}$/.test(w.text.trim())).length;
}

function toRows(words: Word[]): string[] {
  if (words.length === 0) return [];
  const heights = words.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b);
  const tol = (heights[Math.floor(heights.length / 2)] || 10) * 0.6;
  const byY = [...words].sort(
    (a, b) => (a.bbox.y0 + a.bbox.y1) / 2 - (b.bbox.y0 + b.bbox.y1) / 2,
  );
  const rows: Word[][] = [];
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

// Sideways text comes out as tall, narrow boxes; upside-down text reads badly.
// Turn the page only when one of those is true, then keep the orientation that
// reads best — a normal photo is read once.
const POOR_READ = 25;

function sidewaysShare(words: Word[]): number {
  const shaped = words.filter((w) => w.text.trim().length >= 3 && w.ang !== undefined);
  if (shaped.length === 0) return 0;
  // A line running mostly up or down the page (more than ~45 degrees off flat).
  return shaped.filter((w) => Math.abs(Math.sin(w.ang as number)) > 0.7).length / shaped.length;
}

export async function readDocumentRows(
  file: File,
  onProgress?: (p: PaddleProgress) => void,
): Promise<string[]> {
  const canvas = await toCanvas(file);
  let best = (await paddleWords(canvas, onProgress)).filter((w) => w.text.trim());
  let bestScore = readability(best);
  const sideways = sidewaysShare(best) > 0.3;
  if (sideways || bestScore < POOR_READ) {
    const turns = sideways ? ([1, 3] as const) : ([1, 3, 2] as const);
    for (const t of turns) {
      const words = (await paddleWords(rotate(canvas, t), onProgress)).filter((w) => w.text.trim());
      const score = readability(words);
      if (score > bestScore) {
        best = words;
        bestScore = score;
      }
    }
  }
  return toRows(best);
}
