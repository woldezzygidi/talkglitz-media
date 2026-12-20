// Auto-share new TalkGlitz stories to X, Facebook, Threads, LinkedIn and Pinterest.
//
// Runs every ~10 minutes from .github/workflows/social-share.yml. A story is
// shared once it has been live for SHARE_DELAY_MIN minutes (default 10) and
// its page answers 200. Each network is independent: a network with no
// credentials is skipped, and a failure is retried on later runs (up to
// MAX_ATTEMPTS) without blocking the others.
//
// State lives in social-state.json on the `social-state` branch so the bot
// never commits to main (and never triggers a site build).

import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';
import { join } from 'node:path';

const SITE = (process.env.SITE_URL || 'https://talkglitz.media').replace(/\/+$/, '');
const ARTICLES = process.env.ARTICLES_DIR || 'content/articles';
const STATE = process.env.STATE_FILE || 'social-state.json';
const DELAY_MIN = Number(process.env.SHARE_DELAY_MIN || 10);
const WINDOW_H = Number(process.env.SHARE_WINDOW_HOURS || 12); // ignore anything older
const PER_RUN = Number(process.env.SHARE_PER_RUN || 4); // per network, to avoid floods
const MAX_ATTEMPTS = 5;
const DRY = process.env.DRY_RUN === '1';
const EMOJI = { Music: '🎶', Nollywood: '🎬', Celebrity: '✨', Sport: '⚽', Style: '👗', Business: '💼', Culture: '🌍', 'Reality TV': '📺' };
const env = (k) => (process.env[k] || '').trim();

const now = Date.now();
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
// First run ever: start from now so the backlog isn't blasted out.
state.since ||= new Date(now).toISOString();
// SHARE_SINCE (workflow env) can reach further back, e.g. to share the rest of today.
if (env('SHARE_SINCE') && Date.parse(env('SHARE_SINCE')) < Date.parse(state.since)) state.since = env('SHARE_SINCE');
state.last ||= {};
// Space posts out: at most one post per network every SPACING_MIN minutes.
const SPACING_MIN = Number(process.env.SHARE_SPACING_MIN || 25);
const ready = (n) => !state.last[n] || now - Date.parse(state.last[n]) >= SPACING_MIN * 60_000;
state.posts ||= {};

const networks = {
  x: env('X_API_KEY') && env('X_API_SECRET') && env('X_ACCESS_TOKEN') && env('X_ACCESS_SECRET') ? postX : null,
  facebook: env('FB_PAGE_ID') && env('FB_PAGE_TOKEN') ? postFacebook : null,
  linkedin: env('LINKEDIN_ORG_ID') && (env('LINKEDIN_TOKEN') || env('LINKEDIN_REFRESH_TOKEN')) ? postLinkedIn : null,
  threads: env('THREADS_TOKEN') ? postThreads : null,
  pinterest: env('PINTEREST_BOARD_ID') && (env('PINTEREST_TOKEN') || env('PINTEREST_REFRESH_TOKEN')) ? postPinterest : null,
};

const articles = readdirSync(ARTICLES)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(ARTICLES, f), 'utf8')))
  .filter((a) => a.slug && a.publishedAt && !a.noSocial)
  .filter((a) => {
    const t = Date.parse(a.publishedAt);
    return t >= Date.parse(state.since) && t <= now - DELAY_MIN * 60_000 && t >= now - WINDOW_H * 3_600_000;
  })
  // Newest first, so fresh news never waits behind the backlog.
  .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

const done = Object.fromEntries(Object.keys(networks).map((n) => [n, 0]));
let changed = false;

for (const a of articles) {
  const url = `${SITE}/news/${a.slug}`;
  const rec = (state.posts[a.id] ||= {});
  const pending = Object.entries(networks).filter(([n, fn]) => fn && !(rec[n]?.ok && rec[n]?.id !== 'dry-run') && (rec[n]?.tries || 0) < MAX_ATTEMPTS && done[n] < 1 && ready(n));
  if (!pending.length) continue;
  if (!DRY && !(await isLive(url))) {
    rec.notLive = (rec.notLive || 0) + 1;
    changed = true;
    console.log(`not live yet: ${url}`);
    continue;
  }
  for (const [n, fn] of pending) {
    try {
      const id = DRY ? 'dry-run' : await fn(a, `${url}?utm_source=${n}&utm_medium=social`);
      rec[n] = { ok: true, id, at: new Date().toISOString() };
      if (!DRY) state.last[n] = rec[n].at;
      console.log(`✓ ${n}: ${a.title}`);
    } catch (e) {
      rec[n] = { ok: false, tries: (rec[n]?.tries || 0) + 1, error: String(e.message || e).slice(0, 300) };
      console.log(`✗ ${n}: ${a.title} — ${rec[n].error}`);
    }
    done[n]++;
    changed = true;
  }
}

// Keep the state file small: drop records older than 30 days.
for (const [id, r] of Object.entries(state.posts)) {
  const d = /^(\d{4})(\d{2})(\d{2})/.exec(id);
  if (d && now - Date.parse(`${d[1]}-${d[2]}-${d[3]}`) > 30 * 86_400_000) delete state.posts[id];
}
// A dry run never saves state, so it can't mark stories as shared.
if (!DRY) writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
console.log(changed ? 'state updated' : 'nothing to share');

// Tell the workflow whether anything is still waiting, and how long until the next
// post can go out, so it can run again then instead of waiting hours for cron.
{
  const live = Object.entries(networks).filter(([, fn]) => fn).map(([n]) => n);
  const waiting = readdirSync(ARTICLES)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(ARTICLES, f), 'utf8')))
    .filter((a) => a.slug && a.publishedAt && !a.noSocial && (state.posts[a.id]?.notLive || 0) < 12 && Date.parse(a.publishedAt) >= Date.parse(state.since) && Date.parse(a.publishedAt) >= now - WINDOW_H * 3_600_000)
    .filter((a) => live.some((n) => { const r = state.posts[a.id]?.[n]; return !(r?.ok && r?.id !== 'dry-run') && (r?.tries || 0) < MAX_ATTEMPTS; }));
  let waitS = 0;
  if (waiting.length) {
    const nextFree = Math.min(...live.map((n) => (state.last[n] ? Date.parse(state.last[n]) + SPACING_MIN * 60_000 : now)));
    const nextRipe = Math.min(...waiting.map((a) => Date.parse(a.publishedAt) + DELAY_MIN * 60_000));
    waitS = Math.max(60, Math.ceil((Math.max(nextFree, nextRipe) - now) / 1000) + 15);
  }
  console.log(`waiting: ${waiting.length} stor${waiting.length === 1 ? 'y' : 'ies'}${waiting.length ? `, next try in ${Math.round(waitS / 60)} min` : ''}`);
  if (process.env.GITHUB_OUTPUT) writeFileSync(process.env.GITHUB_OUTPUT, `waiting=${waiting.length}\nwait=${waitS}\n`, { flag: 'a' });
}
console.log('networks:', Object.entries(networks).map(([n, f]) => `${n}=${f ? 'on' : 'off (no credentials)'}`).join(', '));

// Dry run: check each connected account answers, without posting anything.
if (DRY && networks.threads) {
  try {
    const r = await fetch('https://graph.threads.net/v1.0/me?fields=id,username', { headers: { Authorization: `Bearer ${env('THREADS_TOKEN')}` } });
    const j = await json(r);
    console.log(`threads check: OK, @${j.username}`);
  } catch (e) {
    console.log(`threads check: FAILED, ${String(e.message || e).slice(0, 200)}`);
  }
}
if (DRY && networks.facebook) {
  try {
    const v = env('FB_GRAPH_VERSION') || 'v27.0';
    const r = await fetch(`https://graph.facebook.com/${v}/${env('FB_PAGE_ID')}?fields=name`, {
      headers: { Authorization: `Bearer ${env('FB_PAGE_TOKEN')}` },
    });
    const j = await json(r);
    console.log(`facebook check: OK, page "${j.name}"`);
  } catch (e) {
    console.log(`facebook check: FAILED, ${String(e.message || e).slice(0, 200)}`);
  }
}

// ── helpers ────────────────────────────────────────────────────────────

async function isLive(url) {
  try {
    const r = await fetch(url, { method: 'GET', redirect: 'follow' });
    return r.ok && new URL(r.url).pathname.startsWith('/news/');
  } catch {
    return false;
  }
}

function hashtags(a, max = 3) {
  return (a.tags || [])
    .map((t) => (typeof t === 'string' ? t : t.label || ''))
    .map((t) => t.split(/[^\p{L}\p{N}]+/u).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(''))
    .filter((t) => t && t.length <= 24)
    .slice(0, max)
    .map((t) => `#${t}`);
}

function photoUrl(a) {
  const src = a.photo?.src;
  if (!src) return null;
  return /^https?:\/\//.test(src) ? src : `${SITE}${src.startsWith('/') ? '' : '/'}${src}`;
}

// Conversion-first captions. Hand-written copy for the network (article.social[net])
// is the hook when present; otherwise the hook is built from the headline. The first
// line is kept short (feeds cut long openers at "See more"), the dek is added as a
// teaser only when it adds something, and every caption ends with one clear call to
// action pointing at the link card. Honest — no claims beyond the story itself.
function lead(a) {
  return `${EMOJI[a.category] || '🔥'} ${a.title}`;
}

const CTA = {
  facebook: '👇 Full story at the link below',
  threads: '👉 Full story:',
  linkedin: 'Read the full story ↓',
  pinterest: 'Tap through for the full story.',
};

function firstSentence(t = '') {
  const m = /^(.+?[.!?])(\s|$)/.exec(t.trim());
  return (m ? m[1] : t).trim();
}

function caption(a, net, { url = '', limit = 2000, tags = 2 } = {}) {
  const tagText = hashtags(a, tags).join(' ');
  const own = (a.social?.[net] || '').trim();
  let body;
  if (own) {
    body = own;
  } else {
    // No hand-written copy: emoji + headline, then the dek's first sentence as a teaser.
    body = lead(a);
    const tease = firstSentence(a.dek);
    if (tease && !a.title.toLowerCase().includes(tease.toLowerCase().slice(0, 40))) body += `\n\n${tease}`;
  }
  // One call to action, unless the copy already points at the link.
  const cta = /👇|👉|↓|full story|read more/i.test(body) ? '' : CTA[net] || '';
  const tail = `${cta ? `\n\n${cta}` : ''}${url ? `${cta.endsWith(':') ? ' ' : '\n\n'}${url}` : ''}${tagText ? `\n\n${tagText}` : ''}`;
  if (body.length + tail.length > limit) body = body.slice(0, Math.max(0, limit - tail.length - 1)).replace(/\s+\S*$/, '') + '…';
  return body + tail;
}

function textFor(a, url, limit, { withUrl = true, tags = 2, net } = {}) {
  return caption(a, net, { url: withUrl ? url : '', limit, tags });
}

async function json(res) {
  const t = await res.text();
  let j;
  try { j = JSON.parse(t); } catch { j = { raw: t }; }
  if (!res.ok) throw new Error(`${res.status} ${t.slice(0, 250)}`);
  return j;
}

// X (Twitter) — API v2, OAuth 1.0a user context.
async function postX(a, url) {
  // X counts every link as 23 characters.
  // X counts every link as 23 characters; add the dek as a teaser when it fits.
  const tags = hashtags(a, 2).join(' ');
  const fixed = 23 + 2 + (tags ? tags.length + 2 : 0);
  let head = a.social?.x || lead(a);
  if (head.length > 280 - fixed) head = head.slice(0, 280 - fixed - 1) + '…';
  if (!a.social?.x && a.dek && head.length + 2 + a.dek.length + fixed <= 280) head += `\n\n${a.dek}`;
  const text = `${head}\n\n${url}${tags ? `\n\n${tags}` : ''}`;
  const endpoint = 'https://api.x.com/2/tweets';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: oauth1('POST', endpoint), 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  return (await json(res)).data?.id;
}

function oauth1(method, url) {
  const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  const p = {
    oauth_consumer_key: env('X_API_KEY'),
    oauth_nonce: randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: env('X_ACCESS_TOKEN'),
    oauth_version: '1.0',
  };
  const base = [method, enc(url), enc(Object.keys(p).sort().map((k) => `${enc(k)}=${enc(p[k])}`).join('&'))].join('&');
  p.oauth_signature = createHmac('sha1', `${enc(env('X_API_SECRET'))}&${enc(env('X_ACCESS_SECRET'))}`).update(base).digest('base64');
  return 'OAuth ' + Object.keys(p).sort().map((k) => `${enc(k)}="${enc(p[k])}"`).join(', ');
}

// Facebook Page — Graph API link post.
async function postFacebook(a, url) {
  const v = env('FB_GRAPH_VERSION') || 'v27.0';
  const body = new URLSearchParams({ message: textFor(a, url, 2000, { withUrl: false, net: 'facebook' }), link: url, access_token: env('FB_PAGE_TOKEN') });
  const res = await fetch(`https://graph.facebook.com/${v}/${env('FB_PAGE_ID')}/feed`, { method: 'POST', body });
  return (await json(res)).id;
}

// LinkedIn company page — Posts API, article share.
async function postLinkedIn(a, url) {
  let token = env('LINKEDIN_TOKEN');
  if (env('LINKEDIN_REFRESH_TOKEN')) {
    const r = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: env('LINKEDIN_REFRESH_TOKEN'),
        client_id: env('LINKEDIN_CLIENT_ID'),
        client_secret: env('LINKEDIN_CLIENT_SECRET'),
      }),
    });
    token = (await json(r)).access_token || token;
  }
  const res = await fetch('https://api.linkedin.com/rest/posts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'LinkedIn-Version': env('LINKEDIN_VERSION') || '202510',
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify({
      author: `urn:li:organization:${env('LINKEDIN_ORG_ID')}`,
      commentary: textFor(a, url, 2900, { withUrl: false, tags: 3, net: 'linkedin' }).replace(/[(){}\[\]<>@|~_*#]/g, (c) => '\\' + c),
      visibility: 'PUBLIC',
      distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
      content: { article: { source: url, title: a.title.slice(0, 200), description: (a.dek || '').slice(0, 250) } },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    }),
  });
  if (!res.ok) await json(res);
  return res.headers.get('x-restli-id') || 'ok';
}

// Pinterest — create a Pin on a board, using the story photo.
async function postPinterest(a, url) {
  const img = photoUrl(a);
  if (!img) throw new Error('no photo to pin');
  let token = env('PINTEREST_TOKEN');
  if (env('PINTEREST_REFRESH_TOKEN')) {
    const r = await fetch('https://api.pinterest.com/v5/oauth/token', {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${env('PINTEREST_APP_ID')}:${env('PINTEREST_APP_SECRET')}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: env('PINTEREST_REFRESH_TOKEN') }),
    });
    token = (await json(r)).access_token || token;
  }
  const res = await fetch('https://api.pinterest.com/v5/pins', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      board_id: env('PINTEREST_BOARD_ID'),
      title: a.title.slice(0, 100),
      description: caption(a, 'pinterest', { limit: 500, tags: 5 }),
      link: url,
      alt_text: (a.photo?.who || a.title).slice(0, 500),
      media_source: { source_type: 'image_url', url: img },
    }),
  });
  return (await json(res)).id;
}

// Threads — create a text post with a link preview, then publish it.
async function postThreads(a, url) {
  // THREADS_USER_ID is optional: the token's own account ('me') is used by default.
  const base = `https://graph.threads.net/v1.0/${env('THREADS_USER_ID') || 'me'}`;
  const text = textFor(a, url, 500, { net: 'threads', tags: 1 });
  const make = (extra) => fetch(`${base}/threads`, {
    method: 'POST',
    body: new URLSearchParams({ media_type: 'TEXT', text, ...extra, access_token: env('THREADS_TOKEN') }),
  });
  // Threads sometimes refuses the link card ("Invalid Link Attachment") when its
  // crawler can't read the page in time. The link is in the text too, so post
  // without the card rather than dropping the story.
  let id;
  try {
    ({ id } = await json(await make({ link_attachment: url })));
  } catch (e) {
    if (!/link attachment|4279047/i.test(String(e.message || e))) throw e;
    ({ id } = await json(await make({})));
  }
  // Meta recommends a short pause before publishing a container.
  await new Promise((r) => setTimeout(r, 5000));
  const pub = await fetch(`${base}/threads_publish`, {
    method: 'POST',
    body: new URLSearchParams({ creation_id: id, access_token: env('THREADS_TOKEN') }),
  });
  return (await json(pub)).id;
}
