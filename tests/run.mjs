// End-to-end tests: loads the test build into Chrome and drives the real background worker.
// Usage: node build.mjs --test && node tests/run.mjs [--shots]
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const EXT = path.join(ROOT, "dist-test");
const SHOTS = process.argv.includes("--shots");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";

const servers = [8123, 8124].map((port) =>
  spawn("python3", ["-m", "http.server", String(port), "--bind", port === 8123 ? "localhost" : "127.0.0.1"], {
    cwd: path.join(ROOT, "tests/pages"),
    stdio: "ignore",
  }),
);
await new Promise((r) => setTimeout(r, 800));

const results = [];
let current = "";
function check(name, cond, detail = "") {
  results.push({ test: current, name, ok: !!cond, detail });
  if (!cond) console.log(`  ✗ ${current} › ${name} ${detail ? `- ${detail}` : ""}`);
}

const userDir = await mkdtemp(path.join(tmpdir(), "fw-"));
const context = await chromium.launchPersistentContext(userDir, {
  executablePath: CHROME,
  headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--no-sandbox"],
  viewport: { width: 1280, height: 900 },
});

let [sw] = context.serviceWorkers();
if (!sw) sw = await context.waitForEvent("serviceworker", { timeout: 15000 });
const extId = new URL(sw.url()).host;
const pageErrors = [];

async function open(url) {
  const page = await context.newPage();
  page.on("pageerror", (e) => pageErrors.push(`${url}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && pageErrors.push(`${url}: console: ${m.text()}`));
  await page.goto(url);
  await page.waitForLoadState("load");
  return page;
}

async function tabIdFor(url) {
  return sw.evaluate(async (u) => {
    const tabs = await chrome.tabs.query({});
    return tabs.find((t) => t.url === u)?.id;
  }, url);
}

async function act(url, action) {
  const tabId = await tabIdFor(url);
  return sw.evaluate(({ tabId, action }) => globalThis.__fwTest.runAction(tabId, action), { tabId, action });
}

const val = (page, sel) => page.$eval(sel, (el) => el.value);
const checked = (page, sel) => page.$eval(sel, (el) => el.checked);

const QA = { action: "fill", mode: "qa", country: "US", emailDomain: "example.com", overwrite: false };

/* ------------------------------------------------------------------ */
current = "onboarding opens on install";
{
  await new Promise((r) => setTimeout(r, 800));
  const pages = context.pages().map((p) => p.url());
  check("onboarding tab opened", pages.some((u) => u.endsWith("/onboarding.html")), pages.join(", "));
}

/* ------------------------------------------------------------------ */
current = "plain form · QA valid";
const PLAIN = "http://localhost:8123/plain.html";
{
  const page = await open(PLAIN);
  const res = await act(PLAIN, { kind: "fill", request: QA });
  check("ok", res.ok, res.error);
  check("filled many", res.filled >= 25, `filled=${res.filled} notes=${JSON.stringify(res.notes)}`);
  const id = res.identity;
  check("identity returned", id && id.email.endsWith("@example.com"), JSON.stringify(id));
  check("first name", (await val(page, "#fn")) === id.firstName);
  check("last name", (await val(page, "[name=last_name]")) === id.lastName);
  check("email", (await val(page, "[name=email]")) === id.email);
  check("confirm email", (await val(page, "[name=email_confirmation]")) === id.email);
  const pw = await val(page, "[name=password]");
  check("password respects maxlength 12", pw.length === 12 && id.password.startsWith(pw), pw);
  check("password has all classes", /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /\d/.test(pw) && /[^A-Za-z0-9]/.test(pw), pw);
  check("confirm password matches", (await val(page, "[name=password_confirmation]")) === pw);
  check("phone", (await val(page, "[name=phone]")) === id.phone);
  check("username", (await val(page, "[name=username]")) === id.username);
  check("company", (await val(page, "[name=company]")) === id.company);
  check("company phone → phone", (await val(page, "#company_phone")) === id.phone, await val(page, "#company_phone"));
  check("job title", (await val(page, "[name=job_title]")) === id.jobTitle);
  check("website", (await val(page, "[name=website]")) === id.website);
  check("street", (await val(page, "[name=address1]")) === id.street);
  check("address2", (await val(page, "[name=address2]")).length > 0);
  check("city", (await val(page, "[name=city]")) === id.city);
  check("state select chosen", (await val(page, "[name=state]")) !== "");
  const zip = await val(page, "[name=zip]");
  check("zip matches pattern", /^\d{5}$/.test(zip), zip);
  check("country select = United States", (await val(page, "[name=country]")) === "United States", await val(page, "[name=country]"));
  check("dob iso", (await val(page, "[name=dob]")) === id.birthDate);
  const age = Number(await val(page, "[name=age]"));
  check("age in range", age >= 18 && age <= 99, String(age));
  const qty = Number(await val(page, "[name=qty]"));
  check("number respects min/max", qty >= 1 && qty <= 5, String(qty));
  const g = await page.$eval("form#signup", (f) => f.querySelector("[name=gender]:checked")?.value);
  check("gender radio matches identity", g === (id.gender === "male" ? "m" : "f"), `${g} vs ${id.gender}`);
  check("terms checked", await checked(page, "#terms"));
  check("newsletter untouched", !(await checked(page, "[name=newsletter]")));
  check("message ≥ minlength", (await val(page, "[name=message]")).length >= 20);
  check("honeypot offscreen empty", (await val(page, "#hp1")) === "");
  check("honeypot visible empty", (await val(page, "#hp2")) === "");
  check("disabled untouched", (await val(page, "[name=disabled_field]")) === "");
  check("readonly untouched", (await val(page, "[name=ro]")) === "fixed");
  check("captcha untouched", (await val(page, "[name=captcha_answer]")) === "");
  check("otp untouched", (await val(page, "[name=code]")) === "");
  check("search untouched", (await val(page, "#site-search")) === "");
  check("hidden untouched", (await val(page, "[name=csrf]")) === "tok");
  check("card number test card", (await val(page, "[name=cardnumber]")) === "4242 4242 4242 4242");
  check("expiry MM/YY", /^12\/\d{2}$/.test(await val(page, "[name=exp]")), await val(page, "[name=exp]"));
  check("cvc", (await val(page, "[name=cvc]")) === "123");
  check("prefilled kept (overwrite off)", (await val(page, "#prefilled")) === "Keep me");
  check("bs: ime", (await val(page, "[name=ime]")) === id.firstName, await val(page, "[name=ime]"));
  check("bs: prezime", (await val(page, "[name=prezime]")) === id.lastName);
  check("bs: email", (await val(page, "[name=mail]")) === id.email);
  check("bs: lozinka confirm", (await val(page, "[name=lozinka2]")) === (await val(page, "[name=lozinka]")));
  check("bs: telefon", (await val(page, "[name=telefon]")) === id.phone);
  check("bs: grad", (await val(page, "[name=grad]")) === id.city);
  check("bs: postanski", (await val(page, "[name=postanski_broj]")) === id.zip);
  check("bs: drzava → no US option, random real option", (await val(page, "[name=drzava]")) !== "");
  const [y, m, d] = id.birthDate.split("-");
  check("bs: datum dd.mm.yyyy", (await val(page, "[name=datum_rodjenja]")) === `${d}.${m}.${y}`, await val(page, "[name=datum_rodjenja]"));

  const toast = await page.$eval("#fillwright-toast", (h) => h.shadowRoot.textContent).catch(() => "");
  check("toast shown", /filled \d+ fields/i.test(toast), toast);

  // undo
  const u = await act(PLAIN, { kind: "undo" });
  check("undo ok", u.ok && u.filled > 0, JSON.stringify(u));
  check("undo restored first name", (await val(page, "#fn")) === "");
  check("undo restored terms", !(await checked(page, "#terms")));
  check("undo restored country", (await val(page, "[name=country]")) === "");

  // overwrite
  await act(PLAIN, { kind: "fill", request: { ...QA, overwrite: true } });
  check("overwrite replaces prefilled", (await val(page, "#prefilled")) !== "Keep me");

  // focused form scope
  await act(PLAIN, { kind: "undo" });
  await page.focus("[name=ime]");
  const scoped = await act(PLAIN, { kind: "fill", request: QA });
  check("focused scope fills only Bosnian form", (await val(page, "#fn")) === "" && (await val(page, "[name=ime]")) !== "", JSON.stringify(scoped));
  check("focused scope count", scoped.filled === 11, String(scoped.filled));
  await act(PLAIN, { kind: "undo" });
  await page.evaluate(() => document.activeElement?.blur());

  // inspect
  const ins = await act(PLAIN, { kind: "inspect" });
  check("inspect ok", ins.ok && ins.inspected > 20, JSON.stringify(ins));
  const badges = await page.$eval("#fillwright-inspect", (h) => h.shadowRoot.querySelectorAll(".b").length);
  check("inspect badges drawn", badges > 25, String(badges));
  const badgeText = await page.$eval("#fillwright-inspect", (h) => [...h.shadowRoot.querySelectorAll(".b")].map((b) => b.textContent));
  check("inspect shows honeypot skip", badgeText.some((t) => t.includes("honeypot")), badgeText.join("|"));
  if (SHOTS) await page.screenshot({ path: path.join(ROOT, "shots/inspect.png"), fullPage: false });
  await page.keyboard.press("Escape");
  const after = await page.$eval("#fillwright-inspect", (h) => h.shadowRoot.querySelectorAll(".b").length);
  check("inspect closes on Esc", after === 0, String(after));

  // edge cases
  await act(PLAIN, { kind: "fill", request: { ...QA, overwrite: true } });
  const e1 = await act(PLAIN, { kind: "fill", request: { action: "fill", mode: "edge", set: "empty", overwrite: true } });
  check("edge empty ok", e1.ok && e1.filled > 20, JSON.stringify(e1));
  check("edge empty clears email", (await val(page, "[name=email]")) === "");
  check("edge empty unchecks terms", !(await checked(page, "#terms")));
  check("edge empty resets select", (await val(page, "[name=country]")) === "");
  await act(PLAIN, { kind: "fill", request: { action: "fill", mode: "edge", set: "long", overwrite: true } });
  check("edge long exceeds maxlength", (await val(page, "[name=zip]")).length === 6, await val(page, "[name=zip]"));
  check("edge long 5000 chars", (await val(page, "[name=company]")).length === 5000);
  await act(PLAIN, { kind: "fill", request: { action: "fill", mode: "edge", set: "injection", overwrite: true } });
  check("edge injection payload", /script|onerror|OR|DROP|7\*7|passwd|Injected|javascript/.test(await val(page, "#fn")), await val(page, "#fn"));
  check("edge injection did not execute", (await page.evaluate(() => document.querySelectorAll("img[src=x]").length)) === 0);
  await act(PLAIN, { kind: "fill", request: { action: "fill", mode: "edge", set: "invalid", overwrite: true } });
  const inv = await page.$eval("[name=email]", (el) => el.validity.valid);
  check("edge invalid email fails validity", inv === false, await val(page, "[name=email]"));
  await act(PLAIN, { kind: "fill", request: { action: "fill", mode: "edge", set: "boundary", overwrite: true } });
  const ageB = await val(page, "[name=age]");
  check("edge boundary age out of range", ageB === "17" || ageB === "100", ageB);
  for (const set of ["unicode", "whitespace"]) {
    const r = await act(PLAIN, { kind: "fill", request: { action: "fill", mode: "edge", set, overwrite: true } });
    check(`edge ${set} ok`, r.ok && r.filled > 10, JSON.stringify(r));
  }

  // presets
  await act(PLAIN, { kind: "fill", request: { ...QA, overwrite: true } });
  await page.focus("#fn");
  const cap = await act(PLAIN, { kind: "capture", name: "valid signup" });
  check("preset captured", cap.ok && cap.savedPreset?.values.length > 15, JSON.stringify(cap).slice(0, 300));
  check("preset excludes passwords & cards", !cap.savedPreset.values.some((v) => /password|cardnumber|cvc/.test(v.key)));
  const savedFn = await val(page, "#fn");
  await act(PLAIN, { kind: "fill", request: { action: "fill", mode: "edge", set: "empty", overwrite: true } });
  const rp = await act(PLAIN, { kind: "fill", request: { action: "fill", mode: "preset", preset: cap.savedPreset, overwrite: true } });
  check("preset restored", rp.ok && (await val(page, "#fn")) === savedFn, `${await val(page, "#fn")} vs ${savedFn}`);
  check("preset restored checkbox", await checked(page, "#terms"));
  const stored = await sw.evaluate(async () => (await chrome.storage.local.get("presets")).presets);
  check("preset stored by origin", Array.isArray(stored?.["http://localhost:8123"]));
  await page.evaluate(() => document.activeElement?.blur());

  // personal
  const profile = {
    id: "p1", label: "Me", firstName: "Alan", lastName: "Begić", email: "alan@example.org", phone: "061 234 567",
    username: "alanb", company: "Fillwright", jobTitle: "Developer", website: "https://example.org", street: "Titova 1",
    address2: "", city: "Tešanj", state: "", zip: "74260", country: "BA", birthDate: "1999-04-07", gender: "male",
  };
  await act(PLAIN, { kind: "fill", request: { action: "fill", mode: "edge", set: "empty", overwrite: true } });
  const pr = await act(PLAIN, { kind: "fill", request: { action: "fill", mode: "personal", profile, overwrite: false } });
  check("personal ok", pr.ok && pr.filled >= 10, JSON.stringify(pr));
  check("personal first name", (await val(page, "#fn")) === "Alan");
  check("personal no password", (await val(page, "[name=password]")) === "");
  check("personal no card", (await val(page, "[name=cardnumber]")) === "");
  check("personal no terms", !(await checked(page, "#terms")));
  check("personal gender radio", (await page.$eval("form#signup", (f) => f.querySelector("[name=gender]:checked")?.value)) === "m");
  check("personal country BA option", (await val(page, "[name=country]")) === "Bosnia and Herzegovina", await val(page, "[name=country]"));
  check("personal drzava BA", (await val(page, "[name=drzava]")) === "BA", await val(page, "[name=drzava]"));
  check("personal dob", (await val(page, "[name=dob]")) === "1999-04-07");
  check("personal bs datum", (await val(page, "[name=datum_rodjenja]")) === "07.04.1999", await val(page, "[name=datum_rodjenja]"));
  check("personal empty address2 skipped", (await val(page, "[name=address2]")) === "");
  await page.close();
}

/* ------------------------------------------------------------------ */
current = "demoqa-like form · personal";
{
  const URL_ = "http://localhost:8123/demoqa.html";
  const page = await open(URL_);
  const profile = {
    id: "p2", label: "Me", firstName: "Alem", lastName: "Begunić", email: "alem@example.org", phone: "+387 61 234 5678",
    username: "", company: "", jobTitle: "", website: "", street: "", address2: "", city: "Tešanj", state: "", zip: "74260",
    country: "BA", birthDate: "1999-04-07", gender: "male",
  };
  const r = await act(URL_, { kind: "fill", request: { action: "fill", mode: "personal", profile, overwrite: true } });
  check("ok", r.ok && r.filled >= 7, JSON.stringify(r));
  check("first", (await val(page, "#firstName")) === "Alem");
  check("last", (await val(page, "#lastName")) === "Begunić");
  check("gender Male radio", await checked(page, "#gender-radio-1"));
  const mob = await val(page, "#userNumber");
  check("mobile fits 10 digits (national)", mob === "0612345678", mob);
  check("dob follows '07 Dec 2026' format", (await val(page, "#dateOfBirthInput")) === "07 Apr 1999", await val(page, "#dateOfBirthInput"));
  check("en page ambiguous date → MM/DD/YYYY", (await val(page, "#usDob")) === "04/07/1999", await val(page, "#usDob"));
  check("intl placeholder keeps +", (await val(page, "#intl")) === "+387 61 234 5678", await val(page, "#intl"));
  check("title from gender", (await val(page, "#title")) === "Mr", await val(page, "#title"));
  const phoneCase = async (phone, country) => {
    const pr = { ...profile, phone, country };
    await act(URL_, { kind: "fill", request: { action: "fill", mode: "personal", profile: pr, overwrite: true } });
    return val(page, "#userNumber");
  };
  check("country unset, +387 detected from number", (await phoneCase("+387 60 321 4567", "")) === "0603214567");
  check("no plus, 387 with BA profile", (await phoneCase("387 60 321 4567", "BA")) === "0603214567");
  check("00387 prefix", (await phoneCase("00387 60 321 4567", "")) === "0603214567");
  check("national 10 digits", (await phoneCase("060 321 4567", "BA")) === "0603214567");
  check("9-digit number still filled", (await phoneCase("061 234 567", "BA")) === "061234567", await val(page, "#userNumber"));
  check("US number", (await phoneCase("+1 (555) 123-4567", "US")) === "5551234567", await val(page, "#userNumber"));
  await page.close();
}

/* ------------------------------------------------------------------ */
current = "Hidden-field traps · personal";
{
  const URL_ = "http://localhost:8123/exfil.html";
  const page = await open(URL_);
  const profile = {
    id: "p3", label: "Me", firstName: "Alem", lastName: "Begunić", email: "alem@example.org", phone: "+387 61 234 5678",
    username: "", company: "", jobTitle: "", website: "", street: "Ulica 1", address2: "", city: "Tešanj", state: "", zip: "74260",
    country: "BA", birthDate: "1999-04-07", gender: "male",
  };
  const r = await act(URL_, { kind: "fill", request: { action: "fill", mode: "personal", profile, overwrite: true } });
  check("ok", r.ok, JSON.stringify(r));
  check("visible first name filled", (await val(page, "#first")) === "Alem");
  check("visible email filled", (await val(page, "#email")) === "alem@example.org");
  check("floating-label field filled", (await val(page, "#last")) === "Begunić", await val(page, "#last"));
  check("below-the-fold field filled", (await val(page, "#below")) === "1999-04-07", await val(page, "#below"));
  check("far-right field empty", (await val(page, "#trap-right")) === "", await val(page, "#trap-right"));
  check("1px overflow box empty", (await val(page, "#trap-tiny")) === "", await val(page, "#trap-tiny"));
  check("clip-path field empty", (await val(page, "#trap-clip")) === "", await val(page, "#trap-clip"));
  check("covered field empty", (await val(page, "#trap-cover")) === "", await val(page, "#trap-cover"));
  await page.close();
}

/* ------------------------------------------------------------------ */
current = "On-page Fill button";
{
  await sw.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({
      settings: { ...settings, inline: true, active: "personal" },
      profiles: [{ id: "p3", label: "Me", firstName: "Alem", lastName: "Begunić", email: "alem@example.org", phone: "061 234 567",
        username: "", company: "", jobTitle: "", website: "", street: "Titova 1", address2: "", city: "Tešanj", state: "",
        zip: "74260", country: "BA", birthDate: "1999-04-07", gender: "male" }],
    });
    await chrome.storage.local.set({ settings: { ...(await chrome.storage.local.get("settings")).settings, activeProfileId: "p3" } });
  });
  const on = await sw.evaluate(() => globalThis.__fwTest.syncInline());
  check("inline registered", on === true);
  const URL_ = "http://localhost:8123/sample-app.html";
  const page = await open(URL_);
  await page.waitForTimeout(300);
  await page.click("[name=first_name]");
  await page.waitForSelector("#fillwright-inline >> button.fill", { timeout: 3000 }).catch(() => null);
  const label = await page.locator("#fillwright-inline >> button.fill").textContent().catch(() => "");
  check("button appears on focus", /Fill this form automatically/.test(label), label);
  await page.locator("#fillwright-inline >> button.fill").click();
  await page.waitForTimeout(800);
  check("button filled the form", (await val(page, "[name=first_name]")) === "Alem" && (await val(page, "[name=email]")) === "alem@example.org");
  check("focus stayed in the field", await page.evaluate(() => document.activeElement?.getAttribute("name")) === "first_name");
  const pos = await page.evaluate(() => {
    const w = document.querySelector("#fillwright-inline").shadowRoot.querySelector(".wrap").getBoundingClientRect();
    const f = document.querySelector("[name=first_name]").getBoundingClientRect();
    return { btnBottom: w.bottom, fieldTop: f.top };
  });
  check("button sits above the field", pos.btnBottom <= pos.fieldTop, JSON.stringify(pos));
  const done = await page.locator("#fillwright-inline >> button.fill").textContent().catch(() => "");
  check("button shows result", /Filled \d+ field/.test(done), done);
  check("password untouched via button", (await val(page, "[name=password]")) === "");
  // hide on this site
  await page.click("[name=company]");
  await page.locator("#fillwright-inline >> button.x").click();
  await page.waitForTimeout(200);
  const hidden = await sw.evaluate(async () => (await chrome.storage.local.get("inlineHidden")).inlineHidden);
  check("× hides on this site", Array.isArray(hidden) && hidden.includes("http://localhost:8123"), JSON.stringify(hidden));
  await page.click("[name=phone]");
  await page.waitForTimeout(200);
  check("stays hidden after ×", (await page.locator("#fillwright-inline >> button.fill").count()) === 0);
  await sw.evaluate(() => chrome.storage.local.set({ inlineHidden: [] }));
  // non-personal forms never get the button
  const pv = await open("http://localhost:8123/vercel-like.html");
  for (const sel of ["#pn", "#preset", "#rd", "[name=email]"]) {
    await pv.click(sel);
    await pv.waitForTimeout(250);
    check(`no button on ${sel} (vercel-like / login)`, (await pv.locator("#fillwright-inline >> button.fill").count()) === 0);
  }
  const pr = await act("http://localhost:8123/vercel-like.html", { kind: "fill", request: { action: "fill", mode: "personal", profile: { id: "x", label: "", firstName: "Alem", lastName: "B", email: "a@b.co", phone: "", username: "", company: "", jobTitle: "", website: "", street: "", address2: "", city: "", state: "", zip: "", country: "", birthDate: "", gender: "" }, overwrite: true } });
  check("personal fill leaves project name alone", (await val(pv, "#pn")) === "" && (await val(pv, "#preset")) === "Other", JSON.stringify(pr));
  await pv.close();
  // search box never gets the button
  const p2 = await open("http://localhost:8123/plain.html");
  await p2.click("#site-search");
  await p2.waitForTimeout(250);
  check("no button on search box", (await p2.locator("#fillwright-inline >> button.fill").count()) === 0);
  await p2.close();
  // Login forms, two-field widgets and message boxes never get the button
  const lg = await open("http://localhost:8123/login.html");
  for (const persona of ["personal", "qa"]) {
    await sw.evaluate(async (active) => {
      const { settings } = await chrome.storage.local.get("settings");
      await chrome.storage.local.set({ settings: { ...settings, active } });
    }, persona);
    await lg.waitForTimeout(150);
    for (const sel of ["[name=email]", "[name=password]", "[name=name]", "[name=message]"]) {
      await lg.click(sel);
      await lg.waitForTimeout(250);
      check(`no button on ${sel} (${persona})`, (await lg.locator("#fillwright-inline >> button.fill").count()) === 0);
    }
  }
  await sw.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ settings: { ...settings, active: "personal" } });
  });
  await lg.close();
  // Escape (or typing) dismisses it for that form until reload
  const dm = await open(URL_);
  await dm.click("[name=first_name]");
  await dm.waitForSelector("#fillwright-inline >> button.fill", { timeout: 3000 }).catch(() => null);
  check("button shows before dismissing", (await dm.locator("#fillwright-inline >> button.fill").count()) === 1);
  await dm.keyboard.press("Escape");
  await dm.click("[name=last_name]");
  await dm.waitForTimeout(250);
  check("stays away after Escape", (await dm.locator("#fillwright-inline >> button.fill").count()) === 0);
  await dm.reload();
  await dm.click("[name=last_name]");
  await dm.waitForSelector("#fillwright-inline >> button.fill", { timeout: 3000 }).catch(() => null);
  check("back after reload", (await dm.locator("#fillwright-inline >> button.fill").count()) === 1);
  await dm.close();
  await page.close();
}

/* ------------------------------------------------------------------ */
current = "React controlled form";
{
  const URL_ = "http://localhost:8123/react.html";
  const page = await open(URL_);
  await page.waitForSelector("#state");
  const res = await act(URL_, { kind: "fill", request: { ...QA, country: "BA" } });
  check("ok", res.ok && res.filled >= 6, JSON.stringify(res));
  const state = JSON.parse(await page.textContent("#state"));
  check("react state firstName synced", state.firstName === res.identity.firstName, JSON.stringify(state));
  check("react state email synced", state.email === res.identity.email);
  check("react state password synced", state.password && state.password === state.confirm);
  check("react select synced", state.country === "BA", state.country);
  check("react checkbox synced", state.agree === true);
  check("react radio synced", state.plan === "free" || state.plan === "pro", state.plan);
  const touched = JSON.parse(await page.textContent("#touched"));
  check("react onBlur fired (touched)", touched.includes("firstName") && touched.includes("email"), JSON.stringify(touched));
  check("DOM matches state", (await val(page, "[name=firstName]")) === state.firstName);
  const bosnian = /[čćžšđ]|ić$/i.test(res.identity.lastName) || res.identity.phone.startsWith("06");
  check("BA identity looks Bosnian", bosnian && res.identity.country === "BA", JSON.stringify(res.identity));
  const u = await act(URL_, { kind: "undo" });
  const state2 = JSON.parse(await page.textContent("#state"));
  check("react undo synced", u.ok && state2.firstName === "" && state2.agree === false && state2.country === "", JSON.stringify(state2));
  if (SHOTS) {
    await act(URL_, { kind: "fill", request: QA });
  }
  await page.close();
}

/* ------------------------------------------------------------------ */
current = "Shadow DOM";
{
  const URL_ = "http://localhost:8123/shadow.html";
  const page = await open(URL_);
  const res = await act(URL_, { kind: "fill", request: QA });
  check("ok", res.ok && res.filled === 3, JSON.stringify(res));
  const vals = await page.evaluate(() => {
    const r = document.querySelector("signup-card").shadowRoot;
    return {
      name: r.querySelector("[name=fullname]").value,
      email: r.querySelector("[name=email]").value,
      phone: r.querySelector("nested-field").shadowRoot.querySelector("[name=phone]").value,
    };
  });
  check("shadow full name", vals.name === `${res.identity.firstName} ${res.identity.lastName}`, JSON.stringify(vals));
  check("shadow email", vals.email === res.identity.email);
  check("nested shadow phone", vals.phone === res.identity.phone);
  await page.close();
}

/* ------------------------------------------------------------------ */
current = "Frames";
{
  const URL_ = "http://localhost:8123/frames.html";
  const page = await open(URL_);
  await page.waitForTimeout(300);
  const res = await act(URL_, { kind: "fill", request: QA });
  check("ok", res.ok && res.filled === 5, JSON.stringify(res));
  const same = page.frames().find((f) => f.url().startsWith("http://localhost:8123/frame-inner"));
  const cross = page.frames().find((f) => f.url().startsWith("http://127.0.0.1:8124/frame-inner"));
  check("same-origin frame filled", (await same.$eval("[name=fname]", (e) => e.value)) === res.identity.firstName);
  check("cross-origin frame filled (with permission)", (await cross.$eval("[name=city]", (e) => e.value)) === res.identity.city);
  const u = await act(URL_, { kind: "undo" });
  check("undo across frames", u.ok && (await cross.$eval("[name=city]", (e) => e.value)) === "", JSON.stringify(u));

  // Focused frame: only that frame's form
  await cross.focus("[name=fname]");
  const r2 = await act(URL_, { kind: "fill", request: QA });
  check("focused cross frame only", r2.filled === 2 && (await page.$eval("[name=top_email]", (e) => e.value)) === "", JSON.stringify(r2));
  await page.close();
}

/* ------------------------------------------------------------------ */
current = "Strict CSP page";
{
  const URL_ = "http://localhost:8123/csp.html";
  const page = await open(URL_);
  const res = await act(URL_, { kind: "fill", request: QA });
  check("fills under strict CSP", res.ok && res.filled === 2, JSON.stringify(res));
  const bg = await page.$eval("#fillwright-toast", (h) => getComputedStyle(h.shadowRoot.querySelector(".t")).backgroundColor);
  check("toast styled under strict CSP", bg === "rgb(22, 21, 15)", bg);
  await act(URL_, { kind: "inspect" });
  const pos = await page.$eval("#fillwright-inspect", (h) => getComputedStyle(h.shadowRoot.querySelector(".b")).position);
  check("inspect styled under strict CSP", pos === "absolute", pos);
  await page.close();
}

/* ------------------------------------------------------------------ */
current = "Blocked pages";
{
  const page = await open(`chrome-extension://${extId}/options.html`);
  const res = await act(`chrome-extension://${extId}/options.html`, { kind: "fill", request: QA });
  check("refuses extension pages", !res.ok && /Browsers don/.test(res.error), JSON.stringify(res));
  await page.close();
}

/* ------------------------------------------------------------------ */
current = "Countries";
{
  const URL_ = "http://localhost:8123/plain.html";
  const page = await open(URL_);
  const codes = await sw.evaluate(() => null);
  void codes;
  for (const c of ["US", "GB", "CA", "AU", "IE", "IN", "DE", "AT", "CH", "FR", "ES", "IT", "NL", "PL", "SE", "PT", "BR", "MX", "TR", "BA", "HR", "RS", "SI"]) {
    const r = await act(URL_, { kind: "fill", request: { ...QA, country: c, overwrite: true } });
    const ok = r.ok && r.identity?.country === c && r.identity.firstName && r.identity.city && r.identity.phone && /^[\x21-\x7e]+@example\.com$/.test(r.identity.email);
    check(`country ${c}`, ok, JSON.stringify(r).slice(0, 400));
  }
  await page.close();
}

/* ------------------------------------------------------------------ */
current = "Extension pages render";
{
  for (const p of ["popup.html", "options.html", "onboarding.html", "demo.html"]) {
    const page = await open(`chrome-extension://${extId}/${p}`);
    await page.waitForTimeout(400);
    const text = await page.evaluate(() => document.body.innerText.length);
    check(`${p} has content`, text > 20, String(text));
    if (SHOTS) {
      if (p === "popup.html") await page.setViewportSize({ width: 368, height: 640 });
      await page.screenshot({ path: path.join(ROOT, `shots/${p.replace(".html", "")}.png`), fullPage: p !== "popup.html" });
    }
    await page.close();
  }
  // Practice page: standalone fill
  const demo = await open(`chrome-extension://${extId}/demo.html`);
  await demo.click("text=Fill test data");
  await demo.waitForTimeout(300);
  check("demo fills itself", (await val(demo, "[name=email]")).includes("@"), await val(demo, "[name=email]"));
  check("demo gender radio", (await demo.$("[name=gender]:checked")) !== null);
  await demo.click("button[type=submit]");
  const out = await demo.textContent("#demo-output");
  check("demo submit passes validation", out.trim().startsWith("{"), out);
  if (SHOTS) await demo.screenshot({ path: path.join(ROOT, "shots/demo-filled.png"), fullPage: true });
  await demo.close();

  // Onboarding: real details first, QA opt-in
  await sw.evaluate(() => chrome.storage.local.remove("profiles"));
  const ob = await open(`chrome-extension://${extId}/onboarding.html`);
  check("try section hidden before details", await ob.$eval("#after-save", (e) => e.hidden));
  await ob.click("#save-me");
  check("required fields enforced", (await ob.textContent("#me-status")).includes("first name"), await ob.textContent("#me-status"));
  await ob.fill('#me [data-key="firstName"]', "Alan");
  await ob.fill('#me [data-key="lastName"]', "Begić");
  await ob.fill('#me [data-key="email"]', "alan@example.org");
  await ob.fill('#me [data-key="city"]', "Tešanj");
  await ob.click("#save-me");
  await ob.waitForSelector("#after-save:not([hidden])");
  const saved = await sw.evaluate(async () => (await chrome.storage.local.get("profiles")).profiles);
  check("profile saved from onboarding", saved?.[0]?.firstName === "Alan" && saved[0].city === "Tešanj", JSON.stringify(saved));
  await ob.click("#try-personal");
  await ob.waitForTimeout(500);
  const frame = ob.frame({ url: /demo\.html/ });
  check("onboarding demo filled with my details", (await frame.$eval("[name=firstName]", (e) => e.value)) === "Alan");
  check("demo kept password empty", (await frame.$eval("[name=password]", (e) => e.value)) === "");
  await ob.check("#qa-toggle");
  await ob.waitForSelector("#try-qa");
  await ob.click("#finish");
  await ob.waitForSelector("#done:not([hidden])");
  const s = await sw.evaluate(async () => (await chrome.storage.local.get("settings")).settings);
  check("onboarding saved personas", s.onboarded && s.active === "personal" && s.personas.includes("qa") && s.personas.includes("personal"), JSON.stringify(s));
  if (SHOTS) await ob.screenshot({ path: path.join(ROOT, "shots/onboarding-done.png"), fullPage: true });
  await ob.close();

  // Popup with two personas shows tabs
  const pop = await open(`chrome-extension://${extId}/popup.html`);
  await pop.setViewportSize({ width: 368, height: 640 });
  await pop.waitForTimeout(300);
  const tabs = await pop.$$eval(".tab", (t) => t.map((x) => x.textContent));
  check("popup persona tabs", tabs.length === 2, JSON.stringify(tabs));
  await pop.close();

  // Context menus exist
  const menus = await sw.evaluate(async () => {
    await globalThis.__fwTest.buildMenus();
    return true;
  });
  check("menus rebuilt", menus);
}

/* ------------------------------------------------------------------ */
const real = pageErrors.filter((e) => !/favicon|Failed to load resource/.test(e));
current = "No page errors";
check("no uncaught errors", real.length === 0, real.join("\n"));

await context.close();
servers.forEach((s) => s.kill());

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
