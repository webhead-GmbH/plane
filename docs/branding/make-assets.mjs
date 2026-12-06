// Draws the webhead icons from the artwork on webhead.at: favicons, app icons, the link-preview image and the email logos.
//
// Run it from anywhere, with `sharp` installed where Node can find it (for example `pnpm dlx` into a scratch folder
// and `SHARP_DIR=<that folder>/node_modules/sharp node docs/branding/make-assets.mjs`). It rewrites the files below
// in place, so look at `git diff --stat` afterwards. The README next to it says what each of them is for.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const require = createRequire(import.meta.url);
const sharp = require(process.env.SHARP_DIR ?? "sharp");

const TILE = "#101010",
  BODY = "#e5e5e4",
  LIMB = "#cececd",
  EYE = "#319b80";
const webbie = (withShadow) => `
  <path fill="${BODY}" d="M555.09,379.91c0,141.66-114.84,256.5-256.5,256.5S42.08,521.58,42.08,379.91,156.93,123.41,298.59,123.41s256.5,114.84,256.5,256.5"/>
  <path fill="${TILE}" d="M489.75,287.11c0,69.57-87.23,125.97-194.82,125.97s-194.82-56.4-194.82-125.97,87.23-125.97,194.82-125.97,194.82,56.4,194.82,125.97"/>
  <path fill="${EYE}" d="M258.3,278.32c0,8.09-6.56,14.65-14.65,14.65s-14.65-6.56-14.65-14.65,6.56-14.65,14.65-14.65,14.65,6.56,14.65,14.65"/>
  <path fill="${EYE}" d="M366.7,278.32c0,8.09-6.56,14.65-14.65,14.65s-14.65-6.56-14.65-14.65,6.56-14.65,14.65-14.65,14.65,6.56,14.65,14.65"/>
  <path fill="${LIMB}" d="M349.12,49.8c0,27.51-22.3,49.8-49.8,49.8s-49.8-22.3-49.8-49.8S271.81,0,299.32,0s49.8,22.3,49.8,49.8"/>
  <path fill="${LIMB}" d="M134.61,465.08c32.36,56.05,34.17,115.59,4.04,132.98s-80.78-13.94-113.14-69.99-34.17-115.59-4.04-132.98c30.13-17.39,80.78,13.94,113.14,69.99"/>
  <path fill="${LIMB}" d="M457.91,465.42c-32.36,56.05-34.17,115.59-4.04,132.98s80.78-13.94,113.14-69.99,34.17-115.59,4.04-132.98c-30.13-17.39-80.78,13.94-113.14,69.99"/>
  ${withShadow ? '<path fill="#000" d="M471.17,726.55c0,23.46-76.73,42.48-171.39,42.48s-171.38-19.02-171.38-42.48,76.73-42.48,171.38-42.48,171.39,19.02,171.39,42.48"/>' : ""}`;

// the wordmark as drawn on webhead.at (viewBox 0 0 1000 170)
const WORDMARK = readFileSync(resolve(HERE, "wordmark-paths.txt"), "utf8");

// The favicon and the app icons: Webbie as a stopwatch, drawn like the team avatars on webhead.at (Webbie and one
// green thing). The antenna becomes the crown, a green ring is a timer that is running. webhead.at's own tab shows
// Webbie on a black disc, and the two could not be told apart; this one also says what the instance is for.
// Drawn in a 100 box with no background; the eyes are larger than the artwork's so they survive 16 px.
const RING = "#40b191",
  EYE_BRIGHT = "#4fd1a8";
const stopwatch = () => {
  const cx = 50,
    cy = 58,
    R = 29;
  return `
  <rect x="45" y="5" width="10" height="9" fill="${LIMB}"/>
  <rect x="37" y="0.5" width="26" height="8" rx="4" fill="${LIMB}"/>
  <rect x="79" y="18.5" width="10" height="7" rx="2.5" transform="rotate(45 84 22)" fill="${LIMB}"/>
  <circle cx="50" cy="56" r="40" fill="none" stroke="${LIMB}" stroke-width="7" opacity="0.55"/>
  <path d="M50 16 A40 40 0 1 1 10 56" fill="none" stroke="${RING}" stroke-width="8" stroke-linecap="round"/>
  <circle cx="${cx}" cy="${cy}" r="${R}" fill="${BODY}"/>
  <ellipse cx="${cx}" cy="${cy - 0.362 * R}" rx="${0.76 * R}" ry="${0.491 * R}" fill="${TILE}"/>
  <circle cx="${cx - 0.21 * R}" cy="${cy - 0.39 * R}" r="${0.11 * R}" fill="${EYE_BRIGHT}"/>
  <circle cx="${cx + 0.21 * R}" cy="${cy - 0.39 * R}" r="${0.11 * R}" fill="${EYE_BRIGHT}"/>`;
};
// in a browser tab: the stopwatch alone, on whatever the tab bar is
const favicon = (size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">${stopwatch()}</svg>`;
// on a home screen: on webhead's dark, small enough for the platforms that cut app icons to a circle
const appIcon = (size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><rect width="100" height="100" fill="${TILE}"/><g transform="translate(19 18.85) scale(0.62)">${stopwatch()}</g></svg>`;
const lockup = (ink, height) => {
  const width = Math.round((1216 / 280) * height);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 1216 280"><rect width="280" height="280" rx="62" fill="${TILE}"/><g transform="translate(53.9 47.6) scale(0.2904)">${webbie(false)}</g><g fill="${ink}" transform="translate(316 63.5) scale(0.9)">${WORDMARK}</g></svg>`;
};

const out = (rel, buf) => {
  const p = resolve(ROOT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, buf);
  console.log("wrote", rel, buf.length);
};
const png = (svg) => sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();

// ICO with PNG images inside, which every current browser reads
function ico(images) {
  const head = Buffer.alloc(6);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const dir = [],
    data = [];
  for (const { size, buf } of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(buf.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += buf.length;
    dir.push(e);
    data.push(buf);
  }
  return Buffer.concat([head, ...dir, ...data]);
}

const tabPng = (n) => png(favicon(n));
const homePng = (n) => png(appIcon(n));
const fav = { 16: await tabPng(16), 32: await tabPng(32), 48: await tabPng(48) };
const icoBuf = ico([
  { size: 16, buf: fav[16] },
  { size: 32, buf: fav[32] },
  { size: 48, buf: fav[48] },
]);
const apple = await homePng(180),
  a192 = await homePng(192),
  a348 = await homePng(348),
  a512 = await homePng(512);

for (const app of ["web", "admin", "space"]) {
  out(`apps/${app}/app/assets/favicon/favicon-16x16.png`, fav[16]);
  out(`apps/${app}/app/assets/favicon/favicon-32x32.png`, fav[32]);
  out(`apps/${app}/app/assets/favicon/favicon.ico`, icoBuf);
  out(`apps/${app}/app/assets/favicon/apple-touch-icon.png`, apple);
  out(`apps/${app}/public/favicon/android-chrome-192x192.png`, a192);
  out(`apps/${app}/public/favicon/android-chrome-512x512.png`, a512);
}
out("apps/web/app/assets/icons/icon-180x180.png", apple);
out("apps/web/app/assets/icons/icon-512x512.png", a512);
out("apps/web/public/icons/icon-192x192.png", a192);
out("apps/web/public/icons/icon-348x348.png", a348);
out("apps/web/public/icons/icon-512x512.png", a512);

// the link preview: Webbie, with its shadow, beside the wordmark, on webhead's dark
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${TILE}"/>
  <circle cx="330" cy="300" r="250" fill="${EYE}" fill-opacity="0.10"/>
  <g transform="translate(150 70) scale(0.72)">${webbie(true).replace('fill="#000" d="M471', 'fill="#000" fill-opacity="0.55" d="M471')}</g>
  <g fill="#ffffff" transform="translate(600 245) scale(0.5)">${WORDMARK}</g>
  <rect x="604" y="345" width="120" height="8" rx="4" fill="${EYE}"/>
</svg>`;
out("apps/web/app/assets/og-image.png", await png(og));

// the logos the emails show, at twice the size they are displayed at
out("apps/web/public/brand/webhead-logo-on-dark.png", await png(lockup("#ffffff", 140)));
out("apps/web/public/brand/webhead-logo-on-light.png", await png(lockup("#101010", 140)));
out("apps/api/plane/static/logos/Logo.png", await png(lockup("#101010", 280)));
