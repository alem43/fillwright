// Raw frames for Chrome Web Store screenshots (composed by tools/compose.mjs).
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const ROOT = process.cwd();
await mkdir("store", { recursive: true });
await mkdir("shots", { recursive: true });
const srv = spawn("python3", ["-m", "http.server", "8123", "--bind", "localhost"], { cwd: path.join(ROOT, "tests/pages"), stdio: "ignore" });
await new Promise((r) => setTimeout(r, 600));
const ctx = await chromium.launchPersistentContext(await mkdtemp(path.join(tmpdir(), "fw-")), {
  executablePath: "/usr/bin/google-chrome", headless: true, viewport: { width: 1280, height: 800 },
  args: [`--disable-extensions-except=${ROOT}/dist-test`, `--load-extension=${ROOT}/dist-test`, "--no-sandbox"] });
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent("serviceworker");
const id = new URL(sw.url()).host;
const PROFILE = { id: "me", label: "Me", firstName: "Lejla", lastName: "Begić", email: "lejla.begic@example.com", phone: "+387 61 234 5678",
  username: "", company: "Una Tech d.o.o.", jobTitle: "", website: "", street: "Titova 12", address2: "", city: "Tešanj", state: "", zip: "74260",
  country: "DE", birthDate: "1996-09-04", gender: "female" };
PROFILE.country = "BA";
await sw.evaluate(async (profile) => {
  await chrome.storage.local.set({
    settings: { version: 2, onboarded: true, personas: ["personal", "qa"], active: "personal", qa: { country: "DE", emailDomain: "example.com", overwrite: true }, personal: { activeProfileId: "me", overwrite: true }, inline: true },
    profiles: [profile],
  });
  await globalThis.__fwTest.syncInline();
}, PROFILE);
const URL_ = "http://localhost:8123/sample-app.html";
const page = await ctx.newPage(); await page.goto(URL_);
const tabId = await sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id, URL_);
const run = (action) => sw.evaluate(({ tabId, action }) => globalThis.__fwTest.runAction(tabId, action), { tabId, action });

async function popupShot(file, before, after) {
  const pop = await ctx.newPage();
  await pop.setViewportSize({ width: 368, height: 600 });
  await pop.addInitScript(({ tabId, u }) => {
    const q = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = async (o) => (o && o.active ? [{ id: tabId, url: u }] : q(o));
  }, { tabId, u: URL_ });
  if (before) await before();
  await pop.goto(`chrome-extension://${id}/popup.html`);
  await pop.waitForTimeout(300);
  if (after) await after(pop);
  await pop.screenshot({ path: file });
  await pop.close();
}

// 1 — popup "Fills with" + filled page
await popupShot("shots/_pop1.png", null, async (pop) => { await pop.click("#fill-personal"); await pop.waitForTimeout(1500); });
await page.bringToFront(); await page.waitForTimeout(4200);
await page.screenshot({ path: "shots/_page1.png" });
// 2 — on-page Fill button
await run({ kind: "undo" });
await page.reload(); await page.waitForTimeout(400);
await page.click("[name=first_name]"); await page.waitForTimeout(400);
await page.screenshot({ path: "shots/_page2.png" });
// 4 — developer tools: unicode edge case + QA popup
await sw.evaluate(async () => { const { settings } = await chrome.storage.local.get("settings"); await chrome.storage.local.set({ settings: { ...settings, active: "qa", inline: false } }); });
await page.reload(); await page.waitForTimeout(300);
await run({ kind: "fill", request: { action: "fill", mode: "edge", set: "unicode", overwrite: true } });
await page.waitForTimeout(4200);
await page.screenshot({ path: "shots/_page4.png" });
await popupShot("shots/_pop4.png");
// 3 — setup page with details typed
await sw.evaluate(() => chrome.storage.local.remove("profiles"));
const ob = await ctx.newPage(); await ob.setViewportSize({ width: 1280, height: 800 });
await ob.goto(`chrome-extension://${id}/onboarding.html`);
for (const [k, v] of Object.entries({ firstName: "Lejla", lastName: "Begić", email: "lejla.begic@example.com", phone: "+387 61 234 5678", city: "Tešanj", zip: "74260", street: "Titova 12" })) {
  await ob.fill(`#me [data-key="${k}"]`, v);
}
await ob.evaluate(() => window.scrollTo(0, 0)); await ob.waitForTimeout(300);
await ob.screenshot({ path: "shots/_page3.png" });
await ctx.close(); srv.kill();
