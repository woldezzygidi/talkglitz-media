'use client';

import { useState } from 'react';

/** WhatsApp first: it is how most of our readers pass gist along. */
export function ShareBar({ url, title }: { url: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const text = encodeURIComponent(`${title} ${url}`);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copy this link', url);
    }
  }

  return (
    <div className="share">
      <span className="share__label" id="share-label">
        Share
      </span>
      <ul className="share__list" aria-labelledby="share-label">
        <li>
          <a className="share__item" href={`https://wa.me/?text=${text}`} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
        </li>
        <li>
          <a
            className="share__item"
            href={`https://x.com/intent/post?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            X
          </a>
        </li>
        <li>
          <button type="button" className="share__item" onClick={copy}>
            {copied ? 'Link copied' : 'Copy link'}
          </button>
        </li>
      </ul>
      <span className="sr-only" role="status">
        {copied ? 'Link copied' : ''}
      </span>
    </div>
  );
}
