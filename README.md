# Carte status

The public status page for Carte (carte.brainy.ink): `site/index.html`, served by GitHub Pages at
https://status.carte.brainy.ink.

- **The checks run on Amazon, every five minutes**, not here any more. GitHub ran its five-minute schedule every 4 to 8
  hours, so on 25 Dec 2026 they moved to a small function in the `eat` repo (`infra/watch`, docs/BACKUPS.md there). It
  checks the website, a demo guest menu, the kitchen and staff app, the orders backend and the payment and message
  hooks. Down means three tries in a minute all failed; Ron's bot is told once.
- **The page's data** is one public file that function writes: 90 days per check, the last 60 runs, the last 30 outages.
- **A paying client's name never goes in here.** The repo and the page are public; the checks use the demo house `atre`.
