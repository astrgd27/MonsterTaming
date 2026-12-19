/**
 * App icons from the SVG logo: npm run icons
 *
 * Writes public/favicon.svg, PNG icons (192, 512, maskable 512, 180 apple-touch) rendered with
 * headless Chromium (Playwright, already installed; this never installs browsers), the web app
 * manifest and the <title> in index.html, all from src/ui/brand.ts. Commit the results.
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BACKGROUND_COLOR, GAME_DESCRIPTION, GAME_SHORT, GAME_TITLE, THEME_COLOR, logoSvg } from "../src/ui/brand";

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { chromium } = require("playwright") as any;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");
const ICONS = path.join(PUBLIC, "icons");

const PNGS: { file: string; size: number; padded: boolean }[] = [
  { file: "icon-192.png", size: 192, padded: false },
  { file: "icon-512.png", size: 512, padded: false },
  { file: "maskable-512.png", size: 512, padded: true },
  { file: "apple-touch-icon.png", size: 180, padded: true },
];

async function main() {
  fs.mkdirSync(ICONS, { recursive: true });
  fs.writeFileSync(path.join(PUBLIC, "favicon.svg"), logoSvg() + "\n");

  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const p of PNGS) {
    await page.setViewportSize({ width: p.size, height: p.size });
    const svg = logoSvg({ padded: p.padded }).replace("<svg ", `<svg width="${p.size}" height="${p.size}" `);
    await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">${svg}</body></html>`);
    await page.screenshot({ path: path.join(ICONS, p.file), omitBackground: true, clip: { x: 0, y: 0, width: p.size, height: p.size } });
    console.log(`public/icons/${p.file}`);
  }
  await browser.close();

  const manifest = {
    name: GAME_TITLE,
    short_name: GAME_SHORT,
    description: GAME_DESCRIPTION,
    start_url: "./",
    scope: "./",
    display: "standalone",
    orientation: "any",
    theme_color: THEME_COLOR,
    background_color: BACKGROUND_COLOR,
    icons: [
      { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "favicon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
  fs.writeFileSync(path.join(PUBLIC, "manifest.webmanifest"), JSON.stringify(manifest, null, 2) + "\n");

  const indexPath = path.join(ROOT, "index.html");
  const html = fs.readFileSync(indexPath, "utf8").replace(/<title>.*<\/title>/, `<title>${GAME_TITLE}</title>`).replace(/name="theme-color" content="[^"]*"/, `name="theme-color" content="${THEME_COLOR}"`);
  fs.writeFileSync(indexPath, html);
  console.log("public/favicon.svg, public/manifest.webmanifest, index.html");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
