import type { Faker } from "@faker-js/faker";
import type { Identity } from "../shared/types";
import { getCountry, type Country } from "../shared/countries";
import { fold } from "../content/text";

const BA = {
  male: ["Amar", "Adnan", "Emir", "Haris", "Kenan", "Tarik", "Mirza", "Damir", "Armin", "Alen", "Edin", "Nedim", "Dino", "Faruk", "Ismar", "Benjamin"],
  female: ["Amila", "Lejla", "Ajla", "Emina", "Selma", "Amra", "Merima", "Lamija", "Azra", "Elma", "Sara", "Naida", "Adna", "Hana", "Dalila", "Ena"],
  last: ["Hodžić", "Begić", "Hadžić", "Kovačević", "Delić", "Mehmedović", "Hasanović", "Salihović", "Omerović", "Ibrahimović", "Mujić", "Husić", "Halilović", "Karić", "Babić", "Jusić", "Alić", "Softić", "Musić", "Bešlić"],
  places: [
    ["Sarajevo", "71000", "Kanton Sarajevo"],
    ["Banja Luka", "78000", "Republika Srpska"],
    ["Tuzla", "75000", "Tuzlanski kanton"],
    ["Zenica", "72000", "Zeničko-dobojski kanton"],
    ["Mostar", "88000", "Hercegovačko-neretvanski kanton"],
    ["Bihać", "77000", "Unsko-sanski kanton"],
    ["Tešanj", "74260", "Zeničko-dobojski kanton"],
    ["Doboj", "74000", "Republika Srpska"],
    ["Travnik", "72270", "Srednjobosanski kanton"],
    ["Brčko", "76100", "Brčko distrikt"],
    ["Gradačac", "76250", "Tuzlanski kanton"],
  ],
  streets: ["Maršala Tita", "Zmaja od Bosne", "Ferhadija", "Branilaca grada", "Kralja Tvrtka", "Bulevar Meše Selimovića", "Hamdije Kreševljakovića", "Trg slobode", "Titova", "Fra Anđela Zvizdovića"],
  companies: ["Bosna", "Una", "Drina", "Sana", "Vrbas", "Neretva", "Igman", "Bjelašnica", "Kozara", "Majevica"],
  suffix: ["d.o.o.", "d.d."],
};

function safe<T>(fn: () => T, fallback: T): T {
  try {
    const v = fn();
    return v === undefined || v === null || v === "" ? fallback : v;
  } catch {
    return fallback;
  }
}

function password(faker: Faker): string {
  // First 4 chars cover every class so truncation to maxlength >= 4 keeps it valid.
  const upper = faker.string.alpha({ length: 1, casing: "upper" });
  const lower = faker.string.alpha({ length: 1, casing: "lower" });
  const digit = faker.string.numeric(1);
  const symbol = faker.helpers.arrayElement(["!", "#", "$", "%", "&", "*", "?", "@"]);
  const rest = faker.string.alphanumeric({ length: 10 });
  return `${upper}${lower}${digit}${symbol}${rest}`;
}

function birthDate(faker: Faker): string {
  const d = faker.date.birthdate({ mode: "age", min: 19, max: 64 });
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function asciiHandle(s: string): string {
  return fold(s).toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function bosnian(faker: Faker, c: Country, emailDomain: string): Identity {
  const gender = faker.helpers.arrayElement(["male", "female"] as const);
  const firstName = faker.helpers.arrayElement(BA[gender]);
  const lastName = faker.helpers.arrayElement(BA.last);
  const [city, zip, state] = faker.helpers.arrayElement(BA.places);
  return finish(faker, c, emailDomain, {
    gender,
    firstName,
    lastName,
    company: `${faker.helpers.arrayElement(BA.companies)} ${faker.helpers.arrayElement(["Tech", "Trade", "Soft", "Group", "Commerce"])} ${faker.helpers.arrayElement(BA.suffix)}`,
    jobTitle: safe(() => faker.person.jobTitle(), "Developer"),
    street: `${faker.helpers.arrayElement(BA.streets)} ${faker.number.int({ min: 1, max: 120 })}`,
    city,
    zip,
    state,
  });
}

function generic(faker: Faker, c: Country, emailDomain: string): Identity {
  const gender = faker.helpers.arrayElement(["male", "female"] as const);
  return finish(faker, c, emailDomain, {
    gender,
    firstName: safe(() => faker.person.firstName(gender), "Alex"),
    lastName: safe(() => faker.person.lastName(gender), "Morgan"),
    company: safe(() => faker.company.name(), "Acme Ltd"),
    jobTitle: safe(() => faker.person.jobTitle(), "Product Manager"),
    street: safe(() => faker.location.streetAddress(), "1 Main Street"),
    city: safe(() => faker.location.city(), "Springfield"),
    zip: safe(() => faker.location.zipCode(), "10001"),
    state: safe(() => faker.location.state(), ""),
  });
}

type Base = Pick<Identity, "gender" | "firstName" | "lastName" | "company" | "jobTitle" | "street" | "city" | "zip" | "state">;

function finish(faker: Faker, c: Country, emailDomain: string, b: Base): Identity {
  const first = asciiHandle(b.firstName) || "test";
  const last = asciiHandle(b.lastName) || "user";
  const tag = faker.string.numeric(4);
  const username = `${first}.${last}${tag.slice(0, 2)}`;
  return {
    ...b,
    username,
    email: `${first}.${last}+${tag}@${emailDomain}`,
    password: password(faker),
    phone: faker.helpers.replaceSymbols(c.phone),
    website: `https://example.com/${first}-${last}`,
    address2: faker.helpers.maybe(() => `Apt ${faker.number.int({ min: 1, max: 40 })}`, { probability: 0.5 }) ?? "",
    country: c.code,
    birthDate: birthDate(faker),
  };
}

export function createIdentity(faker: Faker, countryCode: string, emailDomain: string): Identity {
  const c = getCountry(countryCode);
  return c.code === "BA" ? bosnian(faker, c, emailDomain) : generic(faker, c, emailDomain);
}
