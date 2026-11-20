'use client';

import { useMemo, useState } from 'react';
import { formatLagos } from '@/lib/studio/slots';
import type { Draft, DraftStatus } from '@/lib/studio/types';
import { TimeAgo } from './TimeAgo';

const TABS: { key: DraftStatus | 'all'; label: string }[] = [
  { key: 'pending', label: 'To review' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'published', label: 'Posted' },
  { key: 'failed', label: 'Failed' },
  { key: 'skipped', label: 'Skipped' },
];

export function StudioBoard({ initial, slots, error }: { initial: Draft[]; slots: string[]; error: string }) {
  const [drafts, setDrafts] = useState(initial);
  const [tab, setTab] = useState<DraftStatus | 'all'>('pending');
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const d of drafts) c[d.status] = (c[d.status] ?? 0) + 1;
    return c;
  }, [drafts]);
  const shown = drafts
    .filter((d) => (tab === 'skipped' ? d.status === 'skipped' || d.status === 'expired' : d.status === tab))
    .sort((a, b) => (tab === 'scheduled' ? (a.slot ?? 0) - (b.slot ?? 0) : b.createdAt - a.createdAt));

  const update = (d: Draft) => setDrafts((all) => all.map((x) => (x.id === d.id ? d : x)));

  return (
    <section className="studio wrap">
      <header className="studio__head">
        <h1 className="doc__title">Studio</h1>
        <p className="studio__note">
          New drafts arrive every hour. Check the facts against the source, edit if needed, then schedule. Approved posts go
          out at the next free slot: {slots.join(', ')} (Lagos time).
        </p>
        {error && <p className="studio__error" role="alert">{error}</p>}
      </header>

      <nav className="studio__tabs" aria-label="Draft lists">
        {TABS.map((t) => {
          const n = t.key === 'skipped' ? (counts.skipped ?? 0) + (counts.expired ?? 0) : counts[t.key] ?? 0;
          return (
            <button key={t.key} type="button" className={tab === t.key ? 'is-on' : ''} aria-pressed={tab === t.key} onClick={() => setTab(t.key)}>
              {t.label} <span>{n}</span>
            </button>
          );
        })}
      </nav>

      {shown.length === 0 ? (
        <p className="studio__empty">
          {tab === 'pending' ? 'Nothing waiting. The next batch of drafts arrives within the hour.' : 'Nothing here yet.'}
        </p>
      ) : tab === 'skipped' ? (
        <>
          <p className="studio__note">Skipped and expired drafts are deleted for good 24 hours after they land here. Move one back to review before then to keep it.</p>
          <ul className="studio__list">
            {shown.map((d) => (
              <li key={d.id}>
                <DraftCard draft={d} onChange={update} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <ul className="studio__list">
          {shown.map((d) => (
            <li key={d.id}>
              <DraftCard draft={d} onChange={update} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DraftCard({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const [cardText, setCardText] = useState(draft.cardText);
  const [caption, setCaption] = useState(draft.caption);
  const [hashtags, setHashtags] = useState(draft.hashtags.join(' '));
  const [category, setCategory] = useState(draft.category);
  const [image, setImage] = useState(draft.image ?? '');
  const [imageCredit, setImageCredit] = useState(draft.imageCredit ?? '');
  const [videoUrl, setVideoUrl] = useState(draft.videoUrl ?? '');
  const [format, setFormat] = useState(draft.format ?? 'card');
  const [slides, setSlides] = useState((draft.slides ?? []).join('\n'));
  const [reelVideo, setReelVideo] = useState(draft.reelVideo ?? '');
  const [sourceName, setSourceName] = useState(draft.sources[0]?.name ?? '');
  const [sourceUrl, setSourceUrl] = useState(draft.sources[0]?.url ?? '');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(draft.error ?? '');
  const editable = draft.status !== 'published';

  async function act(action: string, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(action);
    setMsg('');
    try {
      const res = await fetch('/api/studio/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: draft.id, action, cardText, caption, hashtags, category, image, imageCredit, videoUrl, sourceName, sourceUrl, format, slides, reelVideo }),
      });
      const json = (await res.json()) as { draft?: Draft; message?: string };
      if (json.draft) {
        onChange(json.draft);
        setImage(json.draft.image ?? '');
        setImageCredit(json.draft.imageCredit ?? '');
        setVideoUrl(json.draft.videoUrl ?? '');
        setFormat(json.draft.format ?? 'card');
        setSlides((json.draft.slides ?? []).join('\n'));
        setReelVideo(json.draft.reelVideo ?? '');
        setSourceName(json.draft.sources[0]?.name ?? '');
        setSourceUrl(json.draft.sources[0]?.url ?? '');
      }
      if (!res.ok) setMsg(json.message ?? 'That didn’t work. Try again.');
      else if (json.message) setMsg(json.message);
      else if (action === 'save') setMsg('Saved.');
    } catch {
      setMsg('Couldn’t reach the server. Check your connection and try again.');
    } finally {
      setBusy('');
    }
  }

  return (
    <article className="draft">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <div className="draft__preview">
        <img className="draft__card" src={`/api/studio/card/${draft.id}?v=${draft.updatedAt}`} alt="" loading="lazy" width={1080} height={1350} />
        {draft.format === 'carousel' && !!draft.slides?.length && (
          <div className="draft__slides" aria-label="Carousel pictures after the card">
            {draft.slides.map((_, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={`/api/studio/slide/${draft.id}/${i}?v=${draft.updatedAt}`} alt={`Slide ${i + 2}`} loading="lazy" width={216} height={270} />
            ))}
          </div>
        )}
        {draft.format === 'reel' && draft.reelVideo && (
          <video className="draft__video" src={draft.reelVideo} controls muted playsInline preload="metadata" poster={`/api/studio/card/${draft.id}?v=${draft.updatedAt}`} />
        )}
      </div>
      <div className="draft__body">
        <p className="draft__meta">
          <TimeAgo iso={new Date(draft.createdAt).toISOString()} />
          {draft.status === 'scheduled' && draft.slot && <strong>Goes out {formatLagos(draft.slot)}</strong>}
          {draft.status === 'published' && draft.igPermalink && (
            <a href={draft.igPermalink} target="_blank" rel="noopener noreferrer">View on Instagram</a>
          )}
        </p>
        {draft.whyHot && <p className="draft__why">{draft.whyHot}</p>}
        <p className="draft__sources">
          Check against:{' '}
          {draft.sources.map((s, i) => (
            <span key={s.url}>
              {i > 0 && ', '}
              <a href={s.url} target="_blank" rel="noopener noreferrer">{s.name || 'source'}</a>
            </span>
          ))}
        </p>

        <label className="draft__field">
          <span>Headline on the image</span>
          <input value={cardText} maxLength={110} onChange={(e) => setCardText(e.target.value)} disabled={!editable} />
        </label>
        <label className="draft__field">
          <span>Caption (keep the first paragraph short: it becomes the headline on talkglitz.media)</span>
          <textarea value={caption} rows={7} onChange={(e) => setCaption(e.target.value)} disabled={!editable} />
        </label>
        <div className="draft__row">
          <label className="draft__field">
            <span>Hashtags</span>
            <input value={hashtags} onChange={(e) => setHashtags(e.target.value)} disabled={!editable} />
          </label>
          <label className="draft__field draft__field--small">
            <span>Label</span>
            <input value={category} maxLength={24} onChange={(e) => setCategory(e.target.value)} disabled={!editable} />
          </label>
        </div>

        <div className="draft__row">
          <label className="draft__field">
            <span>Picture link: the picture’s address, or the article / Instagram post it’s from (empty = text-only card)</span>
            <input value={image} type="text" inputMode="url" autoComplete="off" placeholder="https://…" onChange={(e) => setImage(e.target.value)} disabled={!editable} />
          </label>
          <label className="draft__field draft__field--small">
            <span>Photo credit</span>
            <input value={imageCredit} maxLength={60} onChange={(e) => setImageCredit(e.target.value)} disabled={!editable} />
          </label>
        </div>
        <div className="draft__row">
          <label className="draft__field draft__field--small">
            <span>Source name (shown as “📰 Source:” in the caption)</span>
            <input value={sourceName} maxLength={60} onChange={(e) => setSourceName(e.target.value)} disabled={!editable} />
          </label>
          <label className="draft__field">
            <span>Source link</span>
            <input value={sourceUrl} type="text" inputMode="url" autoComplete="off" placeholder="https://…" onChange={(e) => setSourceUrl(e.target.value)} disabled={!editable} />
          </label>
        </div>
        <label className="draft__field">
          <span>Video link (adds a play badge and a “Watch” link to the caption)</span>
          <input value={videoUrl} type="text" inputMode="url" autoComplete="off" placeholder="https://…" onChange={(e) => setVideoUrl(e.target.value)} disabled={!editable} />
        </label>
        <div className="draft__row">
          <label className="draft__field draft__field--small">
            <span>Post type</span>
            <select value={format} onChange={(e) => setFormat(e.target.value as typeof format)} disabled={!editable}>
              <option value="card">Picture card</option>
              <option value="carousel">Carousel (card + more pictures)</option>
              <option value="reel">Video (Reel)</option>
            </select>
          </label>
          {format === 'carousel' && (
            <label className="draft__field">
              <span>Carousel pictures after the card: one link per line, up to 9 (picture addresses, or the article / Instagram post they’re from)</span>
              <textarea value={slides} rows={4} placeholder={'https://…\nhttps://…'} onChange={(e) => setSlides(e.target.value)} disabled={!editable} />
            </label>
          )}
          {format === 'reel' && (
            <label className="draft__field">
              <span>Video file link: the video’s own address, ending in .mp4 or .mov (not a YouTube / TikTok / Instagram page). The card above becomes the cover.</span>
              <input value={reelVideo} type="text" inputMode="url" autoComplete="off" placeholder="https://…/video.mp4" onChange={(e) => setReelVideo(e.target.value)} disabled={!editable} />
            </label>
          )}
        </div>
        {editable && (
          <p className="draft__hint">Changed the picture or headline? Press Save edits and check the preview before posting.</p>
        )}

        {editable && (
          <div className="draft__actions">
            {draft.status === 'scheduled' ? (
              <button type="button" className="btn btn--line" onClick={() => act('unschedule')} disabled={!!busy}>
                Unschedule
              </button>
            ) : draft.status === 'skipped' || draft.status === 'expired' ? (
              <button type="button" className="btn btn--line" onClick={() => act('restore')} disabled={!!busy}>
                Move back to review
              </button>
            ) : (
              <button type="button" className="btn btn--solid" onClick={() => act('schedule')} disabled={!!busy}>
                {busy === 'schedule' ? 'Scheduling' : 'Approve and schedule'}
              </button>
            )}
            <button type="button" className="btn btn--line" onClick={() => act('now', 'Post this to Instagram right now?')} disabled={!!busy}>
              {busy === 'now' ? 'Posting' : 'Post now'}
            </button>
            <button type="button" className="btn btn--line" onClick={() => act('save')} disabled={!!busy}>
              Save edits
            </button>
            {draft.status !== 'skipped' && draft.status !== 'expired' && (
              <button type="button" className="btn btn--ghost" onClick={() => act('skip')} disabled={!!busy}>
                Skip
              </button>
            )}
          </div>
        )}
        {draft.status === 'published' && (
          <div className="draft__actions">
            <button
              type="button"
              className="btn btn--line"
              onClick={() => act('reuse', 'Move this back to review so you can fix it and post it again? Delete the old post in the Instagram app first if it shouldn’t stay up.')}
              disabled={!!busy}
            >
              Fix and post again
            </button>
          </div>
        )}
        <p className="draft__msg" role="status">{msg}</p>
      </div>
    </article>
  );
}
