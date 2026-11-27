# Jamie Benzies — Cloudflare site

Clean static rebuild of jamiebenzies.com with a Cloudflare Worker for the contact form.

- Live URL: <https://jamiebenzies.com>
- Preview URL: <https://jamiebenzies-website.jamiebenzies-cloudflare.workers.dev>
- Repository: <https://github.com/TablesNextJargon/jamiebenzies>

`www.jamiebenzies.com` redirects permanently to the apex domain. The preview
deployment is `noindex` and serves a disallow-all `robots.txt`.

## Stack

- Plain HTML, CSS and JavaScript, generated into `dist/` by `scripts/build.mjs`.
- Cloudflare Workers Static Assets with a Worker entry point in `src/worker.js`.
- Cloudflare Turnstile on the contact form.
- Cloudflare Email Sending for transactional notifications.
- Cloudflare WAF rate limiting for the contact endpoint.
- GitHub Actions for pull-request validation and `main` deployments.
- Self-hosted fonts, local WebP images with JPEG fallbacks, and long-lived browser caching for static assets.

## Routes

| URL | Source |
| --- | --- |
| `/` | `src/pages/home.html` |
| `/music/` | `src/pages/music.html` |
| `/biography/` | `src/pages/biography.html` |
| `/teaching/` | `src/pages/teaching.html` |
| `/shows/` | `src/pages/shows.html` |
| `/contact/` | `src/pages/contact.html` |
| `/privacy/` | `src/pages/privacy.html` |
| `/404.html` | `src/pages/404.html` |

`/shows` redirects to `/shows/`. The legacy `/shows-2/` and `/shows-2` redirect permanently to `/shows/`. Extensionless route URLs redirect to their trailing-slash form. `http://` requests redirect to `https://`, and the Worker also enforces this as a fallback.

The Teaching page links to the contact form. There is no separate Teaching or newsletter endpoint.

## Local development

Requirements: Node 24+, pnpm 12+, and Wrangler.

```sh
pnpm install
cp .dev.vars.example .dev.vars
pnpm dev
```

`pnpm dev` builds with the Turnstile test site key and starts `wrangler dev` at <http://localhost:8787>. The example `.dev.vars` uses the Turnstile test secret, a placeholder `OWNER_EMAIL` and `EMAIL_DRY_RUN=true`, so form submissions succeed locally without sending email.

Production-like build without starting the dev server:

```sh
pnpm build
pnpm check
pnpm test
```

`pnpm build` uses the public site key in `site.config.json`. `TURNSTILE_SITE_KEY` overrides it. `TURNSTILE_USE_TEST_KEY=1` forces the test key.

`pnpm test` runs the Worker test suite (23 tests) covering validation, Turnstile, email delivery, origin checks, redirects, preview noindex and security headers.

## Cloudflare resources

| Resource | Name / value |
| --- | --- |
| Worker | `jamiebenzies-website` |
| Routes | `jamiebenzies.com/*` and `www.jamiebenzies.com/*` |
| Turnstile widget | `jamiebenzies.com (Spin)` |
| Turnstile site key | `0x4AAAAAAGV5o7utaNYLmK_3` (public, committed in `site.config.json`) |
| Turnstile secret | `TURNSTILE_SECRET` (Cloudflare secret) |
| Sender | `website@jamiebenzies.com` |
| Owner recipient | `OWNER_EMAIL` (Cloudflare secret, not committed) |
| D1 database | None (removed) |

### Zone configuration

The zone is configured for:

- Always Use HTTPS: on.
- Minimum TLS version: 1.2.
- SSL mode: Full (strict).
- HSTS: enabled via Cloudflare (`max-age=63072000; includeSubDomains`) with `X-Content-Type-Options: nosniff`.
- Rate limiting: `5` POST requests to `/api/contact` per `10` seconds per IP; block for `10` seconds.
- DNS: the proxied apex `A` record uses the placeholder `192.0.2.1`. All traffic is handled by the Worker routes; there is no origin server. Keep the old hosting account decommissioned.

### Caching

`public/_headers` sets browser caching for hashed fonts (1 year, immutable), images (30 days), and CSS/JS (1 hour). HTML keeps the Workers default of `max-age=0, must-revalidate`.

### Preview hardening

The Worker adds `X-Robots-Tag: noindex` to every response on `*.workers.dev` and serves a disallow-all `robots.txt` there.

## Forms

- Contact: `POST /api/contact`

The contact form requires name and email; the message is optional. The button label is `Send` and the confirmation wording is:

> Thanks for contacting us! We will be in touch with you shortly.

Server-side behaviour:

- Validates field lengths, email syntax and request-body size.
- Rejects CR/LF in name and email; the visitor email is never used as the sender.
- Checks the request origin when `REQUIRE_ORIGIN=true`.
- Verifies the Turnstile token with Siteverify, checks hostname and action, and fails closed.
- Sends only to the fixed `OWNER_EMAIL`; `Reply-To` is the validated visitor address.
- Reports success only after the email binding accepts the message. Provider failures return an error and keep the visitor's fields in the browser.

Set the owner recipient once in Cloudflare:

```sh
CLOUDFLARE_ACCOUNT_ID=0d65dee08fe393430f7e08296402a445 wrangler secret put OWNER_EMAIL --name jamiebenzies-website
```

The secret persists across deploys. Do not add `OWNER_EMAIL` to GitHub or commit it to the repository.

## Email Sending

Email Sending is enabled for `jamiebenzies.com`. The additive SPF, DKIM, DMARC and `cf-bounce` MX records are configured. The owner Gmail destination was verified on 27 November 2026.

```sh
wrangler email sending list
wrangler email routing addresses list
```

## Privacy

`/privacy/` explains how contact-form details are used. The footer links to it, and the contact form links to it before submission. The site does not use analytics, advertising or tracking cookies.

## GitHub Actions

Two workflows are committed:

- `.github/workflows/ci.yml` runs on pull requests to `main`: install, build, content checks, tests. It never deploys and uses no deployment secrets.
- `.github/workflows/deploy.yml` runs on pushes to `main` and manual dispatch: install, build, require a production Turnstile key, tests, then `wrangler deploy`.

The deploy workflow uses a concurrency group with `cancel-in-progress: true`, so an older run cannot replace a newer deployment. It has `contents: read` only.

### Required GitHub configuration

Repository secrets:

| Secret | Purpose |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Scoped Cloudflare API token |
| `CLOUDFLARE_ACCOUNT_ID` | `0d65dee08fe393430f7e08296402a445` |

Optional repository variable:

| Variable | Purpose |
| --- | --- |
| `TURNSTILE_SITE_KEY` | Overrides the public site key from `site.config.json` |

The API token should be scoped to the Benzies account with:

- Workers Scripts: Edit
- Email Sending: Edit (to deploy the `send_email` binding)
- Zone → Workers Routes: Edit and Zone → Zone: Read for `jamiebenzies.com` (only for local `wrangler deploy` runs that manage routes)
- Turnstile: Edit (only needed for future widget changes)
- Zone → Zone WAF: Edit (only needed for future rate-limit changes)

Do not add `TURNSTILE_SECRET` or `OWNER_EMAIL` to GitHub. They stay in Cloudflare.

Do not configure a separate Cloudflare Git integration for this Worker; GitHub Actions is the deployment path.

The CI token does not have Workers Routes access, so the deploy workflow runs `scripts/prepare-deploy-config.mjs` to write `wrangler.deploy.json` without the `routes` block before uploading. Existing routes continue to point at the Worker, so code and asset deployments go live without modifying trigger configuration. To let CI manage routes, grant the token Workers Routes: Edit and Zone: Read and remove that preparation step.

### Deploying locally

The account has multiple Cloudflare accounts, so set the account ID explicitly:

```sh
CLOUDFLARE_ACCOUNT_ID=0d65dee08fe393430f7e08296402a445 pnpm deploy
```

## Inspecting failures

- GitHub Actions run logs show build, check, test and deploy output.
- `wrangler deployments list --name jamiebenzies-website`
- `wrangler tail jamiebenzies-website`
- Cloudflare dashboard: Worker logs, Turnstile, Email Sending, Security rules.

## Verification status

- Local build, content checks and 23 Worker tests pass.
- Live routes at `https://jamiebenzies.com` return 200; `/privacy/` is live; `/shows-2/` returns 301 to `/shows/`; `www` returns 301 to the apex; unknown paths return a genuine 404 page.
- Security headers are present on pages, redirects and API responses.
- `http://` returns 301 to `https://`; TLS 1.1 is rejected.
- The old www open redirect is fixed; protocol-relative paths stay on the apex domain.
- `/api/newsletter` and `/api/teaching` return 404; the D1 database and newsletter signup code have been removed.
- Browser cache headers are live for fonts, images, CSS and JS.
- The preview deployment returns `X-Robots-Tag: noindex` and disallows all crawlers.
- The music page loads with zero iframes and only local assets initially; players load from Bandcamp, SoundCloud or YouTube only after a visitor activates a facade.
- The real Turnstile secret is stored on the Worker and invalid tokens are rejected by the deployed backend.
- Email Sending is enabled and the Gmail destination is verified. Inbox placement has not been independently confirmed.

See `MIGRATION.md` for the content baseline, authorised exceptions and remaining dependencies.
