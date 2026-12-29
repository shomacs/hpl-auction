# HPL local test report

**38 checks passed.** This includes 37 Node, server and Chromium checks plus one 50-session rehearsal using the local Cloudflare Workers runtime. The four previously reported issues are covered by active regression tests.

## Fixes verified

- Selecting an empty file now leaves the existing room intact and shows a message. Omitting the optional file still reuses the roster after confirmation.
- Duplicate recognized headers are rejected before an update is sent.
- Explicit base prices require decimal digits. A blank price with the original skill columns still uses the HPL calculation.
- The player search, selected role, visible matches, input focus and caret position survive a live update.

## What passed

| Area | Checks passed | Evidence |
| --- | ---: | --- |
| Existing suite and additional auction rules | 11 | Exact purse limits and increments, competing bids, undo and refunds, setup boundaries, picking, recall, queue order, scoring and a 300-player auction across 16 teams. Every winning bid and final balance reconciled. |
| Local HTTP and SQLite | 3 | Request validation, access restrictions and assets. Exactly one of 12 simultaneous writes succeeded, 11 returned HTTP 409. All 50 concurrent local reads agreed. Separate restarts preserved a pending bid, a sale and an undo. |
| Chromium | 19 | Full CSV-to-export workflow, privacy and quotation handling, malformed rows, missing optional roster, standalone reload, demo isolation, live viewing, sign-in and sign-out, stale bids, display mode and offline recovery. Four pages had no horizontal document overflow at nine widths from 320 to 1440 pixels. |
| Request budget | 4 | Virtual clock tests for healthy, blocked and frequently updated connections, plus recovery from missed updates. |
| Cloudflare rehearsal | 1 | One auctioneer and 49 viewers received both changes over WebSockets with no extra reads. One viewer then blocked WebSockets and recovered the undo on its first fallback read. |

The run used macOS, Node 25.2.1, Playwright 1.62.1, headless Chromium and Wrangler 4.177.0. Tests used disposable SQLite databases, loopback ports and isolated browser contexts. The active room on port 8040 was excluded. The 50 reads were a short local burst. The rehearsal used the Workers emulator on one machine. It does not measure deployed latency, sustained capacity or compatibility with Safari, Firefox or physical phones.

## Live and simulated results

On the public Cloudflare deployment, one auctioneer and 49 read-only viewers in separate Chromium contexts on one computer received the bid in at most 216 ms and the sale in at most 147 ms. The previous polling build took about 10 seconds per change. The browsers made 50 initial state reads, no further reads and three POST requests for sign-in, bidding and confirmation. No browser or HTTP errors occurred. The test reversed its sale and verified that the room matched the sample state apart from the advancing version.

The [six-hour request estimates](../DEPLOY.md) use a simulated clock and scale one tab's request schedule to 50. The live browser test took seconds. It did not run for six hours or measure latency across 50 different networks.

## Repeat the checks

From the project root, run the built-in tests and local server checks with Node 24 or newer.

```sh
npm test
node --test qa/server.test.js
```

For the complete run, make the optional `playwright` package available to Node and install its Chromium build, or set `CHROMIUM_PATH` to a compatible Chromium executable. No browser dependency is required by the application itself.

```sh
node --test tests/*.test.js qa/*.test.js
```

With Wrangler 4 on PATH and Playwright installed, run the separate 20-session rehearsal from the project root. This creates a temporary local Worker with a random key and synthetic data, then shuts it down.

```sh
node --test qa/rehearsal.js
HPL_SCREENS=50 node --test qa/rehearsal.js
```

Allow about a minute for the Node and Chromium suite, which exercises the local server's 10-second timer. The Cloudflare rehearsal uses live messages and a simulated fallback interval.
