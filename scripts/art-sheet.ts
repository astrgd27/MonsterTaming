/**
 * Portrait contact sheets for art review: npm run art:sheet [-- <out dir>]
 *
 * Renders every species' procedural portrait into labeled grids (a few families per sheet) and
 * screenshots them with headless Chromium (Playwright, which must already be installed; this
 * never installs browsers). Also writes one overlay sheet (mutation glows and star pips).
 * Default output: $TMPDIR/monstertaming-art/.
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { content } from "../src/content";
import { lineRoots, portrait } from "../src/ui/art/portrait";

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { chromium } = require("playwright") as any;

const OUT = process.argv[2] ?? path.join(os.tmpdir(), "monstertaming-art");
const FAMILIES_PER_SHEET = 4;
const roots = lineRoots(content.bundle.species);

function cell(svg: string, label: string, sub: string): string {
  return `<figure><div class="art">${svg}</div><figcaption><b>${label}</b><span>${sub}</span></figcaption></figure>`;
}

function page(title: string, body: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body { margin: 0; padding: 16px; background: #fdf6e3; font: 12px system-ui, sans-serif; color: #2b1d16; width: 1200px; }
    h1 { font-size: 20px; margin: 0 0 8px; } h2 { font-size: 15px; margin: 14px 0 6px; border-bottom: 2px solid #c9b98f; }
    .grid { display: grid; grid-template-columns: repeat(10, 1fr); gap: 8px; }
    figure { margin: 0; background: #fff; border: 1px solid #c9b98f; border-radius: 8px; padding: 4px; text-align: center; }
    .art svg { width: 100%; height: auto; display: block; }
    figcaption b { display: block; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    figcaption span { color: #6b5a3a; font-size: 10px; }
  </style></head><body><h1>${title}</h1>${body}</body></html>`;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const families = content.bundle.families.filter((f) => content.bundle.species.some((s) => s.family === f.id));
  const sheets: { name: string; html: string }[] = [];
  for (let i = 0; i < families.length; i += FAMILIES_PER_SHEET) {
    const group = families.slice(i, i + FAMILIES_PER_SHEET);
    let body = "";
    for (const f of group) {
      const list = content.bundle.species.filter((s) => s.family === f.id);
      body += `<h2>${f.name} (${list.length})</h2><div class="grid">`;
      for (const s of list) body += cell(portrait(s, { line: roots.get(s.id) }).svg, s.name, `${s.rank} · ${s.elements.join("/")} · ${s.tone}`);
      body += "</div>";
    }
    const n = String(i / FAMILIES_PER_SHEET + 1).padStart(2, "0");
    sheets.push({ name: `portraits-${n}.png`, html: page(`Portraits ${n}: ${group.map((f) => f.name).join(", ")}`, body) });
  }
  // Overlays: a sample per rank with mutation glows and star pips.
  let body = '<h2>Mutation glow (catalyst element) and star pips</h2><div class="grid">';
  const samples = ["F", "E", "D", "C", "B", "A", "S", "X"].map((r) => content.bundle.species.find((s) => s.rank === r)!);
  const cats = ["dirt", "glow", "spark", "fizz", "metal"];
  samples.forEach((s, i) => {
    body += cell(portrait(s, { mutation: cats[i % cats.length] }).svg, s.name, `mutated: ${cats[i % cats.length]}`);
    body += cell(portrait(s, { stars: Math.min(5, i + 1), ascended: Math.max(0, i - 3) }).svg, s.name, `★${Math.min(5, i + 1)} +${Math.max(0, i - 3)}`);
  });
  body += "</div>";
  sheets.push({ name: "portraits-overlays.png", html: page("Overlays", body) });

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1232, height: 800 }, deviceScaleFactor: 2 });
  const tab = await ctx.newPage();
  for (const s of sheets) {
    await tab.setContent(s.html);
    const file = path.join(OUT, s.name);
    // Write locally first, then copy: some output folders are network mounts.
    const tmp = path.join(os.tmpdir(), `sheet-${s.name}`);
    await tab.screenshot({ path: tmp, fullPage: true });
    fs.copyFileSync(tmp, file);
    console.log(file);
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
