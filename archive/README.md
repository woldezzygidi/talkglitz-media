# archive.talkglitz.media

The old TalkGlitz WordPress site (23,380 articles, 2015–2026), kept as a fast
static archive at the same addresses it always had. No new posts are added.

- `data/` holds the cleaned articles (one gzipped JSON file per year) and
  `meta.json` (section, tag and writer names).
- `build.mjs` turns that into the site: one page per article, plus section,
  tag, writer, month, year and page listings at WordPress's own URLs, a
  search page, sitemaps and a 404 page. `node build.mjs` writes to `dist/`.
- `tools/clean.py` and `tools/polish.py` produced `data/` from the WordPress
  export. They removed every image, gallery, caption, audio/video player and
  dead download link, and every "see photos below" sentence, so no page can
  show a broken picture. Kept for the record; there is no need to run them again.

## How old links reach this site

talkglitz.media now serves the Instagram feed site (the folder above this
one). Its `next.config.ts` sends any address that isn't one of its own pages
to the same path here with a permanent 301 redirect.

## Hosting

Served by Cloudflare: the built pages live in the R2 bucket `talkglitz-archive`
and the Worker in `worker/` answers every request for archive.talkglitz.media
(same trailing-slash rule, redirects and headers as `vercel.json`, which it
replaces). `.github/workflows/archive-r2.yml` builds, uploads and deploys
whenever this folder changes, or by hand from the Actions tab. It needs the
`CLOUDFLARE_API_TOKEN` repository secret.

The old Vercel project (Root Directory `archive`) is kept only as a fallback
and can be paused once the Worker is live.

## Videos and social posts

The WordPress clean-up turned embeds into plain "Watch on YouTube" / "View on
X" / "View on Instagram" links. `tools/media-check.mjs` (run by
`.github/workflows/archive-media.yml`, monthly and by hand) checks which still
exist and who posted them, saving `data/media.json`. `build.mjs` then shows,
via `src/media.mjs`:

- YouTube: a thumbnail that becomes the player (youtube-nocookie) when tapped,
  credited "Video: <channel> on YouTube"; the thumbnail also becomes the
  story's share picture.
- X: the post's text and author, with a button for the official embed.
- Instagram: a button that loads the official embed.

Deleted or embed-disabled ones stay as plain links. `tools/wayback-pilot.mjs`
tests recovering original pictures from the Wayback Machine (report only,
in `reports/`).
