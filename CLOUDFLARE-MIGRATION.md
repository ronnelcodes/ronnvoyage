# Ronn Voyage Cloudflare Pages migration

The live site is built from `main` on Cloudflare Pages. Every push to `main` publishes to ronnvoyage.com.

## Cloudflare Pages
- Connect the repository ronnelcodes/ronnvoyage.
- Production branch: main
- Framework preset: None
- Build command: node build-cloudflare.mjs
- Build output directory: dist
- Root directory: repository root
- Use a supported Node.js runtime (22).
- Do not add the custom domain until the new site and form have been tested.

The build copies the website pages and assets into dist and adds the branded form, routes and advanced-mode Pages worker. Travel calls to action in the source pages link directly to the branded `/plan/` form. Source files prefixed with cloudflare- are not served as static assets.

## Form configuration
1. Create a D1 database named ronn-voyage-travel.
2. Run the SQL in cloudflare-schema.sql in the D1 console.
3. Add a D1 binding to the Pages project, variable name TRAVEL_DB.
4. Create a Turnstile widget (managed mode). Allow the actual Pages subdomain and ronnvoyage.com and www.ronnvoyage.com once ready. Avoid wildcard hosts.
5. Add TURNSTILE_SITE_KEY as a regular environment variable and TURNSTILE_SECRET_KEY as a secret. Set both in Production; configure Preview separately if needed. Never commit the secret.
6. Redeploy after binding or variable changes. Until configured, the form stays unavailable and offers the existing email contact option.
7. Use a synthetic test request to confirm one row in the D1 console. Delete the synthetic record after verification. Test invalid and expired security checks, mobile navigation, redirects, and links.
8. Once the business mailbox is ready, verify the destination address in Cloudflare Email Service. Set up a sending domain or subdomain without altering the mailbox provider's incoming MX records. Configure CF_ACCOUNT_ID, EMAIL_FROM, NOTIFY_EMAIL as environment variables and CF_EMAIL_API_TOKEN as a secret restricted to Email Sending for this account. The free plan can send to verified destinations. Redeploy, submit synthetic data, and confirm delivery. D1 records email_status as accepted, failed, or not_configured; acceptance does not guarantee inbox delivery. No email is sent before the variables are set. Do not go live until email works. Use a separate sending subdomain if needed to prevent mail DNS conflicts.
9. Restrict Cloudflare account and D1 access. Set a retention/deletion policy for submitted personal information and review the form disclosure before launch.

## Newsletter signup
The form on the home page and at /newsletter/ posts to /api/newsletter. It uses the same D1 database and Turnstile widget as the travel form.
1. Run the newsletter_subscribers statement from cloudflare-schema.sql in the D1 console before publishing.
2. In Resend, create a segment for Ronn Voyage only. Put the same segment ID in JonesyCo Mail under Brand settings.
3. In the Pages project, add RESEND_API_KEY as a secret and RESEND_SEGMENT_ID as a variable, then redeploy.
4. Sign up with your own address. The row should show resend_status "added", and the contact should appear in the segment.
New subscribers get one confirmation email from hello@mail.ronnvoyage.com, with replies going to travel@ronnvoyage.com. Signing up again does not send another.
Rows marked "pending" were saved before Resend was connected. Rows marked "failed" were refused. Add either kind to the segment by hand.

## DNS cutover
Inventory and preserve existing DNS records, especially MX, SPF, DKIM, DMARC and any third-party checks. Add the domain and www to Pages only after testing. An apex custom domain needs an active Cloudflare DNS zone. Do not remove or change the existing Netlify deployment until Cloudflare and email have been verified. Record old DNS settings for rollback.

## Maintenance
Use the Cloudflare D1 console to review and manage requests. No public read endpoint exists. A submission is confirmed only after D1 writes successfully. Do not put real traveler details or secrets in GitHub.
