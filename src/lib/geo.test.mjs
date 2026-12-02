import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distanceKm, findPlace, formatKm } from './geo.mjs';

const places = [
  ['Fairfield', '2165', -33.8709, 150.952],
  ['Fairfield East', '2165', -33.869, 150.97],
  ['Kingswood', '2340', -31.1591, 150.9129],
  ['Kingswood', '2747', -33.7625, 150.7207],
  ['Mount Druitt', '2770', -33.7671, 150.8182],
  ['St Marys', '2760', -33.7621, 150.7743],
];

test('distanceKm: Fairfield to Mount Druitt is about 17 km', () => {
  const d = distanceKm({ lat: -33.8709, lng: 150.952 }, { lat: -33.7671, lng: 150.8182 });
  assert.ok(d > 15 && d < 19, String(d));
});

test('findPlace: suburb name, any case', () => {
  assert.equal(findPlace('fairfield', places).postcode, '2165');
});

test('findPlace: a name in several postcodes picks the one nearest Oakdene', () => {
  assert.equal(findPlace('Kingswood', places).postcode, '2747');
  assert.equal(findPlace('Kingswood 2340', places).postcode, '2340');
});

test('findPlace: postcode alone gives the middle of its suburbs', () => {
  const p = findPlace('2165', places);
  assert.equal(p.postcode, '2165');
  assert.ok(p.lng > 150.952 && p.lng < 150.97);
});

test('findPlace: "Mt" and "St" abbreviations, and NSW in the text', () => {
  assert.equal(findPlace('Mt Druitt', places).name, 'Mount Druitt');
  assert.equal(findPlace('Saint Marys NSW 2760', places).name, 'St Marys');
});

test('findPlace: start of a name when nothing matches exactly', () => {
  assert.equal(findPlace('mount dru', places).name, 'Mount Druitt');
});

test('findPlace: nothing found', () => {
  assert.equal(findPlace('Melbourne', places), null);
  assert.equal(findPlace('', places), null);
  assert.equal(findPlace('3000', places), null);
});

test('formatKm', () => {
  assert.equal(formatKm(0.4), 'Under 1 km');
  assert.equal(formatKm(4.24), '4.2 km');
  assert.equal(formatKm(17.6), '18 km');
});
