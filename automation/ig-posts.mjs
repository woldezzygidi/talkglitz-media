// Newsroom photo research: list recent posts on official Instagram accounts (Graph API
// business discovery, TalkGlitz's own token) and save their images, so editors can pick
// the best original photo and credit the account. Usage: node automation/ig-posts.mjs out handle1 handle2 …
// Optional env SINCE (ISO date) keeps only posts from then on.
import { mkdir, writeFile } from 'node:fs/promises';

const [out = 'ig-out', ...handles] = process.argv.slice(2);
const token = process.env.IG_ACCESS_TOKEN;
const me = process.env.IG_USER_ID || '17841402010188718';
const since = process.env.SINCE ? Date.parse(process.env.SINCE) : 0;
await mkdir(out, { recursive: true });
const index = [];
for (const raw of handles) {
  const handle = raw.replace(/^@/, '').trim();
  if (!handle) continue;
  const fields = `business_discovery.username(${handle}){username,name,followers_count,media.limit(30){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}}}`;
  try {
    const r = await fetch(`https://graph.facebook.com/v22.0/${me}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(30000) });
    const j = await r.json();
    if (!r.ok) { console.log(`@${handle}: ${j.error?.message ?? r.status}`); index.push({ handle, error: j.error?.message ?? String(r.status) }); continue; }
    const bd = j.business_discovery ?? {};
    console.log(`@${handle}: ${bd.name ?? ''} · ${bd.followers_count ?? '?'} followers`);
    for (const m of bd.media?.data ?? []) {
      if (since && Date.parse(m.timestamp) < since) continue;
      const items = m.media_type === 'CAROUSEL_ALBUM' ? (m.children?.data ?? []) : [m];
      const files = [];
      let k = 0;
      for (const c of items) {
        k++;
        const isVid = c.media_type === 'VIDEO';
        for (const [u, ext] of [[isVid ? c.thumbnail_url : c.media_url, 'jpg'], ...(isVid ? [[c.media_url, 'mp4']] : [])]) {
          if (!u) continue;
          const name = `${handle}_${m.id}_${k}.${ext}`;
          try {
            const b = Buffer.from(await (await fetch(u, { signal: AbortSignal.timeout(60000) })).arrayBuffer());
            await writeFile(`${out}/${name}`, b);
            files.push(name);
          } catch (e) { console.log(`  fail ${name}: ${e.message}`); }
        }
      }
      index.push({ handle, permalink: m.permalink, timestamp: m.timestamp, type: m.media_type, caption: (m.caption ?? '').slice(0, 400), files });
      console.log(`  ${m.timestamp} ${m.permalink} ${files.length} files`);
    }
  } catch (e) { console.log(`@${handle}: ${e.message}`); index.push({ handle, error: e.message }); }
}
await writeFile(`${out}/index.json`, JSON.stringify(index, null, 1));
