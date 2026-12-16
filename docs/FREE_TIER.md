# Free-tier report

Figures below were read from the providers' public pages on **16 December 2026**. Limits change: re-check both pricing pages,
and their terms for commercial use, **before the site goes public**. Nothing in this project upgrades to a paid plan automatically.

## Supabase Free plan

| Limit | Free plan (Dec 2026) | This project today |
| --- | --- | --- |
| Database size | 500 MB per project | well under 5 MB (26 products, text only) |
| File storage | 1 GB | not used yet (photos are in the website build) |
| Egress | 5 GB / month (+5 GB cached) | small: the catalogue is one request per visit |
| Monthly active users (logins) | 50,000 | staff only (a handful) |
| API requests | unlimited | — |
| Active free projects | 2 | 1 |
| Automatic backups | not included | see `BACKUP_RESTORE.md` |
| **Pausing** | paused after about 1 week with too little database activity | **main risk** |

**Pausing.** A paused project stops the website from loading live products. The site then shows the last catalogue the visitor's
browser saved, or the catalogue bundled into the site. Supabase emails a warning about a week before pausing; opening the
project dashboard or regular site traffic counts as activity. Restoring a paused project is done from the dashboard.

## Cloudflare Pages Free plan

| Limit | Free plan (Dec 2026) | This project |
| --- | --- | --- |
| Builds | 500 per month, 1 at a time | a few per change |
| Files per site | 20,000 | about 280 |
| Single file size | 25 MiB | largest about 1 MB |
| Requests / bandwidth | unlimited for static files | — |
| Custom domains | 100 per project | 1 planned |

## Before going public — checklist

- [ ] Re-read supabase.com/pricing and the Free plan terms; confirm commercial use is allowed for a shop website.
- [ ] Re-read Cloudflare Pages limits and terms.
- [ ] Decide what happens if the free project pauses (accept the cached catalogue, or plan a paid plan later).
- [ ] Set up the weekly backup.
- [ ] Owner approval of the design and of public deployment.

Sources: supabase.com/pricing, supabase.com/docs/guides/platform/free-project-pausing, developers.cloudflare.com/pages/platform/limits, pages.cloudflare.com.
