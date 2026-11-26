/**
 * Puts the original videos and social posts back into archived stories.
 *
 * The WordPress clean-up turned every embed into a plain "Watch on YouTube" /
 * "View on X" / "View on Instagram" link. data/media.json (made by
 * tools/media-check.mjs) records which of those still exist and who posted
 * them. Using it, each link becomes:
 *
 *   YouTube    a thumbnail that turns into the YouTube player when tapped,
 *              credited to the channel. Nothing loads from YouTube until then
 *              except the thumbnail picture.
 *   X/Twitter  the post's text as a quote, credited to the author, with a
 *              button that loads the official embed.
 *   Instagram  a card that loads the official Instagram embed when tapped.
 *
 * Videos and posts that have been deleted, or whose owners turned off
 * embedding, stay as plain links.
 */

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const unescapeAttr = (s) => s.replace(/&amp;/g, '&');

/** The 11-character video id from any YouTube address, or null. */
export function youtubeId(url) {
  const u = unescapeAttr(url);
  const m =
    u.match(/youtu\.be\/([\w-]{11})/) ||
    u.match(/[?&]v=([\w-]{11})/) ||
    u.match(/youtube(?:-nocookie)?\.com\/(?:embed|shorts|live|v)\/([\w-]{11})/);
  return m ? m[1] : null;
}

/** A tweet's canonical address (https://twitter.com/{user}/status/{id}), or null. */
export function tweetKey(url) {
  const m = unescapeAttr(url).match(/(?:twitter|x)\.com\/(\w{1,15})\/status(?:es)?\/(\d{5,25})/i);
  return m ? `https://twitter.com/${m[1]}/status/${m[2]}` : null;
}

/** An Instagram post's canonical address and kind, or null. */
export function instagramKey(url) {
  const m = unescapeAttr(url).match(/instagram\.com\/(?:[\w.]+\/)?(p|reel|tv)\/([\w-]{5,})/i);
  return m ? { url: `https://www.instagram.com/${m[1].toLowerCase()}/${m[2]}/`, kind: m[1].toLowerCase() } : null;
}

const LINK = /<p class="out"><a href="([^"]+)"[^>]*>(Watch on YouTube|View on X|View on Instagram)<\/a><\/p>/g;

/**
 * Rewrites a story body. Returns { html, used } where used lists which kinds
 * of embed appear (so the page only gets the small script when it needs it).
 */
export function enrich(html, media) {
  const used = new Set();
  if (!html || !media) return { html, used };
  const out = html.replace(LINK, (whole, href, label) => {
    if (label === 'Watch on YouTube') {
      const id = youtubeId(href);
      const v = id && media.yt?.[id];
      if (!v) return whole;
      used.add('yt');
      const title = v.t || 'Video';
      const credit = v.a
        ? `Video: ${v.au ? `<a href="${esc(v.au)}" rel="noopener" target="_blank">${esc(v.a)}</a>` : esc(v.a)} on YouTube`
        : 'Video on YouTube';
      return `<figure class="vid">
<a class="vid__play" href="https://www.youtube.com/watch?v=${id}" data-yt="${id}" rel="noopener" target="_blank" aria-label="Play video: ${esc(title)}">
<img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="" loading="lazy" decoding="async" width="480" height="360">
<span class="vid__btn" aria-hidden="true"></span>
</a>
<figcaption>${credit}</figcaption>
</figure>`;
    }
    if (label === 'View on X') {
      const key = tweetKey(href);
      const t = key && media.tw?.[key];
      if (!t) return whole;
      used.add('tw');
      const by = t.a ? `${esc(t.a)}${t.h ? ` (@${esc(t.h)})` : ''}` : 'X';
      return `<figure class="social social--x" data-embed="x">
<blockquote class="social__quote" cite="${esc(key)}"><p>${esc(t.x || '')}</p></blockquote>
<figcaption>Post by ${by} on X <span class="dot" aria-hidden="true"></span> <a href="${esc(key)}" rel="noopener" target="_blank">View on X</a> <button type="button" class="social__load" data-x="${esc(key)}">Show the post</button></figcaption>
</figure>`;
    }
    const ig = instagramKey(href);
    if (!ig || media.ig?.[ig.url] === 0) return whole;
    used.add('ig');
    const what = ig.kind === 'reel' || ig.kind === 'tv' ? 'video' : 'post';
    return `<figure class="social social--ig" data-embed="ig">
<button type="button" class="social__card" data-ig="${esc(ig.url)}"><span class="social__ig" aria-hidden="true"></span><span>Show the Instagram ${what}</span></button>
<figcaption>From Instagram <span class="dot" aria-hidden="true"></span> <a href="${esc(ig.url)}" rel="noopener" target="_blank">View on Instagram</a></figcaption>
</figure>`;
  });
  return { html: out, used };
}

/**
 * The page script: swaps a video thumbnail for the YouTube player, and loads
 * X / Instagram embeds only when asked. Kept tiny and inline.
 */
export const MEDIA_SCRIPT = `<script>
document.addEventListener('click', function (e) {
  var yt = e.target.closest && e.target.closest('[data-yt]');
  if (yt) {
    e.preventDefault();
    var f = document.createElement('iframe');
    f.src = 'https://www.youtube-nocookie.com/embed/' + yt.dataset.yt + '?autoplay=1&rel=0&playsinline=1';
    f.title = yt.getAttribute('aria-label') || 'YouTube video';
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    f.allowFullscreen = true;
    f.loading = 'lazy';
    yt.replaceWith(f);
    return;
  }
  function load(src, cb) {
    if (document.querySelector('script[src="' + src + '"]')) return cb();
    var s = document.createElement('script'); s.src = src; s.async = true; s.onload = cb; document.body.appendChild(s);
  }
  var x = e.target.closest && e.target.closest('[data-x]');
  if (x) {
    var fig = x.closest('figure');
    var q = document.createElement('blockquote');
    q.className = 'twitter-tweet'; q.setAttribute('data-dnt', 'true');
    var a = document.createElement('a'); a.href = x.dataset.x; q.appendChild(a);
    fig.replaceWith(q);
    load('https://platform.twitter.com/widgets.js', function () { window.twttr && twttr.widgets && twttr.widgets.load(); });
    return;
  }
  var ig = e.target.closest && e.target.closest('[data-ig]');
  if (ig) {
    var box = ig.closest('figure');
    var b = document.createElement('blockquote');
    b.className = 'instagram-media'; b.setAttribute('data-instgrm-permalink', ig.dataset.ig); b.setAttribute('data-instgrm-version', '14');
    var l = document.createElement('a'); l.href = ig.dataset.ig; l.textContent = 'View on Instagram'; b.appendChild(l);
    box.replaceWith(b);
    load('https://www.instagram.com/embed.js', function () { window.instgrm && instgrm.Embeds.process(); });
  }
});
</script>`;
