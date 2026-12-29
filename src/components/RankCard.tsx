import { photoCredit, type ArticlePhoto, type RankBlock } from '@/lib/articles';

/** One entry of a countdown list: every entry gets the same card, with its own picture and credit. */
export default function RankCard({ b, photo }: { b: RankBlock; photo?: ArticlePhoto }) {
  return (
    <section className="rank" id={`no-${b.rank}`}>
      {photo && (
        <figure className="article__photo rank__photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.src} alt={photo.who} width={photo.width} height={photo.height} loading="lazy" decoding="async" />
          <figcaption className="credit">{photoCredit(photo)}</figcaption>
        </figure>
      )}
      <div className="rank__info">
        <p className="rank__no" aria-hidden="true">{b.rank}</p>
        <h2 className="rank__name">
          <span className="sr-only">Number {b.rank}: </span>
          {b.h}
        </h2>
        {b.score && <p className="rank__score">{b.score}</p>}
        {b.meta && <p className="rank__meta">{b.meta}</p>}
      </div>
    </section>
  );
}
