import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import yaml from 'js-yaml';
import { groupCounts, categoryPagesToBuild, groupsWithoutPage, fill, areaServed, directoryJsonLd, jsonLdScript, inArea, areaPagesToBuild } from './directory.mjs';

const services = [
  { serviceName: 'A', categoryGroup: 'Housing & Homelessness' },
  { serviceName: 'B', categoryGroup: 'Housing & Homelessness' },
  { serviceName: 'C', categoryGroup: 'Legal & Justice' },
  { serviceName: 'D', categoryGroup: null },
];

test('groupCounts counts listed services per group and skips services with no group', () => {
  assert.deepEqual([...groupCounts(services)], [['Housing & Homelessness', 2], ['Legal & Justice', 1]]);
});

test('categoryPagesToBuild keeps only groups with services, with their services and count', () => {
  const pages = categoryPagesToBuild(
    [
      { group: 'Housing & Homelessness', slug: 'housing-homelessness' },
      { group: 'Aboriginal Services', slug: 'aboriginal-services' },
    ],
    services,
  );
  assert.equal(pages.length, 1);
  assert.equal(pages[0].slug, 'housing-homelessness');
  assert.equal(pages[0].count, 2);
  assert.deepEqual(pages[0].services.map((s) => s.serviceName), ['A', 'B']);
});

test('groupsWithoutPage names groups that have services but no page', () => {
  assert.deepEqual(groupsWithoutPage([{ group: 'Legal & Justice', slug: 'legal-justice' }], services), ['Housing & Homelessness']);
});

test('fill replaces known placeholders and leaves unknown ones', () => {
  assert.equal(fill('Browse {count} services, verified {date}', { count: 24 }), 'Browse 24 services, verified {date}');
});

test('category page slugs and groups are unique', async () => {
  const page = yaml.load(await readFile(new URL('../content/pages/service-directory.yaml', import.meta.url), 'utf8'));
  assert.equal(new Set(page.categoryPages.map((p) => p.group)).size, page.categoryPages.length);
  const slugs = page.categoryPages.map((p) => p.slug);
  assert.equal(new Set(slugs).size, slugs.length);
});

test('areaServed maps coverage and place to schema.org areas', () => {
  assert.deepEqual(areaServed({ coverage: 'National' }), { '@type': 'Country', name: 'Australia' });
  assert.deepEqual(areaServed({ coverage: 'Statewide' }), { '@type': 'State', name: 'New South Wales' });
  assert.deepEqual(areaServed({ suburb: 'Mount Druitt', lga: 'Blacktown', coverage: 'Local' }), { '@type': 'Place', name: 'Mount Druitt, Blacktown, NSW' });
  assert.deepEqual(areaServed({ suburb: 'Penrith', lga: 'Penrith', coverage: 'Local' }), { '@type': 'Place', name: 'Penrith, NSW' });
  assert.deepEqual(areaServed({ suburb: null, lga: null, coverage: 'South Western Sydney' }), { '@type': 'AdministrativeArea', name: 'South Western Sydney, NSW' });
  assert.equal(areaServed({ suburb: 'Australia', lga: 'Anywhere', coverage: 'Unknown' }), undefined);
  assert.equal(areaServed({ coverage: 'Telehealth' }), undefined);
});

test('directoryJsonLd lists each service once, in order, without empty fields', () => {
  const data = directoryJsonLd({
    name: 'Housing', description: 'd', path: '/service-directory/housing-homelessness/',
    services: [
      { serviceName: 'A', organisation: 'Org A', category: 'Housing', description: '', contact: { phone: '02 1234 5678', website: 'https://a.example' }, location: { suburb: 'Fairfield', lga: 'Fairfield', coverage: 'Local' } },
      { serviceName: 'B', organisation: '', contact: {}, location: {} },
    ],
  });
  assert.equal(data.url, 'https://oakdenehouse.org.au/service-directory/housing-homelessness/');
  assert.equal(data.mainEntity.numberOfItems, 2);
  const [a, b] = data.mainEntity.itemListElement;
  assert.equal(a.position, 1);
  assert.equal(a.item.provider.telephone, '02 1234 5678');
  assert.equal('description' in a.item, false);
  assert.deepEqual(b.item, { '@type': 'Service', name: 'B', provider: { '@type': 'Organization', name: 'B' } });
});

test('jsonLdScript escapes < so a description cannot close the script tag', () => {
  assert.equal(jsonLdScript({ x: '</script>' }), '{"x":"\\u003c/script>"}');
});

test('inArea matches by suburb, falls back to LGA, and skips national and phone services', () => {
  const area = { lga: 'Fairfield', suburbs: ['Fairfield', 'Carramar', 'Mount Pritchard'] };
  assert.equal(inArea({ suburb: 'Carramar', lga: 'NSW', coverage: 'Statewide' }, area), true);
  assert.equal(inArea({ suburb: 'Mt Pritchard', lga: 'Liverpool City', coverage: 'Local' }, area), true);
  // A wrong LGA on a suburb outside the area does not pull it in.
  assert.equal(inArea({ suburb: 'Granville', lga: 'Fairfield', coverage: 'Local' }, area), false);
  assert.equal(inArea({ suburb: null, lga: 'Fairfield City', coverage: 'Local' }, area), true);
  assert.equal(inArea({ suburb: 'Fairfield', lga: 'Australia', coverage: 'National' }, area), false);
  assert.equal(inArea({ suburb: null, lga: null, coverage: 'Telehealth' }, area), false);
});

test('areaPagesToBuild keeps only areas with enough services', () => {
  const svc = (suburb) => ({ location: { suburb, lga: null, coverage: 'Local' } });
  const pages = [{ slug: 'fairfield', lga: 'Fairfield', suburbs: ['Fairfield'] }, { slug: 'penrith', lga: 'Penrith', suburbs: ['Penrith'] }];
  const built = areaPagesToBuild(pages, [svc('Fairfield'), svc('Fairfield'), svc('Penrith')], 2);
  assert.deepEqual(built.map((p) => [p.slug, p.count]), [['fairfield', 2]]);
});

test('area page slugs are unique and never a category slug', async () => {
  const page = yaml.load(await readFile(new URL('../content/pages/service-directory.yaml', import.meta.url), 'utf8'));
  const areaSlugs = page.areaPages.map((p) => p.slug);
  assert.equal(new Set(areaSlugs).size, areaSlugs.length);
  const categorySlugs = new Set(page.categoryPages.map((p) => p.slug));
  assert.deepEqual(areaSlugs.filter((s) => categorySlugs.has(s)), []);
});
