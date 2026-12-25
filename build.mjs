import { build, context } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const TEST = process.argv.includes("--test");
const WATCH = process.argv.includes("--watch");
const OUT = TEST ? "dist-test" : "dist";
const pkg = JSON.parse(await readFile("package.json", "utf8"));

const countriesSrc = await readFile("src/shared/countries.ts", "utf8");
const locales = [...new Set([...countriesSrc.matchAll(/locale: "([a-zA-Z_]+)"/g)].map((m) => m[1]))];

await rm(OUT, { recursive: true, force: true });
await mkdir(`${OUT}/gen`, { recursive: true });
await mkdir(".gen", { recursive: true });

for (const l of locales) {
  await writeFile(
    `.gen/${l}.ts`,
    `import { faker } from "@faker-js/faker/locale/${l}";
import { createIdentity } from "../src/gen/identity";
(globalThis as any).__fillwrightGen = (country: string, domain: string) => createIdentity(faker, country, domain);
`,
  );
}

const common = {
  bundle: true,
  target: "chrome116",
  legalComments: "none",
  minify: !WATCH,
  logLevel: "warning",
  define: { "process.env.NODE_ENV": '"production"' },
};

const configs = [
  { ...common, entryPoints: { background: "src/background.ts" }, format: "esm", outdir: OUT },
  {
    ...common,
    entryPoints: {
      content: "src/content/index.ts",
      inline: "src/inline/index.ts",
      popup: "src/popup/popup.ts",
      onboarding: "src/onboarding/onboarding.ts",
      options: "src/options/options.ts",
      demo: "src/demo/demo.ts",
    },
    format: "iife",
    outdir: OUT,
  },
  {
    ...common,
    entryPoints: Object.fromEntries(locales.map((l) => [l, `.gen/${l}.ts`])),
    format: "iife",
    outdir: `${OUT}/gen`,
  },
];

const DISPLAY = { family: "Saira", pkg: "saira", weights: [400, 500, 600] };
const EXT_RANGE = "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF";

async function displayFont(outDir) {
  await mkdir(`${outDir}/fonts`, { recursive: true });
  const faces = [];
  for (const w of DISPLAY.weights) {
    for (const sub of ["latin", "latin-ext"]) {
      const name = `${DISPLAY.pkg}-${sub}-${w}-normal.woff2`;
      const from = `node_modules/@fontsource/${DISPLAY.pkg}/files/${name}`;
      if (!existsSync(from)) throw new Error(`Missing font ${from}`);
      await cp(from, `${outDir}/fonts/${name}`);
      faces.push(
        `@font-face { font-family: "${DISPLAY.family}"; src: url("fonts/${name}") format("woff2"); font-weight: ${w}; font-display: swap;${sub === "latin-ext" ? ` unicode-range: ${EXT_RANGE};` : ""} }`,
      );
    }
  }
  await writeFile(`${outDir}/display-font.css`, `/* ${DISPLAY.family} - SIL Open Font License 1.1 */\n${faces.join("\n")}\n`);
}

async function bodyFont(outDir) {
  await mkdir(`${outDir}/fonts`, { recursive: true });
  const faces = [];
  for (const w of [400, 500, 600]) {
    for (const sub of ["latin", "latin-ext"]) {
      const name = `ibm-plex-sans-${sub}-${w}-normal.woff2`;
      const from = `node_modules/@fontsource/ibm-plex-sans/files/${name}`;
      if (!existsSync(from)) throw new Error(`Missing font ${from}`);
      await cp(from, `${outDir}/fonts/${name}`);
      faces.push(
        `@font-face { font-family: "IBM Plex Sans"; src: url("fonts/${name}") format("woff2"); font-weight: ${w}; font-display: swap;${sub === "latin-ext" ? ` unicode-range: ${EXT_RANGE};` : ""} }`,
      );
    }
  }
  await writeFile(`${outDir}/body-font.css`, `/* IBM Plex Sans - SIL Open Font License 1.1 */\n${faces.join("\n")}\n`);
}

async function copyStatic() {
  const manifest = JSON.parse(await readFile("static/manifest.json", "utf8"));
  manifest.version = pkg.version;
  if (TEST) {
    manifest.name = "Fillwright (test build)";
    manifest.host_permissions = ["<all_urls>"];
  }
  await writeFile(`${OUT}/manifest.json`, JSON.stringify(manifest, null, 2));
  await cp("static/icons", `${OUT}/icons`, { recursive: true });
  for (const f of [
    "src/popup/popup.html", "src/popup/popup.css",
    "src/onboarding/onboarding.html", "src/onboarding/onboarding.css",
    "src/options/options.html", "src/options/options.css",
    "src/demo/demo.html", "src/demo/demo.css",
    "src/ui/base.css", "src/ui/pages.css",
  ]) {
    await cp(f, `${OUT}/${path.basename(f)}`);
  }
  const fonts = {
    "plex-sans-400": "ibm-plex-sans/files/ibm-plex-sans-latin-400-normal",
    "plex-sans-400-ext": "ibm-plex-sans/files/ibm-plex-sans-latin-ext-400-normal",
    "plex-sans-500": "ibm-plex-sans/files/ibm-plex-sans-latin-500-normal",
    "plex-sans-500-ext": "ibm-plex-sans/files/ibm-plex-sans-latin-ext-500-normal",
    "plex-sans-600": "ibm-plex-sans/files/ibm-plex-sans-latin-600-normal",
    "plex-sans-600-ext": "ibm-plex-sans/files/ibm-plex-sans-latin-ext-600-normal",
  };
  await mkdir(`${OUT}/fonts`, { recursive: true });
  await displayFont(OUT);
  for (const [name, src] of Object.entries(fonts)) {
    const from = `node_modules/@fontsource/${src}.woff2`;
    if (!existsSync(from)) throw new Error(`Missing font ${from}`);
    await cp(from, `${OUT}/fonts/${name}.woff2`);
  }
}

async function buildSite() {
  const SITE = "site";
  await rm(SITE, { recursive: true, force: true });
  await mkdir(`${SITE}/assets`, { recursive: true });
  await build({ ...common, minify: true, entryPoints: ["src/landing/demo.ts"], format: "iife", outfile: `${SITE}/assets/fillwright-demo.js` });
  for (const f of ["index.html", "privacy.html"]) await cp(`landing/${f}`, `${SITE}/${f}`);
  await displayFont(`${SITE}/assets`);
  await bodyFont(`${SITE}/assets`);
  for (const s of [32, 512]) await cp(`static/icons/icon-${s}.png`, `${SITE}/assets/icon-${s}.png`);
  if (existsSync("landing/og.png")) await cp("landing/og.png", `${SITE}/assets/og.png`);
}

if (WATCH) {
  for (const c of configs) await (await context(c)).watch();
  await copyStatic();
  console.log(`watching → ${OUT}/`);
} else {
  await Promise.all(configs.map((c) => build(c)));
  await copyStatic();
  if (!TEST) await buildSite();
  console.log(`built ${OUT}/ (v${pkg.version}, ${locales.length} locales)${TEST ? "" : " + site/"}`);
}
