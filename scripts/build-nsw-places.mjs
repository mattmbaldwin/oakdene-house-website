// Builds public/data/nsw-places.json, the suburb and postcode list the service directory uses to turn what a visitor
// types ("Fairfield" or "2165") into a map position, and the sync uses when a service's street address can't be found.
// Source: the GeoNames postal code file for Australia (https://download.geonames.org/export/zip/AU.zip), licensed
// CC BY 4.0, credited on the directory page. Rerun only to refresh the list:
//   node scripts/build-nsw-places.mjs /path/to/AU.txt
import { readFile, writeFile } from 'node:fs/promises';

const src = process.argv[2];
if (!src) throw new Error('usage: node scripts/build-nsw-places.mjs /path/to/AU.txt');
const seen = new Set();
const places = [];
for (const line of (await readFile(src, 'utf8')).split('\n')) {
  const f = line.split('\t');
  if (f[4] !== "NSW" || !/^2\d{3}$/.test(f[1])) continue; // street postcodes only (1xxx are PO boxes)
  const name = f[2].trim();
  const lat = Math.round(Number(f[9]) * 1e4) / 1e4, lng = Math.round(Number(f[10]) * 1e4) / 1e4;
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
  const key = `${name.toLowerCase()}|${f[1]}`;
  if (seen.has(key)) continue;
  seen.add(key);
  places.push([name, f[1], lat, lng]);
}
places.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
const doc = { source: 'GeoNames postal codes (geonames.org), CC BY 4.0', fields: ['suburb', 'postcode', 'lat', 'lng'], places };
await writeFile(new URL('../public/data/nsw-places.json', import.meta.url), JSON.stringify(doc));
console.log(`${places.length} NSW places written.`);
