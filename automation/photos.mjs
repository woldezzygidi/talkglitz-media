// Finds a freely licensed photo of a named person, band or organisation on
// Wikimedia Commons (via Wikidata), with the photographer and licence for the
// credit the licence requires. Real photos only: no stock, nothing AI-made.
// Same rules as archive/tools/commons-match.mjs, which matched the archive.

const UA = 'TalkGlitzNewsroom/1.0 (https://talkglitz.media; photo credits)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

async function api(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
      if (r.status === 429 || r.status >= 500) { await sleep(2000 * 2 ** i); continue; }
      return r.ok ? await r.json() : null;
    } catch { await sleep(1500 * 2 ** i); }
  }
  return null;
}

const KINDS = new Set(['Q5', 'Q215380', 'Q2088357', 'Q5741069', 'Q476028', 'Q847017']); // people, bands, clubs
const FREE = /^(cc[ -]by(-sa)?([ -][\d.]+)?|cc0|public domain|pd)/i;
const LOCAL = ['Q1033', 'Q117', 'Q1006', 'Q1044']; // Nigeria, Ghana, Guinea, Sierra Leone
const strip = (h) => String(h ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

const entities = new Map();

/**
 * The Wikidata entry for a person, band or club named exactly `name` (a nickname
 * only counts for someone from Nigeria/West Africa), or null. Born before 1900 never matches.
 */
export async function findEntity(name) {
  const key = norm(name);
  if (key.length < 4) return null;
  if (entities.has(key)) return entities.get(key);
  let pick = null;
  const s = await api(`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=7&search=${encodeURIComponent(name)}`);
  const ids = (s?.search ?? []).map((x) => x.id);
  if (ids.length) {
    const e = await api(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims|labels|aliases|descriptions|sitelinks&languages=en&ids=${ids.join('|')}`);
    const local = (x) => (x.claims?.P27 ?? []).concat(x.claims?.P17 ?? []).some((c) => LOCAL.includes(c.mainsnak?.datavalue?.value?.id));
    const cands = ids.map((id) => e?.entities?.[id]).filter(Boolean).filter((x) => {
      const kinds = (x.claims?.P31 ?? []).map((c) => c.mainsnak?.datavalue?.value?.id);
      const label = norm(x.labels?.en?.value ?? '');
      const aliases = (x.aliases?.en ?? []).map((a) => norm(a.value));
      const born = Number(String(x.claims?.P569?.[0]?.mainsnak?.datavalue?.value?.time ?? '+2000').slice(1, 5));
      const named = label === key || (aliases.includes(key) && local(x));
      return kinds.some((k) => KINDS.has(k)) && named && born >= 1900;
    });
    pick = cands.find(local) ?? (cands.length === 1 ? cands[0] : null);
  }
  entities.set(key, pick);
  return pick;
}

const claim = (x, p) => x?.claims?.[p]?.[0]?.mainsnak?.datavalue?.value ?? null;

/** Their official handles as recorded on Wikidata: {name, instagram, x, wikipedia}. */
export async function officialAccounts(name) {
  const x = await findEntity(name);
  if (!x) return null;
  return {
    name: x.labels?.en?.value ?? name,
    instagram: claim(x, 'P2003'),
    x: claim(x, 'P2002'),
    tiktok: claim(x, 'P7085'),
    youtube: claim(x, 'P2397'), // channel id
    wikipedia: x.sitelinks?.enwiki?.title ?? null,
  };
}

const cache = new Map();

/** A credited, freely licensed Commons photo of `name`, or null. The owner must be named. */
export async function findPhoto(name) {
  const key = norm(name);
  if (cache.has(key)) return cache.get(key);
  let found = null;
  const pick = await findEntity(name);
  const file = claim(pick, 'P18');
  if (file) {
    const ii = await api(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata|size&iiurlwidth=1600&titles=${encodeURIComponent(`File:${file}`)}`);
    const info = Object.values(ii?.query?.pages ?? {})[0]?.imageinfo?.[0];
    const m = info?.extmetadata ?? {};
    const licence = m.LicenseShortName?.value ?? '';
    const by = strip(m.Artist?.value).slice(0, 120);
    if (info && by && FREE.test(licence) && m.NonFree?.value !== 'true') {
      found = {
        who: pick.labels.en.value,
        src: String(info.thumburl ?? info.url).split('?')[0],
        width: info.thumbwidth ?? info.width,
        height: info.thumbheight ?? info.height,
        page: info.descriptionurl,
        by,
        licence,
        licenceUrl: m.LicenseUrl?.value ?? '',
      };
    }
  }
  cache.set(key, found);
  return found;
}

/**
 * Recent posts on someone's official Instagram (a business/creator account),
 * read through the Instagram Graph API's business discovery with TalkGlitz's
 * own token. Returns [{id, permalink, caption, timestamp, type, image}] or [].
 */
export async function instagramPosts(handle, { token = process.env.IG_ACCESS_TOKEN, me = process.env.IG_USER_ID || '17841402010188718' } = {}) {
  if (!handle || !token?.startsWith('EAA')) return [];
  const fields = `business_discovery.username(${handle}){username,media.limit(25){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url}}}`;
  try {
    const r = await fetch(`https://graph.facebook.com/v22.0/${me}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(30000) });
    const j = await r.json();
    if (!r.ok) {
      console.log(`      instagram @${handle}: ${j.error?.message ?? r.status}`);
      return [];
    }
    return (j.business_discovery?.media?.data ?? []).map((m) => {
      const first = m.media_type === 'CAROUSEL_ALBUM' ? m.children?.data?.find((c) => c.media_type === 'IMAGE') : null;
      return {
        id: m.id,
        permalink: m.permalink,
        caption: m.caption ?? '',
        timestamp: m.timestamp,
        type: m.media_type,
        image: first?.media_url ?? (m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url) ?? null,
      };
    });
  } catch (e) {
    console.log(`      instagram @${handle}: ${e.message}`);
    return [];
  }
}
