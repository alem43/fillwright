import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
const R = process.cwd();
const fonts = `@font-face{font-family:Saira;font-weight:400;src:url(${R}/node_modules/@fontsource/saira/files/saira-latin-400-normal.woff2)}
@font-face{font-family:Saira;font-weight:500;src:url(${R}/node_modules/@fontsource/saira/files/saira-latin-500-normal.woff2)}
@font-face{font-family:N;src:url(${R}/node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2)}
@font-face{font-family:M;src:url(${R}/node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2)}`;
const frame = (img, title, sub, popup) => `<!doctype html><html><head><style>${fonts}
html,body{margin:0}body{width:1280px;height:800px;position:relative;overflow:hidden;background:#16150f}
.shot{position:absolute;inset:0;background:url(file://${R}/${img}) top left/1280px 800px no-repeat}
.cap{position:absolute;left:0;bottom:0;right:0;background:#16150f;color:#f3f0e8;padding:18px 36px 20px;display:flex;align-items:baseline;gap:18px;border-top:3px solid #d0202a}
.cap b{font:400 30px/1.1 Saira,N;letter-spacing:-.02em;font-weight:400}.cap b em{font-style:normal;color:#ff6066}
.cap span{font:500 14px/1.3 M;letter-spacing:.06em;text-transform:uppercase;color:#b9b3a4}
.pop{position:absolute;right:40px;top:28px;width:368px;height:600px;background:url(file://${R}/${popup}) top left/368px 600px no-repeat;outline:1px solid #16150f;box-shadow:0 0 0 6px rgba(22,21,15,.08)}
</style></head><body><div class="shot"></div>${popup ? '<div class="pop"></div>' : ""}<div class="cap"><b>${title}</b><span>${sub}</span></div></body></html>`;
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const jobs = [
  ["store/screenshot-1-details.png", frame("shots/_page1.png", "Your details, <em>every form, one click.</em>", "Name · email · phone · address · birthday", "shots/_pop1.png")],
  ["store/screenshot-2-fill-button.png", frame("shots/_page2.png", "Click into a form. <em>Click Fill.</em>", "The button appears only on forms that ask for your details")],
  ["store/screenshot-3-setup.png", frame("shots/_page3.png", "Type your details once. <em>They stay in your browser.</em>", "No account · no servers")],
  ["store/screenshot-4-developers.png", frame("shots/_page4.png", "For developers: <em>test data and edge cases.</em>", "Empty · long · unicode · invalid · injection · whitespace · boundaries", "shots/_pop4.png")],
];
let n = 0;
const show = async (html) => {
  const f = `${R}/tools/_compose-${n++}.html`;
  await writeFile(f, html);
  await p.goto(`file://${f}`);
};
for (const [out, html] of jobs) {
  await show(html);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: out });
}
// Small promo tile 440x280
await p.setViewportSize({ width: 440, height: 280 });
await show(`<!doctype html><html><head><style>${fonts}html,body{margin:0}body{width:440px;height:280px;background:#f3f0e8;color:#16150f;position:relative;overflow:hidden}
.b{position:absolute;left:28px;top:26px;display:flex;align-items:center;gap:10px;font:400 24px Saira,N}.m{width:18px;height:18px;background:linear-gradient(#d0202a,#d0202a) left bottom/60% 4px no-repeat,#16150f}
h1{position:absolute;left:28px;top:78px;margin:0;font:400 46px/1 Saira,N;letter-spacing:-.04em}h1 em{font-style:normal;background:linear-gradient(#d0202a,#d0202a) 0 94%/100% .1em no-repeat}
.f{position:absolute;left:28px;bottom:22px;font:500 11px M;letter-spacing:.08em;text-transform:uppercase;color:#57524a}</style></head>
<body><div class="b"><span class="m"></span>Fillwright</div><h1>Your details,<br><em>every form.</em></h1><div class="f">One click · no servers · free</div></body></html>`);
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: "store/promo-small-440x280.png" });
await b.close();
