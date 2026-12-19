/**
 * Accessibility and mobile layout check: npm run a11y (builds first).
 *
 * Serves dist/ with `vite preview`, opens it in headless Chromium (Playwright), and runs axe-core
 * (WCAG 2.1 A/AA rules) on a new game and on a seeded late-game save: every visible tab, the
 * check-in dialog, a monster's details, a help popover and high-contrast mode. Then it loads a
 * few tabs at 360x740 and fails on horizontal scrolling. Exits non-zero on any serious or
 * critical violation. Screenshots go to $TMPDIR/monstertaming-a11y.
 */
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.A11Y_PORT || 4179);
const BASE = `http://localhost:${PORT}/`;
const SHOTS = path.join(os.tmpdir(), "monstertaming-a11y");
const AXE = require.resolve("axe-core/axe.min.js");
const FAIL_IMPACTS = new Set(["serious", "critical"]);

function seedSave() {
  const save = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/save-v10.json"), "utf8"));
  // Open every tab: add the League 10 and post-game unlocks (the v10 -> v11 migration fills in their state).
  for (const u of ["league-10", "liberty-semifinals", "liberty-championship", "post-game", "grand-fusion"]) if (!save.unlocks.includes(u)) save.unlocks.push(u);
  // Three hours away, so the "while you were away" dialog shows.
  save.lastSeenAt = Date.now() - 3 * 60 * 60 * 1000;
  for (const p of save.parties ?? []) p.nextAt = save.lastSeenAt;
  return JSON.stringify(save);
}

/** Runs in the page: writes the save into IndexedDB and marks the guide done. */
async function seedStorage(data) {
  localStorage.setItem("monstertaming:ui-prefs", JSON.stringify({ guide: { done: true, step: 0 } }));
  await new Promise((resolve, reject) => {
    const req = indexedDB.open("monster-taming", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("saves");
    req.onsuccess = () => {
      const tx = req.result.transaction("saves", "readwrite");
      tx.objectStore("saves").put(data, "main");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
}

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("vite preview did not start");
}

const results = [];
async function audit(page, label) {
  await page.addScriptTag({ path: AXE });
  const out = await page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] } });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")} ${n.failureSummary?.split("\n")[1] ?? ""}`.trim()), count: v.nodes.length }));
  });
  results.push({ label, violations: out });
  const bad = out.filter((v) => FAIL_IMPACTS.has(v.impact));
  console.log(`${bad.length ? "✗" : "✓"} ${label}: ${out.length ? out.map((v) => `${v.id} (${v.impact}, ${v.count})`).join(", ") : "no violations"}`);
}

async function settle(page) {
  await page.waitForFunction(() => !document.querySelector("#panel")?.textContent?.startsWith("Loading"), null, { timeout: 10_000 });
  await page.waitForTimeout(150);
}

async function visitAllTabs(page, prefix, { shots = false } = {}) {
  const groups = await page.locator(".tab-groups [role=tab]").allTextContents();
  for (let g = 0; g < groups.length; g++) {
    await page.locator(".tab-groups [role=tab]").nth(g).click();
    const subs = await page.locator(".subtabs [role=tab]").count();
    for (let t = 0; t < subs; t++) {
      const tab = page.locator(".subtabs [role=tab]").nth(t);
      const name = (await tab.textContent()).replace(/,.*$/, "").trim();
      await tab.click();
      await settle(page);
      await audit(page, `${prefix} › ${name}`);
      if (shots) await page.screenshot({ path: path.join(SHOTS, `${prefix}-${name.replace(/\W+/g, "-")}.png`), fullPage: true });
    }
  }
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = spawn(process.execPath, [path.join(ROOT, "node_modules/vite/bin/vite.js"), "preview", "--port", String(PORT), "--strictPort"], { cwd: ROOT, stdio: "ignore" });
  let failed = false;
  try {
    await waitForServer();
    const browser = await chromium.launch();

    // 1. A brand-new game, with the first-run guide showing.
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(BASE);
      await page.getByRole("heading", { level: 1 }).waitFor();
      await settle(page);
      await audit(page, "New game › Ranch with guide");
      await page.screenshot({ path: path.join(SHOTS, "new-game.png") });
      // Walk the guide.
      for (let i = 0; i < 6; i++) {
        const next = page.locator(".guide button.active");
        if (!(await next.count())) break;
        await next.click();
        await page.waitForTimeout(150);
      }
      await settle(page);
      await audit(page, "New game › after guide");
      await ctx.close();
    }

    // 2. A seeded late-game save: check-in dialog, every tab, details dialog, popover, high contrast.
    const seed = seedSave();
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    // Seed IndexedDB from a static file on the same origin, before the game ever loads.
    const css = fs.readdirSync(path.join(ROOT, "dist/assets")).find((f) => f.endsWith(".css"));
    await page.goto(`${BASE}assets/${css}`);
    await page.evaluate(seedStorage, seed);
    await page.goto(BASE);
    await page.getByRole("heading", { level: 1 }).waitFor();
    const dialog = page.getByRole("dialog");
    if (await dialog.count()) {
      await audit(page, "Seeded › check-in dialog");
      await page.keyboard.press("Escape");
    } else {
      console.log("! no check-in dialog appeared");
    }
    await settle(page);
    await visitAllTabs(page, "Seeded", { shots: true });

    // Details dialog and a help popover on the Ranch.
    await page.locator(".tab-groups [role=tab]").first().click();
    await page.locator(".subtabs [role=tab]").first().click();
    await settle(page);
    await page.locator(".card .term").first().click();
    await audit(page, "Seeded › Ranch with a help popover");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /details/i }).first().click();
    await page.getByRole("dialog").waitFor();
    await audit(page, "Seeded › monster details dialog");
    await page.keyboard.press("Escape");

    // Field Guide art gallery (procedural portraits).
    await page.getByRole("tab", { name: /Ranch/ }).first().click();
    await page.getByRole("tab", { name: /Field Guide/ }).click();
    await settle(page);
    await page.getByRole("button", { name: /Open the gallery/ }).click();
    await page.locator(".gallery .portrait-art").first().waitFor();
    await audit(page, "Seeded › Field Guide art gallery");
    await page.screenshot({ path: path.join(SHOTS, "seeded-gallery.png"), fullPage: false });

    // Keyboard: arrow keys move along the tab bar.
    await page.locator(".tab-groups [role=tab][aria-selected=true]").focus();
    await page.keyboard.press("ArrowRight");
    const moved = await page.evaluate(() => document.activeElement?.getAttribute("aria-selected") === "true" && document.activeElement?.closest(".tab-groups") !== null);
    console.log(`${moved ? "✓" : "✗"} Arrow keys move focus and selection along the section tabs`);
    if (!moved) failed = true;

    // High contrast and 130% text.
    await page.evaluate(() => {
      localStorage.setItem("monstertaming:ui-prefs", JSON.stringify({ guide: { done: true, step: 0 }, highContrast: true, textSize: 130 }));
    });
    await page.reload();
    await page.getByRole("heading", { level: 1 }).waitFor();
    if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
    await settle(page);
    await audit(page, "High contrast 130% › Ranch");
    await page.getByRole("tab", { name: /Battle/ }).click();
    await settle(page);
    await audit(page, "High contrast 130% › Tourneys");
    await ctx.close();

    // 3. Phone width: no horizontal scrolling.
    const mobile = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 1 });
    const mp = await mobile.newPage();
    await mp.goto(`${BASE}assets/${css}`);
    await mp.evaluate(seedStorage, seed);
    await mp.goto(BASE);
    await mp.getByRole("heading", { level: 1 }).waitFor();
    if (await mp.getByRole("dialog").count()) await mp.keyboard.press("Escape");
    await settle(mp);
    const groups = await mp.locator(".tab-groups [role=tab]").count();
    for (let g = 0; g < groups; g++) {
      await mp.locator(".tab-groups [role=tab]").nth(g).click();
      const subs = await mp.locator(".subtabs [role=tab]").count();
      for (let t = 0; t < subs; t++) {
        const tab = mp.locator(".subtabs [role=tab]").nth(t);
        const name = (await tab.textContent()).replace(/,.*$/, "").trim();
        await tab.click();
        await settle(mp);
        const { scroll, offenders } = await mp.evaluate(() => {
          const w = document.documentElement.clientWidth;
          const offenders = [...document.querySelectorAll("body *")]
            .filter((el) => el.getBoundingClientRect().right > w + 1 && !el.closest(".tab-groups, .table-scroll") && getComputedStyle(el).position !== "fixed")
            .slice(0, 5)
            .map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join(".")}`);
          return { scroll: document.documentElement.scrollWidth - w, offenders };
        });
        const ok = scroll <= 0;
        if (!ok) failed = true;
        console.log(`${ok ? "✓" : "✗"} 360px › ${name}: ${ok ? "no horizontal scroll" : `${scroll}px too wide (${offenders.join(", ")})`}`);
        await mp.screenshot({ path: path.join(SHOTS, `mobile-${name.replace(/\W+/g, "-")}.png`) });
      }
    }
    await mobile.close();
    await browser.close();
  } finally {
    server.kill();
  }

  const serious = results.flatMap((r) => r.violations.filter((v) => FAIL_IMPACTS.has(v.impact)).map((v) => ({ ...v, label: r.label })));
  const minor = results.reduce((n, r) => n + r.violations.filter((v) => !FAIL_IMPACTS.has(v.impact)).length, 0);
  console.log(`\n${results.length} pages checked · ${serious.length} serious/critical · ${minor} moderate/minor · screenshots in ${SHOTS}`);
  for (const v of serious) console.log(`  ${v.label}: ${v.id} — ${v.help}\n    ${v.nodes.join("\n    ")}`);
  if (serious.length || failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
