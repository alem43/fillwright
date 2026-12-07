export type PersonaId = "qa" | "personal" | "jobs" | "dataEntry";

export type EdgeSetId =
  | "empty"
  | "long"
  | "unicode"
  | "invalid"
  | "injection"
  | "whitespace"
  | "boundary";

export type FieldKind =
  | "firstName"
  | "lastName"
  | "middleName"
  | "fullName"
  | "username"
  | "email"
  | "emailConfirm"
  | "password"
  | "passwordConfirm"
  | "phone"
  | "company"
  | "jobTitle"
  | "website"
  | "street"
  | "address2"
  | "city"
  | "state"
  | "zip"
  | "country"
  | "birthDate"
  | "day"
  | "month"
  | "year"
  | "age"
  | "gender"
  | "honorific"
  | "subject"
  | "message"
  | "cardName"
  | "cardNumber"
  | "cardExpiry"
  | "cardExpMonth"
  | "cardExpYear"
  | "cardCvc"
  | "number"
  | "date"
  | "time"
  | "datetime"
  | "monthInput"
  | "week"
  | "color"
  | "range"
  | "url"
  | "consent"
  | "text"
  // never filled
  | "search"
  | "otp"
  | "captcha";

export type Control = "text" | "textarea" | "select" | "checkbox" | "radio";

export interface Profile {
  id: string;
  label: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  username: string;
  company: string;
  jobTitle: string;
  website: string;
  street: string;
  address2: string;
  city: string;
  state: string;
  zip: string;
  country: string; // ISO 3166-1 alpha-2
  birthDate: string; // YYYY-MM-DD
  gender: "" | "female" | "male" | "other";
}

export interface PresetValue {
  key: string;
  value?: string;
  checked?: boolean;
}

export interface Preset {
  id: string;
  name: string;
  createdAt: number;
  values: PresetValue[];
}

export interface Settings {
  version: 2;
  onboarded: boolean;
  personas: PersonaId[];
  active: PersonaId;
  qa: {
    country: string;
    emailDomain: string;
    overwrite: boolean;
  };
  personal: {
    activeProfileId: string | null;
    overwrite: boolean;
  };
  /** Show the on-page "Fill this form automatically" button (needs optional host permission). */
  inline: boolean;
}

/** Generated test identity, kept so testers can log in with it later. */
export interface Identity {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  password: string;
  phone: string;
  company: string;
  jobTitle: string;
  website: string;
  street: string;
  address2: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  birthDate: string; // YYYY-MM-DD
  gender: "male" | "female";
}

export type FillRequest =
  | { action: "fill"; mode: "qa"; country: string; emailDomain: string; overwrite: boolean }
  | { action: "fill"; mode: "edge"; set: EdgeSetId; overwrite: boolean }
  | { action: "fill"; mode: "personal"; profile: Profile; overwrite: boolean }
  | { action: "fill"; mode: "preset"; preset: Preset; overwrite: boolean };

export type EngineRequest =
  | (FillRequest & { scope: Scope; identity?: Identity })
  | { action: "probe" }
  | { action: "undo" }
  | { action: "inspect"; scope: Scope }
  | { action: "capture" }
  | { action: "toast"; message: string; detail?: string; tone?: "ok" | "warn" };

export type Scope = "focused" | "page";

export interface ProbeResult {
  focusedForm: boolean;
  activeIsFrame: boolean;
  fields: number;
  hasUndo: boolean;
}

export interface FillResult {
  filled: number;
  skipped: number;
  notes: string[];
}

export interface CaptureResult {
  values: PresetValue[];
}

export type UiAction =
  | { kind: "fill"; request: FillRequest }
  | { kind: "undo" }
  | { kind: "inspect" }
  | { kind: "capture"; name: string };

export interface RunResponse {
  ok: boolean;
  error?: string;
  filled?: number;
  skipped?: number;
  notes?: string[];
  identity?: Identity;
  inspected?: number;
  savedPreset?: Preset;
}

export interface Generator {
  identity(country: string, emailDomain: string): Identity;
  text(words?: number): string;
  sentences(count?: number): string;
  word(): string;
}
