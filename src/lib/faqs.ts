// Loads src/content/faqs.yaml: the one list of questions for the FAQ page and the home page (stage W6, #14).
// Pages import the file with `?raw` and pass the text here, so this module stays plain and testable.
import yaml from 'js-yaml';
import { renderProse } from './prose.ts';

export const FAQS_FILE = 'src/content/faqs.yaml';

export interface FaqSection {
  id: string;
  heading: string;
}

export interface Faq {
  question: string;
  answer: string;
  answerHtml: string;
  section: string;
  showOnFaqPage: boolean;
  showOnHome: boolean;
  order: number;
}

export interface FaqData {
  sections: FaqSection[];
  faqs: Faq[];
}

const FAQ_KEYS = ['question', 'answer', 'section', 'showOnFaqPage', 'showOnHome', 'order'];

/** The opening-hours phrases an answer may use, keyed by placeholder name ({kitchen-hours} and so on). */
export type FaqHours = Record<string, string>;

interface OpeningHoursForFaqs {
  kitchen: { faqAnswer: string };
  laundrette: { faqAnswer: string };
  staplePacks: { faqAnswer: string };
}

/**
 * The placeholders FAQ answers may contain, filled from src/content/opening-hours.json, so a service's hours are
 * edited in one place (Opening hours) and the FAQ answers, the website chat and the pages stay in step.
 */
export function faqHours(hours: OpeningHoursForFaqs): FaqHours {
  return {
    'kitchen-hours': hours.kitchen.faqAnswer,
    'laundrette-hours': hours.laundrette.faqAnswer,
    'staple-packs-hours': hours.staplePacks.faqAnswer,
  };
}

// {name}, or \{name\} if the editor escaped the braces when saving. {new} is the prose renderer's new-tab link
// marker and is left for it; any other name must be a known placeholder, so a typo fails the build.
const PLACEHOLDER = /\\?\{([a-z][a-z0-9-]*)\\?\}/g;

function fillPlaceholders(answer: string, hours: FaqHours, fail: (message: string) => never): string {
  return answer.replace(PLACEHOLDER, (match: string, name: string) => {
    if (name === 'new') return match;
    if (!Object.hasOwn(hours, name)) {
      const known = Object.keys(hours).map((k) => `{${k}}`).join(', ') || 'none';
      return fail(`unknown placeholder {${name}} (known: ${known})`);
    }
    return escapeProse(hours[name]);
  });
}

// Every character the prose renderer treats as markup. Hours phrases are plain text typed in Opening hours, so a
// bracket or asterisk there shows as itself instead of breaking the build or turning text bold.
const PROSE_MARKUP = /[\\`*_{}[\]()#+\-.!<>|~]/g;

function escapeProse(text: string): string {
  return text.replace(PROSE_MARKUP, (c) => `\\${c}`);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Parse and check the FAQ file. Throws, naming the file and entry, on any missing, extra or wrong field, or on a
 * placeholder that `hours` does not supply. `answer` and `answerHtml` come back with the placeholders filled.
 */
export function loadFaqs(text: string, hours: FaqHours = {}, file = FAQS_FILE): FaqData {
  const fail = (message: string): never => {
    throw new Error(`${file}: ${message}`);
  };
  const doc: unknown = yaml.load(text);
  if (!isObject(doc)) fail('expected a mapping with "sections" and "faqs"');
  const root = doc as Record<string, unknown>;
  const extraRoot = Object.keys(root).filter((k) => k !== 'sections' && k !== 'faqs');
  if (extraRoot.length) fail(`unknown top-level field(s): ${extraRoot.join(', ')}`);
  if (!Array.isArray(root.sections)) fail('"sections" must be a list');
  if (!Array.isArray(root.faqs)) fail('"faqs" must be a list');

  const sections = (root.sections as unknown[]).map((s, i): FaqSection => {
    if (!isObject(s) || typeof s.id !== 'string' || typeof s.heading !== 'string' || Object.keys(s).length !== 2) {
      return fail(`sections[${i}] must have exactly a text "id" and a text "heading"`);
    }
    if (!/^[a-z][a-z0-9-]*$/.test(s.id)) fail(`sections[${i}].id "${s.id}" must be lower-case letters, digits or hyphens`);
    return { id: s.id, heading: s.heading };
  });
  const sectionIds = new Set(sections.map((s) => s.id));
  if (sectionIds.size !== sections.length) fail('section ids must be unique');

  const faqs = (root.faqs as unknown[]).map((f, i): Faq => {
    if (!isObject(f)) return fail(`faqs[${i}] must be a mapping`);
    const where = `faqs[${i}]${typeof f.question === 'string' ? ` ("${f.question}")` : ''}`;
    const extra = Object.keys(f).filter((k) => !FAQ_KEYS.includes(k));
    if (extra.length) fail(`${where}: unknown field(s): ${extra.join(', ')}`);
    if (typeof f.question !== 'string' || f.question.trim() === '') fail(`${where}: "question" must be text`);
    if (typeof f.answer !== 'string' || f.answer.trim() === '') fail(`${where}: "answer" must be text`);
    if (typeof f.section !== 'string') fail(`${where}: "section" must be text`);
    if (typeof f.showOnFaqPage !== 'boolean') fail(`${where}: "showOnFaqPage" must be true or false`);
    if (typeof f.showOnHome !== 'boolean') fail(`${where}: "showOnHome" must be true or false`);
    if (typeof f.order !== 'number' || !Number.isInteger(f.order)) fail(`${where}: "order" must be a whole number`);
    if (f.showOnFaqPage && !sectionIds.has(f.section as string)) {
      fail(`${where}: section "${f.section}" is not one of the listed sections`);
    }
    const answer = fillPlaceholders(f.answer as string, hours, (message) => fail(`${where}: ${message}`));
    return {
      question: f.question as string,
      answer,
      answerHtml: renderProse(answer, `${file} ${where} answer`),
      section: f.section as string,
      showOnFaqPage: f.showOnFaqPage as boolean,
      showOnHome: f.showOnHome as boolean,
      order: f.order as number,
    };
  });

  return { sections, faqs };
}

const byOrder = (a: Faq, b: Faq): number => a.order - b.order;

/** FAQ-page sections in file order, each with its shown questions sorted by `order`. Empty sections are dropped. */
export function faqPageSections(data: FaqData): Array<FaqSection & { faqs: Faq[] }> {
  return data.sections
    .map((s) => ({ ...s, faqs: data.faqs.filter((f) => f.showOnFaqPage && f.section === s.id).sort(byOrder) }))
    .filter((s) => s.faqs.length > 0);
}

/** Questions shown on the home page, sorted by `order`. */
export function homeFaqs(data: FaqData): Faq[] {
  return data.faqs.filter((f) => f.showOnHome).sort(byOrder);
}
