# Chrome Web Store listing — Fillwright

## Name (max 75)
Fillwright — Fill Forms With Your Details in One Click

## Summary (max 132)
Type your details once, fill sign-ups, checkouts and applications in one click. Test data and edge cases for developers. No servers.

## Category
Productivity → Workflow & Planning (or Tools)

## Description
Type your details once. Fill every form.

Fillwright fills sign-ups, checkouts and applications with your name, email, phone, address and date of birth — in one click.

HOW IT WORKS
1. Type your details once. They’re saved in your browser, nowhere else.
2. Click into any form. A “Fill this form automatically” button appears above the field (optional — turn it on in setup).
3. One click fills the whole form. Or press Alt+Shift+F. Alt+Shift+U undoes it.

IT READS THE FORM, NOT JUST THE FIELD NAMES
• Phone numbers in the shape the field wants: +387 61 234 5678 becomes 0612345678 in a 10-digit field
• Dates in the form’s format: 07 Apr 1999, 04/07/1999 or 07.04.1999
• Country, gender, title, day, month and year dropdowns in any language
• Works with React, Vue and Angular sites, shadow DOM and embedded frames
• Understands forms in English, German, French, Spanish, Italian and Bosnian/Croatian/Serbian

IT LEAVES ALONE
• Passwords and card numbers — never stored, never filled
• Checkboxes, terms and newsletter choices
• Search boxes, CAPTCHAs, one-time codes, project/app names and pickers
• Honeypot, hidden, disabled and read-only fields

FOR DEVELOPERS AND TESTERS (optional)
• Fake but consistent test people from 23 countries
• Seven edge-case sets: empty, too long, unicode, invalid format, injection strings, whitespace, boundaries
• Per-site presets, inspect mode, undo

PRIVATE BY DESIGN
• No account, no servers, no analytics, no remote code
• Your details stay in your browser. Export or delete them any time
• Out of the box Fillwright only touches a page when you click its icon or press the shortcut. The Fill button is opt-in.

## Single purpose
Fill web form fields on the current page with the user's own saved details (or, optionally, generated test data), when the user asks.

## Permission justifications
- activeTab: read and fill the form fields on the tab the user is on, only after the user clicks the toolbar icon, presses the keyboard shortcut or uses the context menu.
- scripting: inject the fill script into that tab to detect form fields and fill them; and, if the user turns on the Fill button, register the small script that shows that button.
- storage: save the user's details, settings and presets locally on the device.
- contextMenus: provide the right-click menu (fill, undo, developer tools).
- Optional host permission (<all_urls>): requested only when the user turns on the "Fill this form automatically" button, which must appear on any site the user fills forms on, and to fill forms inside cross-site frames. The script only detects focus in form fields and shows the button; it does not read page content or typed values and sends nothing off the device.

## Remote code
No. All code is in the package.

## Data usage (disclosures)
Collected: Personally identifiable information (name, address, email, phone, date of birth, gender) — entered by the user and stored locally only.
Certify: not sold to third parties; not used or transferred for purposes unrelated to the item's single purpose; not used to determine creditworthiness or for lending.
Nothing is transmitted off the device.

## Privacy policy URL
https://fillwright.vercel.app/privacy.html

## Homepage URL
https://fillwright.vercel.app/

## Images (in this folder)
- icon-128.png — store icon
- screenshot-1-details.png — popup with your details + filled form
- screenshot-2-fill-button.png — the on-page Fill button
- screenshot-3-setup.png — type your details once
- screenshot-4-developers.png — developer tools: edge cases
- promo-small-440x280.png — small promo tile
