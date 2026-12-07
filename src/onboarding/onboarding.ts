import type { Profile, Settings } from "../shared/types";
import { COUNTRIES } from "../shared/countries";
import { WAITLIST_URL } from "../shared/config";
import { emptyProfile, getProfiles, getSettings, sanitizeDomain, saveProfiles, saveSettings } from "../shared/storage";
import { missingRequired, profileForm } from "../ui/profileForm";
import { $, h, shortcutFor } from "../ui/dom";
import { enableInline, inlineActive } from "../ui/inline";

let settings: Settings;
let profile: Profile;

const LABELS: Record<string, string> = { firstName: "first name", lastName: "last name", email: "email" };

function demo(): Window {
  return ($("#demo") as HTMLIFrameElement).contentWindow!;
}

async function persistProfile(): Promise<void> {
  const all = await getProfiles();
  await saveProfiles([profile, ...all.filter((x) => x.id !== profile.id)]);
  settings = await saveSettings({ personal: { ...settings.personal, activeProfileId: profile.id } });
}

function renderQaSetup() {
  const box = $("#qa-setup");
  const on = settings.personas.includes("qa");
  ($("#qa-toggle") as HTMLInputElement).checked = on;
  box.hidden = !on;
  if (!on) return box.replaceChildren();
  const country = h(
    "select",
    {
      class: "input",
      id: "qa-country",
      onchange: async (e: Event) => {
        settings = await saveSettings({ qa: { ...settings.qa, country: (e.target as HTMLSelectElement).value } });
      },
    },
    COUNTRIES.map((c) => h("option", { value: c.code, selected: c.code === settings.qa.country }, c.name)),
  );
  const domain = h("input", {
    class: "input",
    id: "qa-domain",
    value: settings.qa.emailDomain,
    spellcheck: "false",
    onchange: async (e: Event) => {
      const input = e.target as HTMLInputElement;
      settings = await saveSettings({ qa: { ...settings.qa, emailDomain: sanitizeDomain(input.value) } });
      input.value = settings.qa.emailDomain;
    },
  });
  box.replaceChildren(
    h(
      "div",
      { class: "inline" },
      h("label", { class: "pf" }, h("span", { class: "label" }, "Fake people from"), country),
      h("label", { class: "pf" }, h("span", { class: "label" }, "Test email domain"), domain),
      h(
        "button",
        {
          class: "btn",
          type: "button",
          id: "try-qa",
          onclick: () =>
            demo().postMessage(
              { type: "fw-demo", request: { action: "fill", mode: "qa", country: settings.qa.country, emailDomain: settings.qa.emailDomain, overwrite: true } },
              location.origin,
            ),
        },
        "Try test data on the form",
      ),
    ),
    h("p", { class: "note" }, "The popup gets a second tab, “Developer / QA”, with edge cases, inspect mode and presets."),
  );
}

async function init() {
  settings = await getSettings();
  const profiles = await getProfiles();
  profile = profiles.find((p) => p.id === settings.personal.activeProfileId) ?? profiles[0] ?? emptyProfile();
  if (!profile.label) profile.label = "Me";

  $("#me-fields").replaceChildren(
    profileForm(profile, (p) => {
      profile = { ...p, label: p.label || "Me" };
    }, { hide: ["label"] }),
  );

  if (missingRequired(profile).length === 0) $("#after-save").hidden = false;

  ($("#me") as HTMLFormElement).addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = $("#me-status");
    const missing = missingRequired(profile);
    document.querySelectorAll<HTMLInputElement>("#me [data-key]").forEach((el) => {
      el.toggleAttribute("aria-invalid", missing.includes(el.dataset.key as never));
    });
    if (missing.length) {
      status.dataset.tone = "err";
      status.textContent = `Add your ${missing.map((k) => LABELS[k]).join(", ")}.`;
      document.querySelector<HTMLInputElement>(`#me [data-key="${missing[0]}"]`)?.focus();
      return;
    }
    await persistProfile();
    status.dataset.tone = "ok";
    const sc = (await shortcutFor("fill")) || "the Fill shortcut";
    status.textContent = `Saved on this device. In any form, press ${sc} — or turn on the Fill button below.`;
    const after = $("#after-save");
    const first = after.hidden;
    after.hidden = false;
    if (first) after.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });

  $("#try-personal").addEventListener("click", () => {
    demo().postMessage({ type: "fw-demo", request: { action: "fill", mode: "personal", profile, overwrite: true } }, location.origin);
    $("#try-note").textContent = "";
  });
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.data?.type !== "fw-demo-done") return;
    const n = e.data.res?.filled ?? 0;
    $("#try-note").textContent = n ? `Filled ${n} field${n === 1 ? "" : "s"}.` : "Nothing matched — add more details above.";
  });

  $("#qa-toggle").addEventListener("change", async (e) => {
    const on = (e.target as HTMLInputElement).checked;
    const personas = on ? (["personal", "qa"] as const) : (["personal"] as const);
    settings = await saveSettings({ personas: [...personas], active: "personal" });
    renderQaSetup();
  });
  renderQaSetup();

  const renderInline = async () => {
    const on = await inlineActive();
    const btn = $("#inline-on") as HTMLButtonElement;
    btn.hidden = on;
    $("#inline-status").dataset.tone = on ? "ok" : "";
    $("#inline-status").textContent = on ? "On — click into any form to see it." : "";
  };
  $("#inline-on").addEventListener("click", async () => {
    const ok = await enableInline();
    if (!ok) {
      $("#inline-status").dataset.tone = "err";
      $("#inline-status").textContent = "Not turned on — the permission was declined. The shortcut and toolbar icon still work.";
      return;
    }
    await renderInline();
  });
  await renderInline();

  $("#shortcut").textContent = (await shortcutFor("fill")) || "not set";
  $("#shortcut-undo").textContent = (await shortcutFor("undo")) || "not set";
  ($("#wl-jobs") as HTMLAnchorElement).href = WAITLIST_URL("jobs");
  ($("#wl-data") as HTMLAnchorElement).href = WAITLIST_URL("dataEntry");

  $("#finish").addEventListener("click", async () => {
    settings = await saveSettings({ onboarded: true, active: "personal" });
    $("#done").hidden = false;
    $("#done").focus();
  });
  $("#open-shortcuts").addEventListener("click", () => void chrome.runtime.sendMessage({ type: "openShortcuts" }));
}

void init();
