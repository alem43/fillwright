import type { EdgeSetId, FillRequest, Identity, PersonaId, Preset, Profile, RunResponse, Settings, UiAction } from "../shared/types";
import { COUNTRIES, COUNTRY_BY_CODE } from "../shared/countries";
import { EDGE_SETS, PERSONA_BY_ID } from "../shared/personas";
import { deletePreset, emptyProfile, getLastIdentity, getPresets, getProfiles, getSettings, saveProfiles, saveSettings } from "../shared/storage";
import { $, copy, h, shortcutFor } from "../ui/dom";
import { enableInline, inlineActive } from "../ui/inline";

interface State {
  settings: Settings;
  profiles: Profile[];
  tabId: number | null;
  origin: string | null;
  blocked: boolean;
  presets: Preset[];
  identity: Identity | null;
  shortcut: string;
  busy: boolean;
  presetName: string;
  editing: boolean;
  inline: boolean;
}

const BLOCKED = /^(chrome|edge|brave|opera|vivaldi|about|devtools|view-source|chrome-extension|extension):|^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/i;

let state: State;
const root = $("#app");
const statusEl = $("#status");

function setStatus(text: string, tone: "ok" | "err" | "info" = "info") {
  statusEl.textContent = text;
  statusEl.dataset.tone = tone;
}

async function send(action: UiAction): Promise<RunResponse> {
  if (state.tabId === null) return { ok: false, error: "No active tab." };
  state.busy = true;
  root.setAttribute("aria-busy", "true");
  try {
    const res: RunResponse = await chrome.runtime.sendMessage({ type: "run", tabId: state.tabId, action });
    return res ?? { ok: false, error: "No response from the extension." };
  } finally {
    state.busy = false;
    root.removeAttribute("aria-busy");
  }
}

function report(res: RunResponse, verb = "Filled") {
  if (!res.ok) return setStatus(res.error ?? "Something went wrong.", "err");
  const n = res.filled ?? 0;
  if (!n && state.settings.active === "personal") {
    const kept = res.notes?.find((x) => x.startsWith("kept"));
    return setStatus(
      kept ? `Nothing changed: ${kept}. Turn on Overwrite to replace them.` : "No fields here matched your details.",
      "info",
    );
  }
  const extra = res.notes?.length ? ` (${res.notes[0]})` : "";
  setStatus(n ? `${verb} ${n} field${n === 1 ? "" : "s"}${extra}` : res.notes?.[0] ?? "Nothing to fill here.", n ? "ok" : "info");
}

async function fill(request: FillRequest) {
  setStatus("Filling…");
  const res = await send({ kind: "fill", request });
  report(res);
  if (res.identity) {
    state.identity = res.identity;
    render();
  }
}

/* ------------------------------------------------------------------ */
/* Views                                                                */
/* ------------------------------------------------------------------ */

function header() {
  const s = state.settings;
  return h(
    "header",
    { class: "top" },
    h("div", { class: "brand" }, h("span", { class: "mark", "aria-hidden": "true" }), "Fillwright"),
    h(
      "button",
      { class: "btn btn-ghost", type: "button", title: "Settings", onclick: () => chrome.runtime.openOptionsPage() },
      "Settings",
    ),
    s.personas.length > 1 &&
      h(
        "nav",
        { class: "tabs", role: "tablist", "aria-label": "Persona" },
        s.personas.map((id: PersonaId) =>
          h(
            "button",
            {
              type: "button",
              role: "tab",
              class: "tab",
              "aria-selected": String(id === s.active),
              onclick: async () => {
                state.settings = await saveSettings({ active: id });
                render();
              },
            },
            PERSONA_BY_ID[id].label,
          ),
        ),
      ),
  );
}

function blockedView() {
  return h(
    "section",
    { class: "notice" },
    h("p", {}, "Browsers don’t let extensions fill forms on this page."),
    h("p", { class: "muted" }, "Open a normal website and click the icon again."),
  );
}

function qaView() {
  const s = state.settings;
  const countrySelect = h(
    "select",
    {
      class: "input",
      id: "country",
      onchange: async (e: Event) => {
        state.settings = await saveSettings({ qa: { ...s.qa, country: (e.target as HTMLSelectElement).value } });
      },
    },
    COUNTRIES.map((c) => h("option", { value: c.code, selected: c.code === s.qa.country }, c.name)),
  );

  const run = () =>
    fill({ action: "fill", mode: "qa", country: state.settings.qa.country, emailDomain: state.settings.qa.emailDomain, overwrite: state.settings.qa.overwrite });

  return h(
    "section",
    { class: "panel" },
    h(
      "div",
      { class: "row" },
      h("label", { class: "field grow" }, h("span", { class: "label" }, "Data from"), countrySelect),
      overwriteToggle("qa"),
    ),
    h(
      "button",
      { class: "btn btn-primary wide", type: "button", id: "fill-qa", onclick: run },
      h("span", {}, "Fill test data"),
      state.shortcut ? h("kbd", {}, state.shortcut) : null,
    ),
    h("p", { class: "hint" }, "Click into a form first to fill only that form."),

    h("h2", { class: "label section" }, "Edge cases"),
    h(
      "ol",
      { class: "ledger" },
      EDGE_SETS.map((e, i) =>
        h(
          "li",
          {},
          h(
            "button",
            {
              type: "button",
              class: "ledger-row",
              "data-edge": e.id,
              title: e.hint,
              onclick: () => fill({ action: "fill", mode: "edge", set: e.id as EdgeSetId, overwrite: true }),
            },
            h("span", { class: "idx" }, `${i + 1}.`),
            h("span", { class: "name" }, e.label),
            h("span", { class: "desc" }, e.short),
          ),
        ),
      ),
    ),

    h(
      "div",
      { class: "row tools" },
      h("button", { class: "btn", type: "button", id: "inspect", onclick: inspect }, "Inspect fields"),
      h("button", { class: "btn", type: "button", id: "undo", onclick: undo }, "Undo last fill"),
    ),

    presetsView(),
    identityView(),
  );
}

function presetsView() {
  if (!state.origin) return null;
  const host = new URL(state.origin).host;
  const nameInput = h("input", {
    class: "input",
    id: "preset-name",
    placeholder: "Preset name, e.g. valid signup",
    value: state.presetName,
    maxlength: 40,
    oninput: (e: Event) => (state.presetName = (e.target as HTMLInputElement).value),
    onkeydown: (e: Event) => {
      if ((e as KeyboardEvent).key === "Enter") void savePresetNow();
    },
  });
  return h(
    "div",
    { class: "block" },
    h("h2", { class: "label section" }, `Presets for ${host}`),
    state.presets.length
      ? h(
          "ul",
          { class: "presets" },
          state.presets.map((p) =>
            h(
              "li",
              {},
              h(
                "button",
                {
                  type: "button",
                  class: "preset",
                  onclick: () => fill({ action: "fill", mode: "preset", preset: p, overwrite: true }),
                },
                h("span", {}, p.name),
                h("span", { class: "muted mono" }, `${p.values.length} fields`),
              ),
              h(
                "button",
                {
                  type: "button",
                  class: "btn btn-ghost x",
                  "aria-label": `Delete preset ${p.name}`,
                  onclick: async () => {
                    await deletePreset(state.origin!, p.id);
                    state.presets = await getPresets(state.origin!);
                    render();
                  },
                },
                "×",
              ),
            ),
          ),
        )
      : h("p", { class: "hint" }, "Fill a form the way you like it, then save it as a preset for this site."),
    h(
      "div",
      { class: "row" },
      nameInput,
      h("button", { class: "btn", type: "button", id: "save-preset", onclick: savePresetNow }, "Save form"),
    ),
  );
}

async function savePresetNow() {
  const name = state.presetName.trim() || `Preset ${state.presets.length + 1}`;
  setStatus("Saving preset…");
  const res = await send({ kind: "capture", name });
  if (!res.ok) return setStatus(res.error ?? "Could not save.", "err");
  state.presetName = "";
  state.presets = await getPresets(state.origin!);
  setStatus(`Saved “${name}” (${res.savedPreset?.values.length ?? 0} fields)`, "ok");
  render();
}

function identityView() {
  const id = state.identity;
  if (!id) return null;
  const row = (label: string, value: string) =>
    h(
      "div",
      { class: "id-row" },
      h("span", { class: "label" }, label),
      h("code", {}, value),
      h(
        "button",
        {
          type: "button",
          class: "btn btn-ghost",
          onclick: async (e: Event) => {
            const btn = e.currentTarget as HTMLButtonElement;
            const ok = await copy(value);
            btn.textContent = ok ? "Copied" : "Failed";
            setTimeout(() => (btn.textContent = "Copy"), 1200);
          },
        },
        "Copy",
      ),
    );
  return h(
    "div",
    { class: "block identity" },
    h("h2", { class: "label section" }, "Last test identity"),
    row("Email", id.email),
    row("Password", id.password),
    row("Username", id.username),
  );
}

function overwriteToggle(persona: "qa" | "personal") {
  const s = state.settings;
  const checked = persona === "qa" ? s.qa.overwrite : s.personal.overwrite;
  return h(
    "label",
    { class: "check", title: "Replace values that are already in the form" },
    h("input", {
      type: "checkbox",
      id: `overwrite-${persona}`,
      checked,
      onchange: async (e: Event) => {
        const v = (e.target as HTMLInputElement).checked;
        state.settings =
          persona === "qa"
            ? await saveSettings({ qa: { ...s.qa, overwrite: v } })
            : await saveSettings({ personal: { ...s.personal, overwrite: v } });
      },
    }),
    "Overwrite",
  );
}

const QUICK: { key: keyof Profile; label: string; type?: string; wide?: boolean; required?: boolean }[] = [
  { key: "firstName", label: "First name", required: true },
  { key: "lastName", label: "Last name", required: true },
  { key: "email", label: "Email", type: "email", wide: true, required: true },
  { key: "phone", label: "Phone", type: "tel" },
  { key: "birthDate", label: "Date of birth", type: "date" },
  { key: "street", label: "Street address", wide: true },
  { key: "city", label: "City" },
  { key: "zip", label: "Postal code" },
];

/** First-run: the details form lives right in the popup. */
function detailsForm(existing: Profile | null) {
  const draft: Profile = existing ? { ...existing } : { ...emptyProfile(), country: state.settings.qa.country };
  const err = h("p", { class: "form-error", role: "alert" });
  const country = h(
    "select",
    { class: "input", "data-key": "country", onchange: (e: Event) => (draft.country = (e.target as HTMLSelectElement).value) },
    h("option", { value: "" }, "Not set"),
    COUNTRIES.map((c) => h("option", { value: c.code, selected: c.code === draft.country }, c.name)),
  );
  const form = h(
    "form",
    {
      class: "quick",
      novalidate: true,
      onsubmit: async (e: Event) => {
        e.preventDefault();
        const missing = QUICK.filter((f) => f.required && !String(draft[f.key]).trim());
        form.querySelectorAll<HTMLInputElement>("[data-key]").forEach((el) =>
          el.toggleAttribute("aria-invalid", missing.some((m) => m.key === el.dataset.key)),
        );
        if (missing.length) {
          err.textContent = `Add your ${missing.map((m) => m.label.toLowerCase()).join(", ")}.`;
          form.querySelector<HTMLInputElement>(`[data-key="${missing[0].key}"]`)?.focus();
          return;
        }
        const others = state.profiles.filter((p) => p.id !== draft.id);
        state.profiles = [draft, ...others];
        await saveProfiles(state.profiles);
        state.settings = await saveSettings({ personal: { ...state.settings.personal, activeProfileId: draft.id } });
        state.editing = false;
        setStatus(
          `Saved. In any form: click into it, then press ${state.shortcut || "the Fill shortcut"} - or use the Fill button.`,
          "ok",
        );
        render();
      },
    },
    h("p", { class: "lead" }, existing ? "Edit your details" : "Your details - typed once, filled everywhere."),
    h(
      "div",
      { class: "quick-grid" },
      QUICK.map((f) =>
        h(
          "label",
          { class: `field ${f.wide ? "span2" : ""}` },
          h("span", { class: "label" }, f.label, f.required ? h("span", { class: "req" }, " *") : null),
          h("input", {
            class: "input",
            type: f.type ?? "text",
            value: String(draft[f.key] ?? ""),
            "data-key": f.key,
            autocomplete: "off",
            oninput: (e: Event) => ((draft as unknown as Record<string, string>)[f.key] = (e.target as HTMLInputElement).value),
          }),
        ),
      ),
      h(
        "label",
        { class: "field" },
        h("span", { class: "label" }, "Gender"),
        h(
          "select",
          { class: "input", "data-key": "gender", onchange: (e: Event) => (draft.gender = (e.target as HTMLSelectElement).value as Profile["gender"]) },
          [["", "Not set"], ["female", "Female"], ["male", "Male"], ["other", "Other"]].map(([v, t]) => h("option", { value: v, selected: draft.gender === v }, t)),
        ),
      ),
      h("label", { class: "field" }, h("span", { class: "label" }, "Country"), country),
    ),
    err,
    h("button", { class: "btn btn-primary wide", type: "submit", id: "save-details" }, h("span", {}, "Save my details")),
    h("p", { class: "hint" }, "Stays on this device. Company, website and more in ", h("a", { href: "#", onclick: (e: Event) => (e.preventDefault(), openOptions("profiles")) }, "Settings"), "."),
    existing && h("button", { class: "btn btn-ghost", type: "button", onclick: () => ((state.editing = false), render()) }, "Cancel"),
  );
  return h("section", { class: "panel" }, form);
}

function summaryRow(label: string, value: string) {
  return value ? h("div", { class: "sum-row" }, h("span", { class: "label" }, label), h("span", { class: "val" }, value)) : null;
}

function personalView() {
  const s = state.settings;
  const active = state.profiles.find((p) => p.id === s.personal.activeProfileId) ?? state.profiles[0] ?? null;
  if (!active || state.editing) return detailsForm(active);

  const address = [active.street, [active.zip, active.city].filter(Boolean).join(" "), active.country ? COUNTRY_BY_CODE[active.country]?.name ?? active.country : ""]
    .filter(Boolean)
    .join(", ");
  return h(
    "section",
    { class: "panel" },
    state.profiles.length > 1 &&
      h(
        "label",
        { class: "field" },
        h("span", { class: "label" }, "Profile"),
        h(
          "select",
          {
            class: "input",
            id: "profile",
            onchange: async (e: Event) => {
              state.settings = await saveSettings({ personal: { ...s.personal, activeProfileId: (e.target as HTMLSelectElement).value } });
              render();
            },
          },
          state.profiles.map((p) => h("option", { value: p.id, selected: p.id === active.id }, p.label || `${p.firstName} ${p.lastName}`)),
        ),
      ),
    h(
      "div",
      { class: "summary" },
      h(
        "div",
        { class: "sum-head" },
        h("span", { class: "label" }, "Fills with"),
        h("button", { class: "btn btn-ghost", type: "button", id: "edit-details", onclick: () => ((state.editing = true), render()) }, "Edit"),
      ),
      summaryRow("Name", `${active.firstName} ${active.lastName}`.trim()),
      summaryRow("Email", active.email),
      summaryRow("Phone", active.phone),
      summaryRow("Address", address),
    ),
    h(
      "button",
      {
        class: "btn btn-primary wide",
        type: "button",
        id: "fill-personal",
        onclick: () => fill({ action: "fill", mode: "personal", profile: active, overwrite: state.settings.personal.overwrite }),
      },
      h("span", {}, "Fill my details"),
      state.shortcut ? h("kbd", {}, state.shortcut) : null,
    ),
    h("p", { class: "hint" }, "Click into a form first to fill only that form. Passwords, cards and checkboxes are left to you."),
    h("div", { class: "row tools" }, h("button", { class: "btn", type: "button", onclick: undo }, "Undo last fill"), overwriteToggle("personal")),
    state.inline
      ? h("p", { class: "hint inline-on" }, "✓ The “Fill this form automatically” button shows when you click into a form.")
      : h(
          "div",
          { class: "inline-offer" },
          h("p", {}, h("strong", {}, "Skip the shortcut."), " Show a “Fill this form automatically” button on every form."),
          h(
            "button",
            {
              class: "btn",
              type: "button",
              id: "inline-on",
              onclick: async () => {
                const ok = await enableInline();
                state.inline = await inlineActive();
                setStatus(ok ? "Fill button on. Reload open pages, then click into a form." : "Permission declined - the shortcut still works.", ok ? "ok" : "err");
                render();
              },
            },
            "Turn on",
          ),
        ),
  );
}

async function inspect() {
  const res = await send({ kind: "inspect" });
  if (!res.ok) return setStatus(res.error ?? "Could not inspect.", "err");
  setStatus(res.inspected ? `Showing ${res.inspected} detected fields on the page. Press Esc to close.` : "Inspect overlay closed.", "info");
}

async function undo() {
  const res = await send({ kind: "undo" });
  if (!res.ok) return setStatus(res.error ?? "Could not undo.", "err");
  setStatus(res.filled ? `Reverted ${res.filled} change${res.filled === 1 ? "" : "s"}` : "Nothing to undo.", "info");
}

function openOptions(hash: string) {
  void chrome.tabs.create({ url: chrome.runtime.getURL(`options.html#${hash}`) });
}

function render() {
  const s = state.settings;
  const body = state.blocked ? blockedView() : s.active === "personal" ? personalView() : qaView();
  root.replaceChildren(header(), body);
}

async function init() {
  const [settings, profiles, identity, shortcut, [tab]] = await Promise.all([
    getSettings(),
    getProfiles(),
    getLastIdentity(),
    shortcutFor("fill"),
    chrome.tabs.query({ active: true, currentWindow: true }),
  ]);
  const url = tab?.url ?? "";
  let origin: string | null = null;
  try {
    const u = new URL(url);
    if (u.protocol === "http:" || u.protocol === "https:") origin = u.origin;
  } catch {
    /* no url */
  }
  state = {
    settings,
    profiles,
    tabId: tab?.id ?? null,
    origin,
    blocked: !url || BLOCKED.test(url),
    presets: origin ? await getPresets(origin) : [],
    identity,
    shortcut,
    busy: false,
    presetName: "",
    editing: false,
    inline: await inlineActive(),
  };
  render();

}

void init();
