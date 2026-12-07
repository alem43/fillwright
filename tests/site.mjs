// Website checks: demo works with the real engine, no console errors, screenshots.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
const ROOT = process.cwd();
const srv = spawn("python3", ["-m", "http.server", "8130", "--bind", "localhost"], { cwd: path.join(ROOT, "site"), stdio: "ignore" });
await new Promise((r) => setTimeout(r, 600));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
let fails = 0;
const check = (n, c, d = "") => { if (!c) { fails++; console.log("✗", n, d); } else console.log("✓", n); };
async function page(vp) {
  const p = await b.newPage({ viewport: vp, deviceScaleFactor: 1 });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  // Serve fontsource CSS/woff2 locally (the sandbox has no CDN access).
  await p.route("https://cdn.jsdelivr.net/npm/@fontsource/**", async (route) => {
    const url = new URL(route.request().url());
    const m = url.pathname.match(/@fontsource\/([^@]+)@5\/(.+)$/);
    const pkgDir = path.join(ROOT, "node_modules/@fontsource", m[1]);
    const file = path.join(pkgDir, m[2]);
    const body = await readFile(file).catch(() => null);
    if (!body) return route.fulfill({ status: 404, body: "" });
    route.fulfill({ status: 200, body, contentType: file.endsWith(".css") ? "text/css" : "font/woff2" });
  });
  await p.goto("http://localhost:8130/");
  await p.evaluate(() => document.fonts.ready);
  return { p, errors };
}
const { p, errors } = await page({ width: 1440, height: 900 });
let posted = null;
await p.route("https://formspree.io/**", (route) => {
  posted = route.request().postDataJSON();
  route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
});
// My details (default tab)
await p.click("[data-demo=personal]");
const v = (sel) => p.$eval(`#demo-form ${sel}`, (e) => e.value);
check("personal: first name", (await v("[name=firstName]")) === "Lejla");
check("personal: mobile reshaped to 10 digits", (await v("[name=mobile]")) === "0612345678", await v("[name=mobile]"));
check("personal: dob in field's format", (await v("[name=dob]")) === "04 Sep 1996", await v("[name=dob]"));
check("personal: country BA", (await v("[name=country]")) === "BA");
check("personal: gender radio", await p.$eval("#demo-form [name=gender][value=female]", (e) => e.checked));
check("personal: password left alone", (await v("[name=password]")) === "");
check("personal: terms left alone", !(await p.$eval("#demo-form [name=terms]", (e) => e.checked)));
await p.click("[data-demo=reset]");
check("clear form", (await v("[name=firstName]")) === "");
// floating button
await p.click("#demo-form [name=email]");
await p.waitForTimeout(100);
check("floating button shows", await p.$eval(".fwb", (e) => !e.hidden));
const pos = await p.evaluate(() => ({ b: document.querySelector(".fwb").getBoundingClientRect().bottom, t: document.querySelector("#demo-form [name=email]").getBoundingClientRect().top }));
check("floating button above field", pos.b <= pos.t, JSON.stringify(pos));
await p.click(".fwb .go");
check("floating button fills", (await v("[name=email]")) === "lejla.begic@example.com");
await p.screenshot({ path: "shots/site-hero.png" });
// Developer tab
await p.click("[data-tab=qa]");
await p.click("[data-demo=fill]");
const email = await v("[name=email]");
check("qa fills email", /@example\.com$/.test(email) && email !== "lejla.begic@example.com", email);
const pw = await v("[name=password]"), pw2 = await v("[name=confirmPassword]");
check("qa confirm matches", pw && pw === pw2);
check("qa terms", await p.$eval("#demo-form [name=terms]", (e) => e.checked));
check("waitlist untouched by demo", (await p.$eval("#wl-email", (e) => e.value)) === "");
await p.click("#demo-form button[type=submit]");
check("valid submit", (await p.textContent("#demo-validation")).includes("Passes"), await p.textContent("#demo-validation"));
await p.click("[data-demo=invalid]");
await p.click("#demo-form button[type=submit]");
check("invalid caught", (await p.textContent("#demo-validation")).includes("caught"), await p.textContent("#demo-validation"));
await p.click("[data-pane=qa] [data-demo=inspect]");
check("inspect overlay", (await p.$eval("#fillwright-inspect", (h) => h.shadowRoot.querySelectorAll(".b").length)) >= 10);
await p.keyboard.press("Escape");
// waitlist
await p.click('[data-waitlist="jobs"]').catch(() => {});
await p.fill("#wl-email", "a@b.co");
await p.selectOption("#waitlist-form [name=persona]", "jobs");
await p.click("#waitlist-form button");
await p.waitForTimeout(300);
check("waitlist posts to Formspree", posted?.email === "a@b.co" && posted?.persona === "jobs", JSON.stringify(posted));
check("waitlist thanks message", (await p.textContent("#waitlist-msg")).includes("on the list"), await p.textContent("#waitlist-msg"));
check("prelaunch CTA text", (await p.textContent(".hero .btn-ink")).includes("launch"));
await p.evaluate(() => window.scrollTo(0, 0));
await p.screenshot({ path: "shots/site-full.png", fullPage: true });
check("no console errors", errors.length === 0, errors.join("\n"));
const m = await page({ width: 390, height: 844 });
await m.p.screenshot({ path: "shots/site-mobile.png", fullPage: true });
const overflow = await m.p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check("no horizontal overflow on mobile", overflow <= 0, String(overflow));
const pr = await b.newPage(); await pr.goto("http://localhost:8130/privacy.html");
check("privacy page", (await pr.textContent("h1")).includes("Privacy"));
await b.close(); srv.kill();
process.exit(fails ? 1 : 0);
