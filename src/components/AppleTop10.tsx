'use client';

import { useEffect, useState } from 'react';
import type { AppleChart } from '@/lib/apple';

/**
 * "Top 10 in Nigeria right now": Apple Music's Top Songs chart for Nigeria.
 * Starts with the list baked in when the page was built, then swaps in the
 * latest order from /api/apple-top10 (the Cloudflare Worker, cached 15 min).
 * On phones it shows the top 5 with a button for the rest; from tablet width
 * up, all 10 in two columns.
 */
export function AppleTop10({ initial, slot }: { initial: AppleChart | null; slot: string }) {
  const [chart, setChart] = useState<AppleChart | null>(initial);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let live = true;
    fetch('/api/apple-top10', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AppleChart | null) => {
        if (live && data?.songs?.length) setChart(data);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!chart?.songs.length) return null;

  const updated = new Date(chart.updated);
  const label = updated.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' });

  return (
    <aside className={`chart10${open ? ' chart10--open' : ''}`} aria-labelledby={`chart10-${slot}`} data-chart10={slot}>
      <header className="chart10__head">
        <span className="chart10__live" aria-hidden="true" />
        <div className="chart10__titles">
          <h2 id={`chart10-${slot}`} className="chart10__title">
            Top 10 songs in Nigeria right now
          </h2>
          <p className="chart10__sub">
            Apple Music Top Songs · <time dateTime={chart.updated}>Updated {label} WAT</time>
          </p>
        </div>
      </header>

      <ol className="chart10__list">
        {chart.songs.map((s) => (
          <li key={`${s.rank}-${s.url}`} className="chart10__item">
            <a className="chart10__link" href={s.url} target="_blank" rel="noopener" aria-label={`No. ${s.rank}: ${s.name} by ${s.artist}, listen on Apple Music`}>
              <span className="chart10__rank" aria-hidden="true">
                {s.rank}
              </span>
              {s.art ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="chart10__art" src={s.art} alt="" width={56} height={56} loading="lazy" decoding="async" />
              ) : (
                <span className="chart10__art" aria-hidden="true" />
              )}
              <span className="chart10__meta">
                <span className="chart10__song">
                  {s.name}
                  {s.explicit && (
                    <abbr className="chart10__e" title="Explicit">
                      E
                    </abbr>
                  )}
                </span>
                <span className="chart10__artist">{s.artist}</span>
              </span>
              <span className="chart10__play" aria-hidden="true">
                ▶
              </span>
            </a>
          </li>
        ))}
      </ol>

      {chart.songs.length > 5 && (
        <button type="button" className="chart10__more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'Show top 5' : `Show all ${chart.songs.length}`}
        </button>
      )}
      <p className="chart10__note">Tap a song to listen on Apple Music. Chart data: Apple.</p>
    </aside>
  );
}
