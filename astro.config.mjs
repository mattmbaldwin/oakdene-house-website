// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import responsiveImages from './integrations/responsive-images.mjs';
import chatKnowledge from './integrations/chat-knowledge.mjs';

// Pages left out of the sitemap: error and form thank-you pages, plus pages
// that already carry a noindex tag (our-board, support-us). Everything under
// /admin/ (the website editor, noindex by header) is left out too.
const SITEMAP_EXCLUDE = [
  '/404/',
  '/thankyou/',
  '/services/referral/thank-you/',
  '/community-programs/volunteering/thank-you/',
  '/about/our-board/',
  '/support-us/',
];

/** True for pages left out of the sitemap and the chat knowledge file. */
const leftOut = (pathname) => SITEMAP_EXCLUDE.includes(pathname) || pathname.startsWith('/admin/');

// https://astro.build/config
export default defineConfig({
  site: 'https://oakdenehouse.org.au',
  devToolbar: { enabled: false },
  integrations: [
    sitemap({
      filter: (page) => !leftOut(new URL(page).pathname),
    }),
    responsiveImages(),
    // The website chat's knowledge file (/chat-knowledge.json) leaves out the same pages as the sitemap.
    // Service Directory pages give only their title and description: the chat searches HubEasy's directory feed.
    chatKnowledge({ exclude: leftOut, summaryOnly: (pathname) => pathname.startsWith('/service-directory/') }),
  ],
});
