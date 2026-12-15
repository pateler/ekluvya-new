// Derives every brand raster from the REAL Ekluvya logo files (no redrawing): the mark is cropped from the
// horizontal lockup; icons are the mark padded on a square canvas. Run: node scripts/brand-assets.mjs
// shortcut: the masters are small PNGs (652×160, 224×229), so the 512px icon and og image are upscaled;
// replace with an SVG or ≥1024px master when the brand team supplies one.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const pub = path.resolve(import.meta.dirname, '../public');
const H = path.join(pub, 'images/ekluvya-logo-horizontal.png');
const out = (f) => path.join(pub, 'brand', f);
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

// The mark is the left block of the horizontal lockup: take the left 160px (its height) and trim the transparent edge.
const meta = await sharp(H).metadata();
const left = await sharp(H).extract({ left: 0, top: 0, width: Math.min(meta.height, meta.width), height: meta.height }).png().toBuffer();
const mark = await sharp(left).trim().png().toBuffer();
await sharp(mark).toFile(out('ekluvya-mark.png'));

const square = (size, pad = 0.1, background = CLEAR) =>
  sharp(mark)
    .resize(Math.round(size * (1 - pad * 2)), Math.round(size * (1 - pad * 2)), { fit: 'contain', background: CLEAR })
    .extend({ top: Math.round(size * pad), bottom: Math.round(size * pad), left: Math.round(size * pad), right: Math.round(size * pad), background })
    .resize(size, size)
    .png();
const png16 = await square(16, 0.04).toBuffer();
const png32 = await square(32, 0.04).toBuffer();
await sharp(png32).toFile(out('favicon-32.png'));
await sharp(png16).toFile(out('favicon-16.png'));
await square(180, 0.12, { r: 255, g: 255, b: 255, alpha: 1 }).toFile(out('apple-touch-icon.png'));
await square(192).toFile(out('icon-192.png'));
await square(512).toFile(out('icon-512.png'));

// favicon.ico with PNG entries (16, 32): ICONDIR + ICONDIRENTRY[] + images.
const images = [png16, png32];
const header = Buffer.alloc(6 + 16 * images.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = header.length;
images.forEach((img, i) => {
  const size = i === 0 ? 16 : 32;
  const e = 6 + i * 16;
  header.writeUInt8(size, e);
  header.writeUInt8(size, e + 1);
  header.writeUInt16LE(1, e + 4);
  header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(img.length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += img.length;
});
fs.writeFileSync(path.join(pub, 'favicon.ico'), Buffer.concat([header, ...images]));

// og/twitter image: the horizontal lockup centred on the light canvas colour (tokens: --ek-canvas #F6F4F1).
const lockup = await sharp(H).resize(900, null, { fit: 'inside' }).toBuffer();
await sharp({ create: { width: 1200, height: 630, channels: 4, background: { r: 246, g: 244, b: 241, alpha: 1 } } })
  .composite([{ input: lockup, gravity: 'centre' }])
  .png()
  .toFile(out('og-image.png'));

fs.writeFileSync(
  path.join(pub, 'manifest.webmanifest'),
  JSON.stringify(
    {
      name: 'Ekluvya',
      short_name: 'Ekluvya',
      start_url: '/',
      display: 'standalone',
      background_color: '#F6F4F1',
      theme_color: '#F6F4F1',
      icons: [
        { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    },
    null,
    2,
  ) + '\n',
);
console.log('brand assets written to public/brand, public/favicon.ico, public/manifest.webmanifest');
