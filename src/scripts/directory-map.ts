// The service directory's map view (src/components/ServiceDirectoryPage.astro). Imported only when a visitor presses
// "Show map", so Leaflet and the map tiles load only then. One dot per listed service with a position; services open
// to everyone (statewide, national, telehealth) have no dot. A dot's popup links to the service's card.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Map tiles. OpenStreetMap's own tile server is free for light use with this credit; see
// https://operations.osmfoundation.org/policies/tiles/. To change provider, change these two lines.
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';

const FAIRFIELD: L.LatLngTuple = [-33.8709, 150.952];
const ANYWHERE = new Set(['Statewide', 'National', 'Telehealth']);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function createDirectoryMap(box: HTMLElement, words: { approx: string; card: string }) {
  const map = L.map(box, { preferCanvas: true, scrollWheelZoom: false }).setView(FAIRFIELD, 11);
  L.tileLayer(TILES, { maxZoom: 18, attribution: CREDIT }).addTo(map);
  const dots = L.layerGroup().addTo(map);
  const here = L.layerGroup().addTo(map);
  const style = getComputedStyle(document.documentElement);
  const teal = style.getPropertyValue('--color-primary').trim() || '#003E51';
  const canHover = window.matchMedia('(hover: hover)').matches;

  function update(shown: HTMLElement[], origin: { lat: number; lng: number; label: string } | null, radiusKm: number) {
    // The box was hidden when the map was made; let Leaflet measure it before fitting anything.
    map.invalidateSize();
    dots.clearLayers();
    here.clearLayers();
    const points: L.LatLngTuple[] = [];
    for (const card of shown) {
      if (!card.dataset.lat || ANYWHERE.has(card.dataset.coverage ?? '')) continue;
      const at: L.LatLngTuple = [Number(card.dataset.lat), Number(card.dataset.lng)];
      const approx = card.dataset.approx === '1';
      const name = card.querySelector('.svc-card__name')?.textContent ?? '';
      const suburb = card.dataset.suburb ?? '';
      const dot = L.circleMarker(at, { radius: 7, weight: 2, color: '#ffffff', fillColor: teal, fillOpacity: approx ? 0.55 : 0.95 })
        .bindPopup(
          `<strong>${esc(name)}</strong>${suburb ? `<br>${esc(suburb)}` : ''}` +
          `${approx ? `<br><em>${esc(words.approx)}</em>` : ''}<br><a href="#${card.id}">${esc(words.card)}</a>`
        )
        .addTo(dots);
      // Name on hover, for mouse users only (a tap already opens the popup).
      if (canHover) {
        dot.bindTooltip(esc(name), { direction: 'top', offset: [0, -6] });
        // Keep the name label out of the way while the popup (which shows the name too) is open.
        dot.on('popupopen tooltipopen', () => { if (dot.isPopupOpen()) dot.closeTooltip(); });
      }
      points.push(at);
    }
    if (origin) {
      const o: L.LatLngTuple = [origin.lat, origin.lng];
      L.circleMarker(o, { radius: 8, weight: 3, color: teal, fillColor: '#ffffff', fillOpacity: 1 }).bindTooltip(esc(origin.label)).addTo(here);
      if (radiusKm) {
        // Not interactive: the ring is drawn over the dots and would otherwise swallow their clicks.
        const ring = L.circle(o, { radius: radiusKm * 1000, color: teal, weight: 1, fillOpacity: 0.05, interactive: false }).addTo(here);
        map.fitBounds(ring.getBounds(), { padding: [16, 16] });
      } else if (points.length) map.fitBounds(L.latLngBounds([o, ...points]), { padding: [24, 24], maxZoom: 13 });
      else map.setView(o, 12);
    } else if (points.length) {
      map.fitBounds(L.latLngBounds(points), { padding: [24, 24], maxZoom: 13 });
    }
  }

  // A popup's "See details" link: highlight the card it jumps to.
  box.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('a[href^="#svc-"]');
    if (!a) return;
    const card = document.querySelector<HTMLElement>(a.getAttribute('href')!);
    if (!card) return;
    card.classList.add('svc-card--flash');
    setTimeout(() => card.classList.remove('svc-card--flash'), 1600);
  });

  return { update };
}
