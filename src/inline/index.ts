// On-page "Fill this form automatically" button. Registered only after the user turns it on
// (it needs the optional all-sites permission). It never reads values; it only shows a button
// next to the focused field and asks the background worker to fill when clicked.
import type { Profile, RunResponse, Settings } from "../shared/types";

declare global {
  // eslint-disable-next-line no-var
  var __fwInline: boolean | undefined;
}

const HOST_ID = "fillwright-inline";
const UI_ATTR = "data-fillwright-ui";
const TEXTY = new Set(["", "text", "email", "tel", "number", "date", "url", "month"]);
const SKIP_SIG = /search|captcha|coupon|promo|otp|one.?time|verification|query|newsletter/i;

interface State {
  enabled: boolean;
  persona: "personal" | "qa";
  hasProfile: boolean;
  hidden: string[];
}

const state: State = { enabled: false, persona: "personal", hasProfile: false, hidden: [] };
let target: HTMLElement | null = null;
let host: HTMLElement | null = null;
let hideTimer: number | undefined;
let raf = 0;
let busy = false;

function applyStorage(data: { settings?: Settings; profiles?: Profile[]; inlineHidden?: string[] }) {
  if (data.settings) {
    state.enabled = !!data.settings.inline;
    state.persona = data.settings.active === "qa" ? "qa" : "personal";
  }
  if (data.profiles) state.hasProfile = data.profiles.some((p) => p.firstName || p.email);
  if (data.inlineHidden) state.hidden = data.inlineHidden;
  if (!canShow()) hide();
}

function canShow(): boolean {
  if (!state.enabled || state.hidden.includes(location.origin)) return false;
  return state.persona === "qa" || state.hasProfile;
}

function fillable(root: ParentNode): number {
  return root.querySelectorAll(
    "input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]):not([type=file]):not([type=checkbox]):not([type=radio]), select, textarea",
  ).length;
}

function eligible(el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) return false;
  if (el.closest(`[${UI_ATTR}]`) || el.disabled) return false;
  if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.readOnly) return false;
  if (el instanceof HTMLInputElement && !TEXTY.has(el.type)) return false;
  if ((el.getAttribute("autocomplete") ?? "").includes("one-time-code")) return false;
  const sig = `${el.getAttribute("name") ?? ""} ${el.id} ${el.getAttribute("placeholder") ?? ""} ${el.getAttribute("aria-label") ?? ""}`;
  if (SKIP_SIG.test(sig) || el.closest("[role=search]")) return false;
  const scope: ParentNode = el.form ?? el.closest("form") ?? (el.getRootNode() as ParentNode);
  return fillable(scope) >= 2;
}

/* ---------------- UI ---------------- */

const CSS = `
:host { all: initial; }
.wrap { position: fixed; z-index: 2147483647; display: flex; align-items: stretch; gap: 0;
  font: 600 12.5px/1 system-ui, -apple-system, "Segoe UI", sans-serif; filter: drop-shadow(0 2px 6px rgba(22,21,15,.18)); }
button { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 7px;
  background: #16150f; color: #fbfaf6; padding: 0 11px; height: 30px; border: 1.5px solid #16150f; border-bottom-width: 3px; }
.fill { border-radius: 7px 0 0 7px; }
.fill:hover { background: #2b2920; }
.fill:active { transform: translateY(1px); border-bottom-width: 2px; }
.x { border-radius: 0 7px 7px 0; padding: 0 9px; border-left: 1px solid #3a382f; color: #b9b3a4; font-weight: 500; }
.x:hover { color: #fbfaf6; }
.mark { width: 11px; height: 11px; background: linear-gradient(#d0202a,#d0202a) left bottom / 60% 3px no-repeat, #fbfaf6; flex: none; }
.ok .fill { background: #1f6b3a; border-color: #1f6b3a; }
.err .fill { background: #d0202a; border-color: #d0202a; }
@media (prefers-reduced-motion: no-preference) { .wrap { animation: in .12s ease-out; } @keyframes in { from { opacity: 0; transform: translateY(3px); } } }
`;

function ensureHost(): ShadowRoot {
  if (host?.isConnected) return host.shadowRoot!;
  host = document.createElement("div");
  host.id = HOST_ID;
  host.setAttribute(UI_ATTR, "");
  (document.body ?? document.documentElement).appendChild(host);
  const root = host.attachShadow({ mode: "open" });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  root.adoptedStyleSheets = [sheet];
  // Keep focus in the page's field so the click fills that field's form.
  host.addEventListener("mousedown", (e) => e.preventDefault());
  return root;
}

function label() {
  return state.persona === "qa" ? "Fill with test data" : "Fill this form automatically";
}

function render(text = label(), tone: "" | "ok" | "err" = "") {
  const root = ensureHost();
  root.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.className = `wrap ${tone}`;
  const fill = document.createElement("button");
  fill.className = "fill";
  fill.type = "button";
  fill.tabIndex = -1;
  const mark = document.createElement("span");
  mark.className = "mark";
  fill.append(mark, document.createTextNode(text));
  fill.addEventListener("click", onFill);
  const x = document.createElement("button");
  x.className = "x";
  x.type = "button";
  x.tabIndex = -1;
  x.title = "Don’t show on this site";
  x.setAttribute("aria-label", "Don’t show the Fillwright button on this site");
  x.textContent = "×";
  x.addEventListener("click", onHideSite);
  wrap.append(fill, x);
  root.append(wrap);
  position();
}

function position() {
  if (!host?.isConnected || !target?.isConnected) return hide();
  const wrap = host.shadowRoot!.querySelector<HTMLElement>(".wrap");
  if (!wrap) return;
  const r = target.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) {
    wrap.style.visibility = "hidden";
    return;
  }
  wrap.style.visibility = "visible";
  const w = wrap.offsetWidth || 220;
  const h = wrap.offsetHeight || 33;
  // Above the field; below only when there is no room at the top of the window.
  const above = r.top - 6 - h >= 4;
  const top = above ? r.top - 6 - h : r.bottom + 6;
  const left = Math.min(Math.max(4, r.right - w), innerWidth - w - 4);
  wrap.style.top = `${Math.round(top)}px`;
  wrap.style.left = `${Math.round(left)}px`;
}

function schedule() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(position);
}

function show(el: HTMLElement) {
  clearTimeout(hideTimer);
  target = el;
  if (!busy) render();
  else position();
}

function hide() {
  clearTimeout(hideTimer);
  target = null;
  if (host) host.shadowRoot!.innerHTML = "";
}

/* ---------------- actions ---------------- */

async function onFill() {
  if (busy) return;
  busy = true;
  render("Filling…");
  let res: RunResponse;
  try {
    res = await chrome.runtime.sendMessage({ type: "inlineFill" });
  } catch {
    res = { ok: false, error: "Fillwright was updated — reload the page." };
  }
  busy = false;
  if (!res?.ok) {
    render(res?.error ?? "Couldn’t fill this form", "err");
  } else {
    const n = res.filled ?? 0;
    render(n ? `Filled ${n} field${n === 1 ? "" : "s"} ✓` : "Nothing here matched your details", n ? "ok" : "err");
  }
  hideTimer = window.setTimeout(hide, 2200);
}

async function onHideSite() {
  const { inlineHidden } = await chrome.storage.local.get("inlineHidden");
  const list = Array.isArray(inlineHidden) ? inlineHidden : [];
  if (!list.includes(location.origin)) list.push(location.origin);
  await chrome.storage.local.set({ inlineHidden: list });
  hide();
}

/* ---------------- wiring ---------------- */

function start() {
  chrome.storage.local.get(["settings", "profiles", "inlineHidden"]).then(applyStorage);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    applyStorage({
      settings: changes.settings?.newValue as Settings | undefined,
      profiles: changes.profiles?.newValue as Profile[] | undefined,
      inlineHidden: changes.inlineHidden?.newValue as string[] | undefined,
    });
  });

  document.addEventListener(
    "focusin",
    (e) => {
      // Ignore the synthetic focus events the filler itself dispatches.
      if (!e.isTrusted) return;
      const el = e.composedPath()[0] ?? e.target;
      if (canShow() && eligible(el)) show(el as HTMLElement);
    },
    true,
  );
  document.addEventListener(
    "focusout",
    (e) => {
      if (busy || !e.isTrusted) return;
      clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        const a = document.activeElement;
        if (!a || !eligible(a)) hide();
      }, 150);
    },
    true,
  );
  // Typing by hand means the person isn't using us right now.
  document.addEventListener("input", (e) => {
    if (e.isTrusted && target && e.target === target && !busy) hide();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hide();
  }, true);
  addEventListener("scroll", schedule, true);
  addEventListener("resize", schedule);
}

if (!globalThis.__fwInline) {
  globalThis.__fwInline = true;
  try {
    start();
  } catch {
    /* extension context gone */
  }
}
