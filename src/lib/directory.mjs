// Service directory helpers shared by /service-directory/ and its category pages (/service-directory/<slug>/).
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

/** Replaces {name} placeholders, e.g. fill('Browse {count} services', { count: 24 }). Unknown names are left alone. */
export function fill(text, values) {
  return text.replace(/\{(\w+)\}/g, (whole, key) => (key in values ? String(values[key]) : whole));
}
