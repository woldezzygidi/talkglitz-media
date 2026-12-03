export type MediaKind = 'photo' | 'video' | 'reel' | 'gallery';

export interface Tag {
  /** Lower-cased, used in URLs. */
  slug: string;
  /** As written in the caption, used for display. */
  label: string;
}

export interface Slide {
  type: 'image' | 'video';
  /** Direct CDN address. Instagram expires these, hence `fallback`. */
  src: string | null;
  poster: string | null;
  /** Stable address on this site that redirects to a fresh CDN URL. */
  fallback: string;
  posterFallback: string;
}

export interface Post {
  id: string;
  slug: string;
  kind: MediaKind;
  title: string;
  excerpt: string;
  /** Caption with the headline and the trailing hashtag block removed. */
  body: string;
  tags: Tag[];
  permalink: string;
  timestamp: string;
  cover: string | null;
  coverFallback: string;
  slides: Slide[];
  likes: number | null;
  comments: number | null;
}

/** The slice of a post that cards need. Keeps client payloads small. */
export type PostSummary = Pick<
  Post,
  'id' | 'slug' | 'kind' | 'title' | 'excerpt' | 'timestamp' | 'cover' | 'coverFallback'
> & {
  slideCount: number;
  /** Where the card links; Instagram posts default to /post/{slug}. */
  href?: string;
  /** A section label shown on the card instead of the media sticker (articles). */
  label?: string;
};

export interface Story {
  id: string;
  type: 'image' | 'video';
  src: string | null;
  poster: string | null;
  fallback: string;
  posterFallback: string;
  permalink: string | null;
  timestamp: string;
  expiresAt: string;
}

export interface Profile {
  username: string;
  name: string;
  bio: string;
  avatar: string | null;
  followers: number | null;
  mediaCount: number | null;
}

/* Raw shapes returned by the Instagram API. */

export interface IgChild {
  id: string;
  media_type: 'IMAGE' | 'VIDEO';
  media_url?: string;
  thumbnail_url?: string;
}

export interface IgMedia {
  id: string;
  caption?: string;
  media_type: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';
  media_product_type?: 'FEED' | 'REELS' | 'STORY' | 'AD';
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  timestamp: string;
  like_count?: number;
  comments_count?: number;
  children?: { data: IgChild[] };
}

export interface IgPage<T> {
  data: T[];
  paging?: { cursors?: { before?: string; after?: string }; next?: string };
}
