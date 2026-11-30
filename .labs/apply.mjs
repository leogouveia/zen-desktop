#!/usr/bin/env node
// Applies the Zen Labs overlay to a checkout (idempotent):
//  - surfer.json: binaryName "zen-labs", brand "labs", no update host
//  - ./mozconfig (gitignored, appended last by surfer) from .labs/mozconfig
// Usage: node .labs/apply.mjs
import { readFileSync, writeFileSync, copyFileSync, existsSync } from "node:fs";

const surfer = JSON.parse(readFileSync("surfer.json", "utf8"));
const upstream = surfer.brands.release.release.displayVersion;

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

copyFileSync(".labs/mozconfig", "mozconfig");

if (!existsSync("configs/branding/labs/logo.png")) {
  console.error("configs/branding/labs is missing; run: node .labs/make-branding.mjs");
  process.exit(1);
}
console.log(`Zen Labs overlay applied (based on Zen ${upstream}).`);
