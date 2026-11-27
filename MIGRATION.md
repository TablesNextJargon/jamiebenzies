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

- Six public routes plus a real 404 page.
- Original text, headings, show dates, testimonials, captions, punctuation and typos, including `Groningenn`, `Hen Haag`, `Reconcilation` and dates without leading zeroes.
- Original images and the homepage background, downloaded into `public/assets/img` and served locally.
- Original embeds: Bandcamp, SoundCloud and YouTube players, all 12 YouTube videos and the release grid.
- Original typography, colours, spacing, navigation, footer, newsletter band and responsive breakpoints. Poppins, Nunito Sans, Roboto and Roboto Slab are self-hosted.
- Canonical URLs, page titles, social metadata and the existing OG image.
- True 404 responses and 301 redirects for the legacy `/shows-2/` and no-slash route variants; `www` redirects to the apex.
- Click-to-load facades for all 24 music embeds, with local thumbnails/artwork and the original third-party player loaded only on activation.

## Authorised editorial exceptions

The only visible editorial change is the removal of public advertising of the previous `info@` address:

- Contact: removed the `Email` heading and address block.
- Teaching: removed the `E-MAIL` heading and address, and the sentence “Email me directly or contact me via the email form below!”.
- Footer: removed the repeated “To get in touch, discuss lessons or bookings write to:” block and address.
- Contact metadata: removed the address and WordPress form artefact from the description.

No Gmail address was substituted in the visible site or public metadata. The owner recipient remains server-side only.

## Deliberate differences and fixes

- Descriptive `alt` text was added to content images. The production images had empty `alt` attributes; this is an accessibility improvement, not a visible text change.
- Hidden WordPress/WPForms honeypot labels and plugin markup were not reproduced as visible text.
- Hidden Bandcamp iframe fallback links were not copied as visible text; the players themselves are preserved.
- Zero-width characters were removed from two strings; they have no visible effect.
- Mobile pages receive top padding so page headings are not hidden behind the fixed header. The original mobile layout hid parts of headings under the header.
- Contact and Teaching now include a Turnstile widget, as required. The newsletter form keeps its original visible appearance.
- The visually repetitive page titles were removed from Music, Biography, Teaching, Shows and Contact; hidden H1 headings retain semantic structure. The layout now uses a sticky header, centred content widths, cards, improved forms, show rows and a polished mobile layout.
- Forms submit through the Worker instead of WPForms.

## Forms and data

- WPForms form `1050` supplied the Contact and Teaching fields: name (required), email (required), message (optional), button `Send`.
- Confirmation wording preserved exactly: “Thanks for contacting us! We will be in touch with you shortly.”
- WPForms form `227` was the newsletter form. It stored entries in WordPress and emailed the WordPress admin. It was not a third-party mailing-list integration. The replacement stores signups in D1 and emails the owner.
- The old hidden field was retained as a honeypot.
- Recipient is fixed in Worker configuration. The browser cannot choose it.
- Email sender is `website@jamiebenzies.com`; `Reply-To` is the validated visitor address.

## Verification performed

- Content diff against the live rendered pages: only the authorised email removals, hidden-plugin artefacts, zero-width characters and form substitutions appeared.
- Desktop and mobile screenshots reviewed for all six routes before deployment.
- Local tests: 19 Worker tests pass, covering validation, success, missing/expired/failed Turnstile, invalid email, overlong bodies, origin rejection, honeypot, D1 newsletter storage, email failure, production hostname/action checks, redirects and security headers.
- Local browser test: Contact and newsletter forms submitted successfully with test keys.
- Deployment: live at `https://jamiebenzies.com`; the `workers.dev` URL remains available as a preview. The Worker is attached with `jamiebenzies.com/*` and `www.jamiebenzies.com/*` routes.
- Live verification: all public routes return 200; `/shows-2/` returns 301 to `/shows/`; `www` returns 301 to the apex; unknown paths return a genuine 404 page; security headers are present.
- Security headers, 404 title, Turnstile site key and absence of the removed address were checked on the deployed site.
- The existing Turnstile widget secret was retrieved, validated against Siteverify with a dummy token, and stored as `TURNSTILE_SECRET` on the Worker without printing it.
- The deployed backend rejects an invalid Turnstile token with HTTP 400.

## Outstanding dependencies

1. **Gmail destination verification is pending.** Email Sending is enabled and the SPF, DKIM, DMARC and `cf-bounce` MX records were added. The Workers Free plan requires `benzies123@gmail.com` to be verified as a destination; the verification email was sent but the link has not yet been clicked. Until then, a valid Turnstile submission returns an honest email-service error.
2. **Real Turnstile token/replay validation is pending.** This machine cannot load the real challenge host (`brunhild.challenges.cloudflare.com` resolves IPv6-only and has no IPv6 route here). Test-key behaviour, secret validation and invalid-token rejection passed. A real submission from a normal network is needed for the final replay check.
3. **GitHub Actions deploy step needs credential review.** The workflow now has the repository secrets and successfully runs install, build, content checks, tests and D1 migrations. The final `wrangler deploy` step failed. The live site was deployed manually with the authenticated Wrangler session. Verify that `CLOUDFLARE_API_TOKEN` includes Workers Scripts: Edit, D1: Edit, Email Sending: Edit, Workers Routes: Edit and Zone: Read, then re-run the workflow; the added `wrangler whoami` step reports the token permissions.
4. **Inbox delivery is unconfirmed.** Even after destination verification, provider acceptance is not proof of Gmail inbox placement.
