#!/usr/bin/env node
// Generates configs/branding/labs from configs/branding/twilight:
// hue-shifted icons (blue -> green) with a small flask badge, plus .ico/.icns.
// Usage (needs the repo's node_modules for sharp): node .labs/make-branding.mjs
import { mkdirSync, readdirSync, copyFileSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join, extname } from "node:path";
import sharp from "sharp";

const SRC = "configs/branding/twilight";
const DST = "configs/branding/labs";
const HUE = -80; // twilight blue (~225deg) -> green (~145deg), saturated pixels only
const DARKEN = 0.68; // green reads much lighter than blue at the same value
const ACCENT = "#2FA866";
const CREAM = "#F2F0E3";
const BADGE_MIN_SIZE = 48;
// Untouched: private-browsing art, document icons, installer bitmaps.
const KEEP = /^(about-logo-private|pbmode|document|wizWatermark|PrivateBrowsing|MacOSInstaller|firefox-wordmark|about-wordmark)/;

const badge = size =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
  <circle cx="79" cy="79" r="20" fill="${CREAM}" stroke="${ACCENT}" stroke-width="2.5"/>
  <path d="M74 66 h10 M76 66 v8 l-8 13 a2.5 2.5 0 0 0 2.2 3.8 h17.6 a2.5 2.5 0 0 0 2.2 -3.8 l-8 -13 v-8"
        fill="none" stroke="${ACCENT}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M71.5 82 h15 l3.3 5.4 a1.2 1.2 0 0 1 -1 1.8 h-19.6 a1.2 1.2 0 0 1 -1 -1.8 z" fill="${ACCENT}"/>
</svg>`);

// Rotates the hue of saturated pixels only, so the cream rings keep their color.
function shiftHue(data) {
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (max == 0 || d / max < 0.3) continue;
    let h = max == r ? ((g - b) / d) % 6 : max == g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (((h * 60 + HUE) % 360) + 360) % 360;
    const c = d, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = min;
    const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
      : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    data[i] = Math.round((r1 + m) * 255 * DARKEN);
    data[i + 1] = Math.round((g1 + m) * 255 * DARKEN);
    data[i + 2] = Math.round((b1 + m) * 255 * DARKEN);
  }
  return data;
}

async function recolor(src, dst, withBadge) {
  const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const raw = { raw: { width: info.width, height: info.height, channels: 4 } };
  let out = sharp(shiftHue(data), raw);
  if (withBadge && info.width >= BADGE_MIN_SIZE) {
    out = sharp(await out.png().toBuffer()).composite([{ input: badge(info.width) }]);
  }
  await out.png().toFile(dst);
}

// ICO/ICNS containers with PNG payloads (supported by Windows Vista+ / macOS 10.7+).
function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map(p => p.data)]);
}

function icns(chunks) {
  const parts = chunks.map(({ type, data }) => {
    const h = Buffer.alloc(8);
    h.write(type, 0, "ascii");
    h.writeUInt32BE(data.length + 8, 4);
    return Buffer.concat([h, data]);
  });
  const h = Buffer.alloc(8);
  h.write("icns", 0, "ascii");
  h.writeUInt32BE(8 + parts.reduce((n, p) => n + p.length, 0), 4);
  return Buffer.concat([h, ...parts]);
}

const resized = (src, size) => sharp(src).resize(size, size).png().toBuffer();

rmSync(DST, { recursive: true, force: true });
mkdirSync(join(DST, "content"), { recursive: true });

for (const dir of ["", "content"]) {
  for (const name of readdirSync(join(SRC, dir), { withFileTypes: true })) {
    if (name.isDirectory()) continue;
    const src = join(SRC, dir, name.name);
    const dst = join(DST, dir, name.name);
    const ext = extname(name.name);
    if (KEEP.test(name.name) || ![".png", ".svg"].includes(ext)) {
      copyFileSync(src, dst);
    } else if (ext == ".svg") {
      writeFileSync(dst, readFileSync(src, "utf8").replaceAll(/#F76F53/gi, ACCENT));
    } else {
      await recolor(src, dst, !name.name.startsWith("VisualElements"));
    }
  }
}

const logo = join(DST, "logo1024.png");
const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const icoData = ico(await Promise.all(icoSizes.map(async size => {
  const own = join(DST, `logo${size}.png`);
  let data;
  try { data = readFileSync(own); } catch { data = await resized(logo, size); }
  return { size, data };
})));
writeFileSync(join(DST, "firefox.ico"), icoData);
writeFileSync(join(DST, "firefox64.ico"), icoData);

const mac = join(DST, "logo-mac.png");
const icnsTypes = { icp4: 16, icp5: 32, icp6: 64, ic07: 128, ic08: 256, ic09: 512, ic10: 1024 };
writeFileSync(join(DST, "firefox.icns"), icns(await Promise.all(
  Object.entries(icnsTypes).map(async ([type, size]) => ({ type, data: await resized(mac, size) }))
)));

// Overrides the configure.sh surfer generates from its template (brand-level configure vars).
writeFileSync(join(DST, "configure.sh"), `# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

MOZ_APP_DISPLAYNAME="Zen Labs"
MOZ_MACBUNDLE_ID="zen-labs"
`);

console.log(`Generated ${DST}`);
