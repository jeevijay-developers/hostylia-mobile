#!/usr/bin/env node
/**
 * English-only i18n check (owner decision D-EN, 2026-12-08: there is no second
 * locale, so the old en/hi parity idea becomes "every literal key resolves").
 *
 * Scans app/ and src/ for literal translation keys and fails when one is
 * missing from src/i18n/en.json:
 *   t("a.b"), t('a.b'), t(`a.b`) (no ${}), i18n.t("a.b"), i18nKey="a.b"
 * A key also resolves through i18next v4 plural forms (a.b_one, a.b_other, ...).
 * Dynamic keys (template literals with ${}) cannot be checked statically and
 * are skipped. Also fails if a non-English locale file reappears in src/i18n.
 *
 * Usage: node scripts/check-i18n-keys.mjs
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const i18nDir = join(root, "src", "i18n");
const en = JSON.parse(readFileSync(join(i18nDir, "en.json"), "utf8"));

const PLURAL_SUFFIXES = ["", "_zero", "_one", "_two", "_few", "_many", "_other"];

function lookup(key) {
  let node = en;
  for (const part of key.split(".")) {
    if (node === null || typeof node !== "object" || !(part in node)) return undefined;
    node = node[part];
  }
  return node;
}

function resolves(key) {
  return PLURAL_SUFFIXES.some((suffix) => typeof lookup(key + suffix) === "string");
}

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts")) out.push(full);
  }
  return out;
}

// t( / i18n.t( followed by a quoted literal; `\bt\(` avoids matching e.g. "set(".
const CALL_RE = /(?:\bi18n\.t|(?<![\w$.])t)\(\s*(["'`])([^"'`\n]+?)\1/g;
const TRANS_RE = /\bi18nKey=\s*["']([^"'\n]+)["']/g;
const KEY_SHAPE = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_-]+)+$/;

const files = [...walk(join(root, "app"), []), ...walk(join(root, "src"), [])];
const missing = [];
let checked = 0;

for (const file of files) {
  const source = readFileSync(file, "utf8");
  const found = [];
  for (const m of source.matchAll(CALL_RE)) {
    if (m[1] === "`" && m[2].includes("${")) continue;
    found.push({ key: m[2], index: m.index });
  }
  for (const m of source.matchAll(TRANS_RE)) found.push({ key: m[1], index: m.index });
  for (const { key, index } of found) {
    if (!KEY_SHAPE.test(key)) continue; // not a dotted i18n key (e.g. a plain string helper)
    checked += 1;
    if (!resolves(key)) {
      const line = source.slice(0, index).split("\n").length;
      missing.push(`${relative(root, file)}:${line}  ${key}`);
    }
  }
}

const extraLocales = readdirSync(i18nDir).filter((n) => n.endsWith(".json") && n !== "en.json");

if (extraLocales.length > 0) {
  console.error(`English only (D-EN): unexpected locale file(s) in src/i18n: ${extraLocales.join(", ")}`);
}
if (missing.length > 0) {
  console.error(`${missing.length} literal i18n key(s) missing from src/i18n/en.json:`);
  for (const m of missing) console.error(`  ${m}`);
}
if (extraLocales.length > 0 || missing.length > 0) process.exit(1);
console.log(`i18n: ${checked} literal keys in ${files.length} files all resolve in en.json (English only).`);
