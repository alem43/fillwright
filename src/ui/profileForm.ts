import type { Profile } from "../shared/types";
import { COUNTRIES } from "../shared/countries";
import { h } from "./dom";

type Key = Exclude<keyof Profile, "id">;

const FIELDS: { key: Key; label: string; type?: string; auto?: string; wide?: boolean }[] = [
  { key: "label", label: "Profile name", auto: "off" },
  { key: "firstName", label: "First name", auto: "given-name" },
  { key: "lastName", label: "Last name", auto: "family-name" },
  { key: "email", label: "Email", type: "email", auto: "email" },
  { key: "phone", label: "Phone", type: "tel", auto: "tel" },
  { key: "username", label: "Username", auto: "username" },
  { key: "birthDate", label: "Date of birth", type: "date", auto: "bday" },
  { key: "gender", label: "Gender", auto: "sex" },
  { key: "company", label: "Company", auto: "organization" },
  { key: "jobTitle", label: "Job title", auto: "organization-title" },
  { key: "website", label: "Website", type: "url", auto: "url", wide: true },
  { key: "street", label: "Street address", auto: "address-line1", wide: true },
  { key: "address2", label: "Apartment, suite", auto: "address-line2" },
  { key: "city", label: "City", auto: "address-level2" },
  { key: "zip", label: "Postal code", auto: "postal-code" },
  { key: "state", label: "State / region", auto: "address-level1" },
  { key: "country", label: "Country", auto: "country" },
];

export const REQUIRED: Key[] = ["firstName", "lastName", "email"];

export function missingRequired(p: Profile): Key[] {
  return REQUIRED.filter((k) => !p[k].trim());
}

/** Profile editor. Calls onChange with the full updated profile on every edit. */
export function profileForm(
  profile: Profile,
  onChange: (p: Profile) => void,
  opts: { hide?: Key[] } = {},
): HTMLElement {
  const current: Profile = { ...profile };
  const grid = h("div", { class: "profile-grid" });
  for (const f of FIELDS) {
    if (opts.hide?.includes(f.key)) continue;
    const required = REQUIRED.includes(f.key);
    const id = `pf-${f.key}-${profile.id.slice(0, 6)}`;
    const update = (e: Event) => {
      (current as unknown as Record<string, string>)[f.key] = (e.target as HTMLInputElement | HTMLSelectElement).value;
      onChange({ ...current });
    };
    const control =
      f.key === "gender"
        ? h(
            "select",
            { class: "input", id, autocomplete: "off", "data-key": f.key, onchange: update },
            [["", "Not set"], ["female", "Female"], ["male", "Male"], ["other", "Other"]].map(([v, t]) =>
              h("option", { value: v, selected: current.gender === v }, t),
            ),
          )
        : f.key === "country"
        ? h(
            "select",
            { class: "input", id, autocomplete: "off", onchange: update },
            h("option", { value: "" }, "Not set"),
            COUNTRIES.map((c) => h("option", { value: c.code, selected: c.code === current.country }, c.name)),
          )
        : h("input", {
            class: "input",
            id,
            type: f.type ?? "text",
            value: current[f.key],
            // Prevent the browser's own autofill from fighting the editor.
            autocomplete: "off",
            "data-kind": f.auto ?? "",
            "data-key": f.key,
            required,
            oninput: update,
          });
    grid.append(
      h(
        "label",
        { class: `pf ${f.wide ? "wide" : ""}`, for: id },
        h("span", { class: "label" }, f.label, required ? h("span", { class: "req", "aria-hidden": "true" }, " *") : null),
        control,
      ),
    );
  }
  return grid;
}
