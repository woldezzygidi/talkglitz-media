'use client';

import { site } from '@/lib/config';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="empty wrap">
      <h1 className="empty__title">Instagram isn’t answering right now</h1>
      <p>This page couldn’t load its posts. That usually clears within a minute.</p>
      <div className="empty__actions">
        <button type="button" className="btn btn--solid" onClick={reset}>
          Try again
        </button>
        <a className="btn btn--line" href={site.instagramUrl} target="_blank" rel="noopener noreferrer">
          Open @{site.handle} on Instagram
        </a>
      </div>
    </section>
  );
}
