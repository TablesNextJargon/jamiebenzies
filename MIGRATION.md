# Migration report

## Source baseline

Compared on 27 November 2026:

1. Production WordPress download: `public_html/`
2. Rendered production cache: `public_html/wp-content/cache/a2opt-cache/jamiebenzies.com/`
3. WordPress database dump extracted from `softaculous_backups/a2wp.10101_70362.2026-11-24_06-40-02.tar.gz` into `/tmp` only
4. Live site at `https://jamiebenzies.com`

The original download and archive were not modified.

Published pages in the database: Home (`621`), Music (`618`), Biography (`294`), Teaching (`947`), Shows (`617`), Contact (`616`). The production cache contains exactly those six routes; no additional public pages were found. The new site uses `/shows/`; the legacy `/shows-2/` and `/shows-2` redirect to it. `/concerts/`, `/albums/`, `/gallery/` and the older `*-2` GUID paths return 404.

The live site was used as the final rendered baseline. The 341 MB archive was only read; `softsql.sql` was extracted to `/tmp/opencode/jb-recon` and kept out of the repository.

## What was rebuilt

- Six original public routes plus a privacy page and a real 404 page.
- Original text, headings, show dates, testimonials, captions and punctuation, including the original inconsistent spellings and date formats where they were visible.
- Original images and the homepage background, downloaded into `public/assets/img` and served locally. Large images now have local WebP variants with JPEG fallbacks.
- Original embeds: Bandcamp, SoundCloud and YouTube players, all YouTube videos and the release grid.
- Original typography, colours, spacing, navigation, footer and responsive breakpoints. Poppins, Nunito Sans, Roboto and Roboto Slab are self-hosted; the most important Latin font files are preloaded.
- Canonical URLs, page titles, social metadata and the existing OG image.
- True 404 responses and 301 redirects for the legacy `/shows-2/` and no-slash route variants; `www` redirects to the apex; `http` redirects to `https`.
- Click-to-load facades for all music embeds, with local thumbnails/artwork and the original third-party player loaded only on activation.
- A privacy policy with a footer link and consent wording on the contact form.
- Long-lived browser caching for static assets via `public/_headers`.

## Authorised editorial exceptions

The visible editorial changes are:

- Removal of public advertising of the previous `info@` address:
  - Contact: removed the `Email` heading and address block.
  - Teaching: removed the `E-MAIL` heading and address, and the sentence "Email me directly or contact me via the email form below!".
  - Footer: removed the repeated "To get in touch, discuss lessons or bookings write to:" block and address.
  - Contact metadata: removed the address and WordPress form artefact from the description.
- Removal of the newsletter signup block and its backend (the D1 database, `/api/newsletter`, related CSS and tests were removed). The owner recipient remains server-side only.
- The Teaching page now uses a "Get in touch about lessons" link to `/contact/` instead of a second copy of the contact form. `/api/teaching` does not exist.
- Addition of a Privacy Policy page and contact-form consent text.

No Gmail address appears in the visible site, public metadata or the current working tree. `OWNER_EMAIL` is stored as a Cloudflare secret.

## Deliberate differences and fixes

- Descriptive `alt` text was added to content images. The production images had empty `alt` attributes; this is an accessibility improvement, not a visible text change.
- Hidden WordPress/WPForms honeypot labels and plugin markup were not reproduced as visible text.
- Hidden Bandcamp iframe fallback links were not copied as visible text; the players themselves are preserved.
- Zero-width characters were removed from two strings; they have no visible effect.
- Mobile pages receive top padding so page headings are not hidden behind the fixed header. The original mobile layout hid parts of headings under the header.
- Contact and Teaching previously included Turnstile-protected forms; now only Contact has a form and Turnstile widget.
- The visually repetitive page titles were removed from Music, Biography, Teaching, Shows and Contact; hidden H1 headings retain semantic structure. The layout uses a sticky header, centred content widths, cards, improved forms, show rows and a polished mobile layout.
- Forms submit through the Worker instead of WPForms.
- The site is now `en-GB`, and the sitemap includes `lastmod` dates.
- The www redirect no longer allows protocol-relative paths to escape to another host.
- `*.workers.dev` preview responses are `noindex` and the preview `robots.txt` disallows all crawlers.
- Security headers are applied to redirects and API responses as well as pages.
- The proxied apex `A` record points at the non-routable placeholder `192.0.2.1`; the Worker routes handle all traffic and there is no origin fallback.
- Cloudflare zone settings: Always Use HTTPS on, minimum TLS 1.2, Full (strict) SSL, HSTS, and a rate limit of 5 POSTs to `/api/contact` per 10 seconds per IP.
- The unused `og-default.jpg` and newsletter-specific CSS were removed.

## Forms and data

- WPForms form `1050` supplied the Contact fields: name (required), email (required), message (optional), button `Send`.
- Confirmation wording preserved exactly: "Thanks for contacting us! We will be in touch with you shortly."
- The contact form stores no data in a database. It validates the submission, verifies Turnstile, and emails the owner.
- Recipient is fixed in the `OWNER_EMAIL` Cloudflare secret. The browser cannot choose it.
- Email sender is `website@jamiebenzies.com`; `Reply-To` is the validated visitor address.
- The old hidden field was retained as a honeypot.
- The WordPress newsletter form `227` was not kept. The D1 `newsletter_signups` table was dropped and the D1 database was deleted.

## Verification performed

- Content diff against the live rendered pages: only the authorised email removals, newsletter/teaching form changes, hidden-plugin artefacts, zero-width characters and the privacy addition appeared.
- Desktop and mobile screenshots reviewed for all original routes before the initial deployment.
- Local tests: 23 Worker tests pass, covering validation, success, missing/expired/failed Turnstile, invalid email, overlong bodies, origin rejection, honeypot, email failure, production hostname/action checks, redirects (including the www escape check), HTTP to HTTPS, removed API routes, preview noindex and security headers on redirects and API responses.
- Local browser test: Contact form submitted successfully with test keys.
- Deployment: live at `https://jamiebenzies.com`; the `workers.dev` URL remains available as a noindex preview. The Worker is attached with `jamiebenzies.com/*` and `www.jamiebenzies.com/*` routes.
- Live verification: all public routes return 200; `/privacy/` returns 200; `/shows-2/` returns 301 to `/shows/`; `www` returns 301 to the apex; unknown paths return a genuine 404 page; `http` returns 301 to HTTPS; TLS 1.1 is rejected.
- Security headers, 404 title, Turnstile site key and absence of the removed address were checked on the deployed site.
- Cache headers verified live: fonts `max-age=31536000, immutable`, images `max-age=2592000`, CSS/JS `max-age=3600`.
- `/api/newsletter` and `/api/teaching` return 404 on the deployed Worker.
- The www open-redirect probe now stays on `jamiebenzies.com`.
- The preview returns `X-Robots-Tag: noindex` and disallows crawlers in `robots.txt`.
- The real Turnstile secret is stored on the Worker; invalid tokens are rejected by the deployed backend.
- Email Sending is enabled and the Gmail destination was verified on 27 November 2026.
- The D1 newsletter table was dropped and the database was deleted; the Worker has no D1 binding.

## Outstanding dependencies

1. **Real Turnstile token/replay validation.** This machine cannot load the real challenge host (`brunhild.challenges.cloudflare.com` resolves IPv6-only and has no IPv6 route here). Test-key behaviour, secret validation, invalid-token rejection and production hostname/action checks pass. A real submission from a normal network is still the final replay check.
2. **Inbox delivery is unconfirmed.** The provider accepts messages, but Gmail inbox placement has not been independently verified.
3. **Old hosting decommissioning.** The domain now resolves to Cloudflare and the origin `A` record is a placeholder, but the old A2 Hosting account and backups should be cancelled or removed separately.
4. **Content freshness.** The newest listed show is 25 October 2025 and the homepage still says "2 new singles out on bandcamp!" — confirm both with Jamie. The biography says "more than 10 years" of teaching experience while the Teaching page says 12 years; align the wording if desired.
