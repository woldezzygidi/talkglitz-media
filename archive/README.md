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

A separate Vercel project with **Root Directory** set to `archive`. It needs
no environment variables and runs no server code.
