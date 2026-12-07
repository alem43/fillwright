// Renders the popup against a real page (tabs.query stubbed) for visual review.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const ROOT = process.cwd();
const srv = spawn("python3", ["-m", "http.server", "8123", "--bind", "localhost"], { cwd: path.join(ROOT, "tests/pages"), stdio: "ignore" });
await new Promise((r) => setTimeout(r, 600));
const ctx = await chromium.launchPersistentContext(await mkdtemp(path.join(tmpdir(), "fw-")), {
  executablePath: "/usr/bin/google-chrome", headless: true, deviceScaleFactor: 2,
  args: [`--disable-extensions-except=${ROOT}/dist-test`, `--load-extension=${ROOT}/dist-test`, "--no-sandbox"] });
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent("serviceworker");
const id = new URL(sw.url()).host;
await sw.evaluate(() => chrome.storage.local.set({ settings: { version: 2, inline: false, onboarded: true, personas: ["personal", "qa"], active: "qa", qa: { country: "BA", emailDomain: "example.com", overwrite: true }, personal: { activeProfileId: null, overwrite: false } } }));
const page = await ctx.newPage(); await page.goto("http://localhost:8123/plain.html");
const tabId = await sw.evaluate(async () => (await chrome.tabs.query({})).find((t) => (t.url || "").includes("plain"))?.id);
const pop = await ctx.newPage();
await pop.setViewportSize({ width: 368, height: 760 });
await pop.addInitScript(({ tabId }) => {
  const q = chrome.tabs.query.bind(chrome.tabs);
  chrome.tabs.query = async (o) => (o && o.active ? [{ id: tabId, url: "http://localhost:8123/plain.html" }] : q(o));
}, { tabId });
await pop.goto(`chrome-extension://${id}/popup.html`);
await pop.waitForTimeout(400);
await pop.click("#fill-qa");
await pop.waitForTimeout(800);
await pop.screenshot({ path: "shots/popup-qa.png", fullPage: true });
await page.screenshot({ path: "shots/page-filled.png" });
await pop.click(".tab:nth-child(2)");
await pop.waitForTimeout(300);
await pop.screenshot({ path: "shots/popup-personal.png" });
await ctx.close(); srv.kill();
