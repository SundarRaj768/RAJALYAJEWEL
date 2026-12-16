# Free hosting

The build is a static site in `dist/` with relative paths, so it runs on any
static host and from any sub-path. **Do not deploy publicly until the design
is reviewed and approved.**

## Cloudflare Pages (recommended)

### From Git

1. Push the project to GitHub or GitLab.
2. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git**.
3. Build settings:
   - Framework preset: **Vite** (or None)
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variable: `NODE_VERSION = 22`
4. Save and deploy. Every push to the main branch redeploys; other branches get
   private preview URLs, which are a good way to share drafts for review.

### Direct upload (no Git)

```bash
npm run build
npx wrangler pages deploy dist --project-name aurum-ivory
```

`public/_headers` sets long-term caching for hashed assets and images.

## Other free hosts

| Host | Build command | Output |
| --- | --- | --- |
| Netlify | `npm run build` | `dist` |
| Vercel | `npm run build` | `dist` |
| GitHub Pages | `npm run build`, then publish `dist` (e.g. with `actions/deploy-pages`) | `dist` |

## Custom domain

Cloudflare Pages → your project → **Custom domains → Set up a domain**. If the
domain's DNS is already on Cloudflare the certificate is issued automatically.

## Before going live

- Replace the temporary brand name, contact details and WhatsApp number in
  `src/config/brand.ts`.
- Replace illustrations with real photography (see README).
- Run `npm run check` and `npm run test:e2e`.
- Run Lighthouse on the deployed URL (mobile and desktop).
