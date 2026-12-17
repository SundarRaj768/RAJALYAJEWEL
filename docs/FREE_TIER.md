# Free-tier report

Figures below were read from the providers' public pages on **16–17 December 2026**. Limits change: re-check both pricing pages,
and their terms for commercial use, **before the site goes public**. Nothing in this project upgrades to a paid plan automatically.

## Supabase Free plan

| Limit | Free plan (Dec 2026) | This project today |
| --- | --- | --- |
| Database size | 500 MB per project | well under 5 MB (26 products, text only) |
| File storage | 1 GB | private payment screenshots and admin uploads only (photos are in the website build) |
| Egress | 5 GB / month (+5 GB cached) | small: the catalogue is one request per visit |
| Monthly active users (logins) | 50,000 | staff and signed-in customers |
| API requests | unlimited | — |
| Active free projects | 2 | 1 |
| Automatic backups | not included | see `BACKUP_RESTORE.md` |
| **Pausing** | paused after about 1 week with too little database activity | **main risk** |

**Pausing.** A paused project stops the website from loading live products. The site then shows the last catalogue the visitor's
browser saved, or the catalogue bundled into the site. Supabase emails a warning about a week before pausing; opening the
project dashboard or regular site traffic counts as activity. Restoring a paused project is done from the dashboard.

## Cloudflare Workers Free plan (static assets)

The site is deployed as a Worker with static assets only (no Worker code runs), built by Workers Builds from GitHub.
Re-checked on **17 December 2026** against developers.cloudflare.com and cloudflare.com/plans.

| Limit | Free plan (Dec 2026) | This project |
| --- | --- | --- |
| Requests to static assets | free and unlimited | every page and image is a static asset |
| Requests that run Worker code | 100,000 / day | none (no Worker script) |
| Files per Worker version | 20,000 | about 300 |
| Single file size | 25 MiB | largest about 1 MB |
| Builds | up to 3,000 build minutes / month, 1 at a time | about 2 minutes per push |

## Before going public — checklist

- [ ] Re-read supabase.com/pricing and the Free plan terms; confirm commercial use is allowed for a shop website.
- [ ] Re-read Cloudflare Workers limits and terms.
- [ ] Decide what happens if the free project pauses (accept the cached catalogue, or plan a paid plan later).
- [ ] Set up the weekly backup.
- [ ] Owner approval of the design and of public deployment.

Sources: supabase.com/pricing, supabase.com/docs/guides/platform/free-project-pausing, developers.cloudflare.com/pages/platform/limits, pages.cloudflare.com.
