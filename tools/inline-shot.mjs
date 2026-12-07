import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const ROOT = process.cwd();
const srv = spawn("python3", ["-m", "http.server", "8123", "--bind", "localhost"], { cwd: path.join(ROOT, "tests/pages"), stdio: "ignore" });
await new Promise((r) => setTimeout(r, 600));
const ctx = await chromium.launchPersistentContext(await mkdtemp(path.join(tmpdir(), "fw-")), {
  executablePath: "/usr/bin/google-chrome", headless: true, viewport: { width: 1000, height: 560 }, deviceScaleFactor: 2,
  args: [`--disable-extensions-except=${ROOT}/dist-test`, `--load-extension=${ROOT}/dist-test`, "--no-sandbox"] });
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent("serviceworker");
await sw.evaluate(async () => {
  await chrome.storage.local.set({ settings: { version: 2, onboarded: true, personas: ["personal"], active: "personal", qa: { country: "US", emailDomain: "example.com", overwrite: true }, personal: { activeProfileId: "p", overwrite: true }, inline: true },
    profiles: [{ id: "p", label: "Me", firstName: "Alem", lastName: "Begunić", email: "alem@example.org", phone: "061 234 567", username: "", company: "", jobTitle: "", website: "", street: "", address2: "", city: "", state: "", zip: "", country: "BA", birthDate: "", gender: "male" }] });
  await globalThis.__fwTest.syncInline();
});
const p = await ctx.newPage(); await p.goto("http://localhost:8123/sample-app.html"); await p.waitForTimeout(300);
await p.click("[name=first_name]"); await p.waitForTimeout(400);
await p.screenshot({ path: "shots/inline-button.png" });
await ctx.close(); srv.kill();
