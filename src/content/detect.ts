import type { Control, FieldKind } from "../shared/types";
import { clean, norm } from "./text";

export type FillableEl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

export interface Field {
  el: FillableEl;
  control: Control;
  kind: FieldKind;
  /** Radios of the same group (control === "radio"). */
  group: HTMLInputElement[];
  label: string;
  key: string;
  required: boolean;
  confidence: "high" | "medium" | "low";
}

export interface Skipped {
  el: FillableEl;
  reason: string;
}

export const UI_HOST_ATTR = "data-fillwright-ui";

const SKIP_TYPES = new Set(["hidden", "submit", "button", "reset", "image", "file"]);

/* ------------------------------------------------------------------ */
/* Collection                                                           */
/* ------------------------------------------------------------------ */

function deepQueryAll(root: ParentNode, out: FillableEl[] = []): FillableEl[] {
  root.querySelectorAll<FillableEl>("input, textarea, select").forEach((el) => out.push(el));
  root.querySelectorAll("*").forEach((node) => {
    const sr = (node as Element).shadowRoot;
    if (sr && !(node as Element).hasAttribute(UI_HOST_ATTR)) deepQueryAll(sr, out);
  });
  return out;
}

export function deepActiveElement(): Element | null {
  let a: Element | null = document.activeElement;
  while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
  return a;
}

/** The form the user is working in, if any. */
export function focusedForm(): HTMLFormElement | null {
  const a = deepActiveElement();
  if (!a || a === document.body) return null;
  if ("form" in a && (a as HTMLInputElement).form) return (a as HTMLInputElement).form;
  let node: Node | null = a;
  while (node) {
    if (node instanceof HTMLFormElement) return node;
    node = node.parentNode ?? (node instanceof ShadowRoot ? node.host : null);
  }
  return null;
}

function collectElements(scopeForm: HTMLFormElement | null): FillableEl[] {
  if (!scopeForm) return dedupe(deepQueryAll(document));
  const own = Array.from(scopeForm.elements).filter(
    (e): e is FillableEl =>
      e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement,
  );
  return dedupe([...own, ...deepQueryAll(scopeForm)]);
}

function dedupe(list: FillableEl[]): FillableEl[] {
  const seen = new Set<FillableEl>();
  return list.filter((e) => (seen.has(e) ? false : (seen.add(e), true)));
}

/* ------------------------------------------------------------------ */
/* Visibility                                                           */
/* ------------------------------------------------------------------ */

function isRendered(el: Element): boolean {
  const style = getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return false;
  // Horizontally outside the viewport (left:-9999px or left:9999px). Forms don't
  // scroll sideways; fields parked there exist only to collect autofilled data.
  // Below the fold is fine: users scroll down to long forms.
  if (rect.right <= 0 || rect.left >= window.innerWidth) return false;
  if (rect.bottom + window.scrollY < 0) return false;
  if (parseFloat(style.opacity) === 0) return false;
  if (style.clipPath !== "none" || (style.clip !== "auto" && style.clip !== "")) return false;
  if (el.closest("[aria-hidden='true'], [inert]")) return false;
  if (clippedByAncestor(el, rect)) return false;
  if (coveredByOtherElement(el, rect)) return false;
  return true;
}

/** Parent of `el`, crossing shadow roots. */
function parentAcrossShadow(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/**
 * True when an ancestor that clips its content (overflow other than visible, or a
 * clip-path / opacity 0) leaves less than 2px of the element showing. Catches
 * fields hidden in 1px boxes or scrolled out of an overflow:hidden container.
 */
function clippedByAncestor(el: Element, rect: DOMRect): boolean {
  let left = rect.left, top = rect.top, right = rect.right, bottom = rect.bottom;
  for (let p = parentAcrossShadow(el); p && p !== document.documentElement; p = parentAcrossShadow(p)) {
    const ps = getComputedStyle(p);
    if (parseFloat(ps.opacity) === 0 || ps.clipPath !== "none") return true;
    const clipsX = ps.overflowX !== "visible";
    const clipsY = ps.overflowY !== "visible";
    if (!clipsX && !clipsY) continue;
    // The page's own scroller clips nothing the user can't scroll to.
    if (p === document.body || p === document.scrollingElement) continue;
    const pr = p.getBoundingClientRect();
    if (clipsX) { left = Math.max(left, pr.left); right = Math.min(right, pr.right); }
    if (clipsY) { top = Math.max(top, pr.top); bottom = Math.min(bottom, pr.bottom); }
    if (right - left < 2 || bottom - top < 2) return true;
  }
  return false;
}

/**
 * True when another element is painted over the middle of the field, e.g. an
 * opaque box hiding an input. Only checked inside the viewport, where hit-testing
 * works. Labels of the field (floating labels) and its own children don't count.
 */
function coveredByOtherElement(el: Element, rect: DOMRect): boolean {
  const y = rect.top + rect.height / 2;
  if (y < 0 || y >= window.innerHeight) return false;
  const root = el.getRootNode() as Document | ShadowRoot;
  const labels = "labels" in el ? Array.from((el as HTMLInputElement).labels ?? []) : [];
  const wrapper = el.parentElement;
  const isCover = (x: number) => {
    if (x < 0 || x >= window.innerWidth) return false;
    const hit = root.elementFromPoint?.(x, y) ?? null;
    if (!hit || hit === el || el.contains(hit) || hit.contains(el)) return false;
    // Fillwright's own overlays (on-page button, toast, inspect) sit on top of fields.
    if (hit.closest("[id^='fillwright-']")) return false;
    if (labels.some((l) => l === hit || l.contains(hit))) return false;
    // Decorations inside the field's own wrapper (icons, placeholders) are part of
    // the control unless they paint an opaque box over it.
    if (wrapper && wrapper.contains(hit)) {
      const hs = getComputedStyle(hit);
      if (hs.backgroundColor === "rgba(0, 0, 0, 0)" || parseFloat(hs.opacity) < 0.1) return false;
    }
    return true;
  };
  // Covered only if the middle and both sides are hidden, so a field partly under
  // a sticky header or an icon still counts as visible.
  return [0.25, 0.5, 0.75].every((f) => isCover(rect.left + rect.width * f));
}

function isVisible(el: FillableEl): boolean {
  if (isRendered(el)) return true;
  // Custom-styled checkboxes/radios hide the native input behind a visible label.
  if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
    return Array.from(el.labels ?? []).some((l) => isRendered(l));
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Labels                                                               */
/* ------------------------------------------------------------------ */

function textWithoutControls(node: Element): string {
  const clone = node.cloneNode(true) as Element;
  clone.querySelectorAll("input, select, textarea, option, script, style").forEach((n) => n.remove());
  return clone.textContent ?? "";
}

function byIds(el: Element, ids: string): string {
  const root = el.getRootNode() as Document | ShadowRoot;
  return ids
    .split(/\s+/)
    .map((id) => (id ? root.getElementById?.(id)?.textContent ?? "" : ""))
    .join(" ");
}

function nearbyText(el: Element): string {
  let node: Element | null = el;
  for (let depth = 0; depth < 3 && node; depth++) {
    let sib = node.previousElementSibling;
    for (let hops = 0; sib && hops < 2; hops++, sib = sib.previousElementSibling) {
      if (sib.querySelector("input, select, textarea")) break;
      const t = clean(sib.textContent, 80);
      if (t.length > 0) return t;
    }
    node = node.parentElement;
  }
  return "";
}

/** Search-as-you-type pickers (ARIA comboboxes, datalists): typing into them doesn't pick a value. */
export function isCombobox(el: Element): boolean {
  return (
    el.getAttribute("role") === "combobox" ||
    /^(list|both)$/.test(el.getAttribute("aria-autocomplete") ?? "") ||
    /^(listbox|tree|grid|true)$/.test(el.getAttribute("aria-haspopup") ?? "") ||
    (el instanceof HTMLInputElement && el.hasAttribute("list"))
  );
}

export function labelOf(el: FillableEl): string {
  const parts: string[] = [];
  el.labels?.forEach((l) => parts.push(textWithoutControls(l)));
  const lb = el.getAttribute("aria-labelledby");
  if (lb) parts.push(byIds(el, lb));
  const aria = el.getAttribute("aria-label");
  if (aria) parts.push(aria);
  const text = clean(parts.join(" "));
  return text || clean(nearbyText(el), 80);
}

function groupLabel(el: HTMLInputElement): string {
  const group = el.closest("fieldset, [role='radiogroup'], [role='group']");
  if (group) {
    const legend = group.querySelector("legend");
    if (legend) return clean(legend.textContent);
    const aria = group.getAttribute("aria-label");
    if (aria) return clean(aria);
    const lb = group.getAttribute("aria-labelledby");
    if (lb) return clean(byIds(group, lb));
  }
  return clean(nearbyText(el.closest("label") ?? el), 80);
}

/* ------------------------------------------------------------------ */
/* Classification                                                       */
/* ------------------------------------------------------------------ */

const AUTOCOMPLETE: Record<string, FieldKind> = {
  "given-name": "firstName",
  "family-name": "lastName",
  "additional-name": "middleName",
  name: "fullName",
  nickname: "username",
  username: "username",
  email: "email",
  "new-password": "password",
  "current-password": "password",
  tel: "phone",
  "tel-national": "phone",
  "tel-local": "phone",
  mobile: "phone",
  organization: "company",
  "organization-title": "jobTitle",
  url: "website",
  "street-address": "street",
  "address-line1": "street",
  "address-line2": "address2",
  "address-line3": "address2",
  "address-level2": "city",
  "address-level1": "state",
  "postal-code": "zip",
  country: "country",
  "country-name": "country",
  bday: "birthDate",
  "bday-day": "day",
  "bday-month": "month",
  "bday-year": "year",
  sex: "gender",
  "honorific-prefix": "honorific",
  "cc-name": "cardName",
  "cc-number": "cardNumber",
  "cc-exp": "cardExpiry",
  "cc-exp-month": "cardExpMonth",
  "cc-exp-year": "cardExpYear",
  "cc-csc": "cardCvc",
  "one-time-code": "otp",
};

const TYPE_KIND: Record<string, FieldKind> = {
  email: "email",
  tel: "phone",
  url: "url",
  password: "password",
  date: "date",
  time: "time",
  "datetime-local": "datetime",
  month: "monthInput",
  week: "week",
  color: "color",
  range: "range",
  number: "number",
  search: "search",
};

type Rule = [FieldKind, RegExp];

// Order matters: specific before generic. Text is folded ASCII, lowercase, space-padded.
const RULES: Rule[] = [
  ["captcha", / (re|h)?captcha | turnstile | captcha/],
  ["otp", / otp | one time (code|password) | verification code | 2fa | totp | auth(entication)? code | sms code /],
  ["search", / search | pretraga | pretrazi | trazi | suche | recherche | buscar /],
  ["birthDate", / birth\w* | dob | bday | date of birth | datum rodjenja | rodjen\w* | geburt\w* | naissance | nacimiento | nascita | geboortedatum /],
  ["cardNumber", / (card|cc|credit card|debit card|kartic\w*) ?(number|num|no|nr|broj) | cardnumber | ccnum(ber)? | kreditkarte\w* | numero de (la )?tarjeta | broj kartice /],
  ["cardCvc", / (cvc|cvv|cvv2|csc|cid) | security code | card code | sigurnosni kod /],
  ["cardExpiry", /(?<!dd) mm ?(yy|yyyy) /],
  ["cardExpMonth", / (exp|expiry|expiration) ?(date )?(month|mm) | card month /],
  ["cardExpYear", / (exp|expiry|expiration) ?(date )?(year|yy|yyyy) | card year /],
  ["cardExpiry", / (exp|expiry|expiration|valid (thru|through|until)) (date )?| ablaufdatum | vazi do /],
  ["cardName", / (card|cc) ?(holder|owner)? ?name | name on (the )?card | cardholder /],
  ["passwordConfirm", / (confirm|repeat|retype|re enter|reenter|again|verify|verification|potvrd\w*|ponov\w*|wiederhol\w*|bestatig\w*|confirm\w*|repet\w*|conferm\w*) \w* ?(password|passwd|pwd|pass|lozink\w*|sifr\w*|passwort|kennwort|mot de passe|contrasena|senha)|(password|passwd|pwd|pass|lozink\w*|sifr\w*|passwort|kennwort) ?(confirm\w*|repeat|again|2|potvrd\w*|ponov\w*|wiederhol\w*) /],
  ["password", / (password|passwd|pwd|pass|lozink\w*|sifr\w*|passwort|kennwort|mot de passe|contrasena|senha|haslo|wachtwoord|parola) /],
  ["emailConfirm", / (confirm|repeat|retype|re enter|again|verify|potvrd\w*|ponov\w*|wiederhol\w*|bestatig\w*) \w* ?e ?mail|e ?mail ?(confirm\w*|repeat|again|2|potvrd\w*|ponov\w*) /],
  ["email", / e ?mail | courriel | correo | mejl | posta elettronica | eposta /],
  ["phone", / phone | mobile | cell | tel | telephone | telefon\w* | mobitel | mob | handy | portable | movil | cellulare | telefoon | celular | gsm /],
  ["username", / user ?(name|id)? | login | account name | korisnick\w* | benutzer\w* | identifiant | usuario | utente | nickname | nick | handle | gebruikersnaam /],
  ["text", / (project|app|application|repo|repository|file|folder|directory|team|workspace|site|domain|product|event|server|bucket|branch|key|database|db|variable|env|field|list|board|channel|group|store|shop|brand|campaign|template|space|deployment|cluster|instance|function|table|collection|tag|label|category|course|pet|device) ?(display )?name /],
  ["fullName", / full ?name | your name | first (and )?last name | name and surname | ime i prezime | vollstandiger name | nom complet | nombre completo | nome completo | imie i nazwisko | ad soyad /],
  ["middleName", / middle ?(name|initial) | mi /],
  ["firstName", / first ?name | given ?name | fname | forename | ime | vorname | prenom | nombre | nome | voornaam | imie /],
  ["lastName", / last ?name | family ?name | surname | lname | prezime | nachname | familienname | nom de famille | nom | apellidos? | cognome | achternaam | sobrenome | nazwisko | soyad /],
  ["website", / website | web ?site | homepage | home page | web stranic\w* | portfolio | linkedin | github | url /],
  ["address2", / address ?(line)? ?2 | addr ?2 | apt | apartment | suite | unit | building | floor | stan | adresszusatz | complement\w* /],
  ["street", / address | street | addr | adres\w* | ulic\w* | strasse | anschrift | direccion | calle | indirizzo | via | straat | endereco | rua | adress /],
  ["zip", / zip | postal | post ?code | plz | postleitzahl | postansk\w* | postni | code postal | codigo postal | cap | cep | kod pocztowy /],
  ["city", / city | town | locality | suburb | grad | mjesto | mesto | opcin\w* | stadt | ort | ville | ciudad | localidad | citta | comune | plaats | cidade | miasto /],
  ["state", / state | province | region | county | kanton | entitet | zupanij\w* | bundesland | provinz | departement | provincia | estado | wojewodztwo /],
  ["country", / country | nation(ality)? | drzav\w* | zemlj\w* | land | pays | pais | paese | kraj /],
  ["company", / company | organi[sz]ation | business( name)? | employer | firma | tvrtk\w* | preduzec\w* | poduzec\w* | kompanij\w* | unternehmen | entreprise | societe | empresa | azienda | bedrijf | organizacij\w* /],
  ["jobTitle", / job ?title | position | occupation | designation | zanimanj\w* | pozicij\w* | radno mjesto | beruf | poste | cargo | profession | functie /],
  ["age", / age | starost | alter | edad | eta | leeftijd /],
  ["gender", / gender | sex | spol | pol | geschlecht | genre | sexo | sesso | geslacht | plec /],
  ["honorific", / salutation | honorific | prefix | anrede | civilite | tratamiento | titula /],
  ["day", / day | dan | tag | jour | dia | giorno | dd /],
  ["month", / month | mjesec | mesec | monat | mois | mes | mese | mm /],
  ["year", / year | godin\w* | jahr | annee | ano | anno | yyyy | yy /],
  ["subject", / subject | topic | naslov | tema | betreff | sujet | asunto | oggetto /],
  ["message", / message | comment\w* | note | notes | description | bio | about | inquiry | enquiry | query | feedback | details | poruk\w* | komentar\w* | opis | napomen\w* | nachricht | kommentar | commentaire | mensaje | comentario | messaggio | bericht /],
  ["fullName", / name | naam | naziv /],
];

const CONSENT = / (i )?(agree|accept|consent)\w* | terms | privacy | gdpr | conditions | uvjet\w* | uslov\w* | slazem | prihvat\w* | akzeptier\w* | einverstanden | datenschutz | j accepte | acepto | accetto /;
const HONEYPOT = / honey ?pot | hp | bot ?(field|trap|check) | leave (this )?(field )?(blank|empty) | (do not|dont|don t) fill /;

const COUNTRY_HINTS = /germany|france|united states|united kingdom|canada|bosnia|croatia|deutschland|spain|italy|poland/i;
const MONTH_HINTS = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|januar|februar|mart|ma[ij]|juni|juli|august|septembar|oktobar|novembar|decembar|siječanj|veljača)/i;

function classifySelect(el: HTMLSelectElement, sig: string): FieldKind | null {
  const opts = Array.from(el.options)
    .map((o) => o.text.trim())
    .filter(Boolean);
  if (opts.length > 100 && opts.filter((t) => COUNTRY_HINTS.test(t)).length >= 3) return "country";
  const titles = opts.filter((t) => /^(mr|mrs|ms|miss|mx|dr|herr|frau|mme|m)\.?$/i.test(t)).length;
  if (titles >= 2) return "honorific";
  const months = opts.filter((t) => MONTH_HINTS.test(t)).length;
  if (months >= 10) return /exp|card|cc/.test(sig) ? "cardExpMonth" : "month";
  const nums = opts.map((t) => Number(t)).filter((n) => Number.isInteger(n));
  if (nums.length >= 28 && Math.max(...nums) === 31 && Math.min(...nums) <= 1) return "day";
  if (nums.length >= 10 && nums.every((n) => n >= 1900 && n <= 2200))
    return /exp|card|cc/.test(sig) ? "cardExpYear" : "year";
  return null;
}

function signalsOf(el: FillableEl, label: string): string {
  const attrs = [
    label,
    el.getAttribute("placeholder"),
    el.getAttribute("name"),
    el.id,
    el.getAttribute("title"),
    el.getAttribute("data-testid"),
    el.getAttribute("autocomplete"),
  ];
  return norm(attrs.filter(Boolean).join(" "));
}

function classifyText(sig: string): FieldKind | null {
  for (const [kind, re] of RULES) if (re.test(sig)) return kind;
  return null;
}

function classify(
  el: FillableEl,
  label: string,
): { kind: FieldKind; confidence: Field["confidence"]; honeypot: boolean } {
  const sig = signalsOf(el, label);
  const honeypot = HONEYPOT.test(sig);
  const ac = (el.getAttribute("autocomplete") ?? "").toLowerCase().trim();
  // autocomplete can be "section-x shipping email" - last meaningful token wins.
  const acToken = ac.split(/\s+/).reverse().find((t) => t in AUTOCOMPLETE);
  if (acToken) {
    const kind = AUTOCOMPLETE[acToken];
    if (kind === "password" && el instanceof HTMLInputElement) {
      const confirm = classifyText(sig) === "passwordConfirm";
      return { kind: confirm ? "passwordConfirm" : "password", confidence: "high", honeypot };
    }
    return { kind, confidence: "high", honeypot };
  }

  if (el instanceof HTMLSelectElement) {
    const fromOptions = classifySelect(el, sig);
    const kind = fromOptions ?? classifyText(sig);
    return { kind: kind ?? "text", confidence: kind ? "medium" : "low", honeypot };
  }

  if (el instanceof HTMLTextAreaElement) {
    const kind = classifyText(sig);
    const textual = kind && ["street", "message", "subject", "fullName", "jobTitle", "company"].includes(kind);
    return { kind: textual ? kind! : "message", confidence: textual ? "medium" : "low", honeypot };
  }

  const type = el.type;
  if (type === "password") {
    return {
      kind: classifyText(sig) === "passwordConfirm" ? "passwordConfirm" : "password",
      confidence: "high",
      honeypot,
    };
  }
  if (type === "email") {
    return {
      kind: classifyText(sig) === "emailConfirm" ? "emailConfirm" : "email",
      confidence: "high",
      honeypot,
    };
  }
  if (type === "number") {
    const kind = classifyText(sig);
    const numeric: FieldKind[] = ["age", "zip", "day", "month", "year", "cardExpMonth", "cardExpYear", "cardCvc", "phone"];
    return { kind: kind && numeric.includes(kind) ? kind : "number", confidence: "medium", honeypot };
  }
  if (type === "date") {
    return { kind: classifyText(sig) === "birthDate" ? "birthDate" : "date", confidence: "high", honeypot };
  }
  if (type in TYPE_KIND && type !== "tel" && type !== "url") {
    return { kind: TYPE_KIND[type], confidence: "high", honeypot };
  }
  if (type === "checkbox") {
    return { kind: CONSENT.test(sig) ? "consent" : "text", confidence: "medium", honeypot };
  }

  let kind = classifyText(sig);
  if (kind === "birthDate" && !/ (dd|mm|yyyy|yy) (dd|mm|yyyy|yy) (dd|mm|yyyy|yy) /.test(sig)) {
    if (/ (day|dd|dan|tag|jour) /.test(sig)) kind = "day";
    else if (/ (month|mm|mjesec|mesec|monat|mois) /.test(sig)) kind = "month";
    else if (/ (year|yyyy|godina|jahr|annee) /.test(sig) && !/ dd | mm /.test(sig)) kind = "year";
    if (kind !== "birthDate") return { kind, confidence: "medium", honeypot };
  }
  if (kind) {
    // Date-part words alone ("day", "mm") are too weak for free-text inputs.
    if ((kind === "day" || kind === "month" || kind === "year") && !/birth|dob|rodj|geburt/.test(sig)) {
      return { kind: "text", confidence: "low", honeypot };
    }
    return { kind, confidence: "medium", honeypot };
  }
  if (type === "tel") return { kind: "phone", confidence: "high", honeypot };
  if (type === "url") return { kind: "url", confidence: "high", honeypot };
  return { kind: "text", confidence: "low", honeypot };
}

const GENDER_OPT = / (male|female|man|woman|m|f|w|musk\w*|zensk\w*|mann|frau|maennlich|mannlich|weiblich|homme|femme|hombre|mujer|uomo|donna|other|divers) /;

function classifyRadioGroup(group: HTMLInputElement[], gLabel: string): FieldKind {
  const sig = norm(`${gLabel} ${group[0].name}`);
  if (/ (gender|sex|spol|pol|geschlecht|genre|sexo|sesso) /.test(sig)) return "gender";
  const optionText = group.map((r) => norm(labelOf(r) || r.value)).join(" ");
  const hits = optionText.match(new RegExp(GENDER_OPT.source, "g"))?.length ?? 0;
  if (hits >= 2 && group.length <= 4) return "gender";
  if (/ (salutation|honorific|anrede|title) /.test(sig)) return "honorific";
  return "text";
}

/* ------------------------------------------------------------------ */
/* Public                                                               */
/* ------------------------------------------------------------------ */

function keyOf(el: FillableEl, label: string, counts: Map<string, number>): string {
  const base = `${el.tagName.toLowerCase()}:${el instanceof HTMLInputElement ? el.type : ""}:${
    el.getAttribute("name") || el.id || norm(label).trim() || el.getAttribute("placeholder") || "?"
  }`;
  const n = counts.get(base) ?? 0;
  counts.set(base, n + 1);
  return `${base}#${n}`;
}

const NEVER_FILL: FieldKind[] = ["search", "otp", "captcha"];

export interface Collected {
  fields: Field[];
  skipped: Skipped[];
}

/** Embedders (practice page, website demo) can pin the engine to one form. */
let pinnedForm: HTMLFormElement | null = null;
export function pinForm(form: HTMLFormElement | null) {
  pinnedForm = form;
}

export function collect(scope: "focused" | "page"): Collected {
  const form = pinnedForm ?? (scope === "focused" ? focusedForm() : null);
  const els = collectElements(form);
  const fields: Field[] = [];
  const skipped: Skipped[] = [];
  const radioGroups = new Map<Node, Map<string, HTMLInputElement[]>>();
  const keyCounts = new Map<string, number>();

  for (const el of els) {
    if (el.closest(`[${UI_HOST_ATTR}]`)) continue;
    const type = el instanceof HTMLInputElement ? el.type : "";
    if (SKIP_TYPES.has(type)) continue;
    if (el.disabled) {
      skipped.push({ el, reason: "disabled" });
      continue;
    }
    if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.readOnly) {
      skipped.push({ el, reason: "read-only" });
      continue;
    }
    if (!isVisible(el)) continue;

    if (el instanceof HTMLInputElement && type === "radio") {
      const scopeNode: Node = el.form ?? el.getRootNode();
      let byName = radioGroups.get(scopeNode);
      if (!byName) radioGroups.set(scopeNode, (byName = new Map()));
      const g = el.name ? byName.get(el.name) : undefined;
      if (g) {
        g.push(el);
        continue;
      }
      const group = [el];
      if (el.name) byName.set(el.name, group);
      const gl = groupLabel(el);
      fields.push({
        el,
        control: "radio",
        kind: "text",
        group,
        label: gl || labelOf(el),
        key: keyOf(el, gl, keyCounts),
        required: el.required,
        confidence: "low",
      });
      continue;
    }

    const label = labelOf(el);
    const { kind, confidence, honeypot } = classify(el, label);
    if (honeypot) {
      skipped.push({ el, reason: "honeypot" });
      continue;
    }
    if (NEVER_FILL.includes(kind)) {
      skipped.push({ el, reason: kind });
      continue;
    }
    const control: Control =
      el instanceof HTMLSelectElement
        ? "select"
        : el instanceof HTMLTextAreaElement
          ? "textarea"
          : type === "checkbox"
            ? "checkbox"
            : "text";
    fields.push({
      el,
      control,
      kind,
      group: [],
      label: label || clean(el.getAttribute("placeholder")) || el.getAttribute("name") || "",
      key: keyOf(el, label, keyCounts),
      required: el.required || el.getAttribute("aria-required") === "true",
      confidence,
    });
  }

  for (const f of fields) {
    if (f.control === "radio") {
      f.kind = classifyRadioGroup(f.group, f.label);
      f.confidence = f.kind === "text" ? "low" : "medium";
      f.required = f.group.some((r) => r.required);
    }
  }
  return { fields, skipped };
}
