export type DateOrder = "MDY" | "DMY" | "YMD";

export interface Country {
  code: string; // ISO 3166-1 alpha-2
  name: string;
  locale: string; // faker locale module name
  dateOrder: DateOrder;
  dateSep: string;
  phone: string; // '#' = random digit
  dial: string;
}

// Order = display order in the UI.
export const COUNTRIES: Country[] = [
  { code: "US", name: "United States", locale: "en_US", dateOrder: "MDY", dateSep: "/", phone: "(###) ###-####", dial: "+1" },
  { code: "GB", name: "United Kingdom", locale: "en_GB", dateOrder: "DMY", dateSep: "/", phone: "07### ######", dial: "+44" },
  { code: "CA", name: "Canada", locale: "en_CA", dateOrder: "YMD", dateSep: "-", phone: "(###) ###-####", dial: "+1" },
  { code: "AU", name: "Australia", locale: "en_AU", dateOrder: "DMY", dateSep: "/", phone: "04## ### ###", dial: "+61" },
  { code: "IE", name: "Ireland", locale: "en_IE", dateOrder: "DMY", dateSep: "/", phone: "08# ### ####", dial: "+353" },
  { code: "IN", name: "India", locale: "en_IN", dateOrder: "DMY", dateSep: "/", phone: "9#### #####", dial: "+91" },
  { code: "DE", name: "Germany", locale: "de", dateOrder: "DMY", dateSep: ".", phone: "015# #######", dial: "+49" },
  { code: "AT", name: "Austria", locale: "de_AT", dateOrder: "DMY", dateSep: ".", phone: "06## #######", dial: "+43" },
  { code: "CH", name: "Switzerland", locale: "de_CH", dateOrder: "DMY", dateSep: ".", phone: "07# ### ## ##", dial: "+41" },
  { code: "FR", name: "France", locale: "fr", dateOrder: "DMY", dateSep: "/", phone: "06 ## ## ## ##", dial: "+33" },
  { code: "ES", name: "Spain", locale: "es", dateOrder: "DMY", dateSep: "/", phone: "6## ### ###", dial: "+34" },
  { code: "IT", name: "Italy", locale: "it", dateOrder: "DMY", dateSep: "/", phone: "3## ### ####", dial: "+39" },
  { code: "NL", name: "Netherlands", locale: "nl", dateOrder: "DMY", dateSep: "-", phone: "06 ########", dial: "+31" },
  { code: "PL", name: "Poland", locale: "pl", dateOrder: "DMY", dateSep: ".", phone: "5## ### ###", dial: "+48" },
  { code: "SE", name: "Sweden", locale: "sv", dateOrder: "YMD", dateSep: "-", phone: "07#-### ## ##", dial: "+46" },
  { code: "PT", name: "Portugal", locale: "pt_PT", dateOrder: "DMY", dateSep: "/", phone: "9## ### ###", dial: "+351" },
  { code: "BR", name: "Brazil", locale: "pt_BR", dateOrder: "DMY", dateSep: "/", phone: "(##) 9####-####", dial: "+55" },
  { code: "MX", name: "Mexico", locale: "es_MX", dateOrder: "DMY", dateSep: "/", phone: "55 #### ####", dial: "+52" },
  { code: "TR", name: "Türkiye", locale: "tr", dateOrder: "DMY", dateSep: ".", phone: "05## ### ## ##", dial: "+90" },
  { code: "BA", name: "Bosnia and Herzegovina", locale: "hr", dateOrder: "DMY", dateSep: ".", phone: "06# ### ###", dial: "+387" },
  { code: "HR", name: "Croatia", locale: "hr", dateOrder: "DMY", dateSep: ".", phone: "09# ### ####", dial: "+385" },
  { code: "RS", name: "Serbia", locale: "sr_RS_latin", dateOrder: "DMY", dateSep: ".", phone: "06# ### ####", dial: "+381" },
  { code: "SI", name: "Slovenia", locale: "sl_SI", dateOrder: "DMY", dateSep: ".", phone: "04# ### ###", dial: "+386" },
];

export const COUNTRY_BY_CODE: Record<string, Country> = Object.fromEntries(
  COUNTRIES.map((c) => [c.code, c]),
);

export function getCountry(code: string): Country {
  return COUNTRY_BY_CODE[code] ?? COUNTRY_BY_CODE.US;
}

/** Unique faker locale bundles that need to be built. */
export const LOCALE_BUNDLES = [...new Set(COUNTRIES.map((c) => c.locale))];
