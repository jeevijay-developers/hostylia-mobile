#!/usr/bin/env node
/**
 * Fails when /global.css and src/theme/tokens.ts (+ typography.ts) drift.
 *
 *   node scripts/check-theme-tokens.mjs
 *
 * Checks, for light and dark:
 * - every palette key has `--color-<kebab-key>` with the same value
 *   (except raw-only HeroUI keys),
 * - every HeroUI raw variable in `herouiVarMap` matches its palette key,
 * - no `--color-*` in global.css is missing from the palette,
 * - both variants declare exactly the same variables (Uniwind requirement),
 * - the `--text-*` type scale matches typography.ts,
 * - the native colours app.config.ts bakes into the build (notification tint,
 *   primaryColor, splash / adaptive-icon backgrounds) equal their tokens.
 *
 * Loads the .ts modules with Node's built-in type stripping (Node >= 22.18),
 * which is why tokens.ts and typography.ts must stay import-free.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Silence the "module type not specified" notice for the .ts imports.
process.removeAllListeners("warning");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (rel) => import(pathToFileURL(path.join(root, rel)).href);

const tokens = await load("src/theme/tokens.ts");
const typography = await load("src/theme/typography.ts");
const css = readFileSync(path.join(root, "global.css"), "utf8");

const kebab = (key) => key.replace(/([a-z])([A-Z0-9])/g, "$1-$2").toLowerCase();
const norm = (v) => String(v).trim().toLowerCase();

/** `--name: value;` pairs inside the `@variant <scheme> { … }` block. */
function variantVars(scheme) {
  const start = css.indexOf(`@variant ${scheme} {`);
  if (start < 0) throw new Error(`global.css has no @variant ${scheme} block`);
  let depth = 0;
  let end = start;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}") depth--;
    if (depth === 0) {
      end = i;
      break;
    }
  }
  const body = css.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, "");
  const vars = new Map();
  for (const m of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) vars.set(m[1], m[2]);
  return vars;
}

const errors = [];
const schemes = ["light", "dark"];
const varsByScheme = Object.fromEntries(schemes.map((s) => [s, variantVars(s)]));

for (const scheme of schemes) {
  const vars = varsByScheme[scheme];
  const p = tokens.palette[scheme];
  const expect = (name, key) => {
    const actual = vars.get(name);
    if (actual === undefined) errors.push(`[${scheme}] ${name} missing (tokens.${key} = ${p[key]})`);
    else if (norm(actual) !== norm(p[key]))
      errors.push(`[${scheme}] ${name} is ${actual}, tokens.${key} is ${p[key]}`);
  };

  const knownColorVars = new Set();
  for (const key of Object.keys(p)) {
    if (tokens.rawOnlyKeys.includes(key)) continue;
    const name = `--color-${kebab(key)}`;
    knownColorVars.add(name);
    expect(name, key);
  }
  for (const [name, key] of Object.entries(tokens.cssColorAliases)) {
    knownColorVars.add(name);
    expect(name, key);
  }
  for (const [name, key] of Object.entries(tokens.herouiVarMap)) expect(name, key);

  for (const name of vars.keys()) {
    if (name.startsWith("--color-") && !knownColorVars.has(name))
      errors.push(`[${scheme}] ${name} is in global.css but not in tokens.ts`);
  }
}

const [lightNames, darkNames] = schemes.map((s) => new Set(varsByScheme[s].keys()));
for (const n of lightNames) if (!darkNames.has(n)) errors.push(`${n} only in @variant light`);
for (const n of darkNames) if (!lightNames.has(n)) errors.push(`${n} only in @variant dark`);

for (const [variant, cls] of Object.entries(typography.typeClassName)) {
  const base = `--${cls}`; // "text-large-title" → "--text-large-title"
  const spec = typography.typeScale[variant];
  const pairs = [
    [base, `${spec.fontSize}px`],
    [`${base}--line-height`, `${spec.lineHeight}px`],
    [`${base}--font-weight`, spec.fontWeight],
  ];
  for (const [name, want] of pairs) {
    const m = css.match(new RegExp(`${name}\\s*:\\s*([^;]+);`));
    if (!m) errors.push(`${name} missing (typography.${variant})`);
    else if (norm(m[1]) !== norm(want)) errors.push(`${name} is ${m[1]}, typography.${variant} wants ${want}`);
  }
}

// app.config.ts cannot read CSS variables at build time; its hex constants
// must track the palette they copy.
const appConfig = readFileSync(path.join(root, "app.config.ts"), "utf8");
const APP_CONFIG_COLORS = [
  ["BRAND_TEAL", tokens.palette.light.primary, "palette.light.primary"],
  ["CANVAS", tokens.palette.light.background, "palette.light.background"],
  ["CANVAS_DARK", tokens.palette.dark.background, "palette.dark.background"],
];
for (const [name, want, source] of APP_CONFIG_COLORS) {
  const m = appConfig.match(new RegExp(`const ${name}\\s*=\\s*"([^"]+)"`));
  if (!m) errors.push(`app.config.ts: const ${name} not found`);
  else if (norm(m[1]) !== norm(want)) errors.push(`app.config.ts ${name} is ${m[1]}, ${source} is ${want}`);
}

if (errors.length > 0) {
  console.error(`Theme tokens out of sync (${errors.length}):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
const count = Object.keys(tokens.palette.light).length;
console.log(
  `Theme tokens in sync: ${count} palette keys x 2 schemes, ` +
    `${Object.keys(tokens.herouiVarMap).length} HeroUI vars, ` +
    `${Object.keys(typography.typeScale).length} text styles, ` +
    `${APP_CONFIG_COLORS.length} app.config.ts colours.`,
);
