// Generates the PWA / home-screen icons from crisp vector definitions.
// Run with: npm run icons
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const OUT_DIR = path.join(process.cwd(), "public", "icons");

function starPath(cx, cy, outer, inner) {
  const pts = [];
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts.join(" L")} Z`;
}

function iconSvg({ maskable = false } = {}) {
  // Maskable icons keep the mark inside the central 80% safe zone.
  const scale = maskable ? 0.7 : 1;
  const star = starPath(232, 238, 56, 23);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1D4638"/>
      <stop offset="0.55" stop-color="#15352B"/>
      <stop offset="1" stop-color="#0E261F"/>
    </linearGradient>
    <radialGradient id="glow" cx="86%" cy="6%" r="72%">
      <stop offset="0" stop-color="#C2562B" stop-opacity="0.62"/>
      <stop offset="0.62" stop-color="#C2562B" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <rect width="512" height="512" fill="url(#glow)"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <circle cx="256" cy="256" r="196" fill="none" stroke="#F6F1E7" stroke-opacity="0.10" stroke-width="2"/>
    <circle cx="256" cy="256" r="154" fill="none" stroke="#F6F1E7" stroke-opacity="0.07" stroke-width="2"/>
    <circle cx="232" cy="238" r="100" fill="none" stroke="#F6F1E7" stroke-width="30"/>
    <line x1="306" y1="312" x2="392" y2="398" stroke="#F6F1E7" stroke-width="36" stroke-linecap="round"/>
    <path d="${star}" fill="#E06A3B"/>
  </g>
</svg>`;
}

async function render(svg, size, file) {
  await sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(OUT_DIR, file));
  const meta = await sharp(path.join(OUT_DIR, file)).metadata();
  console.log(`${file}: ${meta.width}x${meta.height}, ${meta.format}`);
}

await fs.mkdir(OUT_DIR, { recursive: true });
await render(iconSvg(), 192, "icon-192.png");
await render(iconSvg(), 512, "icon-512.png");
await render(iconSvg({ maskable: true }), 512, "icon-maskable-512.png");
await render(iconSvg(), 180, "apple-touch-icon.png");
console.log(`Icons written to ${OUT_DIR}`);
