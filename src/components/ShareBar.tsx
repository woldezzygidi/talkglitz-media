'use client';

import { useEffect, useState } from 'react';
import { brandPaths } from '@/lib/brandIcons';

type Net = 'whatsapp' | 'x' | 'facebook' | 'telegram' | 'linkedin' | 'email';

const LABEL: Record<Net, string> = {
  whatsapp: 'WhatsApp',
  x: 'X',
  facebook: 'Facebook',
  telegram: 'Telegram',
  linkedin: 'LinkedIn',
  email: 'Email',
};

function shareHref(net: Net, url: string, title: string): string {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  switch (net) {
    case 'whatsapp':
      return `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`;
    case 'x':
      return `https://x.com/intent/post?text=${t}&url=${u}&via=talkglitz`;
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${u}`;
    case 'telegram':
      return `https://t.me/share/url?url=${u}&text=${t}`;
    case 'linkedin':
      return `https://www.linkedin.com/sharing/share-offsite/?url=${u}`;
    case 'email':
      return `mailto:?subject=${t}&body=${encodeURIComponent(`${title}\n\n${url}`)}`;
  }
}

function Glyph({ name }: { name: Net | 'link' | 'share' | 'check' }) {
  if (name === 'email')
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </svg>
    );
  if (name === 'link')
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5" />
        <path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5" />
      </svg>
    );
  if (name === 'check')
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="m5 12.5 4.5 4.5L19 7.5" />
      </svg>
    );
  if (name === 'share')
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v12" />
        <path d="m7 8 5-5 5 5" />
        <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d={brandPaths[name]} />
    </svg>
  );
}

/**
 * Share row. WhatsApp first: it is how most of our readers pass gist along.
 * `compact` is the icon-only row under the headline; the full bar sits at the end.
 * Phones that support the system share sheet get a "Share" button too.
 */
export function ShareBar({ url, title, compact = false }: { url: string; title: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [native, setNative] = useState(false);

  useEffect(() => {
    setNative(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copy this link', url);
    }
  }

  async function nativeShare() {
    try {
      await navigator.share({ title, url });
    } catch {
      /* closed by the reader */
    }
  }

  const nets: Net[] = compact ? ['whatsapp', 'x', 'facebook'] : ['whatsapp', 'x', 'facebook', 'telegram', 'linkedin', 'email'];

  return (
    <div className={`share${compact ? ' share--compact' : ''}`}>
      {!compact && (
        <span className="share__label" id="share-label">
          Share this story
        </span>
      )}
      <ul className="share__list" aria-label={compact ? 'Share this story' : undefined} aria-labelledby={compact ? undefined : 'share-label'}>
        {nets.map((n) => (
          <li key={n}>
            <a
              className={`share__btn share__btn--${n}`}
              href={shareHref(n, url, title)}
              target={n === 'email' ? undefined : '_blank'}
              rel="noopener noreferrer"
              aria-label={`Share on ${LABEL[n]}`}
              title={`Share on ${LABEL[n]}`}
              data-share={n}
            >
              <Glyph name={n} />
            </a>
          </li>
        ))}
        <li>
          <button
            type="button"
            className={`share__btn share__btn--copy${copied ? ' is-done' : ''}`}
            onClick={copy}
            aria-label={copied ? 'Link copied' : 'Copy link'}
            title={copied ? 'Link copied' : 'Copy link'}
            data-share="copy"
          >
            <Glyph name={copied ? 'check' : 'link'} />
          </button>
        </li>
        {native && (
          <li>
            <button type="button" className="share__btn share__btn--native" onClick={nativeShare} aria-label="More ways to share" title="More ways to share" data-share="native">
              <Glyph name="share" />
            </button>
          </li>
        )}
      </ul>
      <span className="sr-only" role="status">
        {copied ? 'Link copied' : ''}
      </span>
    </div>
  );
}
