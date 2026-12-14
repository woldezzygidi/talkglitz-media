# Auto-sharing to X, Facebook, Threads, LinkedIn and Pinterest

`.github/workflows/social-share.yml` runs every 10 minutes. Any story in
`content/articles` that has been live for 10+ minutes is posted once to each
connected network (title, short summary where it fits, link, up to 3 hashtags;
Pinterest uses the story photo). Networks without secrets are skipped, failures
are retried up to 5 times, and state is kept on the `social-state` branch.

The first run only shares stories published **after** it starts, so the
backlog is not blasted out.

Add every value below in GitHub: **repo → Settings → Secrets and variables →
Actions → New repository secret**. Never paste keys into chat or code.

## X (@talkglitz)
1. developer.x.com → sign in as @talkglitz → create a Project and App.
2. App → User authentication settings → **Read and write**.
3. Keys and tokens → copy the API Key/Secret, then generate the Access Token/Secret
   (after setting Read and write).
4. Secrets: `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_SECRET`.
   Note: posting volume may need a paid X API tier.

## Facebook Page
1. developers.facebook.com → Create App (Business) → add the Page.
2. Graph API Explorer → get a User token with `pages_manage_posts`,
   `pages_read_engagement` → exchange for a long-lived token → call
   `/me/accounts` to get the **Page access token** (long-lived, doesn't expire).
3. Secrets: `FB_PAGE_ID`, `FB_PAGE_TOKEN`.

## Threads
1. In the same Meta app, add the **Threads API** use case with
   `threads_basic` and `threads_content_publish`; add the TalkGlitz Threads
   account as a tester and accept the invite in Threads settings.
2. Generate a long-lived Threads token (valid 60 days) and note the Threads user ID.
3. Secrets: `THREADS_USER_ID`, `THREADS_TOKEN`. Refresh the token before 60 days.

## LinkedIn company page
1. linkedin.com/developers → Create app → link it to the TalkGlitz company page
   and verify it from the page's admin.
2. Request the **Community Management API** product (approval can take days).
3. Generate a token with `w_organization_social` (valid 60 days; approved apps
   also get a refresh token).
4. Secrets: `LINKEDIN_ORG_ID` (number in the company admin URL), and either
   `LINKEDIN_TOKEN`, or `LINKEDIN_REFRESH_TOKEN` + `LINKEDIN_CLIENT_ID` +
   `LINKEDIN_CLIENT_SECRET` (auto-renews).

## Pinterest business account
1. developers.pinterest.com → create an app (needs approval for standard access).
2. Create a board for stories (e.g. "TalkGlitz News") and note its board ID.
3. Get an OAuth token with `boards:read`, `pins:write` (refresh token lasts a year).
4. Secrets: `PINTEREST_BOARD_ID`, and either `PINTEREST_TOKEN`, or
   `PINTEREST_REFRESH_TOKEN` + `PINTEREST_APP_ID` + `PINTEREST_APP_SECRET`.

## Testing
Actions → Social share → Run workflow → `dry_run = 1` logs what would be posted
without posting. The log line `networks: …` shows which networks are connected.
