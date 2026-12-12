/**
 * MGID native ads for talkglitz.media (MGID site 625925).
 * One loader per page (in the layout) and each widget at most once per page.
 */
export const MGID_SITE_ID = 625925;
export const MGID_LOADER = `https://jsc.mgid.com/site/${MGID_SITE_ID}.js`;

export const MGID_WIDGETS = {
  /** In-article: mid-story, in the second half of the story. */
  inArticle: 2162974,
  /** Under-article: straight after the story ends, the highest-CTR spot. */
  underArticle: 1462723,
  /** Smart widget with infinite scroll: at the very bottom of the page. */
  smart: 2162975,
} as const;
