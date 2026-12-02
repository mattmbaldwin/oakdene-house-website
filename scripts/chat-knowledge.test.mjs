// Website chat knowledge file (HubSpeak v1, stage S1): integrations/chat-knowledge.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pageKnowledge, urlFor, faqAnswerText, buildKnowledge, TENANT } from '../integrations/chat-knowledge.mjs';
import { renderProse } from '../src/lib/prose.ts';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const HOURS = JSON.parse(read('../src/content/opening-hours.json'));
const FAQS_YAML = read('../src/content/faqs.yaml');

const PAGE = `<!doctype html><html><head><title>Kitchen | Oakdene</title>
<meta name="description" content="Free hot lunches."></head><body>
<header><nav><a href="/">Home</a> Menu text</nav></header>
<main id="main-content">
  <nav class="breadcrumb"><a href="/">Home</a> / Kitchen</nav>
  <h1>Oakdene   Kitchen</h1>
  <p>Free meals for people doing it <strong>tough</strong>. <a href="/contact/">Contact us</a> or
  <a href="javascript:void(0)">this</a>.</p>
  <script>var secret = 1;</script><style>.x{}</style>
  <svg><title>icon</title></svg>
  <div hidden>Hidden text</div><span aria-hidden="true">Decoration</span>
  <ol><li><p>Check in</p><p>with staff</p></li><li>Eat</li></ol>
  <table><tr><th>Days</th><td>Tuesday</td></tr></table>
  <form><label>Your name</label><input></form>
  <div class="faq-item"><button class="faq-btn"><span>Do I need a referral?</span><svg><polyline/></svg></button>
  <div class="faq-content"><p>Not always.</p></div></div>
</main>
<footer>Footer text</footer></body></html>`;

// protects: the chat sees each page's own words and nothing the visitor cannot read there.
// fails_when: header, menu, footer, breadcrumbs, scripts, styles, icons, forms or hidden text leak in, a
// question written as a button (the FAQ page) is lost, or headings, list items, table rows and links lose their shape.
test('pageKnowledge keeps the main text as light Markdown and skips everything else', () => {
  const page = pageKnowledge(PAGE, '/community-programs/oakdene-kitchen/');
  assert.equal(page.title, 'Kitchen | Oakdene');
  assert.equal(page.description, 'Free hot lunches.');
  assert.equal(
    page.text,
    [
      '# Oakdene Kitchen',
      '',
      'Free meals for people doing it tough. [Contact us](/contact/) or this.',
      '',
      '- Check in with staff',
      '',
      '- Eat',
      '',
      'Days | Tuesday',
      '',
      'Do I need a referral?',
      '',
      'Not always.',
    ].join('\n'),
  );
  for (const leak of ['Menu', 'Home', 'Footer', 'secret', 'icon', 'Hidden', 'Decoration', 'Your name']) {
    assert.doesNotMatch(page.text, new RegExp(leak), leak);
  }
  assert.throws(() => pageKnowledge('<html><body><p>No main</p></body></html>', '/x/'), /\/x\/ has no <main>/);
});

// protects: each page is listed under the address people visit. fails_when: a path loses or doubles a slash.
test('urlFor maps built files to their published addresses', () => {
  assert.equal(urlFor('index.html'), '/');
  assert.equal(urlFor('faq/index.html'), '/faq/');
  assert.equal(urlFor('services/referral/thank-you/index.html'), '/services/referral/thank-you/');
  assert.equal(urlFor('404.html'), '/404/');
});

// protects: FAQ answers reach the chat exactly as visitors read them, with usable links.
// fails_when: editor marks leak, escaped asterisks swallow the text between them, or a Shift+Enter line break
// leaves a backslash.
test('faqAnswerText reads the rendered answer: emphasis, escapes, line breaks and links', () => {
  const text = (md) => faqAnswerText(renderProse(md));
  assert.equal(text('**Yes.** See [Terms](/terms-of-use/){new} \\* today'), 'Yes. See [Terms](/terms-of-use/) * today');
  assert.equal(text('Costs \\*$2\\* or \\*5\\* dollars'), 'Costs *$2* or *5* dollars');
  assert.equal(text('Line one\\\nLine two'), 'Line one\nLine two');
  assert.equal(text('Line one  \nLine two'), 'Line one\nLine two');
  assert.equal(text('Call [(02) 8717 0999](tel:+61287170999) & ask'), 'Call [(02) 8717 0999](tel:+61287170999) & ask');
});

// protects: the chat gets current FAQs and hours, and can tell when the file changed.
// fails_when: hours are missing from the FAQs, the tenant is wrong, pages are unordered, or the same input gives
// a different version (a build time sneaking in would break caching and the zero-difference check).
test('buildKnowledge fills FAQ hours, sorts pages and has a stable content version', () => {
  const pages = [
    { url: '/faq/', title: 'FAQ', description: '', text: 'b' },
    { url: '/', title: 'Home', description: '', text: 'a' },
  ];
  const k = buildKnowledge({ pages, faqsYaml: FAQS_YAML, hours: HOURS });
  assert.equal(k.tenant, TENANT);
  assert.equal(k.site, 'https://oakdenehouse.org.au');
  assert.deepEqual(k.pages.map((p) => p.url), ['/', '/faq/']);
  assert.equal(k.faqs.length, 32);
  const kitchen = k.faqs.find((f) => f.question === 'When is the Kitchen open?');
  assert.equal(kitchen.answer.startsWith(HOURS.kitchen.faqAnswer), true);
  assert.equal(kitchen.section, 'C. Community programs');
  assert.doesNotMatch(JSON.stringify(k.faqs), /\{[a-z-]+\}/);
  assert.deepEqual(k.openingHours, HOURS);
  assert.match(k.version, /^[0-9a-f]{16}$/);
  assert.equal(buildKnowledge({ pages: [...pages].reverse(), faqsYaml: FAQS_YAML, hours: HOURS }).version, k.version);
  // Code-unit order, not locale order: '-' (0x2d) sorts before '/' (0x2f) and capitals before lower case.
  const odd = ['/b/', '/a/', '/a-b/', '/A/'].map((url) => ({ url, title: '', description: '', text: '' }));
  assert.deepEqual(buildKnowledge({ pages: odd, faqsYaml: FAQS_YAML, hours: HOURS }).pages.map((p) => p.url), ['/A/', '/a-b/', '/a/', '/b/']);
  const changed = { ...HOURS, kitchen: { ...HOURS.kitchen, faqAnswer: 'Monday, 1pm–2pm' } };
  assert.notEqual(buildKnowledge({ pages, faqsYaml: FAQS_YAML, hours: changed }).version, k.version);
});
