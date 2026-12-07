import type { EdgeSetId, PersonaId } from "./types";

export interface PersonaDef {
  id: PersonaId;
  label: string;
  tagline: string;
  status: "live" | "soon";
}

export const PERSONAS: PersonaDef[] = [
  {
    id: "personal",
    label: "My details",
    tagline: "Your name, email, phone and address filled in one click. Never passwords or cards.",
    status: "live",
  },
  {
    id: "qa",
    label: "Developer / QA",
    tagline: "Fake test people, edge cases and saved presets for the forms you build and test.",
    status: "live",
  },
  {
    id: "jobs",
    label: "Job seeker",
    tagline: "Work history and saved answers for long application forms.",
    status: "soon",
  },
  {
    id: "dataEntry",
    label: "Data entry",
    tagline: "Fill a web form row by row from a CSV.",
    status: "soon",
  },
];

export const PERSONA_BY_ID = Object.fromEntries(PERSONAS.map((p) => [p.id, p])) as Record<
  PersonaId,
  PersonaDef
>;

export const LIVE_PERSONAS = PERSONAS.filter((p) => p.status === "live").map((p) => p.id);

export interface EdgeSetDef {
  id: EdgeSetId;
  label: string;
  short: string;
  hint: string;
}

export const EDGE_SETS: EdgeSetDef[] = [
  { id: "empty", short: "Clears every field", label: "Empty", hint: "Clear every field - checks required-field validation" },
  { id: "long", short: "Past maxlength, or 5,000 chars", label: "Too long", hint: "Past maxlength, or 5,000 characters" },
  { id: "unicode", short: "Diacritics, emoji, RTL, CJK", label: "Unicode", hint: "Diacritics, emoji, RTL and CJK text" },
  { id: "invalid", short: "Bad emails, broken URLs", label: "Invalid format", hint: "Bad emails, letters in phone numbers, broken URLs" },
  { id: "injection", short: "HTML, SQL, template strings", label: "Injection", hint: "HTML, SQL and template strings - for your own apps" },
  { id: "whitespace", short: "Spaces, tabs, zero-width", label: "Whitespace", hint: "Leading/trailing spaces, tabs, zero-width characters" },
  { id: "boundary", short: "min-1, max+1, exact maxlength", label: "Boundaries", hint: "min-1, max+1, exact maxlength, extreme dates" },
];
