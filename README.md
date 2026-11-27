# Jamie Benzies — Cloudflare migration

Clean static rebuild of jamiebenzies.com with a Cloudflare Worker for the Contact, Teaching and newsletter forms.

- Live URL: <https://jamiebenzies.com>
- Preview URL: <https://jamiebenzies-website.jamiebenzies-cloudflare.workers.dev>
- Repository: <https://github.com/TablesNextJargon/jamiebenzies>

The title-removal, visual-polish and music-facade redesign is live at the custom
domain and on the `workers.dev` preview. `www.jamiebenzies.com` redirects
permanently to the apex domain.
- Source download: left untouched in the parent directory; this repository is the deployable project.

## Stack

- Plain HTML, CSS and JavaScript, generated into `dist/` by a small Node build script.
- Cloudflare Workers Static Assets with a Worker entry point in `src/worker.js`.
- Cloudflare D1 for newsletter signups.
- Cloudflare Turnstile on Contact and Teaching.
- Cloudflare Email Sending binding for transactional notifications.
- GitHub Actions for pull-request validation and `main` deployments.

## Routes

| URL | Source |
| --- | --- |
| `/` | `src/pages/home.html` |
| `/music/` | `src/pages/music.html` |
| `/biography/` | `src/pages/biography.html` |
| `/teaching/` | `src/pages/teaching.html` |
| `/shows/` | `src/pages/shows.html` |
| `/contact/` | `src/pages/contact.html` |
| `/404.html` | `src/pages/404.html` |

`/shows` redirects to `/shows/`. The legacy `/shows-2/` and `/shows-2` redirect permanently to `/shows/`. Extensionless route URLs redirect to their trailing-slash form.

## Local development

Requirements: Node 24+, pnpm 12+, and Wrangler.

```sh
pnpm install
cp .dev.vars.example .dev.vars
pnpm exec wrangler d1 migrations apply DB --local
pnpm dev
```

`pnpm dev` builds with the Turnstile test site key and starts `wrangler dev` at <http://localhost:8787>. The example `.dev.vars` uses the Turnstile test secret and `EMAIL_DRY_RUN=true`, so form submissions succeed locally without sending email.

For a production-key build without starting the dev server:

```sh
pnpm build
pnpm check
pnpm test
```

`pnpm build` uses the public site key in `site.config.json`. `TURNSTILE_SITE_KEY` overrides it. `TURNSTILE_USE_TEST_KEY=1` forces the test key.

## Cloudflare resources

| Resource | Name / value |
| --- | --- |
| Worker | `jamiebenzies-website` |
| Routes | `jamiebenzies.com/*` and `www.jamiebenzies.com/*` |
| D1 database | `jamiebenzies-newsletter` (`aac61da1-57e9-4b40-a7a5-670b5faf87bb`) |
| Turnstile widget | `jamiebenzies.com (Spin)` |
| Turnstile site key | `0x4AAAAAAGV5o7utaNYLmK_3` (public, committed in `site.config.json`) |
| Turnstile secret | `TURNSTILE_SECRET` (Cloudflare secret, already set) |
| Sender | `website@jamiebenzies.com` |
| Owner recipient | configured server-side as `OWNER_EMAIL` in `wrangler.jsonc` |

The Turnstile widget allows `jamiebenzies.com`, `www.jamiebenzies.com`, the deployed `workers.dev` hostname, `localhost` and `127.0.0.1`. Production hostname validation is configured by `TURNSTILE_HOSTNAMES` in `wrangler.jsonc`; local development uses the test secret, which skips production hostname checks.

### Rotating the Turnstile secret

```sh
wrangler secret put TURNSTILE_SECRET --name jamiebenzies-website
```

The secret is never placed in Git, GitHub Actions, browser code or build output.
## Forms

- Contact: `POST /api/contact`
- Teaching: `POST /api/teaching`
- Newsletter: `POST /api/newsletter`

Contact and Teaching preserve the existing fields and button label (`Send`), require name and email, and keep the confirmation wording:

> Thanks for contacting us! We will be in touch with you shortly.

Server-side behaviour:

- Validates field lengths, email syntax and request-body size.
- Rejects CR/LF in name and email; the visitor email is never used as the sender.
- Checks the request origin when `REQUIRE_ORIGIN=true`.
- Verifies the Turnstile token with Siteverify, checks hostname and action, and fails closed.
- Sends only to the fixed `OWNER_EMAIL`; `Reply-To` is the validated visitor address.
- Reports success only after the email binding accepts the message. Provider failures return an error and keep the visitor's fields in the browser.

Newsletter signups are stored in D1 (`newsletter_signups`) and notify the owner. The form's visible text and layout are preserved; it does not show fake mailing-list success. The newsletter form is not Turnstile-protected because the migration brief only requires Turnstile on Contact and Teaching; it still uses a honeypot and server-side validation.

### Email Sending setup

Email Sending is enabled for `jamiebenzies.com`. The additive SPF, DKIM, DMARC and `cf-bounce` MX records were added; the existing website DNS records were not removed because the Worker is attached with Workers routes, not a custom-domain DNS replacement.

The account is on the Workers Free plan, so `benzies123@gmail.com` must be verified as a destination address. A verification email was sent; until that link is clicked, the form endpoint verifies Turnstile but returns an honest email-service error.

```sh
wrangler email sending list
wrangler email routing addresses list
```

## GitHub Actions

Two workflows are committed:

- `.github/workflows/ci.yml` runs on pull requests to `main`: install, build, content checks, tests. It never deploys and uses no deployment secrets.
- `.github/workflows/deploy.yml` runs on pushes to `main` and manual dispatch: install, build, require a production Turnstile key, tests, D1 migrations, then `wrangler deploy`.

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
- D1: Edit
- Email Sending: Edit (to deploy the `send_email` binding)
- Workers Routes: Edit and Zone: Read (only for local `wrangler deploy` runs that manage routes)
- Turnstile: Edit (only needed for future widget changes)

Do not add `TURNSTILE_SECRET` to GitHub. It stays in Cloudflare.

Do not configure a separate Cloudflare Git integration for this Worker; GitHub Actions is the deployment path.

The CI token does not have Workers Routes access, so the deploy workflow runs `scripts/prepare-deploy-config.mjs` to write `wrangler.deploy.json` without the `routes` block before uploading. Existing routes continue to point at the Worker, so code and asset deployments go live without modifying trigger configuration. To let CI manage routes, grant the token Workers Routes: Edit and Zone: Read and remove that preparation step.

### Inspecting failures

- GitHub Actions run logs show build, check, test, migration and deploy output.
- `wrangler deployments list --name jamiebenzies-website`
- `wrangler tail jamiebenzies-website`
- `wrangler d1 execute DB --remote --command "SELECT COUNT(*) FROM newsletter_signups;"`
- Cloudflare dashboard: Worker logs, D1, Turnstile and Email Sending.

## Verification status

- Local build, content checks and 19 Worker tests pass.
- Live routes at `https://jamiebenzies.com` return 200; `/shows-2/` returns 301 to `/shows/`; `www` returns 301 to the apex; unknown paths return a genuine 404 page; security headers and the production Turnstile site key were verified.
- The music page loads with zero iframes and only local assets initially: 24 facades, 17 requests, about 410 KB, and a roughly 0.4 s load event in the local preview. Players load from Bandcamp, SoundCloud or YouTube only after a visitor activates a facade.
- The real Turnstile secret was validated with Siteverify and stored on the Worker.
- Invalid tokens are rejected by the deployed backend.
- Real-token generation from this machine is blocked because the Turnstile challenge host resolves IPv6-only and this machine has no IPv6 route. Test-key validation passed; a real submission from a normal network is still needed for the final replay check.
- Email Sending is enabled, but Gmail destination verification is still pending, so real delivery and inbox receipt are not yet verified.
- The GitHub Actions deploy run for the current `main` passed install, build, content checks, tests and D1 migrations. The deploy step then failed. The site is live from the manual Wrangler deployment. Ensure the `CLOUDFLARE_API_TOKEN` has Workers Scripts: Edit, D1: Edit, Email Sending: Edit, Workers Routes: Edit and Zone: Read, then re-run the workflow. The workflow includes a `wrangler whoami` step so its logs show the token permissions.

See `MIGRATION.md` for the content baseline, authorised exceptions and remaining dependencies.
