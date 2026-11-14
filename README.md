# talkglitz.media

The @talkglitz Instagram feed, published as a blog. Every post becomes a page with a headline, body text and topics. Today's stories sit at the top of the home page until Instagram removes them.

Built with Next.js 16 and TypeScript. No database and no CMS: Instagram is the only source of content.

## Try it now (2 minutes)

You need Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. With no Instagram token the site runs in **demo mode** on sample posts, with a yellow bar at the top saying so. The sample posts are invented; none describe real events.

## Connect Instagram

This uses Instagram's official API. There is no approved way to read an account without a token, and scraping gets sites blocked.

The live site is connected through the Meta app **TalkGlitz Website** (app ID 1815174563134088, under the TalkGlitz Media Network business portfolio) with a **system-user token that never expires**. If the token ever has to be replaced:

1. Go to https://developers.facebook.com/apps/1815174563134088 → Use cases → the Instagram use case → **API setup with Unified login**.
2. Under *2. Generate access tokens*, click **Generate token** next to `talkglitz`. An Instagram login window opens; approve it as @talkglitz.
3. Tick "I understand", copy the token (it starts with `EAA`), and paste it into the `IG_ACCESS_TOKEN` environment variable in Vercel. `IG_USER_ID` stays `17841402010188718`.
4. Redeploy.

@talkglitz must remain a professional (Business or Creator) account.

Treat the token like a password. It lives only on the server and is never sent to visitors.

### Instagram Login tokens (the other kind)

The site also accepts a long-lived Instagram Login token (starts with `IGAA`, 60-day lifetime). With one of those `IG_USER_ID` is not needed, the weekly cron job in `vercel.json` refreshes it, and the Redis store described below keeps the refreshed copy. Meta no longer offers this setup to newly created apps.

## Put it online (Vercel)

1. Push this folder to a GitHub repository.
2. At https://vercel.com choose Add New → Project and import the repository.
3. Under Environment Variables add:

   | Name | Value |
   | --- | --- |
   | `IG_ACCESS_TOKEN` | the token from above |
   | `IG_USER_ID` | `17841402010188718` (needed with an `EAA…` token) |
   | `NEXT_PUBLIC_SITE_URL` | `https://talkglitz.media` |
   | `CRON_SECRET` | any long random string (`openssl rand -hex 32`) |
   | `REVALIDATE_SECRET` | another long random string |

4. Deploy.
5. Only with an `IGAA…` token: in the project's Storage tab add **Upstash for Redis** (free tier) and connect it. This is where refreshed tokens are kept; see the next section.
6. In Settings → Domains add `talkglitz.media` and set the DNS records Vercel shows you.

Vercel's free Hobby plan is meant for non-commercial sites. A media business will most likely need the Pro plan; check their terms.

### Hosting somewhere else

Any host that runs Node.js 20.9+ works: `npm run build`, then `npm start`. Set the same environment variables, and have a scheduler call the token refresh once a week:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://talkglitz.media/api/cron/refresh-token
```

## Keeping the token alive

With the system-user token (`EAA…`) there is nothing to do: it does not expire. The weekly job still runs and simply reports that.

With an Instagram Login token (`IGAA…`): it lasts 60 days and a refresh gives it another 60. `vercel.json` schedules `/api/cron/refresh-token` every Monday at 03:00 UTC. With the Redis store connected, each refreshed token is saved and used automatically. Without the store the job still runs, but if Instagram hands back a different token there is nowhere to keep it; the job's response says so.

If the token ever dies (access revoked, account password changed), generate a new one as described under "Connect Instagram", replace `IG_ACCESS_TOKEN` and redeploy. Until then the site keeps showing the last posts it loaded.

## How the site behaves

- **New posts** show up within about 10 minutes. **Stories** within about 5.
- **Refresh on demand**, for example right after a big post:

  ```bash
  curl -X POST -H "Authorization: Bearer $REVALIDATE_SECRET" https://talkglitz.media/api/revalidate
  ```

  The next visit starts the refresh in the background; the visit after that shows the new content.
- **Stories** are only available from Instagram while they are live. After 24 hours they leave the site too. When no story is live the strip is hidden.
- **Headlines** come from the caption: the first line if it is short, otherwise the first sentence, otherwise a clean cut. A post with no caption is titled by type and date ("Photo from 5 Oct 2026").
- **Topics** are the hashtags. The block of hashtags at the end of a caption is removed from the body text and shown as topic links instead.
- **Videos** play on the page. Instagram withholds the file for some videos (usually licensed music); those show the cover image and a "Watch on Instagram" button.
- **Image links from Instagram expire.** When a saved page holds a dead link, the browser retries through `/api/media/…`, which fetches a fresh one. Shared-link previews use that same permanent address.
- **Likes and comment counts** are shown when Instagram provides them. Comments themselves are not shown.

### If Instagram is down

- Pages that have been visited before keep showing their last good copy.
- A page nobody has opened yet is built from the last posts the server loaded, when it has them.
- The remaining case is a page nobody has opened yet for a post older than the newest `IG_MAX_POSTS`. That page returns a plain "Internal Server Error" until Instagram answers again. It is not saved, so it fixes itself.

## Settings

All in `.env.local` (or the host's environment variables). `.env.example` lists every one with a description.

| Variable | Needed | What it does |
| --- | --- | --- |
| `IG_ACCESS_TOKEN` | yes | Instagram token, `EAA…` or `IGAA…`. Empty = demo mode. |
| `IG_USER_ID` | with `EAA…` | The Instagram account's numeric ID (`17841402010188718` for @talkglitz). |
| `NEXT_PUBLIC_SITE_URL` | yes | Public address, used in links, the sitemap and RSS. |
| `CRON_SECRET` | recommended | Protects the token refresh endpoint. |
| `REVALIDATE_SECRET` | recommended | Protects the refresh-on-demand endpoint. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | with `IGAA…` | Redis store for refreshed tokens. Added by the Upstash integration. `UPSTASH_REDIS_REST_URL` / `_TOKEN` also work. |
| `NEXT_PUBLIC_IG_HANDLE` | no | Defaults to `talkglitz`. |
| `NEXT_PUBLIC_CONTACT_EMAIL` | no | Adds a Contact link and an email button on the About page. |
| `IG_MAX_POSTS` | no | How many of the newest posts appear in lists and topics. Default 200, maximum 500. |
| `IG_API_VERSION` | no | Pin a Graph API version such as `v26.0`. Empty uses your Meta app's default. |

Older posts beyond `IG_MAX_POSTS` still open by direct link; they just don't appear in the lists.

## Changing things

| To change | Edit |
| --- | --- |
| Site name, description, time zone | `src/lib/config.ts` |
| How often Instagram is checked, posts per "Show more" | `src/lib/config.ts` (`feed`), plus the `revalidate` line at the top of each page |
| Colours, type sizes, spacing | the `:root` block at the top of `src/app/globals.css`. The colours are sampled from the logo. |
| Logo in the header and footer | `public/logo.webp` (square, transparent background, 192 px) |
| Browser tab icon, phone home-screen icon | `src/app/icon.png`, `src/app/apple-icon.png` |
| Picture shown when the home page is shared | `public/og.png` (1200 × 630) |
| How headlines are cut from captions | `splitHeadline` in `src/lib/transform.ts` |
| About page wording | `src/app/about/page.tsx` |
| Sample posts for demo mode | `src/lib/demo.ts` |

## Where things are

```
src/
  app/
    page.tsx                    home: stories, lead post, feed
    post/[slug]/page.tsx        one post
    topic/[tag]/page.tsx        posts for one hashtag
    about/page.tsx
    feed.xml/route.ts           RSS
    sitemap.ts, robots.ts
    api/posts                   "Show more posts"
    api/media/[id]              permanent media address (redirects to a fresh link)
    api/revalidate              refresh on demand
    api/cron/refresh-token      weekly token refresh
    demo-media/[seed]           artwork for demo mode
    globals.css                 all styles
  components/                   masthead, cards, story viewer, gallery, share bar
  lib/
    instagram.ts                the only file that talks to Instagram
    token.ts                    token storage and refresh
    transform.ts                caption → headline, body, topics, URL
    demo.ts                     sample content
    config.ts, format.ts, types.ts
```

## What was tested, and what wasn't

Tested in Chromium at phone and desktop sizes, light and dark: home, post pages (photo, gallery, video, reel), topic pages, About, the story viewer with photo and video stories, "Show more posts", and the not-found page.

The Instagram side was tested against a stand-in server that answers like Instagram's API: paging through posts, stories with expiry, a profile without a bio field, expired image links, token refresh with the Redis store, refresh on demand, and Instagram going down and coming back.

Not tested: the real Instagram API (it needs your login), Safari and Firefox, and a real Vercel deployment. Expect to spend a few minutes on first connection confirming that posts, stories and videos all come through for your account.

## Before you switch the domain

talkglitz.media currently serves an existing site with its own article URLs. Pointing the domain at this app replaces it: old article links will stop working and search traffic to them will be lost. Either move the old site to a subdomain (for example `archive.talkglitz.media`) and redirect old URLs there, or accept the loss knowingly. Redirect rules can go in `next.config.ts`.

## Studio: hourly Instagram drafts

Every hour a GitHub Action (`.github/workflows/studio.yml`, script in `automation/`)
reads Nigerian entertainment news feeds, Google News and Google Trends, has Google
Gemini (free tier; key in the `GEMINI_API_KEY` repository secret) write up to three
TalkGlitz-style drafts using only the facts in the source, and sends them to
`talkglitz.media/studio`.

A person reviews each draft at **talkglitz.media/studio** (username `studio`,
password = the `STUDIO_PASSWORD` environment variable in Vercel): check it
against the linked source, edit, then **Approve and schedule** or **Post now**.
Approved drafts go out at the next free slot: 7:30, 9:30, 11:30, 13:30, 15:30,
17:30, 19:30 and 21:30 Lagos time. Unreviewed drafts expire after 24 hours.

Each post is a branded image card (`/api/studio/card/[id]`) plus caption,
source credit and hashtags, published through Meta's Content Publishing API.
Nothing is ever posted without a person approving it.

| Setting | Where | What |
| --- | --- | --- |
| `STUDIO_PASSWORD` | Vercel | Studio password |
| `STUDIO_SECRET` | Vercel **and** GitHub repository secret | Lets the hourly job talk to the site |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Vercel (Upstash integration) | Draft storage |
| `automation/sources.json` | repository | Feeds and searches the job reads |
