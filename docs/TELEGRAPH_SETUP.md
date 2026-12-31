# Turning on calls through Telegraph

Cascade is ready for it. No paid call has been billed yet. Without a key every miner is asked at the miner's own endpoint, free.

## What you need

One of these, not both:

1. **A Telegraph account API key** (it starts with `anjoman_`; older keys start with `tgk_`). Calls are paid by that account.
2. **The private key of a wallet made only for this app** (`0x` followed by 64 hex characters), with Telegraph escrow funded on the network the node uses (the project notes say Sepolia). Fund it with `npx -y @telegraphprotocol/telegraph-protocol-mcp fund`. Never a personal wallet, and never the Osuwon wallet.

Also confirm the spending limits below, or accept the defaults.

## Fund the account and make the key

For option 1. The money on the testnet is a test token.

1. **Wallet.** Sign in at [anjoman.ai](https://anjoman.ai) with email, Google or a wallet. The wallet menu is at the top of the page.
2. **Faucet.** Claim test USDC at [anjoman.ai/dashboard/faucet](https://anjoman.ai/dashboard/faucet).
3. **Deposit.** Open the wallet menu, choose **Deposit** and follow the steps for your account type. Calls are paid from this escrow balance, not from the wallet.
4. Check that Account & Billing, or the API keys page, shows an **Available** balance. With none, every call is refused and nothing is charged.
5. Make the key at [anjoman.ai/dashboard/api-keys](https://anjoman.ai/dashboard/api-keys), signed in to the same account. It is shown once.

## Where you enter it

1. Open Vercel, then the project `telegraph-cascade-community`, then Settings, then Environment Variables.
2. Add `TELEGRAPH_API_KEY` (option 1) or `TELEGRAPH_PRIVATE_KEY` (option 2). Choose Production only and mark it Sensitive.
3. Optional: `CASCADE_DAILY_LIMIT_USD` (most for one day, default 1.50), `CASCADE_MCP_DAILY_USD` (the part of it MCP may use, default 0.25), `CASCADE_JOB_RESERVE_USD` (kept for the daily job until it has run; unset, it follows the next map) and `CASCADE_MAX_ASK_USD` (most for one call, default 0.05).
4. Check that the project has a private Blob store (Storage tab; the free one is enough). The day's spend is counted there, and without it every paid request is refused.
5. Redeploy the latest deployment so the new values are read.

Do not send the key in a chat, and do not put it in a file in the repository.

## What starts spending

- The daily job, every day, from the first run after the redeploy.
- Each live run a visitor starts. By default 3 a day in all and 2 for one visitor (`CASCADE_DAILY_LIVE_RUNS`, `CASCADE_VISITOR_LIVE_RUNS`). A run refused by this limit asks no miner.
- Each request to `/api/investigate`, `/api/footprint`, `/api/detonate` or an MCP tool that asks a miner. These need no sign-in.

## The daily limit

All of the above draw on one count, kept in Blob storage and shared by every server instance. Before anything is asked, the most it may cost is set aside; if that does not fit, it does not start and says why. A live run then shows the saved map. What is not used is given back. A run cut off part way stays counted in full.

- At most 30 paid runs or requests a day, and about 1,300 storage writes a month outside the daily job, which keeps inside Blob's free 2,000. That is about 300 questions about a visitor's own situation a month.
- A visitor may ask about their own situation six times a day. A run neither AI service could answer readably does not count, twice a day at most. Answers to the follow-up questions do not count towards the six, up to 3 rounds for each question; their cost still counts towards the day's money. The same question within three hours is answered from what was saved, encrypted, and is not paid for. The built-in example sentences, sent with no website and no answers, are kept for 24 hours, whether the answer was full or partial.
- The page's built-in examples (four sentences and five what-ifs) still show something when a new run cannot be had. Each keeps its last result, one private file each. Under a day old it is shown and nothing is asked; older, it is run again at most once a day, and if that is refused or does not work, the last result is shown with its date for up to seven days. Anything about current conditions is left out after a day. Nothing from a visitor's own simulation is saved.
- MCP may use 0.25 of the limit, in at most 3 runs.
- Part of the limit, and one of the 30 runs, are kept for the daily job until it has run: what the map whose turn it is may need, never under 0.40 or over three quarters of the limit. With the saved maps that is up to 0.59, which leaves everything else 0.91 before 05:00 UTC. If the job does not run that day, that part stays unused.
- The job takes the maps in turn, the longest waiting first. One the day's money did not cover keeps its place and goes first next time.
- The daily job takes what is left when it starts (05:00 UTC). Maps that do not fit wait for their turn. It can use all of it, leaving nothing for visitors afterwards.
- The daily job needs `CRON_SECRET` set on the deployment. Without it the schedule is refused and nothing runs.
- A request that may already have been charged is not retried when it times out. Free requests are retried once.

The gaps in an earlier version of this limit (paths that did not use it, a count that could be overwritten, a limit per instance, no separate share for MCP) were found by onchaindc. onchaindc rechecked the shared limit on 27 December 2026 and could not spend past it. They also found that the account-key path set aside a flat 0.01 a call; it now sets aside the listed price.

## Requests per minute

Telegraph lets one account key make 30 requests a minute and refuses the rest with 429, without charging. Cascade sends at most 29 in any 61 seconds and waits for the next opening, so a large map takes two or three minutes. A request still refused is sent once more after the minute. Where no opening comes in the time a run has, the call is recorded as not sent.

The first daily job, on 28 December 2026, did not do this: 30 calls were answered and charged, the rest were refused, both maps were kept and no notice could be checked.

Every failed call now says why: refused by our budget, refused by Telegraph, timed out, or a page that could not be read. A check that could not be made never replaces an earlier reading. The Woolworths newsroom refuses automated reads (HTTP 403), so its notices show as unreadable.

## What a run costs

Each miner Cascade asks listed 0.01 test USDC a call on 27 December 2026. Before each call the miner's current listed price is read from the node and set aside, then corrected to what the call cost. A price above `CASCADE_MAX_ASK_USD` (default 0.05) is refused before anything is sent; a price that cannot be read reserves that maximum. Calls are those of the saved run; the amount set aside is half as much again, and never under 0.15.

| Incident | Paid calls | Cost | Set aside |
|---|---|---|---|
| Woolworths | 34 | 0.34 | 0.51 |
| Home Affairs | 28 | 0.28 | 0.42 |
| Australia Post | 27 | 0.27 | 0.41 |
| Bunnings | 24 | 0.24 | 0.36 |
| NAB | 17 | 0.17 | 0.26 |
| AFG | 8 | 0.08 | 0.15 |
| Yotpo | 8 | 0.08 | 0.15 |
| PPS | 7 | 0.07 | 0.15 |
| Bazaarvoice | 6 | 0.06 | 0.15 |

| Daily job part | Paid calls | Cost |
|---|---|---|
| Discovery of new incidents | up to 10 | up to 0.10 |
| Two incident maps | 14 to 62 | 0.14 to 0.62 |
| Notice checks on the tracked cases | up to about 40 | up to about 0.40 |
| Share price forecasts | 1 each, none listed yet | 0 |

Each map also asks which regulator reports may be due. That answer is kept for 30 days, so it adds 0.01 to a map once a month. In a rehearsal with stand-in miners on 28 December 2026, the day with the two largest maps spent 0.91, finished in about three minutes and made 7 notice checks; the other days made 8.

A full day of the job can reach 1.00, and never more, so the rest of the daily limit stays for visitors. It runs the maps first and shortens the notice checks to fit.

A request costs at most: notice, price or website check 0.05; footprint 0.06; detonate 0.05; your own situation 0.08 (0.10 with a domain), price and storm reading included.

## Checking it worked

Run one investigation. The run summary then says how many calls went through Telegraph. Each call says one of: through Telegraph; sent to Telegraph and failed; not sent through Telegraph; or direct to the miner. A call that was billed links its receipt at `/v1/blocks/{epoch}/deliveries/{receipt hash}` on the node, which answers once that epoch is recorded, within about three hours. The header says "calls via Telegraph" or "calls go direct".

With a key, Detonate waits for **Run simulation** instead of starting by itself, so that opening the page spends nothing.
