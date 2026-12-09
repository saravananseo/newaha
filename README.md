# Cash Flow - personal finance PWA

An installable, offline-capable web app. No build step.

## Tabs
- Home: net worth hero, income vs expenses, expense breakdown, P&L trend, savings rate,
  asset trend, income-to-expense flow, FD summary
- Daily: every entry, filters, whole-day entry, CSV download
- Monthly: month picker, day-by-day chart, breakdowns, year-at-a-glance table
- Portfolio: balances, allocation, holdings, balance trend, record month-end balances
- Invest: Fixed deposits, Gold (24K rate setting), Stocks (lots + price list), Land (monthly value growth), Gold loans
- Upload: bulk import from .xlsx / .csv (Daily, Portfolio, FDs, Gold loans, Gold, Stocks, Land)
- Settings (gear icon): backup, restore, reset. Theme toggle is next to it.

## Files
index.html, styles.css, app.js - the app
data.js - starting data from Cash-Flow.xlsx and fd.xlsx
xlsx.mini.min.js - SheetJS 0.18.5, used offline for Excel import
sw.js, manifest.webmanifest, icons/ - install and offline support

## Run locally
    python3 -m http.server 8080   # then open http://localhost:8080

## Host it
Upload the folder to GitHub Pages, Netlify or Cloudflare Pages (HTTPS is needed to install).

## Data
Stored in this browser (localStorage). Export a backup from Settings now and then.

## After changing any file
Bump CACHE_VERSION in sw.js so installed copies update.
