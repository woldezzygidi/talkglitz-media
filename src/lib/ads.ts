/**
 * House ads. Each one is a square animated banner plus a short native-style
 * pitch, so it reads like a card in the feed and not like a stray image.
 *
 * Every link carries UTM tags (source, medium, campaign, and the slot it was
 * clicked in) so the advertiser's analytics can see which placement converts.
 */
export type AdId = 'serpgidi' | 'getshortlisted' | 'seogidi';

export interface Ad {
  id: AdId;
  brand: string;
  url: string;
  campaign: string;
  image: { src: string; width: number; height: number; alt: string };
  headline: string;
  pitch: string;
  cta: string;
}

export const ads: Record<AdId, Ad> = {
  serpgidi: {
    id: 'serpgidi',
    brand: 'SERPGidi',
    url: 'https://serpgidi.com/',
    campaign: 'serpgidi_launch',
    image: {
      src: '/news/media/partner-serpgidi-600.gif',
      width: 600,
      height: 600,
      alt: 'SERPGidi: Stop guessing what Google wants. Try 5 free analyses, no card needed.',
    },
    headline: 'Stop guessing what Google wants',
    pitch: 'Type a keyword and see what it takes to rank for it. Try 5 free analyses, no card needed.',
    cta: 'Try 5 free analyses',
  },
  getshortlisted: {
    id: 'getshortlisted',
    brand: 'GetShortlisted',
    url: 'https://getshortlistednow.com/',
    campaign: 'getshortlisted_launch',
    image: {
      src: '/news/media/partner-getshortlisted-600.gif',
      width: 600,
      height: 600,
      alt: 'GetShortlisted: ATS-friendly UK CV and cover letter builder.',
    },
    headline: 'Your CV gets read by software first',
    pitch: 'Paste a job advert and get an ATS-friendly UK CV and cover letter written for it. 5 free tailored applications.',
    cta: 'Build my CV free',
  },
  seogidi: {
    id: 'seogidi',
    brand: 'SEOGidi',
    url: 'https://seogidi.com/seo-growth-marketing-course/',
    campaign: 'seogidi_course_jan2027',
    image: {
      src: '/news/media/partner-seogidi-course-600.gif',
      width: 600,
      height: 600,
      alt: 'SEOGidi SEO Growth & Marketing Course: next cohort starts 11 January 2027, ₦102,000 or $75 one-time. Enrol now.',
    },
    headline: 'Learn SEO in 8 weeks, get an internship',
    pitch: 'Online SEO & growth marketing course for beginners to pros. Live classes plus recordings, certificate and a guaranteed internship. Starts 11 January.',
    cta: 'Enrol now',
  },
};

/** Rotation order: every page shows them in turn so each brand gets a fair share. */
export const adRotation: Ad[] = [ads.seogidi, ads.serpgidi, ads.getshortlisted];

/** The advertiser link with UTM tags for this slot. */
export function adHref(ad: Ad, slot: string): string {
  const u = new URL(ad.url);
  u.searchParams.set('utm_source', 'talkglitz');
  u.searchParams.set('utm_medium', 'banner');
  u.searchParams.set('utm_campaign', ad.campaign);
  u.searchParams.set('utm_content', slot);
  return u.toString();
}

/** Picks one of the ads from a string (e.g. an article id) so pages share the impressions evenly. */
export function pickAd(seed: string): Ad {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return adRotation[Math.abs(h) % adRotation.length];
}

/** The next ad in the rotation, so two slots on one page never show the same brand. */
export function otherAd(ad: Ad): Ad {
  const i = adRotation.findIndex((a) => a.id === ad.id);
  return adRotation[(i + 1) % adRotation.length];
}
