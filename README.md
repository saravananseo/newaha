# Cash Flow - personal finance PWA

An installable, offline-capable web app. No build step.

## Tabs
- Home: net worth hero, income vs expenses, expense breakdown, P&L trend, savings rate,
  asset trend, income-to-expense flow, FD summary
- Daily: every entry, filters, whole-day entry, CSV download
- Monthly: month picker, day-by-day chart, breakdowns, year-at-a-glance table
- Growth (banner on Home and Portfolio): net-worth doubling time, year-by-year growth and projection, growth by asset, risk checks, and dated research notes on 2026 drivers and the 2027 outlook (edit window.NOTES at the end of data.js)
- Retirement (banner on Home and Growth): corpus needed, on-track check, earliest retirement age, what-if grid, money-by-age chart
- Family goals (inside Retirement): children's school, MBBS and marriage costs deducted from the corpus; coverage before and after
- Blank fields in the Retirement plan and Family goals are worked out from your own data (spending, saving, Education spending, ages, CPI, asset growth) and tagged "(auto)"
- Portfolio: balances, allocation, holdings, balance trend, record month-end balances
- Invest: Fixed deposits, Gold (24K rate setting), Stocks (lots + price list), Land (simple interest on principal, month by month), Gold loans
- Upload: bulk import from .xlsx / .csv (Daily, Portfolio, FDs, Gold loans, Gold, Stocks, Land)
- Settings (gear icon): backup, restore, reset. Theme toggle is next to it.

## Files
index.html, styles.css, app.js - the app
data.js - starting data from Cash-Flow.xlsx and fd.xlsx
xlsx.mini.min.js - SheetJS 0.18.5, used offline for Excel import
sw.js, manifest.json,  - install and offline support

## Run locally
    python3 -m http.server 8080   # then open http://localhost:8080

## Host it
Upload the folder to GitHub Pages, Netlify or Cloudflare Pages (HTTPS is needed to install).

## Data
Stored in this browser (localStorage). Export a backup from Settings now and then.

## After changing any file
Bump CACHE_VERSION in sw.js so installed copies update.

## Installing on a phone (important)
A web app can only be installed from an https:// link. Opening index.html from a file manager,
from the zip, or from a plain http:// address will not offer Install.

Free ways to get an https:// link:
- GitHub Pages: create a repo, upload the files from this folder, then Settings > Pages > deploy from the main branch.
  Your app opens at https://YOUR-NAME.github.io/REPO-NAME/
- Netlify Drop: drag this folder onto https://app.netlify.com/drop
- Cloudflare Pages: create a project and upload the folder.

Then open that link on the phone:
- Android (Chrome): menu > Install app, or use the Install button inside the app.
- iPhone (Safari): Share > Add to Home Screen.

### Upload checklist for GitHub Pages
Upload ALL of these files to the top level of the site (no sub-folders needed):
index.html, styles.css, app.js, data.js, xlsx.mini.min.js, sw.js, manifest.json,
icon-192.png, icon-512.png, icon-maskable-512.png
Open Settings in the app: the Install card lists any file your site is missing.
