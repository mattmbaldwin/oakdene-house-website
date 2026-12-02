// Service directory helpers shared by /service-directory/, its category pages and its area pages
// (/service-directory/<slug>/).
// Plain JavaScript so `npm test` can check them under plain Node.

/** Number of listed services in each category group, counted from the services themselves. */
export function groupCounts(services) {
  const counts = new Map();
  for (const s of services) {
    const g = s.categoryGroup ?? '';
    if (g) counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  return counts;
}

/**
 * The category pages to build: each entry in the page file whose group has at least one listed service, with its
 * services and count. A group the directory sync has emptied gets no page rather than an empty one.
 */
export function categoryPagesToBuild(categoryPages, services) {
  return categoryPages
    .map((p) => {
      const listed = services.filter((s) => s.categoryGroup === p.group);
      return { ...p, services: listed, count: listed.length };
    })
    .filter((p) => p.count > 0);
}

/** Groups that have listed services but no category page entry, so a new group from HubEasy is noticed. */
export function groupsWithoutPage(categoryPages, services) {
  const covered = new Set(categoryPages.map((p) => p.group));
  return [...groupCounts(services).keys()].filter((g) => !covered.has(g));
}

const norm = (s) => (s ?? '').trim().toLowerCase().replace(/^mt\.? /, 'mount ').replace(/\s+/g, ' ');

/**
 * Whether a service has an office in an area page's council area: its suburb is one of the area's suburbs, or it has
 * no usable suburb and its LGA is the area's. National and phone or online services are left out: they are on every
 * page's "wider area" list already and say nothing about the place.
 */
export function inArea(location, area) {
  const { suburb, lga, coverage } = location ?? {};
  if (coverage === 'National' || coverage === 'Telehealth') return false;
  const town = norm(suburb);
  if (town && !/n\/a|anywhere|australia|unknown|varies/.test(town)) return area.suburbs.some((s) => norm(s) === town);
  return norm(lga).replace(/ city$/, '') === norm(area.lga);
}

/** Area pages to build: each with its services and count, only when it has at least `min` services (no thin pages). */
export function areaPagesToBuild(areaPages, services, min = 10) {
  return (areaPages ?? [])
    .map((p) => {
      const listed = services.filter((s) => inArea(s.location, p));
      return { ...p, services: listed, count: listed.length };
    })
    .filter((p) => p.count >= min);
}

/** Replaces {name} placeholders, e.g. fill('Browse {count} services', { count: 24 }). Unknown names are left alone. */
export function fill(text, values) {
  return text.replace(/\{(\w+)\}/g, (whole, key) => (key in values ? String(values[key]) : whole));
}

const SITE = 'https://oakdenehouse.org.au';
const OAKDENE = { '@type': 'NGO', name: 'Oakdene House Foundation', url: SITE };

/** Where a service is offered, as schema.org areaServed, or undefined when the feed doesn't say. */
export function areaServed(location) {
  const { suburb, lga, coverage } = location ?? {};
  if (coverage === 'National') return { '@type': 'Country', name: 'Australia' };
  if (coverage === 'Statewide') return { '@type': 'State', name: 'New South Wales' };
  if (coverage === 'Telehealth') return undefined;
  const place = (s) => (s && !/N\/A|anywhere|australia|unknown|varies/i.test(s) ? s.trim() : null);
  const town = place(suburb);
  const area = place(lga);
  if (town) return { '@type': 'Place', name: [town, area && area !== town ? area : null, 'NSW'].filter(Boolean).join(', ') };
  if (area) return { '@type': 'AdministrativeArea', name: `${area}, NSW` };
  const region = place(coverage);
  if (region && !['Local', 'Regional', 'Other NSW'].includes(region)) return { '@type': 'AdministrativeArea', name: `${region}, NSW` };
  return undefined;
}

/**
 * CollectionPage structured data for a directory page: an ItemList of the listed services, each a schema.org
 * Service with its provider's phone and website. Empty fields are left out.
 */
export function directoryJsonLd({ name, description, path, services }) {
  const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name,
    description,
    url: new URL(path, SITE).href,
    inLanguage: 'en-AU',
    publisher: OAKDENE,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: services.length,
      itemListElement: services.map((s, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        item: clean({
          '@type': 'Service',
          name: s.serviceName,
          description: s.description || undefined,
          serviceType: s.category || s.categoryGroup || undefined,
          url: s.contact?.website || undefined,
          areaServed: areaServed(s.location),
          provider: clean({
            '@type': 'Organization',
            name: s.organisation || s.serviceName,
            telephone: s.contact?.phone || undefined,
            url: s.contact?.website || undefined,
          }),
        }),
      })),
    },
  };
}

/** JSON for a <script type="application/ld+json">, with "<" escaped so text can't close the tag. */
export function jsonLdScript(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
