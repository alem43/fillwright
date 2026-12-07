// Build: node build.mjs [--test] [--watch]
import { build, context } from "esbuild";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const TEST = process.argv.includes("--test");
const WATCH = process.argv.includes("--watch");
const OUT = TEST ? "dist-test" : "dist";
const pkg = JSON.parse(await readFile("package.json", "utf8"));

// Locale list comes from the shared country table (single source of truth).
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

/**
 * Display font (Lovika): drop the licensed files into static/fonts/ (any name containing "lovika",
 * .woff2/.woff/.otf/.ttf). Without them, display-font.css is empty and Plex Sans is used.
 */
async function displayFont(outDir, urlPrefix) {
  const dir = "static/fonts";
  const files = existsSync(dir) ? (await readdir(dir)).filter((f) => /lovika/i.test(f) && /\.(woff2?|otf|ttf)$/i.test(f)) : [];
  const fmt = { woff2: "woff2", woff: "woff", otf: "opentype", ttf: "truetype" };
  const rank = { woff2: 0, woff: 1, otf: 2, ttf: 3 };
  const faces = new Map();
  for (const f of files) {
    const ext = f.split(".").pop().toLowerCase();
    const weight = /black|heavy/i.test(f) ? 900 : /extrabold/i.test(f) ? 800 : /bold/i.test(f) ? 700 : /semibold/i.test(f) ? 600 : /medium/i.test(f) ? 500 : /light/i.test(f) ? 300 : 400;
    const style = /italic|oblique/i.test(f) ? "italic" : "normal";
    const key = `${weight}-${style}`;
    if (!faces.has(key)) faces.set(key, []);
    faces.get(key).push({ f, ext });
    await mkdir(`${outDir}/fonts`, { recursive: true });
    await cp(`${dir}/${f}`, `${outDir}/fonts/${f}`);
  }
  const css = [...faces.entries()]
    .map(([key, list]) => {
      const [weight, style] = key.split("-");
      const src = list
        .sort((a, b) => rank[a.ext] - rank[b.ext])
        .map(({ f, ext }) => `url("${urlPrefix}fonts/${encodeURI(f)}") format("${fmt[ext]}")`)
        .join(", ");
      return `@font-face { font-family: "Lovika"; src: ${src}; font-weight: ${weight}; font-style: ${style}; font-display: swap; }`;
    })
    .join("\n");
  await writeFile(`${outDir}/display-font.css`, css ? `${css}\n` : "/* Lovika not installed: falls back to Plex Sans. */\n");
  return files.length;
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
    "plex-mono-400": "ibm-plex-mono/files/ibm-plex-mono-latin-400-normal",
    "plex-mono-500": "ibm-plex-mono/files/ibm-plex-mono-latin-500-normal",
  };
  await mkdir(`${OUT}/fonts`, { recursive: true });
  const lovika = await displayFont(OUT, "");
  if (!lovika) console.log("note: Lovika font files not found in static/fonts/ — using Plex Sans fallback");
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
  await displayFont(`${SITE}/assets`, "");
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
