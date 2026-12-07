// Live demo for the website: the real Fillwright engine, pinned to the demo form.
import type { EdgeSetId, FillResult, Identity, Profile } from "../shared/types";
import { run } from "../content/engine";
import { pinForm } from "../content/detect";

const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
const digits = (pattern: string) => pattern.replace(/#/g, () => String(Math.floor(Math.random() * 10)));
const ascii = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "dj").replace(/Đ/g, "Dj").toLowerCase().replace(/[^a-z]/g, "");

interface Pool {
  first: { male: string[]; female: string[] };
  last: string[];
  places: [string, string, string][];
  streets: string[];
  phone: string;
  company: string[];
}

const POOLS: Record<"US" | "DE" | "BA", Pool> = {
  US: {
    first: { male: ["James", "Noah", "Ethan", "Lucas", "Owen"], female: ["Olivia", "Emma", "Ava", "Mia", "Harper"] },
    last: ["Carter", "Brooks", "Hayes", "Morgan", "Reed", "Bennett"],
    places: [["Portland", "97205", "Oregon"], ["Austin", "78701", "Texas"], ["Denver", "80202", "Colorado"]],
    streets: ["Maple Avenue", "Oak Street", "Cedar Lane", "Lakeview Drive"],
    phone: "(###) ###-####",
    company: ["Northwind Labs", "Bluebird Systems", "Harbor & Pine"],
  },
  DE: {
    first: { male: ["Lukas", "Jonas", "Felix", "Paul"], female: ["Lena", "Mia", "Hannah", "Clara"] },
    last: ["Schneider", "Fischer", "Weber", "Wagner", "Becker"],
    places: [["Berlin", "10115", "Berlin"], ["München", "80331", "Bayern"], ["Köln", "50667", "Nordrhein-Westfalen"]],
    streets: ["Bahnhofstraße", "Gartenweg", "Lindenallee", "Schillerstraße"],
    phone: "015# #######",
    company: ["Kranich GmbH", "Weber & Sohn AG", "Nordlicht Software GmbH"],
  },
  BA: {
    first: { male: ["Amar", "Haris", "Kenan", "Tarik"], female: ["Lejla", "Amila", "Selma", "Ajla"] },
    last: ["Hodžić", "Begić", "Delić", "Hasanović", "Mujić"],
    places: [["Sarajevo", "71000", "Kanton Sarajevo"], ["Tešanj", "74260", "Zeničko-dobojski kanton"], ["Mostar", "88000", "Hercegovačko-neretvanski kanton"]],
    streets: ["Maršala Tita", "Ferhadija", "Zmaja od Bosne", "Titova"],
    phone: "06# ### ###",
    company: ["Una Tech d.o.o.", "Drina Soft d.o.o.", "Igman Group d.o.o."],
  },
};

type Code = keyof typeof POOLS;

function identity(code: Code): Identity {
  const p = POOLS[code];
  const gender = pick(["male", "female"] as const);
  const firstName = pick(p.first[gender]);
  const lastName = pick(p.last);
  const [city, zip, state] = pick(p.places);
  const tag = digits("####");
  const y = 1970 + Math.floor(Math.random() * 36);
  const m = 1 + Math.floor(Math.random() * 12);
  const d = 1 + Math.floor(Math.random() * 28);
  const sym = pick(["!", "#", "$", "%", "&", "?"]);
  return {
    firstName,
    lastName,
    gender,
    username: `${ascii(firstName)}.${ascii(lastName)}${tag.slice(0, 2)}`,
    email: `${ascii(firstName)}.${ascii(lastName)}+${tag}@example.com`,
    password: `${"ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.floor(Math.random() * 24)]}x${tag[0]}${sym}${Math.random().toString(36).slice(2, 12)}`,
    phone: digits(p.phone),
    company: pick(p.company),
    jobTitle: pick(["QA Engineer", "Product Designer", "Frontend Developer", "Operations Lead"]),
    website: `https://example.com/${ascii(firstName)}-${ascii(lastName)}`,
    street: `${pick(p.streets)} ${1 + Math.floor(Math.random() * 120)}`,
    address2: "",
    city,
    state,
    zip,
    country: code,
    birthDate: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
  };
}

const SAMPLE: Profile = {
  id: "sample",
  label: "Sample",
  firstName: "Lejla",
  lastName: "Begić",
  email: "lejla.begic@example.com",
  phone: "+387 61 234 5678",
  username: "lejla.begic",
  company: "",
  jobTitle: "",
  website: "",
  street: "Titova 12",
  address2: "",
  city: "Tešanj",
  state: "",
  zip: "74260",
  country: "BA",
  birthDate: "1996-09-04",
  gender: "female",
};

const form = document.getElementById("demo-form") as HTMLFormElement | null;
const status = document.getElementById("demo-status");
const countrySel = document.getElementById("demo-country") as HTMLSelectElement | null;

if (form) {
  pinForm(form);

  const say = (res: FillResult, label: string) => {
    if (!status) return;
    status.textContent = res.filled
      ? `${label}: filled ${res.filled} field${res.filled === 1 ? "" : "s"}`
      : `${label}: nothing to change`;
    if (res.notes.length && res.filled) status.textContent += ` (${res.notes[0]})`;
  };

  document.querySelectorAll<HTMLButtonElement>("[data-demo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const what = btn.dataset.demo!;
      if (what === "personal") {
        hideFloat();
        const res = run({ action: "fill", mode: "personal", profile: SAMPLE, overwrite: true, scope: "page" }) as FillResult;
        say(res, "My details");
      } else if (what === "reset") {
        form.reset();
        if (status) status.textContent = "Cleared";
      } else if (what === "fill") {
        const code = (countrySel?.value ?? "US") as Code;
        const res = run({ action: "fill", mode: "qa", country: code, emailDomain: "example.com", overwrite: true, scope: "page", identity: identity(code) }) as FillResult;
        say(res, "Test data");
      } else if (what === "undo") {
        run({ action: "undo" });
        if (status) status.textContent = "Undone";
      } else if (what === "inspect") {
        const r = run({ action: "inspect", scope: "page" }) as { active: boolean; count: number };
        if (status) status.textContent = r.active ? `Inspecting ${r.count} fields. Press Esc to close.` : "Inspect closed";
      } else {
        const res = run({ action: "fill", mode: "edge", set: what as EdgeSetId, overwrite: true, scope: "page" }) as FillResult;
        say(res, btn.textContent?.trim() ?? what);
      }
    });
  });

  // Tabs: My details / Developer / QA
  document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
      document.querySelectorAll<HTMLElement>("[data-pane]").forEach((p) => (p.hidden = p.dataset.pane !== tab.dataset.tab));
    });
  });

  // The floating "Fill this form automatically" button, as the extension shows it.
  const float = document.createElement("div");
  float.className = "fwb";
  float.hidden = true;
  float.setAttribute("data-fillwright-ui", "");
  float.innerHTML = `<button type="button" class="go"><span class="m"></span>Fill this form automatically</button><button type="button" class="x" aria-label="Hide">×</button>`;
  float.addEventListener("mousedown", (e) => e.preventDefault());
  form.append(float);
  let dismissed = false;
  let floatTimer = 0;
  function hideFloat() {
    float.hidden = true;
  }
  function placeFloat(el: HTMLElement) {
    const f = form!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    float.hidden = false;
    const w = float.offsetWidth;
    float.style.top = `${r.top - f.top - float.offsetHeight - 6}px`;
    float.style.left = `${Math.max(8, r.right - f.left - w)}px`;
  }
  form.addEventListener("focusin", (e) => {
    const el = e.target as HTMLElement;
    if (!e.isTrusted || dismissed || !(el instanceof HTMLInputElement || el instanceof HTMLSelectElement)) return;
    if (el instanceof HTMLInputElement && ["checkbox", "radio", "password", "submit", "reset"].includes(el.type)) return;
    clearTimeout(floatTimer);
    placeFloat(el);
  });
  form.addEventListener("focusout", (e) => {
    if (!e.isTrusted) return;
    floatTimer = window.setTimeout(hideFloat, 150);
  });
  form.addEventListener("input", (e) => {
    if (e.isTrusted) hideFloat();
  });
  float.querySelector(".go")!.addEventListener("click", () => {
    const res = run({ action: "fill", mode: "personal", profile: SAMPLE, overwrite: true, scope: "page" }) as FillResult;
    say(res, "Fill button");
    hideFloat();
  });
  float.querySelector(".x")!.addEventListener("click", () => {
    dismissed = true;
    hideFloat();
  });

  form.addEventListener("reset", () => {
    form.classList.remove("checked");
    const out = document.getElementById("demo-validation");
    if (out) out.textContent = "";
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    form.classList.add("checked");
    const out = document.getElementById("demo-validation");
    if (!out) return;
    const bad = Array.from(form.elements).filter(
      (el): el is HTMLInputElement => "validity" in el && !(el as HTMLInputElement).validity.valid,
    );
    out.textContent = bad.length
      ? `✗ Browser validation caught ${bad.length}: ${bad.map((b) => b.name).join(", ")}`
      : "✓ Passes browser validation";
    out.dataset.tone = bad.length ? "err" : "ok";
  });
}

// Waitlist: persona from ?persona=…, POST to the endpoint in data-endpoint (Formspree-compatible).
const wl = document.getElementById("waitlist-form") as HTMLFormElement | null;
if (wl) {
  const persona = new URLSearchParams(location.search).get("persona");
  const sel = wl.querySelector<HTMLSelectElement>("[name=persona]");
  if (persona && sel && [...sel.options].some((o) => o.value === persona)) sel.value = persona;
  document.querySelectorAll<HTMLAnchorElement>("[data-waitlist]").forEach((a) =>
    a.addEventListener("click", () => {
      if (sel) sel.value = a.dataset.waitlist!;
    }),
  );
  wl.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = document.getElementById("waitlist-msg")!;
    const endpoint = wl.dataset.endpoint?.trim();
    if (!wl.reportValidity()) return;
    if (!endpoint) {
      msg.textContent = "The waitlist isn’t connected yet - check back soon.";
      return;
    }
    const btn = wl.querySelector("button")!;
    btn.disabled = true;
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(wl).entries())),
      });
      if (!res.ok) throw new Error(String(res.status));
      wl.reset();
      msg.textContent = "You’re on the list. One email when it ships - nothing else.";
    } catch {
      msg.textContent = "Couldn’t send that. Try again in a minute.";
    } finally {
      btn.disabled = false;
    }
  });
}
