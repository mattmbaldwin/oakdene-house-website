import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import yaml from 'js-yaml';
import { groupCounts, categoryPagesToBuild, groupsWithoutPage, fill } from './directory.mjs';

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
