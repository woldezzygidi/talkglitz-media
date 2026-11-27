/**
 * Turns the original WordPress photos into web copies for the archive:
 * WebP, at most 1200px wide, same folder layout, ".webp" added to the name
 * (2019/01/photo.jpg -> 2019/01/photo.jpg.webp).
 *
 *   node tools/photos-resize.mjs <originals dir> <output dir>
 */
import { readdirSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(join(process.cwd(), 'archive', 'package.json'));
const sharp = require('sharp');
const [src, out] = process.argv.slice(2);

const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    statSync(p).isDirectory() ? walk(p) : files.push(p);
  }
})(src);

let ok = 0, bad = 0, bytes = 0;
const queue = files.slice();
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const f = queue.shift();
    const to = join(out, `${relative(src, f)}.webp`);
    mkdirSync(dirname(to), { recursive: true });
    try {
      const info = await sharp(f, { animated: false, failOn: 'none' })
        .rotate()
        .resize({ width: 1200, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 78 })
        .toFile(to);
      ok++; bytes += info.size;
    } catch (e) {
      bad++;
      console.log(`skip ${relative(src, f)}: ${e.message}`);
    }
  }
}));
console.log(`Resized ${ok} photos (${(bytes / 1e6).toFixed(0)} MB), ${bad} unreadable`);
