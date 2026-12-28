# Ronn Voyage Website

This folder is the complete static website. It uses plain HTML, CSS, and JavaScript.

## Cloudflare Pages

The live site is built from `main` on Cloudflare Pages. Build settings, form configuration, and cutover notes are in [CLOUDFLARE-MIGRATION.md](CLOUDFLARE-MIGRATION.md).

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
