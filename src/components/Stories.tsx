'use client';

import { useEffect, useState } from 'react';
import { formatTimeLeft } from '@/lib/format';
import type { Story } from '@/lib/types';
import { IgImage } from './IgImage';
import { StoryViewer } from './StoryViewer';

interface Props {
  stories: Story[];
  handle: string;
  avatar: string | null;
}

/**
 * Today's Instagram stories. Each tile shows how long it has left, because
 * Instagram removes a story 24 hours after it goes up.
 */
export function Stories({ stories, handle, avatar }: Props) {
  const [now, setNow] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  // The page may be a few minutes old, so expiry is re-checked in the browser.
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 60_000);
    return () => clearInterval(timer);
  }, []);

  const live = now === null ? stories : stories.filter((s) => new Date(s.expiresAt).getTime() > now);
  if (live.length === 0) return null;

  return (
    <section className="stories wrap" id="stories" aria-labelledby="stories-heading">
      <div className="stories__head">
        <h2 id="stories-heading" className="stories__title">
          On our story today
        </h2>
        <p className="stories__note">Each one disappears 24 hours after it goes up.</p>
      </div>

      <ul className="stories__rail">
        {live.map((story, i) => (
          <li key={story.id}>
            <button
              type="button"
              className="story-tile"
              onClick={() => setOpen(i)}
              aria-label={`Open story ${i + 1} of ${live.length}`}
            >
              <span className="story-tile__ring">
                <IgImage src={story.poster} fallback={story.posterFallback} alt="" className="story-tile__img" eager={i < 4} />
              </span>
              <span className="story-tile__left" suppressHydrationWarning>
                {formatTimeLeft(story.expiresAt, now ?? Date.now())}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {open !== null && (
        <StoryViewer stories={live} start={Math.min(open, live.length - 1)} handle={handle} avatar={avatar} onClose={() => setOpen(null)} />
      )}
    </section>
  );
}
