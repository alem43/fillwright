// Chrome Web Store screenshots (1280x800) and promo tile (440x280).
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const ROOT = process.cwd();
await mkdir("store", { recursive: true });
const srv = spawn("python3", ["-m", "http.server", "8123", "--bind", "localhost"], { cwd: path.join(ROOT, "tests/pages"), stdio: "ignore" });
await new Promise((r) => setTimeout(r, 600));
const ctx = await chromium.launchPersistentContext(await mkdtemp(path.join(tmpdir(), "fw-")), {
  executablePath: "/usr/bin/google-chrome", headless: true, viewport: { width: 1280, height: 800 },
  args: [`--disable-extensions-except=${ROOT}/dist-test`, `--load-extension=${ROOT}/dist-test`, "--no-sandbox"] });
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent("serviceworker");
const id = new URL(sw.url()).host;
await sw.evaluate(() => chrome.storage.local.set({ settings: { version: 1, onboarded: true, personas: ["qa", "personal"], active: "qa", qa: { country: "DE", emailDomain: "example.com", overwrite: true }, personal: { activeProfileId: null, overwrite: false } } }));
const URL_ = "http://localhost:8123/sample-app.html";
const page = await ctx.newPage(); await page.goto(URL_);
const tabId = await sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id, URL_);
const run = (action) => sw.evaluate(({ tabId, action }) => globalThis.__fwTest.runAction(tabId, action), { tabId, action });

async function popupShot(file, after) {
  const pop = await ctx.newPage();
  await pop.setViewportSize({ width: 368, height: 600 });
  await pop.addInitScript(({ tabId, u }) => {
    const q = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = async (o) => (o && o.active ? [{ id: tabId, url: u }] : q(o));
  }, { tabId, u: URL_ });
  await pop.goto(`chrome-extension://${id}/popup.html`);
  await pop.waitForTimeout(300);
  if (after) await after(pop);
  await pop.screenshot({ path: file });
  await pop.close();
}

// 1: filled form + popup
await popupShot("shots/_pop1.png", async (pop) => { await pop.click("#fill-qa"); await pop.waitForTimeout(1400); });
await page.bringToFront();
await page.waitForTimeout(1200);
await page.screenshot({ path: "shots/_page1.png" });
// 2: edge case unicode + toast
await run({ kind: "fill", request: { action: "fill", mode: "edge", set: "unicode", overwrite: true } });
await page.waitForTimeout(1000);
await page.screenshot({ path: "shots/_page2.png" });
// 3: inspect
await run({ kind: "undo" });
await run({ kind: "inspect" });
await page.waitForTimeout(300);
await page.screenshot({ path: "shots/_page3.png" });
await page.keyboard.press("Escape");
// 4: onboarding
const ob = await ctx.newPage(); await ob.setViewportSize({ width: 1280, height: 800 });
await ob.goto(`chrome-extension://${id}/onboarding.html`); await ob.check("input[value=qa]"); await ob.check("input[value=personal]");
await ob.evaluate(() => window.scrollTo(0, 150)); await ob.waitForTimeout(300);
await ob.screenshot({ path: "store/screenshot-4-personas.png" });
await ctx.close(); srv.kill();
