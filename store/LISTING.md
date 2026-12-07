# Chrome Web Store listing — Fillwright

## Name
Fillwright — Form Filler for Developers & QA

## Summary (132 chars max)
Fill any form in one click: realistic test data, edge cases and presets for QA — or your own details. No servers.

## Category
Developer Tools

## Description
Fillwright fills web forms in one click — and shapes itself around what you fill forms for.

On install, pick who you are:

DEVELOPER / QA
• One coherent test person per fill: the email matches the name, confirm fields match, and passwords pass common rules even when a field limits length
• Realistic data from 23 countries: US, UK, Germany, France, Spain, Italy, Bosnia and Herzegovina, Croatia, Serbia, Brazil, India and more
• Seven edge-case sets in one click: empty, too long, unicode, invalid format, injection strings, whitespace, boundaries
• Per-site presets: save a form exactly how you want it and refill it later
• Inspect mode: see what every field was detected as, and which fields are skipped
• Undo: put every field back exactly as it was
• Works with React, Vue and Angular, shadow DOM and iframes

PERSONAL
• Your name, email, phone and address filled anywhere, from one or more profiles
• Never fills passwords, payment-card fields or checkboxes

COMING SOON: Job seeker and Data entry personas.

KEYBOARD FIRST
• Alt+Shift+F — fill with your active persona (click into a form first to fill only that form)
• Alt+Shift+U — undo
• Right-click — edge cases, inspect mode and your profile

PRIVATE BY DESIGN
• No account, no servers, no analytics, no remote code
• Everything is stored in your browser. Export or delete it any time
• Fillwright only touches a page after you click it, press the shortcut or use the menu

## Single purpose
Fill web form fields on the current page with generated test data or the user's own saved details, when the user asks.

## Permission justifications
- activeTab: read and fill form fields on the tab the user is on, only after the user clicks the toolbar icon, presses the shortcut or uses the context menu.
- scripting: inject the fill script into that tab to detect and fill form fields.
- storage: save settings, the user's profiles and per-site presets locally on the device.
- contextMenus: provide the right-click menu (fill, edge cases, inspect, undo).
- Optional host permission (<all_urls>): only requested if the user turns on filling forms inside cross-site iframes in Settings.

## Remote code
No. All code is bundled in the package.

## Data usage disclosures
The extension stores personally identifiable information (name, email, address, phone, date of birth) that the user types into a profile — locally only. It is not sold, not transferred and not used for anything unrelated to filling forms. Nothing is transmitted off the device.

## Privacy policy URL
https://<your-site>/privacy.html

## Images
- icon-128.png — store icon
- screenshot-1-fill.png, screenshot-2-edge-cases.png, screenshot-3-inspect.png, screenshot-4-personas.png — 1280×800
- promo-small-440x280.png — small promo tile
