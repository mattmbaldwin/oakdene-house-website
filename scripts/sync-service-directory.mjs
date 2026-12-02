// Rebuilds src/content/oakdene-service-directory.json from the HubEasy service directory, the single source for
// Oakdene's directory (decision 7 Nov 2026). HubEasy publishes a read-only feed of the services marked
// "Show on website", each under its organisation; this script reshapes it into the file the site already reads.
//
// Run by .github/workflows/sync-service-directory.yml every 30 minutes.
//
// Usage:
//   node scripts/sync-service-directory.mjs                 # reads the HubEasy feed (HUBEASY_FEED_URL, or the default below)
//   node scripts/sync-service-directory.mjs --from <file>   # reads a saved feed document instead (for testing)
//   add --check to report whether the file would change, without writing it
import { readFile, writeFile } from 'node:fs/promises';
import { distanceKm, findPlace } from '../src/lib/geo.mjs';

const FILE = new URL('../src/content/oakdene-service-directory.json', import.meta.url);
const FEED = process.env.HUBEASY_FEED_URL || 'https://oakdene.hubeasy.com.au/api/public-directory.php';

const args = process.argv.slice(2);
const fromFile = args.includes('--from') ? args[args.indexOf('--from') + 1] : null;
const checkOnly = args.includes('--check');

async function feed() {
  if (fromFile) return JSON.parse(await readFile(fromFile, 'utf8'));
  const r = await fetch(FEED, { headers: { Accept: 'application/json', 'User-Agent': 'oakdene-website-directory-sync' } });
  if (!r.ok) throw new Error(`${r.status} from ${FEED}: ${(await r.text()).slice(0, 300)}`);
  const doc = await r.json();
  if (!doc || !Array.isArray(doc.organisations)) throw new Error('the feed did not return a directory document');
  return doc;
}

// Logos drawn in white on a transparent background, which vanish on a white tile, so the card shows them on the dark
// teal one. HubEasy decides this in the browser (OrgLogo.needsDarkBox in js/org-logo.js); the website cannot, because
// the logos are on another site and the browser will not let a page read another site's pixels. This list is the
// same rule run once over HubEasy's org-logos/ folder (2 Dec 2026). A logo added later gets the white tile until the
// list is rerun.
const DARK_LOGOS = new Set(JSON.parse(await readFile(new URL('./org-logo-dark.json', import.meta.url), 'utf8')));

// The organisation's logo as served by HubEasy, only when it is an image in HubEasy's org-logos/ folder.
function logoOf(org) {
  const url = blank(org.logo);
  if (!url) return { logo: null, logoDark: false };
  try {
    const u = new URL(url), feed = new URL(FEED);
    const path = u.pathname.replace(/^\//, '');
    if (u.protocol !== 'https:' || u.host !== feed.host || !/^org-logos\/[A-Za-z0-9][A-Za-z0-9._-]*\.(png|jpe?g|svg|webp|gif|avif)$/i.test(path)) {
      return { logo: null, logoDark: false };
    }
    return { logo: u.href, logoDark: DARK_LOGOS.has(path) };
  } catch {
    return { logo: null, logoDark: false };
  }
}

// ── Map positions ────────────────────────────────────────────────────────────────────────────────────────────────
// Each service with an address or suburb gets a position for the directory's "near" search and map. Street addresses
// are looked up once with OpenStreetMap's Nominatim service and kept in scripts/directory-geocode-cache.json, so a
// run only asks about addresses it has not seen (at most GEOCODE_LIMIT per run, one a second, as Nominatim's usage
// policy asks). An address that can't be found falls back to the middle of its suburb (public/data/nsw-places.json)
// and is marked approximate.
const CACHE = new URL('./directory-geocode-cache.json', import.meta.url);
const PLACES = JSON.parse(await readFile(new URL('../public/data/nsw-places.json', import.meta.url), 'utf8')).places;
const GEOCODE_LIMIT = Number(process.env.GEOCODE_LIMIT ?? 40);
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const UA = 'oakdene-house-website directory sync (+https://www.oakdenehouse.org.au/service-directory/)';
let cache = {};
try { cache = JSON.parse(await readFile(CACHE, 'utf8')); } catch { /* first run */ }
let lookups = 0, lastLookup = 0;
const round = (n) => Math.round(n * 1e5) / 1e5;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The suburb's middle, from the suburb and postcode HubEasy holds.
function suburbPoint(suburb, postcode) {
  const sub = String(suburb ?? '').split(/[;,/]| and /)[0].trim();
  const p = findPlace([sub, postcode].filter(Boolean).join(' '), PLACES) ?? (sub ? findPlace(sub, PLACES) : null)
    ?? (postcode ? findPlace(String(postcode), PLACES) : null);
  return p ? { lat: p.lat, lng: p.lng } : null;
}

// "Shop 24, 178 Queen St" → "178 Queen St"; "6/140-142 Henry Street" → "140 Henry Street". Nominatim knows streets
// and house numbers, not suites, levels or shops.
export function streetPart(address) {
  const parts = String(address).split(/[,;]/).map((p) => p.trim()).filter(Boolean);
  let s = parts.find((p) => /\d+[a-z]?(-\d+[a-z]?)?\s+[a-z]/i.test(p.replace(/^\d+[a-z]?\s*\//i, ''))
    && !/^(level|lvl|suite|ste|shop|unit|floor|building|bldg)\b/i.test(p)) ?? parts[0] ?? '';
  s = s.replace(/^(level|lvl|suite|ste|shop|unit|floor)\s+\S+\s*/i, '').replace(/^\d+[a-z]?\s*\/\s*/i, '');
  return s.replace(/^(\d+[a-z]?)\s*-\s*\d+[a-z]?\b/i, '$1').replace(/^(\d+)\s+\d+\s+(?=[a-z])/i, '$1 ').trim();
}

async function lookupAddress(address, suburb, postcode) {
  const wait = 1100 - (Date.now() - lastLookup);
  if (wait > 0) await sleep(wait);
  lastLookup = Date.now();
  lookups++;
  const q = new URLSearchParams({ street: streetPart(address), city: suburb ?? '', postalcode: postcode ?? '', state: 'New South Wales',
    countrycodes: 'au', format: 'jsonv2', limit: '1' });
  const r = await fetch(`${NOMINATIM}?${q}`, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!r.ok) throw new Error(`Nominatim ${r.status}`);
  const [hit] = await r.json();
  return hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
}

/** { lat, lng, approx } for a service, or null when HubEasy has neither an address nor a suburb we can place. */
async function geoFor(loc) {
  const address = blank(loc.address), suburb = blank(loc.suburb), postcode = blank(loc.postcode);
  const area = suburbPoint(suburb, postcode);
  // Only street addresses are worth looking up ("Level 2, 45 Smith St"); "Liverpool Hospital" alone is not.
  if (!address || !/\d/.test(address)) return area ? { ...area, approx: true } : null;
  const key = [address, suburb, postcode].map((v) => String(v ?? '').toLowerCase()).join('|');
  if (!(key in cache) && lookups < GEOCODE_LIMIT) {
    try {
      const hit = await lookupAddress(address, suburb, postcode);
      // A match more than 20 km from the suburb is a different street of the same name: ignore it.
      cache[key] = hit && (!area || distanceKm(area, hit) < 20) ? { lat: round(hit.lat), lng: round(hit.lng) } : { miss: true };
    } catch (e) {
      console.warn(`::warning::address lookup failed, will retry next run: ${e.message}`);
    }
  }
  const c = cache[key];
  if (c && !c.miss) return { lat: c.lat, lng: c.lng, approx: false };
  return area ? { ...area, approx: true } : null;
}

const blank = v =>(v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) ? null : (typeof v === 'string' ? v.trim() : v);

function toService(org, svc) {
  // A service's own accounts win (Carer Gateway's page is not The Benevolent Society's); otherwise the organisation's.
  const own = svc.social && Object.keys(svc.social).length ? svc.social : (org.social || {});
  const social = {};
  for (const k of ['facebook', 'instagram', 'linkedin', 'x', 'youtube', 'tiktok']) if (blank(own[k])) social[k] = blank(own[k]);
  // A service with its own ABN is a local charity within a network (a Lifeline centre): its ABN and ACNC link win
  // as one set. HubEasy only sends a service's identifiers where they differ from its organisation's (stage s95).
  const svcId = svc.identifiers || {};
  const id = blank(svcId.abn) ? svcId : (org.identifiers || {});
  const c = svc.contact || {}, l = svc.location || {}, f = svc.flags || {};
  return {
    serviceName: blank(svc.name),
    organisation: blank(org.name),
    ...logoOf(org),
    category: blank(svc.category),
    categoryGroup: blank(svc.categoryGroup),
    serviceType: blank(svc.serviceType),
    // What the service does and who it is for, written for the public in HubEasy (2 Dec 2026).
    description: blank(svc.description),
    contact: { phone: blank(c.phone), email: blank(c.email), website: blank(c.website) },
    social,
    location: { suburb: blank(l.suburb), lga: blank(l.lga), coverage: blank(l.coverage) },
    identifiers: { abn: blank(id.abn), acncLink: blank(id.acncLink) },
    flags: { aod: !!f.aod, legal: !!f.legal },
    listedIn: blank(svc.listedIn)
  };
}

const sydneyDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(d);

function recount(list, keyOf, nameKey = 'name') {
  // Keep existing entries (and their descriptions) in order; refresh counts; append new values at the end.
  const counts = new Map();
  for (const k of keyOf) counts.set(k, (counts.get(k) || 0) + 1);
  const seen = new Set(list.map(x => x[nameKey]));
  const out = list.map(x => ({ ...x, count: counts.get(x[nameKey]) || 0 }));
  for (const [k, c] of counts) if (!seen.has(k)) out.push({ [nameKey]: k, count: c });
  return out;
}

async function main() {
  const doc0 = await feed();
  const all = doc0.organisations.flatMap(org => (org.services || []).map(svc => ({
    verified: svc.updatedAt ? sydneyDate(new Date(String(svc.updatedAt).replace(' ', 'T'))) : null, s: toService(org, svc),
    loc: svc.location || {} })));
  // One at a time: new addresses are looked up at Nominatim's pace.
  for (const r of all) r.s.geo = await geoFor(r.loc);
  if (lookups) console.log(`Looked up ${lookups} new address(es); ${Object.keys(cache).length} in the cache.`);
  // One entry per line, sorted, so the file's history shows which addresses changed.
  const cacheText = '{\n' + Object.keys(cache).sort().map((k) => `${JSON.stringify(k)}: ${JSON.stringify(cache[k])}`).join(',\n') + '\n}\n';
  if (!checkOnly) await writeFile(CACHE, cacheText);
  // The site groups and filters on these; a published service without them is reported, not shown.
  const incomplete = all.filter(r => !(r.s.serviceName && r.s.categoryGroup && r.s.category && r.s.serviceType && r.s.location.coverage));
  for (const r of incomplete) console.warn(`::warning::not shown (needs website group, category, type and coverage in HubEasy): ${r.s.serviceName}`);
  const rows = all.filter(r => !incomplete.includes(r));
  rows.sort((a, b) => a.s.serviceName.localeCompare(b.s.serviceName));
  const services = rows.map(r => r.s);
  if (services.length < 50) throw new Error(`refusing to publish only ${services.length} services (expected about 300): check the HubEasy feed`);

  const before = await readFile(FILE, 'utf8');
  const doc = JSON.parse(before);
  // Compare ignoring key order, and reuse the existing entry for every unchanged service so diffs show only real edits.
  const canon = o => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v)) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => x.localeCompare(y))) : v);
  const pool = new Map();
  for (const o of doc.services) { const c = canon(o); if (!pool.has(c)) pool.set(c, []); pool.get(c).push(o); }
  for (let i = 0; i < services.length; i++) { const hit = pool.get(canon(services[i])); if (hit && hit.length) services[i] = hit.shift(); }
  const servicesChanged = JSON.stringify(doc.services) !== JSON.stringify(services);

  // Category groups: keep the group order, refresh counts and the categories mapped into each group.
  doc.categoryGroups = doc.categoryGroups.map(g => {
    const mine = services.filter(s => s.categoryGroup === g.name);
    const extra = [...new Set(mine.map(s => s.category))].filter(c => !g.mappedCategories.includes(c)).sort((a, b) => a.localeCompare(b));
    return { ...g, mappedCategories: [...g.mappedCategories, ...extra], count: mine.length };
  });
  for (const name of new Set(services.map(s => s.categoryGroup))) if (!doc.categoryGroups.some(g => g.name === name)) {
    const mine = services.filter(s => s.categoryGroup === name);
    doc.categoryGroups.push({ name, mappedCategories: [...new Set(mine.map(s => s.category))].sort(), count: mine.length });
  }
  doc.coverageTiers = recount(doc.coverageTiers, services.map(s => s.location.coverage));
  doc.lgaTiers = recount(doc.lgaTiers, services.map(s => s.location.lga ?? '<empty>'));

  const latestVerified = rows.map(r => r.verified).filter(Boolean).sort().pop();
  doc.meta = { ...doc.meta, totalServices: services.length,
    lastVerified: [doc.meta.lastVerified, latestVerified].filter(Boolean).sort().pop() };
  if (servicesChanged) Object.assign(doc.meta, { generatedAt: sydneyDate(), source: 'HubEasy service directory, synced automatically' });
  doc.services = services;

  const after = JSON.stringify(doc, null, 2);
  if (after === before) { console.log(`No change: ${services.length} services already match the list.`); return; }
  const changed = servicesChanged ? `${services.length} services` : 'counts only (services unchanged)';
  if (checkOnly) { console.log(`Would update: ${changed}.`); process.exitCode = 2; return; }
  await writeFile(FILE, after);
  console.log(`Updated ${FILE.pathname}: ${changed}.`);
}

main().catch(e => { console.error('Sync failed:', e.message); process.exit(1); });
