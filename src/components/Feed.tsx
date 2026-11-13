'use client';

import { useState } from 'react';
import type { PostSummary } from '@/lib/types';
import { PostCard } from './PostCard';

interface Props {
  initial: PostSummary[];
  /** How many posts exist in total for this list, including ones not loaded yet. */
  total: number;
  /** Position of `initial[0]` in the full list (the home page keeps post 0 for the lead). */
  startOffset?: number;
  tag?: string;
}

export function Feed({ initial, total, startOffset = 0, tag }: Props) {
  const [posts, setPosts] = useState(initial);
  const [offset, setOffset] = useState(startOffset + initial.length);
  const [count, setCount] = useState(total);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const remaining = count - offset;

  async function showMore() {
    setState('loading');
    try {
      const params = new URLSearchParams({ offset: String(offset) });
      if (tag) params.set('tag', tag);
      const res = await fetch(`/api/posts?${params}`);
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { posts: PostSummary[]; total: number };
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...data.posts.filter((p) => !seen.has(p.id))];
      });
      const next = offset + data.posts.length;
      setOffset(next);
      // An empty page means the list ended early (posts were deleted), so stop offering more.
      setCount(data.posts.length ? data.total : next);
      setState('idle');
    } catch {
      setState('error');
    }
  }

  return (
    <>
      <ul className="feed">
        {posts.map((post) => (
          <li key={post.id} className="feed__item">
            <PostCard post={post} />
          </li>
        ))}
      </ul>

      {remaining > 0 && (
        <div className="feed__more">
          <button type="button" className="btn btn--line" onClick={showMore} disabled={state === 'loading'}>
            {state === 'loading' ? 'Loading posts' : 'Show more posts'}
          </button>
          <p className="feed__status" role="status">
            {state === 'error' ? 'Those posts didn’t load. Check your connection and try again.' : ''}
          </p>
        </div>
      )}
    </>
  );
}
