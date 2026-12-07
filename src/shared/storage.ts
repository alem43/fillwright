import type { Identity, PersonaId, Preset, Profile, Settings } from "./types";
import { LIVE_PERSONAS } from "./personas";

// Real details first: Personal is always on; Developer / QA is opt-in.
export const DEFAULT_SETTINGS: Settings = {
  version: 2,
  onboarded: false,
  personas: ["personal"],
  active: "personal",
  qa: { country: "US", emailDomain: "example.com", overwrite: true },
  personal: { activeProfileId: null, overwrite: true },
  inline: false,
};

function normalizeSettings(raw: Partial<Settings> | undefined): Settings {
  const legacy = raw && (raw as { version?: number }).version !== 2;
  const s: Settings = {
    ...DEFAULT_SETTINGS,
    ...raw,
    version: 2,
    qa: { ...DEFAULT_SETTINGS.qa, ...raw?.qa },
    personal: { ...DEFAULT_SETTINGS.personal, ...raw?.personal },
  };
  if (legacy) {
    // v1 → v2: Personal becomes the default persona and fills over existing values.
    s.personas = ["personal", ...(s.personas ?? []).filter((p) => p !== "personal")];
    s.active = "personal";
    s.personal.overwrite = true;
  }
  s.personas = (s.personas ?? []).filter((p): p is PersonaId => LIVE_PERSONAS.includes(p));
  if (!s.personas.includes("personal")) s.personas.unshift("personal");
  if (!s.personas.includes(s.active)) s.active = s.personas[0];
  s.qa.emailDomain = sanitizeDomain(s.qa.emailDomain) || DEFAULT_SETTINGS.qa.emailDomain;
  return s;
}

export function sanitizeDomain(input: string): string {
  return (input ?? "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
}

export async function getSettings(): Promise<Settings> {
  const { settings } = await chrome.storage.local.get("settings");
  return normalizeSettings(settings as Partial<Settings> | undefined);
}

// Serialize read-modify-write so quick successive saves never overwrite each other.
let settingsQueue: Promise<unknown> = Promise.resolve();

export function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const run = settingsQueue.then(() => writeSettings(patch));
  settingsQueue = run.catch(() => undefined);
  return run;
}

async function writeSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await getSettings();
  const next = normalizeSettings({
    ...current,
    ...patch,
    qa: { ...current.qa, ...patch.qa },
    personal: { ...current.personal, ...patch.personal },
  });
  await chrome.storage.local.set({ settings: next });
  return next;
}

export async function getProfiles(): Promise<Profile[]> {
  const { profiles } = await chrome.storage.local.get("profiles");
  return Array.isArray(profiles) ? profiles.map((p) => ({ ...emptyProfile(), ...p })) : [];
}

export async function saveProfiles(profiles: Profile[]): Promise<void> {
  await chrome.storage.local.set({ profiles });
}

export async function getActiveProfile(): Promise<Profile | null> {
  const [settings, profiles] = await Promise.all([getSettings(), getProfiles()]);
  return (
    profiles.find((p) => p.id === settings.personal.activeProfileId) ?? profiles[0] ?? null
  );
}

type PresetMap = Record<string, Preset[]>;

export async function getAllPresets(): Promise<PresetMap> {
  const { presets } = await chrome.storage.local.get("presets");
  return presets && typeof presets === "object" ? (presets as PresetMap) : {};
}

export async function getPresets(origin: string): Promise<Preset[]> {
  return (await getAllPresets())[origin] ?? [];
}

export async function savePreset(origin: string, preset: Preset): Promise<void> {
  const all = await getAllPresets();
  const list = (all[origin] ?? []).filter((p) => p.name !== preset.name);
  all[origin] = [preset, ...list].slice(0, 20);
  await chrome.storage.local.set({ presets: all });
}

export async function deletePreset(origin: string, id: string): Promise<void> {
  const all = await getAllPresets();
  all[origin] = (all[origin] ?? []).filter((p) => p.id !== id);
  if (all[origin].length === 0) delete all[origin];
  await chrome.storage.local.set({ presets: all });
}

export async function getLastIdentity(): Promise<Identity | null> {
  const { lastIdentity } = await chrome.storage.session.get("lastIdentity");
  return (lastIdentity as Identity) ?? null;
}

export async function setLastIdentity(identity: Identity): Promise<void> {
  await chrome.storage.session.set({ lastIdentity: identity });
}

export function uid(): string {
  return crypto.randomUUID();
}

export function emptyProfile(): Profile {
  return {
    id: uid(),
    label: "Me",
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    username: "",
    company: "",
    jobTitle: "",
    website: "",
    street: "",
    address2: "",
    city: "",
    state: "",
    zip: "",
    country: "",
    birthDate: "",
    gender: "",
  };
}
