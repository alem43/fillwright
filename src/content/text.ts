const SPECIAL: Record<string, string> = {
  đ: "dj",
  Đ: "Dj",
  ß: "ss",
  ł: "l",
  Ł: "L",
  ø: "o",
  Ø: "O",
  æ: "ae",
  Æ: "AE",
  œ: "oe",
  ı: "i",
};

/** ASCII-fold: "Đorđević" -> "Djordjevic". */
export function fold(s: string): string {
  return s
    .replace(/[đĐßłŁøØæÆœı]/g, (c) => SPECIAL[c] ?? c)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/**
 * Normalize an attribute/label for keyword matching.
 * "billingFirst_Name[0]" -> " billing first name 0 "
 */
export function norm(s: string | null | undefined): string {
  if (!s) return "";
  const spaced = s
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
  const folded = fold(spaced).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return folded ? ` ${folded} ` : "";
}

export function clean(s: string | null | undefined, max = 120): string {
  return (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function slug(s: string): string {
  return fold(s).toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 24);
}

export function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function pad(n: number, len = 2): string {
  return String(n).padStart(len, "0");
}

const WORDS = [
  "alpha", "amber", "anchor", "atlas", "beacon", "birch", "canvas", "cedar", "comet", "copper",
  "delta", "ember", "falcon", "fjord", "glacier", "harbor", "indigo", "juniper", "kernel", "lagoon",
  "linen", "maple", "meadow", "nimbus", "orbit", "pepper", "quartz", "raven", "ripple", "saffron",
  "signal", "summit", "tango", "timber", "vector", "willow", "yarrow", "zephyr", "pixel", "harvest",
];

export function words(n = 2): string {
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(pick(WORDS));
  const s = out.join(" ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function sentences(n = 2): string {
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(`${words(randInt(6, 11))}.`);
  return out.join(" ");
}
