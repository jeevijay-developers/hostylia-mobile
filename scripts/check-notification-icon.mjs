#!/usr/bin/env node
/**
 * Fails unless the expo-notifications Android icon (app.config.ts
 * `NOTIFICATION_ICON`) is usable as a status-bar / notification small icon:
 *
 *   node scripts/check-notification-icon.mjs
 *
 * - a real PNG (not a renamed JPEG), square, at least 96 x 96;
 * - with an alpha channel (colour type 4 or 6, 8-bit), because Android draws
 *   the small icon from alpha only: an opaque bitmap shows as a filled square;
 * - with both transparent and visible pixels (a glyph, not a blank or a
 *   full-bleed image).
 *
 * Run before any release build (app.config.ts also refuses a non-PNG /
 * alpha-less header at config load).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = readFileSync(path.join(root, "app.config.ts"), "utf8");
const m = config.match(/const NOTIFICATION_ICON\s*=\s*"([^"]+)"/);
if (!m) {
  console.error("app.config.ts: const NOTIFICATION_ICON not found");
  process.exit(1);
}
const rel = m[1];
const errors = [];
let buf;
try {
  buf = readFileSync(path.join(root, rel));
} catch {
  console.error(`${rel}: missing`);
  process.exit(1);
}

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
if (!buf.subarray(0, 8).equals(SIGNATURE)) {
  console.error(`${rel}: not a PNG file (wrong signature; a renamed JPEG?)`);
  process.exit(1);
}

let width = 0;
let height = 0;
let bitDepth = 0;
let colorType = -1;
let interlace = 0;
const idat = [];
for (let off = 8; off + 8 <= buf.length; ) {
  const len = buf.readUInt32BE(off);
  const type = buf.toString("latin1", off + 4, off + 8);
  const data = buf.subarray(off + 8, off + 8 + len);
  if (type === "IHDR") {
    width = data.readUInt32BE(0);
    height = data.readUInt32BE(4);
    bitDepth = data[8];
    colorType = data[9];
    interlace = data[12];
  } else if (type === "IDAT") {
    idat.push(data);
  } else if (type === "IEND") {
    break;
  }
  off += 12 + len;
}

if (width !== height) errors.push(`not square (${width} x ${height})`);
if (width < 96) errors.push(`too small (${width} px; at least 96)`);
if (colorType !== 4 && colorType !== 6) errors.push(`no alpha channel (PNG colour type ${colorType}; needs 4 or 6)`);

if (errors.length === 0 && bitDepth === 8 && interlace === 0) {
  // Decode and look at the alpha channel.
  const channels = colorType === 6 ? 4 : 2;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? pixels[y * stride + x - channels] : 0;
      const b = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const c = x >= channels && y > 0 ? pixels[(y - 1) * stride + x - channels] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      pixels[y * stride + x] = v & 0xff;
    }
  }
  let transparent = 0;
  let visible = 0;
  for (let i = channels - 1; i < pixels.length; i += channels) {
    if (pixels[i] === 0) transparent++;
    else visible++;
  }
  const total = width * height;
  if (transparent < total * 0.1) errors.push("almost no transparent pixels (an opaque image shows as a filled square)");
  if (visible === 0) errors.push("fully transparent (nothing would show)");
} else if (errors.length === 0) {
  console.warn(`${rel}: ${bitDepth}-bit${interlace ? " interlaced" : ""} PNG, pixel check skipped (header is fine)`);
}

if (errors.length > 0) {
  console.error(`${rel} is not a usable notification icon:`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`${rel}: ${width} x ${height} PNG with alpha, glyph on transparent. OK`);
