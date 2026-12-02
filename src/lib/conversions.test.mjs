import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leadFormFor, phoneFromHref, isDonateHref } from './conversions.mjs';

test('leadFormFor names the form for each thank-you page, with or without a trailing slash', () => {
  assert.equal(leadFormFor('/services/referral/thank-you/'), 'referral');
  assert.equal(leadFormFor('/community-programs/volunteering/thank-you'), 'volunteer');
  assert.equal(leadFormFor('/thankyou/'), 'general');
  assert.equal(leadFormFor('/services/referral/'), null);
  assert.equal(leadFormFor('/'), null);
});

test('phoneFromHref keeps digits and a leading +', () => {
  assert.equal(phoneFromHref('tel:+61287170999'), '+61287170999');
  assert.equal(phoneFromHref('tel:02%208717%200999'), '0287170999');
  assert.equal(phoneFromHref('tel:13 11 14'), '131114');
  assert.equal(phoneFromHref('mailto:admin@oakdenehouse.org.au'), null);
  assert.equal(phoneFromHref('tel:'), null);
});

test('isDonateHref matches the donation page and GiveNow only', () => {
  assert.equal(isDonateHref('/support-us/'), true);
  assert.equal(isDonateHref('/support-us'), true);
  assert.equal(isDonateHref('https://oakdenehouse.org.au/support-us/#donate'), true);
  assert.equal(isDonateHref('https://www.givenow.com.au/oakdene'), true);
  assert.equal(isDonateHref('/support-us/corporate/'), false);
  assert.equal(isDonateHref('/services/'), false);
  assert.equal(isDonateHref('https://example.com/support-us/'), false);
  assert.equal(isDonateHref(''), false);
});
