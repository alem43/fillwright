import { UI_HOST_ATTR, type Field, type Skipped } from "./detect";

const INK = "#16150f";
const PAPER = "#f3f0e8";
const ACCENT = "#d0202a";
const FONT = `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function host(id: string): ShadowRoot {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("div");
    el.id = id;
    el.setAttribute(UI_HOST_ATTR, "");
    el.style.cssText = "all: initial; position: absolute; top: 0; left: 0; z-index: 2147483647;";
    (document.body ?? document.documentElement).appendChild(el);
    el.attachShadow({ mode: "open" });
  }
  return el.shadowRoot!;
}

/** Constructable sheets are not blocked by a page's style-src CSP, unlike injected <style> tags. */
function sheet(css: string): CSSStyleSheet {
  const s = new CSSStyleSheet();
  s.replaceSync(css);
  return s;
}

/* ---------------- flash ---------------- */

export function flash(fields: Field[]) {
  if (reducedMotion()) return;
  for (const f of fields) {
    const targets = f.control === "radio" ? f.group.filter((r) => r.checked) : [f.el];
    for (const t of targets) {
      t.animate(
        [
          { outline: `2px solid ${ACCENT}`, outlineOffset: "2px" },
          { outline: `2px solid rgba(208,32,42,0)`, outlineOffset: "4px" },
        ],
        { duration: 900, easing: "ease-out" },
      );
    }
  }
}

/* ---------------- toast ---------------- */

let toastTimer: number | undefined;

export function toast(message: string, detail?: string, tone: "ok" | "warn" = "ok") {
  const root = host("fillwright-toast");
  root.adoptedStyleSheets = [sheet(`
      .t { position: fixed; right: 16px; bottom: 16px; max-width: 340px; background: ${INK}; color: ${PAPER};
           font: 500 12px/1.45 ${FONT}; padding: 10px 14px 10px 12px; border-left: 3px solid ${tone === "ok" ? ACCENT : "#f2b63c"};
           box-shadow: 0 0 0 1px rgba(0,0,0,.2); letter-spacing: .01em; }
      .m { font-weight: 600; }
      .d { opacity: .72; margin-top: 2px; white-space: pre-line; }
      .t { animation: in .16s ease-out; }
      @keyframes in { from { transform: translateY(6px); opacity: 0 } }
      @media (prefers-reduced-motion: reduce) { .t { animation: none } }`)];
  root.innerHTML = `
    <div class="t" role="status" aria-live="polite">
      <div class="m"></div>
      ${detail ? `<div class="d"></div>` : ""}
    </div>`;
  root.querySelector(".m")!.textContent = message.charAt(0).toUpperCase() + message.slice(1);
  if (detail) root.querySelector(".d")!.textContent = detail;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    root.innerHTML = "";
  }, 3600);
}

/* ---------------- inspect overlay ---------------- */

const INSPECT_ID = "fillwright-inspect";
let cleanupInspect: (() => void) | null = null;

export function isInspecting() {
  return cleanupInspect !== null;
}

export function stopInspect() {
  cleanupInspect?.();
  cleanupInspect = null;
}

export function inspect(fields: Field[], skipped: Skipped[]): number {
  stopInspect();
  const root = host(INSPECT_ID);
  const layer = document.createElement("div");
  root.innerHTML = "";
  root.adoptedStyleSheets = [sheet(`
      .b { position: absolute; pointer-events: none; font: 600 10px/1 ${FONT}; padding: 3px 5px;
           background: ${INK}; color: ${PAPER}; white-space: nowrap; transform: translateY(-100%); }
      .b.low { background: #6b6658; }
      .b.skip { background: ${ACCENT}; }
      .r { position: absolute; pointer-events: none; outline: 1.5px dashed ${INK}; outline-offset: 1px; }
      .r.skip { outline-color: ${ACCENT}; }
      .bar { position: fixed; left: 50%; top: 12px; transform: translateX(-50%); background: ${INK}; color: ${PAPER};
             font: 500 12px/1 ${FONT}; padding: 9px 12px; pointer-events: auto; display: flex; gap: 12px; align-items: center; }
      .bar button { all: unset; cursor: pointer; color: ${ACCENT}; font-weight: 600; }
      .bar button:focus-visible { outline: 2px solid ${ACCENT}; outline-offset: 2px; }`)];
  root.appendChild(layer);

  const bar = document.createElement("div");
  bar.className = "bar";
  bar.innerHTML = `<span></span><button type="button">Close (Esc)</button>`;
  bar.querySelector("span")!.textContent = `Inspect: ${fields.length} fillable, ${skipped.length} skipped`;
  root.appendChild(bar);

  const items: { el: Element; text: string; cls: string }[] = [
    ...fields.map((f) => ({
      el: f.el as Element,
      text: `${f.kind}${f.control === "text" || f.control === "textarea" ? "" : ` (${f.control})`}${f.required ? " *" : ""}`,
      cls: f.confidence === "low" ? "low" : "",
    })),
    ...skipped.map((s) => ({ el: s.el as Element, text: `skip: ${s.reason}`, cls: "skip" })),
  ];

  const draw = () => {
    layer.textContent = "";
    for (const it of items) {
      const r = it.el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const x = r.left + window.scrollX;
      const y = r.top + window.scrollY;
      const box = document.createElement("div");
      box.className = `r ${it.cls}`;
      box.style.cssText = `left:${x}px;top:${y}px;width:${r.width}px;height:${r.height}px`;
      const badge = document.createElement("div");
      badge.className = `b ${it.cls}`;
      badge.style.cssText = `left:${x}px;top:${y - 2}px`;
      badge.textContent = it.text;
      layer.append(box, badge);
    }
  };

  let raf = 0;
  const schedule = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(draw);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") stopInspect();
  };
  draw();
  window.addEventListener("scroll", schedule, true);
  window.addEventListener("resize", schedule);
  window.addEventListener("keydown", onKey, true);
  bar.querySelector("button")!.addEventListener("click", () => stopInspect());

  cleanupInspect = () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("scroll", schedule, true);
    window.removeEventListener("resize", schedule);
    window.removeEventListener("keydown", onKey, true);
    root.innerHTML = "";
  };
  return fields.length;
}
