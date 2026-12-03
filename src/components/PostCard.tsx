import Link from '@/components/Link';
import type { PostSummary } from '@/lib/types';
import { IgImage } from './IgImage';
import { Sticker } from './Sticker';
import { TimeAgo } from './TimeAgo';

export function PostCard({ post, eager }: { post: PostSummary; eager?: boolean }) {
  return (
    <article className="card">
      <Link href={post.href ?? `/post/${post.slug}`} className="card__link">
        <span className="card__media">
          <IgImage src={post.cover} fallback={post.coverFallback} alt="" className="card__img" eager={eager} />
          {post.label ? (
            <span className="sticker card__sticker">{post.label}</span>
          ) : (
            <Sticker kind={post.kind} slideCount={post.slideCount} className="card__sticker" />
          )}
        </span>
        <h3 className="card__title">{post.title}</h3>
      </Link>
      {post.excerpt && <p className="card__excerpt">{post.excerpt}</p>}
      <TimeAgo iso={post.timestamp} className="card__time" />
    </article>
  );
}
