export const PRODUCT = "Fillwright";

export const SITE_URL = "https://fillwright.vercel.app";

export const WAITLIST_URL = (persona: string) =>
  `${SITE_URL}/?persona=${encodeURIComponent(persona)}#waitlist`;

export const PRIVACY_URL = `${SITE_URL}/privacy.html`;
