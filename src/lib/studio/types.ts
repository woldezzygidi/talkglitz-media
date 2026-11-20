/** How the post goes out on Instagram. */
export type DraftFormat = 'card' | 'carousel' | 'reel';

export type DraftStatus = 'pending' | 'scheduled' | 'published' | 'skipped' | 'failed' | 'expired';

export interface Source {
  name: string;
  url: string;
}

/** One proposed Instagram post, written by the hourly job and reviewed by a person. */
export interface Draft {
  id: string;
  createdAt: number;
  updatedAt: number;
  status: DraftStatus;
  /** Short headline printed on the image card. */
  cardText: string;
  caption: string;
  hashtags: string[];
  category: string;
  /** Why the job thinks this is worth posting: shown to the reviewer only. */
  whyHot: string;
  sources: Source[];
  /** The story's own picture (or video thumbnail), shown inside the card with a credit. */
  image?: string;
  /** Who the picture belongs to, printed on the card and in the caption. */
  imageCredit?: string;
  /** The story is mainly a video: the card gets a play badge and the caption links to it. */
  videoUrl?: string;
  /** Picture card (default), carousel (card + extra pictures) or Reel (video, card as cover). */
  format?: DraftFormat;
  /** Carousel: extra pictures after the card (direct image addresses), up to 9. */
  slides?: string[];
  /** Reel: direct address of the video file Instagram will download. */
  reelVideo?: string;
  /** Reel being processed by Instagram: finished on the next run. */
  igContainerId?: string;
  /** When it will go out (ms since epoch), once approved. */
  slot?: number;
  publishedAt?: number;
  igMediaId?: string;
  igPermalink?: string;
  error?: string;
}

/** What the hourly job sends in. */
export type IncomingDraft = Pick<Draft, 'cardText' | 'caption' | 'hashtags' | 'category' | 'whyHot' | 'sources' | 'image' | 'imageCredit' | 'videoUrl'>;
