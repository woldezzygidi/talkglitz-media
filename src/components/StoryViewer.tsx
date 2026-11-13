'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, MouseEvent } from 'react';
import { site } from '@/lib/config';
import type { Story } from '@/lib/types';
import { Icon } from './Icon';
import { IgImage } from './IgImage';
import { TimeAgo } from './TimeAgo';

const IMAGE_DURATION_MS = 6000;
const HOLD_TO_PAUSE_MS = 220;

interface Props {
  stories: Story[];
  start: number;
  handle: string;
  avatar: string | null;
  onClose: () => void;
}

const fill = (value: number) => ({ '--p': value }) as CSSProperties;

/**
 * Full-screen story player. Tap right for next, left for previous, hold to
 * pause. Arrow keys, Space and Escape do the same from a keyboard.
 */
export function StoryViewer({ stories, start, handle, avatar, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const activeBar = useRef<HTMLSpanElement | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);

  const [index, setIndex] = useState(start);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [videoSrc, setVideoSrc] = useState<string | null>(null);

  const story = stories[index];
  const isVideo = story.type === 'video';

  const next = useCallback(() => {
    if (index >= stories.length - 1) onClose();
    else setIndex(index + 1);
  }, [index, stories.length, onClose]);

  const previous = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  // Latest values for the animation loop, which must not restart when they change.
  const pausedRef = useRef(paused);
  const nextRef = useRef(next);
  useEffect(() => {
    pausedRef.current = paused;
    nextRef.current = next;
  }, [paused, next]);

  // Open as a modal dialog: the browser handles focus trapping and Escape.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    closeRef.current?.focus();
    document.documentElement.classList.add('is-locked');
    return () => document.documentElement.classList.remove('is-locked');
  }, []);

  // Reset per story.
  useEffect(() => {
    setPaused(false);
    setVideoSrc(story.src ?? story.fallback);
    activeBar.current?.style.setProperty('--p', '0');
  }, [story]);

  // Photos advance on a timer.
  useEffect(() => {
    if (isVideo) return;
    let frame = 0;
    let last = performance.now();
    let elapsed = 0;
    const tick = (now: number) => {
      if (!pausedRef.current) elapsed += now - last;
      last = now;
      const progress = Math.min(1, elapsed / IMAGE_DURATION_MS);
      activeBar.current?.style.setProperty('--p', String(progress));
      if (progress >= 1) nextRef.current();
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [index, isVideo]);

  // Videos advance when they end.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (paused) video.pause();
    else video.play().catch(() => undefined);
  }, [paused, index, videoSrc]);

  // Warm the next photo so the switch is instant.
  useEffect(() => {
    const upcoming = stories[index + 1];
    if (upcoming?.poster) new Image().src = upcoming.poster;
  }, [index, stories]);

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'ArrowRight') next();
    else if (event.key === 'ArrowLeft') previous();
    else if (event.key === ' ' && !(event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement)) {
      event.preventDefault();
      setPaused((p) => !p);
    }
  }

  function onPointerDown() {
    held.current = false;
    holdTimer.current = setTimeout(() => {
      held.current = true;
      setPaused(true);
    }, HOLD_TO_PAUSE_MS);
  }

  function onPointerEnd() {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    if (held.current) setPaused(false);
  }

  /** A long press pauses; only a quick tap should change story. */
  function tap(action: () => void) {
    return (event: MouseEvent) => {
      if (held.current && event.detail > 0) {
        held.current = false;
        return;
      }
      action();
    };
  }

  return (
    <dialog
      ref={dialogRef}
      className="viewer"
      aria-label={`Stories from @${handle}`}
      onClose={onClose}
      onKeyDown={onKeyDown}
      onClick={(event) => event.target === dialogRef.current && onClose()}
    >
      <div className="viewer__frame">
        <div className="viewer__media">
          {isVideo && videoSrc ? (
            <video
              key={story.id}
              ref={videoRef}
              className="viewer__asset"
              src={videoSrc}
              poster={story.poster ?? undefined}
              autoPlay
              playsInline
              muted={muted}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (v.duration) activeBar.current?.style.setProperty('--p', String(v.currentTime / v.duration));
              }}
              onEnded={next}
              onError={() => (videoSrc !== story.fallback ? setVideoSrc(story.fallback) : next())}
            />
          ) : (
            <IgImage key={story.id} src={story.poster} fallback={story.posterFallback} alt={`Story ${index + 1} of ${stories.length}`} className="viewer__asset" eager />
          )}
        </div>

        <button
          type="button"
          className="viewer__zone viewer__zone--prev"
          aria-label="Previous story"
          onClick={tap(previous)}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onContextMenu={(e) => e.preventDefault()}
        />
        <button
          type="button"
          className="viewer__zone viewer__zone--next"
          aria-label="Next story"
          onClick={tap(next)}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onContextMenu={(e) => e.preventDefault()}
        />

        <div className="viewer__top">
          <div className="viewer__bars" aria-hidden="true">
            {stories.map((s, i) => (
              <span key={s.id} className="viewer__bar">
                <span
                  ref={i === index ? activeBar : undefined}
                  className="viewer__fill"
                  style={i === index ? undefined : fill(i < index ? 1 : 0)}
                />
              </span>
            ))}
          </div>

          <div className="viewer__head">
            <span className="viewer__avatar">
              <IgImage src={avatar ?? '/logo.webp'} fallback="/logo.webp" alt="" className="viewer__avatar-img" eager />
            </span>
            <span className="viewer__who">
              <strong>@{handle}</strong>
              <TimeAgo iso={story.timestamp} />
            </span>
            <span className="viewer__status" role="status">
              {paused ? 'Paused' : ''}
            </span>
            {isVideo && (
              <button type="button" className="viewer__btn" onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Turn sound on' : 'Turn sound off'}>
                <Icon name={muted ? 'soundOff' : 'soundOn'} />
              </button>
            )}
            <button ref={closeRef} type="button" className="viewer__btn" onClick={onClose} aria-label="Close stories">
              <Icon name="close" />
            </button>
          </div>
        </div>

        <a className="viewer__link" href={story.permalink ?? site.instagramUrl} target="_blank" rel="noopener noreferrer">
          <Icon name="instagram" size={18} />
          Open on Instagram
        </a>
      </div>
    </dialog>
  );
}
