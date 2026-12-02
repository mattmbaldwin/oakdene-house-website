// Sends the conversion events described in src/lib/conversions.mjs. Loaded on every page by BaseLayout.
// The contact form sends its own generate_lead from contact.astro, because it shows its thank-you message in place.
import { trackEvent } from './analytics';
import { leadFormFor, phoneFromHref, isDonateHref } from '../lib/conversions.mjs';

const form = leadFormFor(window.location.pathname);
if (form) {
  // Once per form per browser session, so reloading the thank-you page doesn't count a second lead.
  let seen = false;
  try {
    seen = sessionStorage.getItem(`lead:${form}`) === '1';
    sessionStorage.setItem(`lead:${form}`, '1');
  } catch {
    // Storage blocked: count it anyway.
  }
  if (!seen) trackEvent('generate_lead', { form });
}

document.addEventListener(
  'click',
  (event) => {
    const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!link) return;
    const href = link.getAttribute('href') ?? '';
    const phone = phoneFromHref(href);
    if (phone) {
      trackEvent('phone_click', { phone });
      return;
    }
    if (isDonateHref(href, window.location.origin)) {
      trackEvent('donate_click', { link_text: (link.textContent ?? '').trim().slice(0, 100) });
    }
  },
  { capture: true },
);
