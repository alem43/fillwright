import type { EdgeSetId, FillRequest, FillResult, Identity } from "../shared/types";
import { getCountry } from "../shared/countries";
import { EDGE_SETS } from "../shared/personas";
import { run } from "../content/engine";
import { pinForm } from "../content/detect";
import { getActiveProfile, getSettings } from "../shared/storage";
import { $, h } from "../ui/dom";

type Gen = (country: string, domain: string) => Identity;
const loaded = new Set<string>();

function loadGen(locale: string): Promise<void> {
  if (loaded.has(locale)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `gen/${locale}.js`;
    s.onload = () => {
      loaded.add(locale);
      resolve();
    };
    s.onerror = () => reject(new Error(`Could not load ${locale}`));
    document.head.append(s);
  });
}

export async function demoFill(request: FillRequest): Promise<FillResult> {
  let identity: Identity | undefined;
  if (request.mode === "qa") {
    await loadGen(getCountry(request.country).locale);
    identity = (globalThis as unknown as { __fillwrightGen: Gen }).__fillwrightGen(request.country, request.emailDomain);
  }
  const res = run({ ...request, scope: "page", identity }) as FillResult;
  const status = document.getElementById("demo-status");
  if (status) {
    status.textContent = `Filled ${res.filled} field${res.filled === 1 ? "" : "s"}${res.notes[0] ? ` · ${res.notes[0]}` : ""}`;
  }
  return res;
}

// Messages from the onboarding page that embeds this form.
window.addEventListener("message", async (e) => {
  if (e.origin !== location.origin || e.data?.type !== "fw-demo") return;
  const res = await demoFill(e.data.request as FillRequest);
  (e.source as Window | null)?.postMessage({ type: "fw-demo-done", res }, { targetOrigin: location.origin });
});

// Show validation results on submit, so edge cases are visible.
const form = $("#demo-form") as HTMLFormElement;
pinForm(form);
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const out = $("#demo-output");
  const invalid = Array.from(form.elements).filter(
    (el): el is HTMLInputElement => "validity" in el && !(el as HTMLInputElement).validity.valid,
  );
  if (invalid.length) {
    out.dataset.tone = "err";
    out.textContent = `Browser validation failed on ${invalid.length} field${invalid.length === 1 ? "" : "s"}: ${invalid
      .map((el) => el.name)
      .join(", ")}`;
    return;
  }
  const data = Object.fromEntries(new FormData(form).entries());
  out.dataset.tone = "ok";
  out.textContent = JSON.stringify(data, null, 2);
});
form.addEventListener("reset", () => {
  $("#demo-output").textContent = "";
});

// Standalone practice page: show its own controls (extensions can't run on extension pages).
if (window.top === window) {
  document.body.classList.add("standalone");
  const bar = $("#demo-bar");
  const edge = h(
    "select",
    { class: "input", "aria-label": "Edge case set" },
    h("option", { value: "" }, "Edge case…"),
    EDGE_SETS.map((s) => h("option", { value: s.id }, s.label)),
  );
  edge.addEventListener("change", async () => {
    if (!edge.value) return;
    await demoFill({ action: "fill", mode: "edge", set: edge.value as EdgeSetId, overwrite: true });
    edge.value = "";
  });
  bar.append(
    h(
      "button",
      {
        class: "btn btn-primary",
        type: "button",
        onclick: async () => {
          const s = await getSettings();
          await demoFill({ action: "fill", mode: "qa", country: s.qa.country, emailDomain: s.qa.emailDomain, overwrite: true });
        },
      },
      "Fill test data",
    ),
    h(
      "button",
      {
        class: "btn",
        type: "button",
        onclick: async () => {
          const p = await getActiveProfile();
          const status = $("#demo-status");
          if (!p) {
            status.textContent = "Add a profile in Settings first.";
            return;
          }
          await demoFill({ action: "fill", mode: "personal", profile: p, overwrite: true });
        },
      },
      "Fill my profile",
    ),
    edge,
    h("button", { class: "btn btn-ghost", type: "button", onclick: () => run({ action: "undo" }) }, "Undo"),
  );
}
