# Carte status

Uptime checks and the public status page for Carte (carte.brainy.ink).

- **Every 5 minutes** GitHub runs `check.mjs` (`.github/workflows/check.yml`) from outside Carte's own hosts. It checks
  the website, a demo guest menu, the kitchen and staff app, the orders backend (Convex) and the payment/message hooks.
  A check is down only when three tries in a minute all fail.
- **Down:** one message to Ron's bot (@brainyronbot) through Core's Carte webhook (`carte_error`, the same path as
  Carte's bug watch), and the run fails, so GitHub emails too. Coming back up shows on the page, with no message.
- **Status page:** `site/index.html`, served by GitHub Pages at https://status.carte.brainy.ink. It reads
  `data/summary.json` (90 days per check, the last 60 runs, the last 30 outages) straight from this repo.
- **Secrets** (GitHub Actions): `CORE_EAT_FUNNEL_URL`, `CORE_EAT_FUNNEL_SECRET`, from Carte's Convex prod env and
  Doppler `core/prd` `EAT_FUNNEL_SECRET`.
- **Cost:** $0 (public repo: Actions minutes and Pages are free).
- **A paying client's name never goes in here.** The repo and the page are public; the checks use the demo house `atre`.
- GitHub's schedule can run late when GitHub is busy, so the gap between checks is sometimes longer than 5 minutes.
