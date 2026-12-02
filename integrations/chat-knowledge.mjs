// Writes dist/chat-knowledge.json after the build: the text of every published page, every FAQ and the service
// opening hours, for the website chat (HubSpeak v1, stage S1). The chat answers only from this file and from
// HubEasy's live feeds, so it updates whenever a change is published through the website editor.
//
// Only the page's <main> is read, so the header, menu and footer are left out. Scripts, styles, icons, forms,
// breadcrumbs and anything hidden are skipped. Button text is kept: the FAQ page's questions are buttons. Links stay as [text](address) so the chat can point people to pages.
// Pages left out of the sitemap (error, thank-you and noindex pages, and /admin/) are left out here too.
// Service Directory pages keep only their title and description: their listings (about 1,300 services, repeated
// across every category and area page) would make the file over 1 MB, and the chat searches HubEasy's directory
// feed for services instead.
//
// The output has no build time in it: the same commit always gives the same file. `version` is a hash of the
// content, so the chat can tell when it has changed.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, parseFragment } from 'parse5';
import { loadFaqs, faqHours } from '../src/lib/faqs.ts';

export const KNOWLEDGE_FILE = 'chat-knowledge.json';
export const TENANT = 'oakdene';
const SITE = 'https://oakdenehouse.org.au';

const SKIP = new Set(['script', 'style', 'noscript', 'svg', 'template', 'iframe', 'form', 'select', 'video', 'audio', 'canvas', 'dialog', 'nav']);
const BLOCK = new Set([
  'p', 'div', 'section', 'article', 'aside', 'header', 'footer', 'ul', 'ol', 'dl', 'dt', 'dd', 'table', 'thead',
  'tbody', 'tfoot', 'tr', 'details', 'summary', 'figure', 'figcaption', 'blockquote', 'address', 'hr',
]);
const LINKABLE = /^(?:\/|https?:\/\/|mailto:|tel:)/;

const attr = (node, name) => node.attrs?.find((a) => a.name === name)?.value;
const isHidden = (node) => attr(node, 'hidden') !== undefined || attr(node, 'aria-hidden') === 'true';

function find(node, test) {
  if (test(node)) return node;
  for (const child of node.childNodes ?? []) {
    const hit = find(child, test);
    if (hit) return hit;
  }
  return undefined;
}

function textOf(node) {
  let out = '';
  for (const child of node.childNodes ?? []) {
    if (child.nodeName === '#text') out += child.value;
    else if (child.tagName && !SKIP.has(child.tagName) && !isHidden(child)) out += textOf(child);
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** Plain text of an element as light Markdown: headings, list items, table rows and links kept. */
function render(node, out) {
  for (const child of node.childNodes ?? []) {
    if (child.nodeName === '#text') {
      out.push(child.value.replace(/\s+/g, ' ')); // a line break in the HTML source is just a space
      continue;
    }
    const tag = child.tagName;
    if (!tag || SKIP.has(tag) || isHidden(child)) continue;
    if (/^h[1-6]$/.test(tag)) {
      out.push(`\n${'#'.repeat(Number(tag[1]))} ${textOf(child)}\n`);
    } else if (tag === 'a') {
      const href = attr(child, 'href') ?? '';
      const label = textOf(child);
      if (!label) continue;
      out.push(LINKABLE.test(href) ? `[${label}](${href})` : label);
    } else if (tag === 'li') {
      const item = [];
      render(child, item);
      out.push(`\n- ${tidy(item.join('')).replace(/\s*\n+\s*/g, ' ')}\n`);
    } else if (tag === 'td' || tag === 'th') {
      out.push(' | ');
      render(child, out);
    } else if (tag === 'br') {
      out.push('\n');
    } else if (BLOCK.has(tag)) {
      out.push('\n');
      render(child, out);
      out.push('\n');
    } else {
      render(child, out);
    }
  }
}

function tidy(text) {
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t ]+/g, ' ').trim().replace(/^\| /, ''))
    .filter((line, i, lines) => line !== '' || (i > 0 && lines[i - 1] !== ''))
    .join('\n')
    .trim()
    .replace(/\n{3,}/g, '\n\n');
}

/** Title, search description and main text of one built page. */
export function pageKnowledge(html, url) {
  const doc = parse(html);
  const title = textOf(find(doc, (n) => n.tagName === 'title') ?? {});
  const meta = find(doc, (n) => n.tagName === 'meta' && attr(n, 'name') === 'description');
  const main = find(doc, (n) => n.tagName === 'main');
  if (!main) throw new Error(`${KNOWLEDGE_FILE}: ${url} has no <main> element`);
  const out = [];
  render(main, out);
  return { url, title, description: attr(meta ?? {}, 'content') ?? '', text: tidy(out.join('')) };
}

/** The published path of a built HTML file: index.html -> /, faq/index.html -> /faq/, 404.html -> /404/. */
export function urlFor(relativeFile) {
  const p = relativeFile.split(path.sep).join('/');
  if (p === 'index.html') return '/';
  if (p.endsWith('/index.html')) return `/${p.slice(0, -'index.html'.length)}`;
  return `/${p.slice(0, -'.html'.length)}/`;
}

/**
 * Turn an FAQ answer into the same light Markdown as the pages. It reads the HTML the prose renderer made for the
 * page (`answerHtml`), so escapes, line breaks and links come out exactly as visitors see them.
 */
export function faqAnswerText(answerHtml) {
  const out = [];
  render(parseFragment(answerHtml), out);
  return tidy(out.join(''));
}

/** Order by code unit, not locale, so every machine sorts (and hashes) the same way. */
const byUrl = (a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0);

/** The whole knowledge file, from pages already read and the FAQ and hours source files. */
export function buildKnowledge({ pages, faqsYaml, hours }) {
  const data = loadFaqs(faqsYaml, faqHours(hours));
  const headings = new Map(data.sections.map((s) => [s.id, s.heading]));
  const content = {
    pages: [...pages].sort(byUrl),
    faqs: [...data.faqs]
      .sort((a, b) => a.order - b.order)
      .map((f) => ({ question: f.question, answer: faqAnswerText(f.answerHtml), section: headings.get(f.section) ?? '', url: '/faq/' })),
    openingHours: hours,
  };
  const version = createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 16);
  return { tenant: TENANT, site: SITE, version, ...content };
}

function htmlFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) htmlFiles(full, out);
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

/**
 * Astro integration. `exclude(pathname)` returns true for pages to leave out (the sitemap's rule);
 * `summaryOnly(pathname)` for pages whose text is left out, keeping the title and description.
 */
export default function chatKnowledge({ exclude = () => false, summaryOnly = () => false } = {}) {
  return {
    name: 'oakdene-chat-knowledge',
    hooks: {
      'astro:build:done': ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const pages = [];
        for (const file of htmlFiles(root)) {
          const url = urlFor(path.relative(root, file));
          if (url.startsWith('/admin/') || exclude(url)) continue;
          const page = pageKnowledge(fs.readFileSync(file, 'utf8'), url);
          pages.push(summaryOnly(url) ? { ...page, text: '', listings: 'service-directory-feed' } : page);
        }
        const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
        const knowledge = buildKnowledge({
          pages,
          faqsYaml: read('../src/content/faqs.yaml'),
          hours: JSON.parse(read('../src/content/opening-hours.json')),
        });
        const json = `${JSON.stringify(knowledge, null, 1)}\n`;
        fs.writeFileSync(path.join(root, KNOWLEDGE_FILE), json);
        logger.info(`Wrote ${KNOWLEDGE_FILE}: ${pages.length} pages, ${knowledge.faqs.length} FAQs, ${Math.round(json.length / 1024)} KB`);
      },
    },
  };
}
