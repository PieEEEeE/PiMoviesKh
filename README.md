# PiMoviesKh

Personal web app tracking **Now Showing**, **Coming Soon**, and **daily showtimes** across Cambodia's three major cinema chains — automatically refreshed and hosted on **GitHub Pages** via **GitHub Actions**.

**Live site:** https://pieeeeee.github.io/PiMoviesKh/

## Cinemas Covered

| Chain | Branches | Data Source |
| :--- | :--- | :--- |
| **Legend Cinema** *(incl. Fable By Legend)* | 13 | Unauthenticated REST JSON API (`legend.com.kh/api/gummy/v1/*`) |
| **Sabay Cinema** | 6 | Unauthenticated Spring Boot REST JSON API (`sabaycinema.com/api/*`) |
| **Prime Cineplex** | 2 | Server-rendered HTML parser (`primecineplex.com/` & `/Home/Upcoming`) |

## How It Works

1. **Per-cinema adapters** (`scripts/adapters/legend.mjs`, `sabay.mjs`, `prime.mjs`) run in parallel using `Promise.allSettled`.
2. **Stale-while-error resilience**: If one cinema temporarily errors or changes markup, the sync keeps fresh data from the other chains and preserves the failing chain's last-known-good snapshot from the previous deployment (`--fallback`).
3. **Cross-cinema deduplication** (`scripts/lib/normalize.mjs`): Normalizes English/Khmer bilingual titles, format suffixes like `(Infinity Vision)` / `(3D)`, and `Part Three` / `Part 3` variants into a single unified movie entry with direct ticket links to each chain.
4. **Static GitHub Pages frontend** (`site/`): Zero-build HTML, Vanilla CSS, and ES Modules reading `site/data/movies.json`.
5. **Automated schedule** (`.github/workflows/sync-and-deploy.yml`): Runs on every push to `main`, every 3 hours via cron, or manually via **Actions → Sync Cinemas & Deploy to GitHub Pages → Run workflow**.

## Local Development

Requires **Node.js 20+**.

```bash
npm install
npm test        # Run adapter & normalizer unit tests
npm run sync    # Pull fresh live data from Legend, Sabay, and Prime
npm run serve   # Preview locally at http://localhost:4173
```

## GitHub Pages Setup

1. Push this repository to GitHub (`main` branch).
2. In GitHub, open **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Wait for the **Sync Cinemas & Deploy to GitHub Pages** workflow to finish (or trigger it manually in the **Actions** tab).
4. *(Optional)* Add a repository secret named `TMDB_API_KEY` under **Settings → Secrets and variables → Actions** to automatically enrich movies with TMDB scores and fallback synopses/posters.
