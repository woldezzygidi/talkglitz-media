import type { Metadata } from 'next';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CopyButton } from './CopyButton';

/**
 * TikTok videos ready to post (made daily by automation/tiktok.mjs).
 * Unlisted and kept out of search engines; bookmark it on your phone.
 */
export const metadata: Metadata = { title: 'TikTok queue', robots: { index: false, follow: false } };

type Entry = {
  day: string;
  title: string;
  url: string;
  video: string;
  seconds: number;
  hook: string;
  caption: string;
  searchTerms: string[];
  credit: string;
  createdAt: string;
};

function entries(): Entry[] {
  const dir = join(process.cwd(), 'content', 'tiktok');
  try {
    return readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Entry)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 30);
  } catch {
    return [];
  }
}

export default function TikTokQueue() {
  const list = entries();
  return (
    <section className="wrap tq">
      <header className="page-head">
        <h1 className="page-head__title">TikTok queue</h1>
        <p className="page-head__note">
          A new video every afternoon. Post it at 7–8pm: download it, upload in TikTok, add a trending sound, paste the caption.
        </p>
      </header>
      {list.length === 0 && <p>No videos yet. The first one arrives this afternoon.</p>}
      <ol className="tq__list">
        {list.map((e) => (
          <li key={e.video} className="tq__item">
            <video className="tq__video" src={e.video} controls playsInline preload="metadata" />
            <div className="tq__info">
              <p className="tq__day">
                {e.day} · {e.seconds}s
              </p>
              <h2 className="tq__title">{e.title}</h2>
              <p className="tq__label">Caption</p>
              <p className="tq__caption">{e.caption}</p>
              <div className="tq__actions">
                <CopyButton text={e.caption} />
                <a className="tq__btn" href={e.video} download>
                  Download video
                </a>
              </div>
              {e.searchTerms?.length > 0 && <p className="tq__meta">People search: {e.searchTerms.join(' · ')}</p>}
              {e.credit && <p className="tq__meta">{e.credit} (already on the video)</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
