// Generate PWA PNG icons from app/icon.svg into public/icons/.
// Run once (and again if the logo changes):  node pwa/scripts/make-icons.mjs
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const svg = await readFile(path.join(root, "app", "icon.svg"));
const outDir = path.join(root, "public", "icons");
await mkdir(outDir, { recursive: true });

const clear = { r: 0, g: 0, b: 0, alpha: 0 };

// Plain icons at the two sizes installability requires, plus Apple touch icon.
const sizes = [
  { file: "icon-192.png", size: 192 },
  { file: "icon-512.png", size: 512 },
  { file: "apple-touch-icon.png", size: 180 },
];
for (const { file, size } of sizes) {
  await sharp(svg, { density: 384 })
    .resize(size, size, { fit: "contain", background: clear })
    .png()
    .toFile(path.join(outDir, file));
  console.log("wrote", file);
}

// Maskable icon: same art on a solid brand square so Android's mask never clips
// it. #c4520a is the fill of app/icon.svg's background tile.
await sharp(svg, { density: 384 })
  .resize(410, 410, { fit: "contain", background: clear })
  .extend({ top: 51, bottom: 51, left: 51, right: 51, background: "#c4520a" })
  .resize(512, 512)
  .png()
  .toFile(path.join(outDir, "icon-maskable-512.png"));
console.log("wrote icon-maskable-512.png");
