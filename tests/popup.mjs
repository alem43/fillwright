// Popup first-run: type details in the popup, save, fill a real page.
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
let fails = 0;
const check = (n, c, d = "") => { if (!c) { fails++; console.log("✗", n, d); } else console.log("✓", n); };
const URL_ = "http://localhost:8123/sample-app.html";
const page = await ctx.newPage(); await page.goto(URL_);
// simulate earlier test-data fill so fields are non-empty (the trap that broke Personal before)
await page.fill("[name=first_name]", "Old"); await page.fill("[name=email]", "old@x.com");
const tabId = await sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id, URL_);
const pop = await ctx.newPage();
await pop.setViewportSize({ width: 368, height: 600 });
await pop.addInitScript(({ tabId, u }) => {
  const q = chrome.tabs.query.bind(chrome.tabs);
  chrome.tabs.query = async (o) => (o && o.active ? [{ id: tabId, url: u }] : q(o));
}, { tabId, u: URL_ });
await pop.goto(`chrome-extension://${id}/popup.html`);
await pop.waitForSelector("#save-details");
check("no tabs when only My details", (await pop.$$(".tab")).length === 0);
await pop.screenshot({ path: "shots/popup-first-run.png" });
await pop.click("#save-details");
check("required enforced", (await pop.textContent(".form-error")).includes("first name"));
await pop.fill('[data-key="firstName"]', "Alan");
await pop.fill('[data-key="lastName"]', "Begić");
await pop.fill('[data-key="email"]', "alan@example.org");
await pop.fill('[data-key="phone"]', "061 234 567");
await pop.selectOption('[data-key="country"]', "DE");
await pop.click("#save-details");
await pop.waitForSelector("#fill-personal");
check("summary shows name", (await pop.textContent(".summary")).includes("Alan Begić"));
await pop.click("#fill-personal");
await pop.waitForTimeout(800);
check("filled first name over old value", (await page.$eval("[name=first_name]", (e) => e.value)) === "Alan");
check("filled email", (await page.$eval("[name=email]", (e) => e.value)) === "alan@example.org");
check("country select", (await page.$eval("[name=country]", (e) => e.value)) === "Germany");
check("password untouched", (await page.$eval("[name=password]", (e) => e.value)) === "");
check("status ok", /Filled \d+ field/.test(await pop.textContent("#status")), await pop.textContent("#status"));
await pop.screenshot({ path: "shots/popup-personal.png" });
await pop.click("#edit-details");
check("edit reopens form with values", (await pop.$eval('[data-key="firstName"]', (e) => e.value)) === "Alan");
await ctx.close(); srv.kill();
process.exit(fails ? 1 : 0);
