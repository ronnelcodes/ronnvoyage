# Ronn Voyage Website

This folder is the complete static website. It uses plain HTML, CSS, and JavaScript.

## Cloudflare Pages migration branch

This branch (`cloudflare-migration`) is the Cloudflare Pages version of the site. Build settings, form configuration, and cutover notes are in [CLOUDFLARE-MIGRATION.md](CLOUDFLARE-MIGRATION.md). The Netlify production branch remains separate and serving until the migration is accepted.

## Original Netlify publishing notes

1. Sign in to Netlify.
2. Open **Add new project**, then choose **Deploy manually**.
3. Drag the `ronn-voyage-netlify.zip` file into the upload area.
4. Netlify will publish the website and provide a temporary `netlify.app` address.

No build command is required. The publish directory is the root of this package.

## Main files

- `index.html`: Home page
- `styles.css`: Website design and responsive layout
- `script.js`: Mobile navigation and scroll effects
- `images/`: Logos, favicon, and travel photography
- Page folders such as `disney/`, `cruises/`, and `las-vegas/`: Additional website pages
- `netlify.toml`: Netlify configuration and security headers

All planning buttons link to the branded Ronn Voyage travel request form at `/plan/`.

## Thank-you message and automatic reply
After someone sends the form they see a thank-you with what happens next. The site also emails them a short automatic reply
from this brand's public address, using the same Cloudflare Email Sending settings as the notification email. Sending to customers
needs the Workers Paid plan and this domain set up under Email Sending. Until then the form still works and the reply is skipped.
The Cloudflare logs show "auto_reply sent" or the reason it failed. Set the variable AUTO_REPLY to off to stop it.
