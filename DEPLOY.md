# Run a shared HPL auction for 50 people

One auctioneer enters bids for all teams and 49 viewers can follow along. The Worker and its SQLite-backed Durable Object store the shared state separately from your computer. Updating this same Worker preserves the auction and key. The initial deployment steps below are only for setting up another account.

**Privacy check.** Anyone with the public address can read the roster, bid state and results, including by calling `/api/state`. Only the auctioneer needs a key. Get consent for public display or use player aliases. If the roster must be private, add viewer access controls before using real data.

## Six-hour event budget

Reload previously opened tabs before the event so they use live updates. Each connected screen receives a snapshot after a successful change over a read-only WebSocket. Only the auctioneer sends authenticated writes. A visible tab checks the state after a minute without a snapshot. If the connection drops, the **30s refresh** indicator means that screen is using periodic reads. Each tab tries to reconnect at most once per minute. The local Node server still uses its original 10-second timer.

| 50 visible tabs over six hours | Worker requests | Durable Object requests |
| --- | ---: | ---: |
| Stable connections, no activity | 18,150 | 18,100 |
| All sockets blocked, including every retry through hour six | 54,150 | At most 54,100 |
| All blocked plus 5,000 additional authenticated actions | 59,150 | At most 59,100 |

These estimates count an initial page, state read and connection attempt per tab, then up to 360 safety reads or 720 fallback reads and 360 retries per tab. Frequent updates suppress safety reads. Each bid or other write is a single request per service regardless of audience size. Outgoing updates do not count toward either request quota. Direct static asset requests are free.

Check the account's daily usage before the event and count extra tabs, refreshes, rehearsals and unrelated traffic. The two services each include 100,000 requests daily on Free. Other limits apply, including 100,000 SQLite rows written and 5 million rows read daily. Public traffic and usage elsewhere on the account can exhaust the available capacity. Cloudflare resets the daily allowance at midnight UTC.

See [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [static asset billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/).

## Publish once

1. Create a Cloudflare account or use an existing account on Workers Free. Choose a [workers.dev subdomain](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) if prompted. Check that the Worker name `hpl-auction` is available in your account. If an unrelated Worker already uses that name, change `name` in `wrangler.toml` before deploying.
2. Use Node 24 and npm. From the extracted project folder, sign in and verify the target account. The dry run builds locally without publishing.

   ```sh
   cd hpl-auction
   npm test
   npx wrangler@4.177.0 login
   npx wrangler@4.177.0 whoami
   npx wrangler@4.177.0 deploy --dry-run
   ```

3. Generate and save a random 48-character alphanumeric key in a password manager. The next commands publish the Worker and prompt for the secret. Paste the key only at the secret prompt. A fresh room starts with sample data and rejects writes until the secret is set.

   ```sh
   npx wrangler@4.177.0 deploy
   npx wrangler@4.177.0 secret put AUCTION_KEY
   ```

   Wrangler creates the SQLite Durable Object from the migration in `wrangler.toml`. Keep the same Worker name, binding and migration for updates. Only the files listed in `docs/.assetsignore` as exceptions are published as assets. Store source rosters outside `docs/`. See [Wrangler commands](https://developers.cloudflare.com/workers/wrangler/commands/workers/) and [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/).

## Rehearse and go live

1. Open the HTTPS address printed by Wrangler, usually `https://hpl-auction.<your-subdomain>.workers.dev/`. Use the root path. The `/?demo` page is private to each browser.
2. Select **Viewer**, sign in with the key, then use **Auctioneer → New auction**. Rehearse with `example.csv`. On a second device, open the same root address without signing in. Verify a bid and a sale on both devices. Check that the viewer sees the new price without reloading.
3. Export any results you need before replacing the room. Start the actual auction with the intended team names, budget and approved roster. Check the player count, opening prices, zero completed lots and full purses before sharing the root URL. Keep the key private. Reloading signs the auctioneer out.
4. Use the auctioneer's screen for immediate decisions. Viewers normally receive changes immediately. A screen showing **30s refresh** may miss intermediate bids. Keep the viewer tab in the foreground. Export results from History during breaks and at the end.

## If the connection drops

Pause bidding. Wait for **Live**, then check the current leader, latest history and purse before repeating any action. A lost response can follow a successful write. If the service remains unavailable, record bids manually until the shared room recovers. A local room is independent and will not merge back. CSV exports are reports, not restorable backups.
