# Security review: talkglitz.media and archive.talkglitz.media

Review date: 15 November 2026 · Commit reviewed: `2672ac9`…`fa35da2` · Fixes in: `b9043f9`
Frameworks: ISO/IEC 27001:2022 Annex A, ISO/IEC 42001:2023, OWASP Top 10 (2021), OWASP Top 10 for LLM Applications (2025).

## Scope and what the system is

| Part | What it does | Where |
|---|---|---|
| Public site | Shows @talkglitz Instagram posts as a blog. Read-only, no accounts. | Next.js 16 on Vercel (`src/`) |
| Archive | 23,380 old WordPress stories as static HTML. No server code. | Vercel static (`archive/`) |
| Studio | One shared login. Review AI drafts and post them to Instagram. | `/studio`, `/api/studio/*` |
| Hourly job | Reads news feeds, asks Gemini to draft posts, sends drafts to the Studio. | GitHub Actions (`automation/collect.mjs`) |
| Data | Drafts and the audit trail in Upstash Redis. No customer, payment or personal data. | Upstash |

Not applicable here (no feature exists): multi-tenant isolation, row-level security, end-user accounts and password storage, billing and webhooks (no Stripe), file uploads, SQL. Phase 1 of the review therefore covers the Studio's single-administrator access and object references only.

## Findings

Severity follows likelihood × impact for this system. **Status** is as of `b9043f9`.

### Critical

| # | Finding | Location | ISO / OWASP | Status |
|---|---|---|---|---|
| C1 | Next.js 16.3.8 had three published advisories: unauthenticated RCE in the image optimiser (SVG), unauthenticated RCE in `use cache` (typed arrays), DoS via Server Actions. The site didn't use the affected features, but the code paths shipped. | `package.json:17` | A.8.8 Management of technical vulnerabilities · OWASP A06 | **Fixed:** upgraded to 16.4.6 (`npm audit`: 0 vulnerabilities). Image optimiser disabled outright (`next.config.ts`, `images.unoptimized`). |

### High

| # | Finding | Location | ISO / OWASP | Status |
|---|---|---|---|---|
| H1 | Cross-site request forgery on Studio actions. Browsers re-send saved Basic-auth credentials, and the action route parsed any body as JSON, so another website could make a signed-in browser post a draft to Instagram. | `src/proxy.ts`, `src/app/api/studio/action/route.ts:26` | A.8.26 Application security requirements · OWASP A01 | **Fixed:** non-GET Studio requests must be same-origin (`Sec-Fetch-Site`, `Origin` fallback) and `application/json`; otherwise 403 and an audit entry. |
| H2 | No brute-force protection on the Studio login, and the password comparison returned early on the first wrong character (timing leak). A malformed header threw an unhandled error. | `src/proxy.ts:13-16` | A.8.5 Secure authentication · OWASP A07 | **Fixed:** constant-time comparison (`security.ts` `constantTimeEqual`); 8 wrong passwords per address per 15 min → 429 lockout (Redis); header decoding can't throw. |
| H3 | Server-side request forgery. The picture fetcher validated only the pasted hostname, then followed redirects automatically and never checked what the hostname resolved to, so a link could bounce the server to private or metadata addresses. | `src/lib/studio/picture.ts:42-50` | A.8.28 Secure coding · OWASP A10 | **Fixed:** manual redirects (max 4), each hop re-validated; DNS resolved and rejected if any address is loopback, private, link-local (incl. 169.254.169.254), CGNAT, multicast or IPv6 ULA / mapped. |

### Medium

| # | Finding | Location | ISO / OWASP | Status |
|---|---|---|---|---|
| M1 | No Content Security Policy; HSTS left to Vercel's default; no COOP. | `next.config.ts` headers | A.8.26 · OWASP A05 | **Fixed:** CSP (self + Google Analytics only, `object-src 'none'`, `frame-ancestors 'self'`, `form-action 'self'`), HSTS 2 years + includeSubDomains, COOP same-origin, tighter Permissions-Policy. Verified no violations in Chromium. `'unsafe-inline'` remains for Next.js's inline data; a nonce-based CSP is a future improvement. |
| M2 | No audit trail for Studio sign-ins, failures or publishing. | Studio routes | A.8.15 Logging · A.8.16 Monitoring | **Fixed:** `security.ts` `audit()`: UTC timestamp, event, actor, salted IP fingerprint, user agent, draft ID. Written to Redis (`studio:audit`, last 2,000) and the function log. Verified: no passwords, credentials or raw IPs recorded. |
| M3 | Studio action body fields weren't type-checked (an object where a string was expected caused a 500). | `action/route.ts:26-60` | A.8.28 · OWASP A03 | **Fixed:** action allow-list and string-type check on every field before use. |
| M4 | Revalidate secret accepted in the query string (ends up in logs and history). | `src/app/api/revalidate/route.ts:21` | A.8.24 Use of cryptography / secrets handling | **Fixed:** header only; GET removed. |
| M5 | One shared Studio account: no individual accountability and no second factor. | `src/proxy.ts` | A.5.16 Identity management · A.8.5 | **Open, accepted for now** (single operator). If more people get access: put the Studio behind Vercel Authentication / an identity provider with MFA and per-person accounts. |
| M6 | Prompt injection: article text from third-party sites goes into the Gemini prompt; a hostile page could steer the draft wording. | `automation/collect.mjs` `writeFull()` | ISO 42001 A.6.2.6 · OWASP LLM01 | **Mitigated:** model output is data only (no tools, no code execution); every draft needs a human approval before posting; links are re-validated server-side (`ingest/route.ts`); output rendered by React (escaped) and satori (text only). Optional next step: flag drafts whose caption contains URLs or phrases not in the source. |
| M7 | Gemini free tier: Google may use prompts to improve its products (no zero-data-retention). | `automation/collect.mjs` | ISO 42001 A.7.4 Data for AI · A.5.34 Privacy | **Accepted:** only public news text is sent: no personal, customer or Studio data. Move to a paid Gemini key (which isn't used for training) if non-public data is ever added. |
| M8 | Archive (static) sends no CSP / HSTS headers of its own. | `archive/vercel.json` | A.8.26 | **Open.** It has no forms, no logins and no scripts except the consent script; low risk. Add the same headers at the next archive change (each archive change triggers a 0.5 GB rebuild). |

### Low / housekeeping

- **L1:** The GitHub personal access token used for maintenance expires 20 Nov 2026; revoke it then rather than renew, and issue a fine-grained token only when changes are needed (A.5.17, A.8.2).
- **L2:** The Instagram token is a non-expiring Meta system-user token. Rotate it at least yearly and on any staff change (A.5.17).
- **L3:** `.env.example` doesn't list `STUDIO_PASSWORD`, `STUDIO_SECRET`, `KV_*` for the Studio or the GitHub `GEMINI_API_KEY` secret; document them (A.5.37 Documented operating procedures).
- **L4:** Public image routes (`/api/share/{id}`, `/api/studio/card/{id}`) are CPU-heavy; abuse is bounded by Vercel's automatic DDoS mitigation, long CDN caching and ID validation (`/^\d+$/` + must be a known post; draft IDs are random 64-bit).

## Verified controls already in place

- **Secrets:** none in the repository or its full git history (scanned for Meta, Google, GitHub, Slack and Stripe key formats). Server-only use; the only `NEXT_PUBLIC_*` values are the site URL, handle and contact email.
- **Machine endpoints** (`filter`, `ingest`, `publish-due`, `cron`, `revalidate`): bearer secrets compared with `timingSafeEqual`.
- **Object references:** post IDs must be numeric and belong to @talkglitz before any Graph API call (`instagram.ts:258-262`); draft IDs are random and regex-checked before Redis (`store.ts:45`). Redis is called with JSON command arrays, so no injection.
- **XSS:** no user-supplied HTML is rendered; the only `dangerouslySetInnerHTML` is JSON-LD with `<` escaped.
- **Transport:** SSL Labs A+, TLS 1.3, post-quantum key exchange, HSTS.
- **Privacy:** analytics loads only after consent; logs hold no passwords, tokens or raw IP addresses.

## How to read the audit trail

The last 2,000 Studio security events are kept in Redis under `studio:audit` (newest first). In the Upstash console: `LRANGE studio:audit 0 50`. The same lines appear in Vercel → talkglitz-media → Logs, searching for `[audit]`.
