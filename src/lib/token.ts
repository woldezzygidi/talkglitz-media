/**
 * Instagram access token handling. Server only.
 *
 * Long-lived tokens last 60 days and can be refreshed for another 60. The
 * token you paste into IG_ACCESS_TOKEN is the starting point. When a Redis
 * store is configured (Upstash / Vercel KV), each refresh is saved there and
 * used from then on, so the site keeps itself alive with no manual steps.
 */

import { createHash } from 'node:crypto';
import { cache } from 'react';
import { revalidateTag } from 'next/cache';

/** Facebook Graph tokens start with "EAA"; Instagram Login tokens with "IGAA". */
export const isFacebookToken = (token: string) => token.startsWith('EAA');

/** The API host for a token. IG_API_BASE exists only so tests can point at a stand-in server. */
export function graphOrigin(token: string): string {
  const override = process.env.IG_API_BASE?.replace(/\/+$/, '');
  if (override) return override;
  return isFacebookToken(token) ? 'https://graph.facebook.com' : 'https://graph.instagram.com';
}

const STORE_KEY = 'talkglitz:ig-token';
const STORE_TAG = 'ig-token';

interface StoredToken {
  token: string;
  /** Fingerprint of the env token this one descends from. */
  seed: string;
  expiresAt: string;
}

const envToken = () => process.env.IG_ACCESS_TOKEN?.trim() || '';

/** With no token the site runs on built-in sample content. */
export const isDemoMode = () => !envToken();

const fingerprint = (token: string) => createHash('sha256').update(token).digest('hex').slice(0, 16);

function store() {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  return url && token ? { url, token } : null;
}

export const hasTokenStore = () => store() !== null;

async function readStored(): Promise<StoredToken | null> {
  const s = store();
  if (!s) return null;
  try {
    const res = await fetch(`${s.url}/get/${encodeURIComponent(STORE_KEY)}`, {
      headers: { Authorization: `Bearer ${s.token}` },
      next: { revalidate: 3600, tags: [STORE_TAG] },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result: string | null };
    return json.result ? (JSON.parse(json.result) as StoredToken) : null;
  } catch {
    return null;
  }
}

async function writeStored(value: StoredToken): Promise<boolean> {
  const s = store();
  if (!s) return false;
  const res = await fetch(s.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(['SET', STORE_KEY, JSON.stringify(value)]),
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  return res.ok;
}

/**
 * The token to use right now. A stored token wins only if it was refreshed
 * from the current env token; paste a new IG_ACCESS_TOKEN and it takes over.
 */
export const getAccessToken = cache(async (): Promise<string> => {
  const env = envToken();
  if (!env) return '';
  if (isFacebookToken(env)) return env; // never refreshed, so never stored
  const stored = await readStored();
  if (stored && stored.seed === fingerprint(env) && new Date(stored.expiresAt).getTime() > Date.now()) {
    return stored.token;
  }
  return env;
});

export interface RefreshResult {
  ok: boolean;
  message: string;
  expiresInDays?: number;
  stored?: boolean;
}

/** Called by the weekly cron. Never returns or logs the token itself. */
export async function refreshAccessToken(): Promise<RefreshResult> {
  const env = envToken();
  if (!env) return { ok: false, message: 'IG_ACCESS_TOKEN is not set.' };
  if (isFacebookToken(env)) {
    return { ok: true, message: 'This is a system-user token from Meta, which does not expire. Nothing to refresh.' };
  }

  const current = await getAccessToken();
  const url = new URL(`${graphOrigin(current)}/refresh_access_token`);
  url.searchParams.set('grant_type', 'ig_refresh_token');
  url.searchParams.set('access_token', current);

  let json: { access_token?: string; expires_in?: number; error?: { message?: string } } | null = null;
  try {
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    json = await res.json();
  } catch {
    return { ok: false, message: 'Could not reach Instagram to refresh the token.' };
  }

  if (!json?.access_token || !json.expires_in) {
    return {
      ok: false,
      message: `Instagram refused the refresh: ${json?.error?.message ?? 'unknown error'}. Generate a new token and update IG_ACCESS_TOKEN.`,
    };
  }

  const expiresInDays = Math.floor(json.expires_in / 86_400);
  const changed = json.access_token !== current;

  if (hasTokenStore()) {
    const saved = await writeStored({
      token: json.access_token,
      seed: fingerprint(env),
      expiresAt: new Date(Date.now() + json.expires_in * 1000).toISOString(),
    });
    // "max" swaps the new token in behind the scenes. A hard expiry here would
    // throw away every cached page at once, which is the last thing we want
    // if Instagram happens to be unreachable at that moment.
    if (saved) revalidateTag(STORE_TAG, 'max');
    return {
      ok: saved,
      stored: saved,
      expiresInDays,
      message: saved
        ? `Token refreshed and saved. Good for ${expiresInDays} days.`
        : 'Token refreshed but the store rejected the write. Check the KV/Upstash variables.',
    };
  }

  if (changed) {
    console.warn(
      '[talkglitz] Instagram issued a new token string but no token store is configured. ' +
        'Add the Upstash Redis integration so refreshed tokens are kept.',
    );
  }
  return {
    ok: !changed,
    stored: false,
    expiresInDays,
    message: changed
      ? 'Token refreshed, but Instagram issued a new token and there is nowhere to keep it. Add the Upstash Redis integration (see README).'
      : `Token lifetime extended. Good for ${expiresInDays} days.`,
  };
}
