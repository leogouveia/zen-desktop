#!/usr/bin/env node
// Applies the Zen Labs overlay to a checkout (idempotent):
//  - surfer.json: binaryName "zen-labs", brand "labs", no update host
//  - ./mozconfig (gitignored, appended last by surfer) from .labs/labs.mozconfig
//  - src/toolkit/moz-configure.patch: MOZ_APP_PROFILE default "zen-labs"
// Usage: node .labs/apply.mjs
import { readFileSync, writeFileSync, copyFileSync, existsSync } from "node:fs";

const surfer = JSON.parse(readFileSync("surfer.json", "utf8"));
// The Zen release this branch is based on (kept up to date by .labs/sync-upstream.sh).
const upstream = readFileSync(".labs/base", "utf8").trim();

surfer.binaryName = "zen-labs";
delete surfer.updateHostname;
surfer.brands.labs = {
  backgroundColor: surfer.brands.release.backgroundColor,
  brandShorterName: "Zen Labs",
  brandShortName: "Zen Labs",
  brandFullName: "Zen Labs",
  release: {
    displayVersion: upstream,
    github: { repo: "leogouveia/zen-desktop" },
  },
};
writeFileSync("surfer.json", JSON.stringify(surfer, null, 2) + "\n");

copyFileSync(".labs/labs.mozconfig", "mozconfig");

// Profile root (~/.config/zen-labs, %APPDATA%\\zen-labs, ~/Library/Application Support/zen-labs).
// MOZ_APP_PROFILE only accepts "implied" values, so swap the default Zen sets in its patch.
const PROFILE_PATCH = "src/toolkit/moz-configure.patch";
const patch = readFileSync(PROFILE_PATCH, "utf8");
const profileRe = /("MOZ_APP_PROFILE",\n\+    default=)"zen(?:-labs)?"/;
if (!profileRe.test(patch)) {
  console.error(`${PROFILE_PATCH}: MOZ_APP_PROFILE default not found; update .labs/apply.mjs`);
  process.exit(1);
}
writeFileSync(PROFILE_PATCH, patch.replace(profileRe, "$1\"zen-labs\""));

if (!existsSync("configs/branding/labs/logo.png")) {
  console.error("configs/branding/labs is missing; run: node .labs/make-branding.mjs");
  process.exit(1);
}
console.log(`Zen Labs overlay applied (based on Zen ${upstream}).`);
