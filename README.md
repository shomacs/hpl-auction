# Horizon Premiere League

## Local server

On macOS open Start-HPL.command or run npm start from this folder with Node 24. Open http://127.0.0.1:8040/?demo for standalone practice or http://127.0.0.1:8040/ for the shared room. For the shared room use Viewer and paste the key printed in Terminal. Other tabs on this computer can follow in read-only mode. The key changes after each restart. Shared results persist in ~/.hpl-local.sqlite unless HPL_DB is set. The local loopback server is private to the machine; only use the online Worker after configuring separate viewer access. Stop the server with Ctrl+C. The local server only accepts connections on this computer.

## Run an auction

Open HPL-Auction.html directly in a modern browser with local storage enabled. The sample includes 12 completed lots. Choose Auctioneer → New auction to clear them and start each team at ₹1 crore. Import example.csv, your existing data/players.csv, or reuse the 50 sample players. Custom CSV headers are Name,Skill,Base with whole rupees and no currency symbol. The original HPL skill calculation rounds to hundreds and multiplies points by ₹500. The importer selects only names, cricket attributes and base prices. Obtain permission to display names. The original public repository includes phone and flat numbers. Keep the source CSV outside all hosting folders.

One auctioneer enters bids on behalf of teams. Pick by name or draw at random. The opening bid must meet the base price. Each subsequent bid must increase by at least ₹50,000. Confirm sales to debit a team. Undo the latest bid in the auction room or the latest completed result in History. Clear pending bids before changing players. Recall unsold players from History. Export CSV regularly and before starting a new auction. CSV export is a report, not a full database backup. No existing MongoDB results or credentials are migrated. There is one room per deployment.


## HPL #3 season rules

Select **Auctioneer → New auction → HPL #3 (4 captains · 36+ picks)**. Keep four team names, with a ₹1 crore virtual purse per team. The captain list is optional: enter all four names in the same order as their assigned teams only after their mapping is confirmed. Do not include captains in the player pool. An auction-player Name,Skill CSV (at least 36) or the captain-sheet Player Roster CSV can be imported; rows whose Auction status is Captain are excluded and all remaining players have a fixed ₹1 lakh base. The app checks that at least 36 auction players remain and exposes only auction-relevant fields, including date availability where supplied.

- For the original 40 registrants, nine auction picks per team plus captain equals 10 squad members (8 playing, 2 reserves). Add any number of new players before bidding. Squad picks are floor(auction players/4); all eligible players enter the pool and surplus stays unsold when all squads fill. 42 registrants including captains means 38 eligible, 9 picks per team, 2 replacements; 44 means 40 eligible and 10 picks per team. Late additions after lock, any bid or unsold decision are blocked.
- Opening bid ₹1 lakh, followed by exact ₹1 lakh increments below ₹10 lakh; ₹2 lakh from ₹10 lakh to below ₹30 lakh; and ₹5 lakh from ₹30 lakh onward. E.g. 9 → 10 → 12 … 28 → 30 → 35.
- Maximum purchase is the lower of ₹90 lakh or remaining purse minus the ₹1 lakh reserve per slot still needing to be filled AFTER this purchase. Full squads cannot bid. The bid and sale are both validated by the shared server engine; unaffordable teams are disabled in the UI.
- Finish the first pass, recall unsold players once, and finish the second pass. If any remain, use Allocate remaining at base to draw unsold player and team orders randomly, skip full squads and fill every remaining slot at ₹1 lakh; surplus stays unsold and exportable.
- A new HPL #3 auction replaces the current room. Export the existing results first. Rehearse with anonymous synthetic rows; never upload real player details to the public shared room unless authorized. The Classic rules mode preserves old auctions and generic tests.

## Hosting options

1. For a shared auction, follow the [Cloudflare deployment guide](DEPLOY.md). It covers a free deployment for one auctioneer and 49 viewers, public roster visibility, event preparation and recovery. See the [test report](qa/README.md) for the live 50-session rehearsal and simulated six-hour checks.

2. GitHub Pages for local-only auctions. In Settings → Pages choose the branch containing the rewrite and /docs. Each browser maintains independent data. Project the auctioneer's screen or use another tab of the same browser. Never publish the repository root. See https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site.

## Maintenance

Edit docs/app.js, docs/engine.js, docs/brand.js (crests, league mark and team colours) and docs/style.css. Ready-to-use logo files are in logos/. The typeface is Archivo (SIL Open Font License, docs/fonts/OFL.txt). Rebuild the standalone HTML with python3 build.py and run npm test with Node 24. No package install is needed for these tests. The Worker test uses in-memory SQLite. For a local roster test run ROSTER=data/players.csv npm test.

### Private local setup (no live deployment)

Prepare a CSV using the captain sheet, containing Player, Auction status, Primary role, date availability columns and Captain Team. Each captain row must map explicitly to one of the four existing team names; omit all personal phone, flat and age details. The parser ignores unrelated fields and CricHeroes profile links. Create a brand-new SQLite DB before starting the server:

```sh
node configure-hpl3.mjs --roster "$HOME/Downloads/private-roster.csv" --db "$HOME/.hpl3-2027.sqlite"
PORT=8041 HPL_DB="$HOME/.hpl3-2027.sqlite" AUCTION_KEY="$(openssl rand -hex 24)" npm start
```

The CLI never overwrites an existing DB and needs no key. Store the auctioneer key securely if you need the same credential on restart. If you set AUCTION_KEY explicitly, the local server does not print it. The server binds only to loopback; open http://127.0.0.1:8041/ or http://localhost:8041/. To add new registrations before the first bid or unsold decision, use Add players in the Auctioneer view with a CSV of just the new players. A fresh setup with the complete updated roster is another option before starting.

### Optional historical HPL statistics

The player board takes the colour and crest of the leading team; the auctioneer places a bid by tapping a team. The four HPL team names have original vector crests, and any other team name gets a coloured monogram shield. When actual prior statistics are available, the auctioneer may import them through **Import past HPL stats** before the first bid or unsold decision. Use the blank `example-past-stats.csv` schema: Player, Season, Matches, Batting Innings, Runs, Highest, Strike Rate, Batting Average, Wickets, Bowling Overs, Economy, Best Wickets, Fielding Dismissals, Catches, MVP Points, MVP Rank. Highest and Best Wickets preserve source notation, including asterisk for not-out. Bowling Overs is preserved as notation rather than interpreted as decimal arithmetic. Captain rows may also receive verified stats, shown separately on team pages. Only exact registered player names (trimmed and case-insensitive) are matched; unknown or duplicate names are rejected. Leave missing statistics blank; zero is displayed only when explicitly supplied. Do not include personal information or unapproved player records. No historic metrics are inferred or scraped by this build.

Each historical competition uses its own Season label. Repeat a player on separate rows for separate competitions; reimporting the same competition updates only that record. An Olympic record is never merged into Season 1 totals. The bid trail under the current price lists the six latest bids, newest first.

For non-destructive private imports without re-entering the roster, use the GUI **Import past HPL stats** or the CLI. With the server running: `AUCTION_KEY="$KEY" node import-hpl3-stats.mjs --stats "$HOME/Downloads/prior-stats.csv" --url http://127.0.0.1:8041/` (only loopback URL accepted, key never printed). Or stop the server on the target database, then `node import-hpl3-stats.mjs --stats "$HOME/Downloads/prior-stats.csv" --db "$HOME/.hpl3-2027.sqlite"`. Both reject imports after the auction starts and preserve roster, queue, teams, purses and bid/results state. Existing competition records are replaced only for matching players and the same competition label; separate competitions remain intact.

### Automatic registration review (local server only)

For a user-authorized Google Sheet that is already readable at the configured URL, set `HPL_SHEET_ID` and `HPL_SHEET_GID` in the local server environment or as private Cloudflare Worker secrets. The server requests only Name, Age (eligibility check only), dates and cricket skills. It does not retrieve phone or flat columns, retain age, change access settings, edit the form, or send registration data to the public Worker. All reads are from a fixed Google Sheets gviz CSV address with validated ID/gid. By default it reads every five minutes while the pre-auction roster is open (optional HPL_SYNC_INTERVAL_MS ≥ 60000). In the signed-in auctioneer room, Registrations shows the current source count, active roster count and review issues; Sync now refreshes manually. Valid new names are added automatically and atomically before roster lock or first bid/unsold action. Duplicates or invalid rows are withheld and existing names are never automatically removed. Sync updates the active version only when adding valid new names; it preserves purse, stats and results. Lock registrations explicitly when done; sync also stops when auction actions begin. If Google access fails, use manual CSV addition. Do not expose this local server publicly; online Worker does not include registration sync.
Historical CSV also supports optional Balls Faced, Fours and Sixes. Same-competition reimports update supplied fields while retaining previously known values; other competitions remain separate.


### Cloudflare registration sync

Configure distinct high-entropy `AUCTION_KEY` and `VIEWER_KEY` secrets plus the authorized Google Sheet ID and response-tab GID as `HPL_SHEET_ID` and `HPL_SHEET_GID` secrets. Do not commit their actual values. The protected Worker syncs only valid non-captains before the roster locks through a five-minute Durable Object alarm; auctioneer Sync now is also available. No form changes, no phone or flat data, no age retention. The first bid or explicit lock stops additions.

### Rehearsal reset and private audit

The signed-in auctioneer can choose **Reset rehearsal** and explicitly confirm to restore the configured player pool, teams, captains, historical statistics and original purse balances for a new run. Any current bids, sales, unsold results, auction progress and roster lock are cleared, while the append-only audit ledger survives. Registration sync resumes while the roster is open. Do not use this after a real auction starts unless the organizers authorize a reset.

**Audit** is visible only to the signed-in auctioneer; the authenticated API is separate from viewer state and WebSocket snapshots. The panel refreshes every five seconds, supports action/run filters and cursor pagination, and exports the full ledger to a spreadsheet-safe CSV. Each accepted action has a server timestamp, event/run/version IDs, player/team/bid/purse/outcome and before/after details. Registration additions and locks are included. Ledger history begins with the upgraded version; earlier bids cannot be reconstructed. Import the CSV into a private Google Sheet if needed. No direct Google write or sharing is performed.

### Optional independent Google Sheet backup

The protected Cloudflare room can send its immutable audit events to an independently stored, owner-controlled Google Sheet. Configure the secret HPL_AUDIT_BACKUP_URL (exact HTTPS Apps Script deployment /exec URL) and a distinct random HPL_AUDIT_BACKUP_TOKEN of at least 32 characters through Wrangler's secret prompts. Never put either value in source or logs. The owner must deploy an authenticated-token receiver in Apps Script with Script Properties HPL_AUDIT_BACKUP_TOKEN_HASH (SHA-256 hexadecimal digest of the same token) and HPL_BACKUP_SHEET_ID; the sheet itself stays private. One receiver/workbook per auction room prevents ID collisions.

After every sold/unsold lot and corrections, the durable audit outbox schedules immediate delivery and batches all intervening accepted actions, including bids and reversals. Acknowledged IDs are checkpointed; retries are idempotent, and errors do not block the auction. A failed backup remains visible on the private Audit page and retries automatically with bounded backoff. Registration and backup use independent deadlines multiplexed through the one Durable Object alarm. Direct Google backup is opt-in and unavailable on the local/demo server. Existing completed events are queued when an authorized auctioneer opens Audit after configuring secrets. Only the trusted Apps Script URL receives the request body; the known Google response redirect is fetched without credentials.
