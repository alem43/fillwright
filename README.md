# Fillwright

Browser extension (Chrome, Brave and other Chromium browsers) that fills forms in one click, plus its landing page.

On install the user picks personas. Each persona changes the popup, the right-click menu and the default shortcut action:

| Persona | Status | What it does |
|---|---|---|
| My details | always on | Fills the user's saved details (name, email, phone, address, birth date, gender). Never passwords, card fields or checkboxes. Optional on-page “Fill this form automatically” button |
| Developer / QA | opt-in | Coherent fake person per fill (23 countries), 7 edge-case sets, per-site presets, inspect overlay, undo, last-identity copy |
| Job seeker | soon | "Notify me" → website waitlist |
| Data entry | soon | "Notify me" → website waitlist |

## Commands

```bash
npm install
npm run build        # dist/ (extension) + site/ (website)
npm run dev          # rebuild dist/ on change
npm run typecheck
npm run build:test && npm test   # 147 end-to-end checks in real Chrome
node tests/site.mjs              # website checks (after npm run build)
```

Load it: `chrome://extensions` (or `brave://extensions`) → Developer mode → **Load unpacked** → pick `dist/`.

## Layout

```
src/
  background.ts        service worker: injection, frame targeting, undo history, shortcuts, context menu
  content/
    detect.ts          field collection (shadow DOM, frames, visibility) + classification rules (EN/DE/FR/ES/IT/NL/PL/BS-HR-SR)
    values.ts          value plans: QA, edge sets, personal, presets; select/radio matching
    fill.ts            framework-safe setters (native setter + input/change/blur events), undo snapshots
    engine.ts          run(request) entry used by the extension, practice page and website demo
    ui.ts              toast, flash, inspect overlay (shadow-root isolated)
  gen/identity.ts      faker-based test identity (one bundle per locale in dist/gen/, injected only for QA fills)
  shared/              types, countries, personas, storage, config (SITE_URL)
  popup/ onboarding/ options/ demo/ ui/   extension pages
  landing/demo.ts      website demo (real engine, no faker)
landing/               website source (index.html, privacy.html, og.png)
static/                manifest + icons
tests/                 Playwright e2e (run.mjs), website checks (site.mjs), test pages
tools/                 icon, OG image and store-asset generators
store/                 Chrome Web Store images + LISTING.md
```

## Before publishing

1. `SITE_URL` (`src/shared/config.ts`) is `https://fillwright.vercel.app`; the waitlist posts to Formspree (`data-endpoint` in `landing/index.html`).
2. Site: Vercel, preset “Other”, build `npm run build`, output `site`.
3. Zip the contents of `dist/` (not the folder) and upload to the Chrome Web Store dashboard. Listing text, permission justifications and images are in `store/`.
4. After approval, set `STORE_URL` in `landing/index.html` and redeploy.

Display font: Saira (SIL OFL 1.1), self-hosted from `@fontsource/saira`.

## Design notes

- Permissions at install: `activeTab`, `scripting`, `storage`, `contextMenus` — no host access warning. Cross-site iframes need the optional `<all_urls>` permission, requested from Settings.
- Scope: if the cursor is in a form, only that form is filled; otherwise every visible form on the page (and frames).
- Confirmation fields copy the value the primary field actually received (handles `maxlength` truncation).
- Generated passwords start with upper/lower/digit/symbol so truncation keeps them valid.
- Test emails default to `example.com` (reserved, never delivers). Set a catch-all domain for verification-email flows.
