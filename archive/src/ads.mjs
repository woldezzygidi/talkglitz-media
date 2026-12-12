// Sponsored cards for archive stories. Same three partners, copy and UTM tags
// as the main site (src/lib/ads.ts); keep the two in step. Banners are served
// from talkglitz.media, so updating a banner there updates the archive too.

const MAIN = 'https://talkglitz.media';

export const ADS = [
  {
    id: 'seogidi',
    brand: 'SEOGidi',
    url: 'https://seogidi.com/seo-growth-marketing-course/',
    campaign: 'seogidi_course_jan2027',
    img: `${MAIN}/news/media/partner-seogidi-course-600.gif`,
    alt: 'SEOGidi SEO Growth & Marketing Course: next cohort starts 11 January 2027, ₦102,000 or $75 one-time. Enrol now.',
    headline: 'Learn SEO in 8 weeks, get an internship',
    pitch: 'Online SEO & growth marketing course for beginners to pros. Live classes plus recordings, certificate and a guaranteed internship. Starts 11 January.',
    cta: 'Enrol now',
  },
  {
    id: 'serpgidi',
    brand: 'SERPGidi',
    url: 'https://serpgidi.com/',
    campaign: 'serpgidi_launch',
    img: `${MAIN}/news/media/partner-serpgidi-600.gif`,
    alt: 'SERPGidi: Stop guessing what Google wants. Try 5 free analyses, no card needed.',
    headline: 'Stop guessing what Google wants',
    pitch: 'Type a keyword and see what it takes to rank for it. Try 5 free analyses, no card needed.',
    cta: 'Try 5 free analyses',
  },
  {
    id: 'getshortlisted',
    brand: 'GetShortlisted',
    url: 'https://getshortlistednow.com/',
    campaign: 'getshortlisted_launch',
    img: `${MAIN}/news/media/partner-getshortlisted-600.gif`,
    alt: 'GetShortlisted: ATS-friendly UK CV and cover letter builder.',
    headline: 'Your CV gets read by software first',
    pitch: 'Paste a job advert and get an ATS-friendly UK CV and cover letter written for it. 5 free tailored applications.',
    cta: 'Build my CV free',
  },
];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function href(ad, slot) {
  const u = new URL(ad.url);
  u.searchParams.set('utm_source', 'talkglitz_archive');
  u.searchParams.set('utm_medium', 'banner');
  u.searchParams.set('utm_campaign', ad.campaign);
  u.searchParams.set('utm_content', slot);
  return u.toString();
}

/** Two different partners for one story, chosen from its slug so impressions spread evenly. */
export function adsFor(seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  const i = Math.abs(h) % ADS.length;
  return [ADS[i], ADS[(i + 1) % ADS.length]];
}

export function adCard(ad, slot) {
  return `<aside class="pcard" aria-label="Sponsored: ${esc(ad.brand)}">
<a class="pcard__link" href="${esc(href(ad, slot))}" target="_blank" rel="sponsored noopener" data-partner="${ad.id}" data-slot="${slot}">
<span class="pcard__media"><img class="pcard__img" src="${ad.img}" alt="${esc(ad.alt)}" width="600" height="600" loading="lazy" decoding="async"><span class="pcard__sticker">Sponsored</span></span>
<span class="pcard__text"><span class="pcard__brand">${esc(ad.brand)}</span><span class="pcard__headline">${esc(ad.headline)}</span><span class="pcard__pitch">${esc(ad.pitch)}</span><span class="btn btn--solid pcard__cta">${esc(ad.cta)}<span aria-hidden="true"> →</span></span></span>
</a>
</aside>`;
}

/**
 * Puts a card after the third top-level paragraph of a story's HTML. Returns
 * null when the story is too short for a mid-story card (fewer than five
 * paragraphs), so short stories only get the end card.
 */
export function insertAfterParagraph(html, card, n = 3) {
  const total = (html.match(/<\/p>/g) || []).length;
  if (total < 5) return null;
  const re = /<\/p>/g;
  let m;
  let seen = 0;
  while ((m = re.exec(html))) {
    const before = html.slice(0, m.index);
    // Only between top-level paragraphs: never inside a quote, list or table.
    const open = (tag) => (before.match(new RegExp(`<${tag}[\\s>]`, 'g')) || []).length - (before.match(new RegExp(`</${tag}>`, 'g')) || []).length;
    if (open('blockquote') > 0 || open('ul') > 0 || open('ol') > 0 || open('table') > 0 || open('figure') > 0) continue;
    if (++seen >= n) {
      const at = m.index + 4;
      return html.slice(0, at) + '\n' + card + '\n' + html.slice(at);
    }
  }
  return null;
}
