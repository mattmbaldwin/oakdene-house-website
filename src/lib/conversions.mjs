// Conversion events for Google Analytics 4 (and, once imported, Google Ads / Ad Grants). Plain JavaScript so
// `npm test` can check the rules under plain Node; src/scripts/conversions.ts wires them to the page.
//
// Events:
//   generate_lead  form = referral | volunteer | general   a thank-you page was reached (Jotform redirects there)
//                  form = contact (sent from contact.astro) the contact form was sent successfully
//   phone_click    phone = the number dialled                any tel: link was clicked or tapped
//   donate_click   link_text                                 any link to the donation page (/support-us/) or GiveNow

const THANK_YOU = {
  '/services/referral/thank-you': 'referral',
  '/community-programs/volunteering/thank-you': 'volunteer',
  '/thankyou': 'general',
};

/** The form a thank-you page belongs to, or null when the path is not a thank-you page. */
export function leadFormFor(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  return THANK_YOU[path] ?? null;
}

/** The phone number in a tel: link, without spaces or punctuation other than a leading +. Null for other links. */
export function phoneFromHref(href) {
  if (!href || !/^tel:/i.test(href)) return null;
  const number = decodeURIComponent(href.slice(4)).replace(/[^\d+]/g, '');
  return number || null;
}

/** True for links to the donation page or the GiveNow donation platform. */
export function isDonateHref(href, origin = 'https://oakdenehouse.org.au') {
  if (!href) return false;
  let url;
  try {
    url = new URL(href, origin);
  } catch {
    return false;
  }
  if (/(^|\.)givenow\.com\.au$/i.test(url.hostname)) return true;
  const sameSite = url.origin === new URL(origin).origin;
  return sameSite && /^\/support-us\/?$/.test(url.pathname);
}
