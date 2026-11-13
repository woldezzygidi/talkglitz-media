import type { ReactNode } from 'react';

/** Shared layout for About, Contact and the policy pages: one readable column. */
export function DocPage({ title, lede, updated, children }: { title: string; lede?: ReactNode; updated?: string; children: ReactNode }) {
  return (
    <article className="doc wrap">
      <header className="doc__head">
        <h1 className="doc__title">{title}</h1>
        {lede && <p className="doc__lede">{lede}</p>}
        {updated && <p className="doc__updated">Last updated {updated}</p>}
      </header>
      <div className="doc__body">{children}</div>
    </article>
  );
}
