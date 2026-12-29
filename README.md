# Horizon Premiere League

## Local server

On macOS open Start-HPL.command or run npm start from this folder with Node 24. Open http://127.0.0.1:8040/?demo for standalone practice or http://127.0.0.1:8040/ for the shared room. For the shared room use Viewer and paste the key printed in Terminal. Other tabs on this computer can follow in read-only mode. The key changes after each restart. Shared results persist in ~/.hpl-local.sqlite. Stop the server with Ctrl+C. The local server only accepts connections on this computer.

## Run an auction

Open HPL-Auction.html directly in a modern browser with local storage enabled. The sample includes 12 completed lots. Choose Auctioneer → New auction to clear them and start each team at ₹1 crore. Import example.csv, your existing data/players.csv, or reuse the 50 sample players. Custom CSV headers are Name,Skill,Base with whole rupees and no currency symbol. The original HPL skill calculation rounds to hundreds and multiplies points by ₹500. The importer selects only names, cricket attributes and base prices. Obtain permission to display names. The original public repository includes phone and flat numbers. Keep the source CSV outside all hosting folders.

One auctioneer enters bids on behalf of teams. Pick by name or draw at random. The opening bid must meet the base price. Each subsequent bid must increase by at least ₹50,000. Confirm sales to debit a team. Undo the latest bid in the auction room or the latest completed result in History. Clear pending bids before changing players. Recall unsold players from History. Export CSV regularly and before starting a new auction. CSV export is a report, not a full database backup. No existing MongoDB results or credentials are migrated. There is one room per deployment.

## Hosting options

1. For a shared auction, follow the [Cloudflare deployment guide](DEPLOY.md). It covers a free deployment for one auctioneer and 49 viewers, public roster visibility, event preparation and recovery. See the [test report](qa/README.md) for the live 50-session rehearsal and simulated six-hour checks.

2. GitHub Pages for local-only auctions. In Settings → Pages choose the branch containing the rewrite and /docs. Each browser maintains independent data. Project the auctioneer's screen or use another tab of the same browser. Never publish the repository root. See https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site.

## Maintenance

Edit docs/app.js, docs/engine.js and docs/style.css. Rebuild the standalone HTML with python3 build.py and run npm test with Node 24. No package install is needed for these tests. The Worker test uses in-memory SQLite. For a local roster test run ROSTER=data/players.csv npm test.
