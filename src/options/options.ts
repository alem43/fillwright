import type { PersonaId, Preset, Profile, Settings } from "../shared/types";
import { COUNTRIES } from "../shared/countries";
import { PRIVACY_URL, SITE_URL, WAITLIST_URL } from "../shared/config";
import { PERSONAS } from "../shared/personas";
import {
  deletePreset,
  emptyProfile,
  getAllPresets,
  getProfiles,
  getSettings,
  sanitizeDomain,
  saveProfiles,
  saveSettings,
} from "../shared/storage";
import { profileForm } from "../ui/profileForm";
import { $, h, shortcutFor } from "../ui/dom";
import { ALL_SITES, disableInline, enableInline, inlineActive } from "../ui/inline";

let settings: Settings;
let profiles: Profile[];

function flash(msg: string) {
  const el = $("#saved");
  el.textContent = msg;
  el.classList.add("on");
  clearTimeout((flash as unknown as { t?: number }).t);
  (flash as unknown as { t?: number }).t = window.setTimeout(() => el.classList.remove("on"), 1400);
}

/* ---------------- personas ---------------- */

function renderPersonas() {
  const box = $("#personas");
  box.replaceChildren(
    h(
      "div",
      { class: "personas" },
      PERSONAS.map((p) => {
        if (p.status === "soon") {
          return h(
            "div",
            { class: "persona soon" },
            h("span", { "aria-hidden": "true" }),
            h("span", { class: "t" }, p.label),
            h("span", { class: "d" }, p.tagline),
            h("a", { href: WAITLIST_URL(p.id), target: "_blank", rel: "noopener" }, "Notify me →"),
          );
        }
        return h(
          "label",
          { class: "persona" },
          h("input", {
            type: "checkbox",
            checked: settings.personas.includes(p.id),
            disabled: p.id === "personal",
            title: p.id === "personal" ? "Always on" : undefined,
            onchange: async (e: Event) => {
              const on = (e.target as HTMLInputElement).checked;
              const next = new Set<PersonaId>(settings.personas);
              if (on) next.add(p.id);
              else next.delete(p.id);
              if (next.size === 0) {
                (e.target as HTMLInputElement).checked = true;
                flash("Keep at least one");
                return;
              }
              settings = await saveSettings({ personas: PERSONAS.filter((x) => next.has(x.id)).map((x) => x.id) });
              flash("Saved");
            },
          }),
          h("span", { class: "t" }, p.label),
          h("span", { class: "d" }, p.tagline),
        );
      }),
    ),
  );
}

/* ---------------- QA ---------------- */

function renderQa() {
  const box = $("#qa");
  box.replaceChildren(
    h(
      "div",
      { class: "inline" },
      h(
        "label",
        { class: "pf" },
        h("span", { class: "label" }, "Test data from"),
        h(
          "select",
          {
            class: "input",
            onchange: async (e: Event) => {
              settings = await saveSettings({ qa: { ...settings.qa, country: (e.target as HTMLSelectElement).value } });
              flash("Saved");
            },
          },
          COUNTRIES.map((c) => h("option", { value: c.code, selected: c.code === settings.qa.country }, c.name)),
        ),
      ),
      h(
        "label",
        { class: "pf" },
        h("span", { class: "label" }, "Test email domain"),
        h("input", {
          class: "input",
          value: settings.qa.emailDomain,
          spellcheck: "false",
          onchange: async (e: Event) => {
            const input = e.target as HTMLInputElement;
            settings = await saveSettings({ qa: { ...settings.qa, emailDomain: sanitizeDomain(input.value) } });
            input.value = settings.qa.emailDomain;
            flash("Saved");
          },
        }),
      ),
      h(
        "label",
        { class: "check", style: "min-height:32px" },
        h("input", {
          type: "checkbox",
          checked: settings.qa.overwrite,
          onchange: async (e: Event) => {
            settings = await saveSettings({ qa: { ...settings.qa, overwrite: (e.target as HTMLInputElement).checked } });
            flash("Saved");
          },
        }),
        "Overwrite fields that already have a value",
      ),
    ),
  );
}

/* ---------------- profiles ---------------- */

function renderProfiles() {
  const box = $("#profiles-list");
  box.replaceChildren();
  if (profiles.length === 0) {
    box.append(h("p", { class: "note" }, "No profiles yet."));
  }
  profiles.forEach((p, i) => {
    const isActive = (settings.personal.activeProfileId ?? profiles[0]?.id) === p.id;
    let timer: number | undefined;
    box.append(
      h(
        "article",
        { class: "profile" },
        h(
          "div",
          { class: "profile-head" },
          h("span", { class: "label" }, `Profile ${String(i + 1).padStart(2, "0")}${isActive ? " · default" : ""}`),
          h(
            "div",
            { class: "row-actions" },
            !isActive &&
              h(
                "button",
                {
                  class: "btn btn-ghost",
                  type: "button",
                  onclick: async () => {
                    settings = await saveSettings({ personal: { ...settings.personal, activeProfileId: p.id } });
                    renderProfiles();
                  },
                },
                "Make default",
              ),
            h(
              "button",
              {
                class: "btn btn-ghost danger",
                type: "button",
                onclick: async () => {
                  if (!confirm(`Delete profile “${p.label || p.firstName || "untitled"}”? This can’t be undone.`)) return;
                  profiles = profiles.filter((x) => x.id !== p.id);
                  await saveProfiles(profiles);
                  if (settings.personal.activeProfileId === p.id) {
                    settings = await saveSettings({ personal: { ...settings.personal, activeProfileId: profiles[0]?.id ?? null } });
                  }
                  renderProfiles();
                },
              },
              "Delete",
            ),
          ),
        ),
        profileForm(p, (next) => {
          profiles = profiles.map((x) => (x.id === next.id ? next : x));
          clearTimeout(timer);
          timer = window.setTimeout(async () => {
            await saveProfiles(profiles);
            flash("Saved");
          }, 300);
        }),
      ),
    );
  });
  box.append(
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        {
          class: "btn",
          type: "button",
          onclick: async () => {
            const p = emptyProfile();
            p.label = profiles.length ? `Profile ${profiles.length + 1}` : "Me";
            profiles = [...profiles, p];
            await saveProfiles(profiles);
            if (!settings.personal.activeProfileId) {
              settings = await saveSettings({ personal: { ...settings.personal, activeProfileId: p.id } });
            }
            renderProfiles();
          },
        },
        profiles.length ? "Add another profile" : "Add my details",
      ),
      h(
        "label",
        { class: "check" },
        h("input", {
          type: "checkbox",
          checked: settings.personal.overwrite,
          onchange: async (e: Event) => {
            settings = await saveSettings({ personal: { ...settings.personal, overwrite: (e.target as HTMLInputElement).checked } });
            flash("Saved");
          },
        }),
        "Overwrite fields that already have a value",
      ),
    ),
  );
}

/* ---------------- presets ---------------- */

async function renderPresets() {
  const all = await getAllPresets();
  const box = $("#presets");
  const origins = Object.keys(all).sort();
  if (origins.length === 0) {
    box.replaceChildren(h("p", { class: "note" }, "No presets yet. Save one from the popup after filling a form."));
    return;
  }
  box.replaceChildren(
    h(
      "table",
      { class: "table" },
      h("thead", {}, h("tr", {}, h("th", {}, "Site"), h("th", {}, "Preset"), h("th", {}, "Fields"), h("th", {}, "Saved"), h("th", {}, ""))),
      h(
        "tbody",
        {},
        origins.flatMap((o) =>
          all[o].map((p: Preset) =>
            h(
              "tr",
              {},
              h("td", { class: "mono" }, new URL(o).host),
              h("td", {}, p.name),
              h("td", { class: "mono" }, String(p.values.length)),
              h("td", { class: "mono" }, new Date(p.createdAt).toLocaleDateString()),
              h(
                "td",
                {},
                h(
                  "button",
                  {
                    class: "btn btn-ghost danger",
                    type: "button",
                    onclick: async () => {
                      await deletePreset(o, p.id);
                      await renderPresets();
                    },
                  },
                  "Delete",
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

/* ---------------- on-page button & permissions ---------------- */

async function renderPermissions() {
  const has = await chrome.permissions.contains(ALL_SITES);
  const active = await inlineActive();
  const { inlineHidden } = await chrome.storage.local.get("inlineHidden");
  const hidden: string[] = Array.isArray(inlineHidden) ? inlineHidden : [];
  const box = $("#perm");
  box.replaceChildren(h("div", {},
    h(
      "div",
      { class: "inline" },
      h(
        "div",
        { class: "grow" },
        h("strong", {}, "“Fill this form automatically” button"),
        h(
          "p",
          { class: "note", style: "margin:4px 0 0" },
          active
            ? "On. It appears under a field when you click into a form."
            : "Off. Turning it on asks your browser to let Fillwright read and change data on all websites — needed to show the button anywhere. It only looks at form fields and only fills when you click.",
        ),
      ),
      h(
        "button",
        {
          class: active ? "btn" : "btn btn-primary",
          type: "button",
          id: "inline-toggle",
          onclick: async () => {
            if (active) await disableInline();
            else await enableInline();
            flash("Saved");
            await renderPermissions();
          },
        },
        active ? "Turn off" : "Turn on",
      ),
    ),
    hidden.length
      ? h(
          "div",
          { class: "hidden-sites" },
          h("span", { class: "label" }, "Button hidden on"),
          h(
            "ul",
            {},
            hidden.map((o) =>
              h(
                "li",
                {},
                h("span", { class: "mono" }, o.replace(/^https?:\/\//, "")),
                h(
                  "button",
                  {
                    class: "btn btn-ghost",
                    type: "button",
                    onclick: async () => {
                      await chrome.storage.local.set({ inlineHidden: hidden.filter((x) => x !== o) });
                      await renderPermissions();
                    },
                  },
                  "Show again",
                ),
              ),
            ),
          ),
        )
      : null,
    h(
      "p",
      { class: "note", style: "margin-top:18px" },
      has
        ? "All-sites access is on, so forms inside embedded frames from other domains (checkout or signup widgets) can be filled too."
        : "Without all-sites access, Fillwright only touches the page you click it on, and only when you click. Forms embedded from another domain can’t be filled.",
    ),
    has &&
      h(
        "button",
        {
          class: "btn btn-ghost danger",
          type: "button",
          onclick: async () => {
            await disableInline();
            await chrome.permissions.remove(ALL_SITES);
            await renderPermissions();
          },
        },
        "Remove all-sites access",
      ),
  ));
}

/* ---------------- data ---------------- */

function setupData() {
  $("#export").addEventListener("click", async () => {
    const data = await chrome.storage.local.get(null);
    const blob = new Blob([JSON.stringify({ app: "fillwright", exportedAt: new Date().toISOString(), data }, null, 2)], {
      type: "application/json",
    });
    const a = h("a", { href: URL.createObjectURL(blob), download: "fillwright-backup.json" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  const file = $("#import-file") as HTMLInputElement;
  $("#import").addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      const data = parsed?.app === "fillwright" ? parsed.data : null;
      if (!data || typeof data !== "object") throw new Error("Not a Fillwright backup file.");
      const allowed = ["settings", "profiles", "presets"];
      const clean = Object.fromEntries(Object.entries(data).filter(([k]) => allowed.includes(k)));
      await chrome.storage.local.set(clean);
      flash("Imported");
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Import failed.");
    } finally {
      file.value = "";
    }
  });
  $("#reset").addEventListener("click", async () => {
    if (!confirm("Delete all Fillwright profiles, presets and settings on this device? This can’t be undone.")) return;
    await chrome.storage.local.clear();
    await chrome.storage.session.clear();
    flash("Everything deleted");
    await load();
  });
}

async function load() {
  [settings, profiles] = await Promise.all([getSettings(), getProfiles()]);
  renderPersonas();
  renderQa();
  renderProfiles();
  await renderPresets();
  await renderPermissions();
  const fill = await shortcutFor("fill");
  const undo = await shortcutFor("undo");
  $("#sc-fill").textContent = fill || "not set";
  $("#sc-undo").textContent = undo || "not set";
}

async function init() {
  await load();
  setupData();
  $("#open-shortcuts").addEventListener("click", () => void chrome.runtime.sendMessage({ type: "openShortcuts" }));
  ($("#site") as HTMLAnchorElement).href = SITE_URL;
  ($("#privacy") as HTMLAnchorElement).href = PRIVACY_URL;
  $("#version").textContent = `v${chrome.runtime.getManifest().version}`;
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.presets) void renderPresets();
    if (area === "local" && changes.inlineHidden) void renderPermissions();
  });
}

void init();
