// Distance and place lookup for the service directory's "near" search. Shared by the page script (in the browser),
// the directory sync (scripts/sync-service-directory.mjs) and the tests, so it is plain JavaScript with no imports.
// Places come from public/data/nsw-places.json: [suburb, postcode, lat, lng] rows (GeoNames, CC BY 4.0).

/** Oakdene's own suburb. When a name matches several places (Kingswood is in four NSW postcodes) the nearest wins. */
export const HOME = { lat: -33.8709, lng: 150.952 };

/** Straight-line distance in kilometres between two { lat, lng } points. */
export function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const norm = (s) => String(s ?? '').toLowerCase().replace(/\bst\b\.?/g, 'saint').replace(/\bmt\b\.?/g, 'mount')
  .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Turns what a visitor typed into a place: a postcode ("2165"), a suburb ("Fairfield", "mt druitt") or both
 * ("Kingswood 2747", "Fairfield NSW 2165"). Returns { name, postcode, lat, lng } or null when nothing matches.
 * A postcode on its own gives the middle of its suburbs; a name in several postcodes gives the one nearest Oakdene.
 */
export function findPlace(query, places, near = HOME) {
  const q = norm(query).replace(/\bnsw\b/g, '').trim();
  if (!q) return null;
  const pc = (q.match(/\b(2\d{3})\b/) || [])[1] ?? null;
  const name = q.replace(/\b\d{4}\b/g, '').trim();
  if (!pc && !name) return null; // a postcode outside NSW, such as 3000
  let hits = places.filter((p) => (!pc || p[1] === pc) && (!name || norm(p[0]) === name));
  if (!hits.length && name) hits = places.filter((p) => (!pc || p[1] === pc) && norm(p[0]).startsWith(name));
  if (!hits.length) return null;
  if (!name) {
    const lat = hits.reduce((t, p) => t + p[2], 0) / hits.length, lng = hits.reduce((t, p) => t + p[3], 0) / hits.length;
    return { name: pc, postcode: pc, lat, lng };
  }
  const best = hits.reduce((a, b) => (distanceKm(near, { lat: b[2], lng: b[3] }) < distanceKm(near, { lat: a[2], lng: a[3] }) ? b : a));
  return { name: best[0], postcode: best[1], lat: best[2], lng: best[3] };
}

/** Rounds a distance for a card: "Under 1 km", "4.2 km", "18 km". */
export function formatKm(km) {
  if (km < 1) return 'Under 1 km';
  if (km < 10) return `${(Math.round(km * 10) / 10).toFixed(1)} km`;
  return `${Math.round(km)} km`;
}
