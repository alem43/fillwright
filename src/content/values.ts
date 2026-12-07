import type { EdgeSetId, FieldKind, Identity, Preset, Profile } from "../shared/types";
import { COUNTRIES, getCountry, type Country } from "../shared/countries";
import { isCombobox, type Field } from "./detect";
import { norm, pad, pick, randInt, sentences, words } from "./text";

/** What to do with one field. */
export type Plan =
  | { type: "value"; value: string }
  | { type: "option"; option: HTMLOptionElement }
  | { type: "check"; checked: boolean }
  | { type: "radio"; radio: HTMLInputElement | null }
  | { type: "skip"; reason: string };

const skip = (reason: string): Plan => ({ type: "skip", reason });
const val = (value: string): Plan => ({ type: "value", value });

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

const lang = () => (document.documentElement.lang || navigator.language || "en").split("-")[0];

function attrNum(el: Element, name: string): number | null {
  const raw = el.getAttribute(name);
  if (raw === null || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function maxLen(el: Element): number | null {
  const n = attrNum(el, "maxlength");
  return n !== null && n > 0 ? n : null;
}

function fit(el: Element, value: string): string {
  const m = maxLen(el);
  return m !== null && value.length > m ? value.slice(0, m) : value;
}

function patternOk(el: Element, value: string): boolean {
  const p = el.getAttribute("pattern");
  if (!p) return true;
  try {
    return new RegExp(`^(?:${p})$`, "v").test(value);
  } catch {
    try {
      return new RegExp(`^(?:${p})$`, "u").test(value);
    } catch {
      return true;
    }
  }
}

/** Generate a string for simple digit-only patterns like \d{5} or [0-9]{3,4}. */
function fromDigitPattern(el: Element): string | null {
  const p = el.getAttribute("pattern") ?? "";
  const m = p.match(/^\^?(?:\\d|\[0-9\])\{(\d+)(?:,(\d+))?\}\$?$/);
  if (!m) return null;
  const len = Number(m[1]);
  let s = String(randInt(1, 9));
  while (s.length < len) s += String(randInt(0, 9));
  return s;
}

function digitsOnly(s: string): string {
  return s.replace(/\D+/g, "");
}

type DateParts = { y: number; m: number; d: number };

function parseIso(iso: string): DateParts | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
}

const iso = (p: DateParts) => `${p.y}-${pad(p.m)}-${pad(p.d)}`;

const MONTHS_EN = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function monthName(m: number, style: "short" | "long", sampleLang: string): string {
  try {
    return new Intl.DateTimeFormat(sampleLang, { month: style }).format(new Date(2000, m - 1, 15)).replace(/\.$/, "");
  } catch {
    return MONTHS_EN[m - 1];
  }
}

/** Page language decides ambiguous numeric dates: English (US or unspecified) → MDY, others → DMY. */
function pageOrder(): "MDY" | "DMY" | null {
  const l = (document.documentElement.lang || "").toLowerCase();
  if (!l) return null;
  if (l === "en" || l === "en-us") return "MDY";
  return "DMY";
}

/**
 * Format a date the way the field wants it, in this order of evidence:
 * 1. format tokens in the placeholder/label (dd.mm.yyyy, MM/DD/YYYY…)
 * 2. the field's current value or placeholder as an example ("07 Dec 2026", "12/31/2024")
 * 3. the page language, then the person's country.
 */
function formatDate(field: Field, p: DateParts, country: Country): string {
  const el = field.el;
  if (el instanceof HTMLInputElement && el.type === "date") return iso(p);
  const placeholder = el.getAttribute("placeholder") ?? "";
  const hint = `${placeholder} ${field.label}`.toLowerCase();
  const m = hint.match(/(dd|mm|yyyy|yy|gggg|jjjj|aaaa|tt)([./\- ]+)(dd|mm|yyyy|yy|gggg|jjjj|aaaa|tt)\2(dd|mm|yyyy|yy|gggg|jjjj|aaaa|tt)/);
  const tok = (t: string) =>
    t === "dd" || t === "tt" ? pad(p.d) : t === "mm" ? pad(p.m) : t === "yy" ? String(p.y).slice(2) : String(p.y);
  if (m) return [tok(m[1]), tok(m[3]), tok(m[4])].join(m[2]);

  const lang = (document.documentElement.lang || "en").split("-")[0];
  for (const sample of [el.value, placeholder].map((x) => x.trim()).filter(Boolean)) {
    // "07 Dec 2026", "7. Dezember 2026", "07-Dec-2026"
    let x = sample.match(/^(\d{1,2})(\.?[ \-/]+)(\p{L}{3,})(\.?,?[ \-/]+)(\d{4})$/u);
    if (x) {
      const style = x[3].length > 4 ? "long" : "short";
      const day = x[1].length === 2 ? pad(p.d) : String(p.d);
      let name = monthName(p.m, style, lang);
      if (x[3][0] === x[3][0].toUpperCase()) name = name.charAt(0).toUpperCase() + name.slice(1);
      return `${day}${x[2]}${name}${x[4]}${p.y}`;
    }
    // "Dec 07, 2026", "December 7 2026"
    x = sample.match(/^(\p{L}{3,})([ \-/]+)(\d{1,2})(,?[ \-/]+)(\d{4})$/u);
    if (x) {
      const style = x[1].length > 4 ? "long" : "short";
      let name = monthName(p.m, style, lang);
      if (x[1][0] === x[1][0].toUpperCase()) name = name.charAt(0).toUpperCase() + name.slice(1);
      const day = x[3].length === 2 ? pad(p.d) : String(p.d);
      return `${name}${x[2]}${day}${x[4]}${p.y}`;
    }
    // numeric example: decide the order from the numbers themselves
    x = sample.match(/^(\d{1,4})([./\- ]+)(\d{1,2})\2(\d{1,4})\.?$/);
    if (x) {
      const [a, b] = [Number(x[1]), Number(x[3])];
      const sep = x[2];
      if (x[1].length === 4) return [String(p.y), pad(p.m), pad(p.d)].join(sep);
      const order = a > 12 ? "DMY" : b > 12 ? "MDY" : pageOrder() ?? (country.dateOrder === "MDY" ? "MDY" : "DMY");
      const year = x[4].length === 2 ? String(p.y).slice(2) : String(p.y);
      return order === "MDY" ? [pad(p.m), pad(p.d), year].join(sep) : [pad(p.d), pad(p.m), year].join(sep);
    }
  }

  const order = pageOrder();
  if (order === "MDY") return [pad(p.m), pad(p.d), String(p.y)].join("/");
  const parts =
    country.dateOrder === "MDY"
      ? [pad(p.m), pad(p.d), String(p.y)]
      : country.dateOrder === "YMD"
        ? [String(p.y), pad(p.m), pad(p.d)]
        : [pad(p.d), pad(p.m), String(p.y)];
  return parts.join(country.dateSep);
}

const DIALS = [...new Set(COUNTRIES.map((c) => c.dial.replace("+", "")))].sort((a, b) => b.length - a.length);

/** Split "+387 60 321 4567" / "0038760…" / "38760…" into country code + subscriber digits. */
function splitIntl(compact: string, homeDial: string): { dial: string; rest: string } | null {
  let digits: string | null = null;
  if (compact.startsWith("+")) digits = compact.slice(1);
  else if (compact.startsWith("00")) digits = compact.slice(2);
  else if (/^\d+$/.test(compact) && compact.startsWith(homeDial) && compact.length >= homeDial.length + 8) digits = compact;
  if (!digits || !/^\d+$/.test(digits)) return null;
  const dial = DIALS.find((d) => digits!.startsWith(d) && digits!.length - d.length >= 6);
  return dial ? { dial, rest: digits.slice(dial.length) } : null;
}

/**
 * A phone number in the first shape the field accepts: as typed, compact, national (with or without
 * the leading 0), international. "+387 60 321 4567" in a 10-digit field becomes "0603214567".
 * If no shape meets every rule (e.g. a 9-digit number in a 10-digit-only field), the closest one that
 * still fits maxlength and pattern is used, so the number is never silently dropped.
 */
function phoneFor(el: Element, phone: string, country: Country): string | null {
  const typed = phone.trim();
  if (!typed) return null;
  const compact = typed.replace(/[\s().\-/]/g, "");
  const homeDial = country.dial.replace("+", "");
  const intl = splitIntl(compact, homeDial);
  const nationals: string[] = [];
  if (intl) {
    const rest = intl.rest.replace(/^0+/, "");
    nationals.push(`0${rest}`, rest);
  } else {
    const d = digitsOnly(compact);
    nationals.push(d, d.replace(/^0+/, ""));
  }
  const international = intl ? `+${intl.dial}${intl.rest.replace(/^0+/, "")}` : nationals[0].startsWith("0") ? `+${homeDial}${nationals[0].slice(1)}` : "";
  const isNumber = el instanceof HTMLInputElement && el.type === "number";
  const wantsIntl = (el.getAttribute("placeholder") ?? "").trim().startsWith("+");
  const order = isNumber
    ? [...nationals, digitsOnly(international)]
    : wantsIntl
      ? [typed, international, compact, ...nationals]
      : [typed, compact, ...nationals, international, digitsOnly(international)];
  const candidates = [...new Set(order.filter(Boolean))];
  const ml = maxLen(el);
  const minl = attrNum(el, "minlength");
  const fits = (v: string, strict: boolean) =>
    (ml === null || v.length <= ml) && (!strict || minl === null || v.length >= minl) && patternOk(el, v);
  return candidates.find((v) => fits(v, true)) ?? candidates.find((v) => fits(v, false)) ?? null;
}

function ageFrom(p: DateParts): number {
  const now = new Date();
  let age = now.getFullYear() - p.y;
  if (now.getMonth() + 1 < p.m || (now.getMonth() + 1 === p.m && now.getDate() < p.d)) age--;
  return age;
}

/* ------------------------------------------------------------------ */
/* Select & radio matching                                              */
/* ------------------------------------------------------------------ */

const PLACEHOLDER_OPT = / (select|choose|please|pick|odaberi\w*|izaberi\w*|bitte|wahlen|choisir|seleccion\w*|scegli|kies) |^ *$|^ -+ *$/;

export function realOptions(sel: HTMLSelectElement): HTMLOptionElement[] {
  return Array.from(sel.options).filter((o, i) => {
    if (o.disabled || o.hidden) return false;
    const text = norm(o.text);
    if (o.value === "" && (i === 0 || PLACEHOLDER_OPT.test(text) || text === "")) return false;
    if (i === 0 && PLACEHOLDER_OPT.test(text)) return false;
    return true;
  });
}

export function placeholderOption(sel: HTMLSelectElement): HTMLOptionElement | null {
  const real = new Set(realOptions(sel));
  return Array.from(sel.options).find((o) => !real.has(o)) ?? null;
}

/** Normalize option text: "Bosnia & Herzegovina" and "Bosnia and Herzegovina" compare equal. */
function optNorm(s: string): string {
  return norm(s.replace(/&/g, " and ")).replace(/ (and|the|of|und|et|y) /g, " ").replace(/ +/g, " ").trim();
}

function matchOption(options: HTMLOptionElement[], candidates: string[]): HTMLOptionElement | null {
  const cands = [...new Set(candidates.map(optNorm).filter(Boolean))];
  if (cands.length === 0) return null;
  const n = options.map((o) => ({ o, v: optNorm(o.value), t: optNorm(o.text) }));
  for (const c of cands) {
    const hit = n.find((x) => x.v === c || x.t === c);
    if (hit) return hit.o;
  }
  for (const c of cands) {
    if (c.length < 3) continue;
    const hit = n.find((x) => x.t.startsWith(c) || x.v.startsWith(c));
    if (hit) return hit.o;
  }
  return null;
}

function matchRadio(group: HTMLInputElement[], candidates: string[], labelOf: (r: HTMLInputElement) => string) {
  const cands = candidates.map(optNorm).filter(Boolean);
  for (const c of cands) {
    const hit = group.find((r) => optNorm(r.value) === c || optNorm(labelOf(r)) === c);
    if (hit) return hit;
  }
  return null;
}

const COUNTRY_ALIASES: Record<string, string[]> = {
  US: ["USA", "United States of America", "America", "U.S."],
  GB: ["UK", "Great Britain", "England", "U.K."],
  BA: ["Bosnia and Herzegovina", "Bosna i Hercegovina", "BiH", "Bosnia & Herzegovina", "Bosnia-Herzegovina", "BIH"],
  HR: ["Hrvatska", "HRV"],
  RS: ["Srbija", "SRB"],
  DE: ["Deutschland", "DEU"],
  NL: ["Holland", "The Netherlands"],
  TR: ["Turkey", "Turkiye"],
};

function countryCandidates(code: string): string[] {
  const out = [code];
  for (const l of ["en", lang()]) {
    try {
      const name = new Intl.DisplayNames([l], { type: "region" }).of(code);
      if (name) out.push(name);
    } catch {
      /* unsupported locale */
    }
  }
  return [...out, ...(COUNTRY_ALIASES[code] ?? [])];
}

function monthCandidates(m: number): string[] {
  const out = [String(m), pad(m)];
  for (const l of ["en", lang()]) {
    for (const style of ["long", "short"] as const) {
      try {
        out.push(new Intl.DateTimeFormat(l, { month: style }).format(new Date(2000, m - 1, 15)));
      } catch {
        /* ignore */
      }
    }
  }
  return out;
}

const GENDER: Record<"male" | "female", string[]> = {
  male: ["male", "m", "man", "mr", "musko", "muski", "mann", "maennlich", "mannlich", "homme", "hombre", "masculino", "uomo", "maschio"],
  female: ["female", "f", "w", "woman", "ms", "mrs", "zensko", "zenski", "frau", "weiblich", "femme", "mujer", "femenino", "donna", "femmina"],
};

const GENDER_OTHER = ["other", "diverse", "divers", "non binary", "nonbinary", "x", "drugo", "ostalo", "autre", "otro", "altro", "anders"];

const HONORIFIC: Record<"male" | "female", string[]> = {
  male: ["mr", "mr.", "herr", "monsieur", "m.", "sr", "g."],
  female: ["ms", "ms.", "mrs", "frau", "madame", "mme", "sra", "gdja", "gđa"],
};

function selectPlan(field: Field, candidates: string[] | null): Plan {
  const sel = field.el as HTMLSelectElement;
  const options = realOptions(sel);
  if (options.length === 0) return skip("no options");
  if (candidates) {
    const hit = matchOption(options, candidates);
    if (hit) return { type: "option", option: hit };
  }
  return { type: "option", option: pick(options) };
}

/* ------------------------------------------------------------------ */
/* QA: valid realistic data                                             */
/* ------------------------------------------------------------------ */

export interface QaContext {
  identity: Identity;
  country: Country;
  labelOf: (r: HTMLInputElement) => string;
}

const CARD = { number: "4242 4242 4242 4242", cvc: "123", month: 12 };

function numberInRange(el: Element, fallbackMin: number, fallbackMax: number): string {
  const min = attrNum(el, "min") ?? fallbackMin;
  const max = attrNum(el, "max") ?? Math.max(min, fallbackMax);
  const stepRaw = el.getAttribute("step");
  const step = stepRaw && stepRaw !== "any" ? Number(stepRaw) || 1 : 1;
  const lo = Math.ceil(min / step);
  const hi = Math.floor(max / step);
  if (hi < lo) return String(min);
  const n = randInt(lo, hi) * step;
  const decimals = (String(step).split(".")[1] ?? "").length;
  return n.toFixed(decimals);
}

function dateInRange(el: Element, kind: FieldKind): string {
  const today = new Date();
  const min = parseIso(el.getAttribute("min") ?? "");
  const max = parseIso(el.getAttribute("max") ?? "");
  const lo = min ? new Date(min.y, min.m - 1, min.d) : new Date(today.getFullYear() - (kind === "date" ? 0 : 1), today.getMonth(), today.getDate());
  const hi = max ? new Date(max.y, max.m - 1, max.d) : new Date(today.getFullYear() + 1, today.getMonth(), today.getDate());
  const t = lo.getTime() + Math.random() * Math.max(0, hi.getTime() - lo.getTime());
  const d = new Date(t);
  return iso({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() });
}

export function qaPlan(field: Field, ctx: QaContext): Plan {
  const { identity: id } = ctx;
  const el = field.el;
  const bd = parseIso(id.birthDate)!;
  const expYear = new Date().getFullYear() + 3;

  if (field.control === "checkbox") {
    if (field.kind === "consent" || field.required) return { type: "check", checked: true };
    return skip("optional checkbox");
  }

  if (field.control === "radio") {
    if (field.kind === "gender") {
      return { type: "radio", radio: matchRadio(field.group, GENDER[id.gender], ctx.labelOf) ?? pick(field.group) };
    }
    if (field.kind === "honorific") {
      return { type: "radio", radio: matchRadio(field.group, HONORIFIC[id.gender], ctx.labelOf) ?? pick(field.group) };
    }
    return { type: "radio", radio: pick(field.group) };
  }

  if (field.control === "select") {
    switch (field.kind) {
      case "country":
        return selectPlan(field, countryCandidates(id.country));
      case "state":
        return selectPlan(field, id.state ? [id.state] : null);
      case "month":
        return selectPlan(field, monthCandidates(bd.m));
      case "day":
        return selectPlan(field, [String(bd.d), pad(bd.d)]);
      case "year":
        return selectPlan(field, [String(bd.y), String(bd.y).slice(2)]);
      case "cardExpMonth":
        return selectPlan(field, monthCandidates(CARD.month));
      case "cardExpYear":
        return selectPlan(field, [String(expYear), String(expYear).slice(2)]);
      case "gender":
        return selectPlan(field, GENDER[id.gender]);
      case "honorific":
        return selectPlan(field, HONORIFIC[id.gender]);
      default:
        return selectPlan(field, null);
    }
  }

  const v = qaText(field, ctx, bd, expYear);
  if (v === null) return skip("no value");
  let value = fit(el, v);
  if (!patternOk(el, value)) {
    const alt = fromDigitPattern(el) ?? (patternOk(el, digitsOnly(value)) ? digitsOnly(value) : null);
    if (alt === null) return skip("pattern");
    value = alt;
  }
  return val(value);

  function qaText(f: Field, c: QaContext, b: DateParts, ey: number): string | null {
    const minLen = attrNum(f.el, "minlength");
    switch (f.kind) {
      case "firstName": return id.firstName;
      case "lastName": return id.lastName;
      case "middleName": return "J.";
      case "fullName": return `${id.firstName} ${id.lastName}`;
      case "username": return id.username;
      case "email":
      case "emailConfirm": return id.email;
      case "password":
      case "passwordConfirm": return id.password;
      case "phone":
        return phoneFor(f.el, id.phone, c.country) ?? digitsOnly(id.phone);
      case "company": return id.company;
      case "jobTitle": return id.jobTitle;
      case "website":
      case "url": return id.website;
      case "street": return id.street;
      case "address2": return id.address2 || "Apt 4";
      case "city": return id.city;
      case "state": return id.state || id.city;
      case "zip": return id.zip;
      case "country": return countryCandidates(id.country)[1] ?? id.country;
      case "birthDate": return formatDate(f, b, c.country);
      case "day": return pad(b.d);
      case "month": return pad(b.m);
      case "year": return String(b.y);
      case "age": return String(ageFrom(b));
      case "gender": return id.gender === "male" ? "Male" : "Female";
      case "honorific": return id.gender === "male" ? "Mr" : "Ms";
      case "subject": return `Test: ${words(3)}`;
      case "message": {
        let s = sentences(2);
        while (minLen !== null && s.length < minLen) s += ` ${sentences(1)}`;
        return s;
      }
      case "cardName": return `${id.firstName} ${id.lastName}`.toUpperCase();
      case "cardNumber": return maxLen(f.el) !== null && maxLen(f.el)! < 19 ? digitsOnly(CARD.number) : CARD.number;
      case "cardExpiry": {
        const p = (f.el.getAttribute("placeholder") ?? "").toLowerCase();
        return p.includes("yyyy") ? `${pad(CARD.month)}/${ey}` : `${pad(CARD.month)}/${String(ey).slice(2)}`;
      }
      case "cardExpMonth": return pad(CARD.month);
      case "cardExpYear": {
        const ml = maxLen(f.el);
        return ml === 2 ? String(ey).slice(2) : String(ey);
      }
      case "cardCvc": return CARD.cvc;
      case "number": return numberInRange(f.el, 1, 100);
      case "date": return dateInRange(f.el, "date");
      case "time": return `${pad(randInt(8, 17))}:${pick(["00", "15", "30", "45"])}`;
      case "datetime": return `${dateInRange(f.el, "date")}T${pad(randInt(8, 17))}:00`;
      case "monthInput": return dateInRange(f.el, "date").slice(0, 7);
      case "week": {
        const now = new Date();
        return `${now.getFullYear()}-W${pad(randInt(1, 52))}`;
      }
      case "color": return `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0")}`;
      case "range": return numberInRange(f.el, 0, 100);
      case "text": {
        let s = words(2);
        while (minLen !== null && s.length < minLen) s += ` ${words(1)}`;
        return s;
      }
      default: return null;
    }
  }
}

/* ------------------------------------------------------------------ */
/* QA: edge cases                                                       */
/* ------------------------------------------------------------------ */

const NUMERIC_TYPES = new Set(["number", "range", "date", "time", "datetime-local", "month", "week", "color"]);

const INJECTION = [
  `<script>alert("fw")</script>`,
  `"><img src=x onerror=alert("fw")>`,
  `' OR '1'='1`,
  `'; DROP TABLE users;--`,
  "{{7*7}}",
  "${7*7}",
  "<%= 7*7 %>",
  "../../../../etc/passwd",
  "test\r\nX-Injected: fillwright",
  "javascript:alert(1)",
];

const UNICODE_TEXT = [
  "Zoë Ångström-Đorđević",
  "Ünïcödé ✓ Čćžšđ · 漢字 · العربية · 👩🏽‍💻 🇧🇦",
  "‮txet desrever‬",
  "Z̴̛͔a̷l̸g̶o̵ t̶e̴x̷t",
  "𝕱𝖗𝖆𝖐𝖙𝖚𝖗 𝓈𝒸𝓇𝒾𝓅𝓉",
];

const WHITESPACE = ["   ", "  leading", "trailing  ", "​", "\t", "   "];

const INVALID: Partial<Record<FieldKind, string[]>> = {
  email: ["plainaddress", "@example.com", "user@", "user@@example.com", "user@example", "user name@example.com"],
  emailConfirm: ["mismatch@example.com"],
  phone: ["call me maybe", "+++", "12"],
  zip: ["ABC!@#", "0"],
  website: ["htp:/not a url", "example", "://missing.scheme"],
  url: ["htp:/not a url", "example", "://missing.scheme"],
  birthDate: ["31/02/2024", "2024-13-45", "yesterday"],
  cardNumber: ["4242 4242 4242 4241", "1234"],
  cardCvc: ["ab", "12345"],
  cardExpiry: ["13/99", "00/00"],
  age: ["-5", "abc"],
  firstName: ["12345", "!!!"],
  lastName: ["12345", "!!!"],
  fullName: ["12345", "!!!"],
  username: ["a", "user name with spaces", "@@@"],
  passwordConfirm: ["DoesNotMatch!1"],
};

function longString(n: number): string {
  const base = "Lorem ipsum dolor sit amet, consectetur adipiscing elit. ";
  return base.repeat(Math.ceil(n / base.length)).slice(0, n);
}

function shiftIsoDate(iso8601: string, days: number): string {
  const p = parseIso(iso8601);
  if (!p) return iso8601;
  const d = new Date(p.y, p.m - 1, p.d + days);
  return iso({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() });
}

export function edgePlan(field: Field, set: EdgeSetId, index: number): Plan {
  const el = field.el;
  const type = el instanceof HTMLInputElement ? el.type : "";

  if (field.control === "checkbox") {
    return set === "empty" ? { type: "check", checked: false } : skip("checkbox");
  }
  if (field.control === "radio") {
    return set === "empty" ? { type: "radio", radio: null } : skip("radio");
  }
  if (field.control === "select") {
    if (set === "empty") {
      const ph = placeholderOption(el as HTMLSelectElement);
      return ph ? { type: "option", option: ph } : skip("no empty option");
    }
    return skip("select");
  }

  const ml = maxLen(el);
  const minl = attrNum(el, "minlength");

  if (NUMERIC_TYPES.has(type)) {
    switch (set) {
      case "empty":
        return type === "color" || type === "range" ? skip(`type=${type}`) : val("");
      case "long":
        return type === "number" ? val("9".repeat(400)) : skip(`type=${type}`);
      case "boundary": {
        if (type === "number" || type === "range") {
          const min = attrNum(el, "min");
          const max = attrNum(el, "max");
          const opts = [
            min !== null ? String(min - 1) : "-1",
            max !== null ? String(max + 1) : "2147483648",
            "0",
          ];
          return val(opts[index % opts.length]);
        }
        if (type === "date") {
          const min = el.getAttribute("min");
          const max = el.getAttribute("max");
          const opts = [
            min ? shiftIsoDate(min, -1) : "1900-01-01",
            max ? shiftIsoDate(max, 1) : "9999-12-31",
          ];
          return val(opts[index % opts.length]);
        }
        return skip(`type=${type}`);
      }
      default:
        return skip(`type=${type} can't hold text`);
    }
  }

  const k = field.kind;
  switch (set) {
    case "empty":
      return val("");
    case "long": {
      const n = ml !== null ? ml + 1 : 5000;
      if (k === "email" || k === "emailConfirm") return val(`${"a".repeat(Math.max(65, n - 12))}@example.com`);
      if (k === "phone" || k === "zip" || k === "cardNumber" || k === "cardCvc") return val("1".repeat(n));
      if (k === "website" || k === "url") return val(`https://example.com/${"a".repeat(n)}`);
      return val(longString(n));
    }
    case "unicode": {
      if (k === "email" || k === "emailConfirm") return val("zoë.đorđević@exämple.com");
      if (k === "phone") return val("٠٦١ ٢٣٤ ٥٦٧");
      if (k === "website" || k === "url") return val("https://exämple.com/ünïcödé/😀");
      if (k === "message" || field.control === "textarea") return val(UNICODE_TEXT.join("\n"));
      return val(UNICODE_TEXT[index % UNICODE_TEXT.length]);
    }
    case "invalid": {
      const list = INVALID[k];
      return list ? val(list[index % list.length]) : val("#$%^&*()");
    }
    case "injection": {
      const payload = INJECTION[index % INJECTION.length];
      if (k === "email" || k === "emailConfirm") return val(`"${payload}"@example.com`);
      return val(payload);
    }
    case "whitespace": {
      if (k === "email" || k === "emailConfirm") return val(" user@example.com ");
      if (k === "phone") return val(" 061 234 567 ");
      return val(WHITESPACE[index % WHITESPACE.length]);
    }
    case "boundary": {
      if (ml !== null && index % 2 === 0) return val(longString(ml));
      if (minl !== null && minl > 0) return val("a".repeat(minl - 1));
      if (ml !== null) return val(longString(ml));
      if (k === "email" || k === "emailConfirm") return val("a@b.co");
      return val("a");
    }
  }
}

/* ------------------------------------------------------------------ */
/* Personal profile                                                     */
/* ------------------------------------------------------------------ */

const NEVER_PERSONAL = new Set<FieldKind>([
  "password", "passwordConfirm", "cardName", "cardNumber", "cardExpiry", "cardExpMonth", "cardExpYear", "cardCvc",
]);

function genderCandidates(g: Profile["gender"]): string[] {
  return g === "male" || g === "female" ? GENDER[g] : g === "other" ? GENDER_OTHER : [];
}

const COMBO_OK = new Set<FieldKind>(["country", "state", "city"]);

export function personalPlan(field: Field, p: Profile, labelOf: (r: HTMLInputElement) => string = () => ""): Plan {
  if (NEVER_PERSONAL.has(field.kind)) return skip("passwords and cards are left to you");
  if (isCombobox(field.el) && !COMBO_OK.has(field.kind)) return skip("pickers are left to you");
  if (field.control === "checkbox") return skip("checkboxes are left to you");
  if (field.control === "radio") {
    if (field.kind === "gender" && p.gender) {
      const r = matchRadio(field.group, genderCandidates(p.gender), labelOf);
      return r ? { type: "radio", radio: r } : skip("no matching gender option");
    }
    if (field.kind === "honorific" && (p.gender === "male" || p.gender === "female")) {
      const r = matchRadio(field.group, HONORIFIC[p.gender], labelOf);
      return r ? { type: "radio", radio: r } : skip("no matching title option");
    }
    return skip("choices are left to you");
  }
  const bd = parseIso(p.birthDate);
  const country = getCountry(p.country || "US");

  if (field.control === "select") {
    const options = realOptions(field.el as HTMLSelectElement);
    const cands: Partial<Record<FieldKind, string[]>> = {
      country: p.country ? countryCandidates(p.country) : [],
      state: p.state ? [p.state] : [],
      day: bd ? [String(bd.d), pad(bd.d)] : [],
      month: bd ? monthCandidates(bd.m) : [],
      year: bd ? [String(bd.y), String(bd.y).slice(2)] : [],
      gender: genderCandidates(p.gender),
      honorific: p.gender === "male" || p.gender === "female" ? HONORIFIC[p.gender] : [],
    };
    const c = cands[field.kind];
    if (!c || c.length === 0) return skip("not in your details");
    const hit = matchOption(options, c);
    return hit ? { type: "option", option: hit } : skip("no matching option");
  }

  const full = `${p.firstName} ${p.lastName}`.trim();
  const map: Partial<Record<FieldKind, string>> = {
    firstName: p.firstName,
    lastName: p.lastName,
    fullName: full,
    username: p.username,
    email: p.email,
    emailConfirm: p.email,
    phone: phoneFor(field.el, p.phone, country) ?? "",
    company: p.company,
    jobTitle: p.jobTitle,
    website: p.website,
    url: p.website,
    street: p.street,
    address2: p.address2,
    city: p.city,
    state: p.state,
    zip: p.zip,
    country: p.country ? countryCandidates(p.country)[1] ?? p.country : "",
    birthDate: bd ? formatDate(field, bd, country) : "",
    day: bd ? pad(bd.d) : "",
    month: bd ? pad(bd.m) : "",
    year: bd ? String(bd.y) : "",
    age: bd ? String(ageFrom(bd)) : "",
    gender: p.gender === "male" ? "Male" : p.gender === "female" ? "Female" : p.gender === "other" ? "Other" : "",
  };
  if (field.kind === "phone" && p.phone && !map.phone) return skip("your phone number doesn’t fit this field");
  const v = map[field.kind];
  return v ? val(fit(field.el, v)) : skip("not in your details");
}

/* ------------------------------------------------------------------ */
/* Presets                                                              */
/* ------------------------------------------------------------------ */

export function presetPlan(field: Field, preset: Preset): Plan {
  const saved = preset.values.find((v) => v.key === field.key);
  if (!saved) return skip("not in preset");
  if (field.control === "checkbox") return { type: "check", checked: !!saved.checked };
  if (field.control === "radio") {
    const r = field.group.find((x) => x.value === saved.value) ?? null;
    return r ? { type: "radio", radio: r } : skip("option gone");
  }
  if (field.control === "select") {
    const sel = field.el as HTMLSelectElement;
    const opt = Array.from(sel.options).find((o) => o.value === saved.value);
    return opt ? { type: "option", option: opt } : skip("option gone");
  }
  return val(saved.value ?? "");
}
