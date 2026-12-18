# n8n-nodes-privatebyte

Official [PrivateByte Data API](https://privatebyte.com/data) community node for **n8n**.

Extract structured JSON from **56 platforms / 195 live endpoints** with pay-per-success billing (`$0` on failed calls, `$0.10` free starter credit on new verified accounts) and zero proxy configuration.

## Highlights in `0.2.0`
- **Fixed self-serve portal auth:** Connects directly to `https://my.privatebyte.com/api/v1/data/run/{platform}/{action}` with `Authorization: Bearer pbs_...` and verifies credentials against `GET /api/v1/data/usage-summary`.
- **12 new Wave 12/13 endpoints + full 56-platform catalog:**
  - **Web Reader Pro (`web_reader`):** `markdown`, `map` (sitemap/URL discovery), `crawl` (BFS multi-page Markdown), `contacts` (emails, phones, socials, tech stack)
  - **ATS Jobs (`ats_jobs`):** `greenhouse`, `lever`, `ashby`, `remoteok`, `remotive`
  - **Google Maps Leads (`google_maps`):** `leads` (Maps search + concurrent website email/social/tech enrichment), `search`, `autocomplete`
  - **Google Play Store (`google_play`):** `search`, `app`, `reviews`
  - Plus **TikTok, YouTube, Instagram, X/Twitter, Reddit, LinkedIn, Facebook, Amazon, Shopify, App Store, Steam, Polymarket, Kalshi, SEC EDGAR, DexScreener, DefiLlama, Yahoo Finance, CoinGecko, GitHub, Hugging Face, BBB, OpenFDA**, and more.
- **Smart record splitting & `continueOnFail`:** Unwraps `data.records` / list envelopes cleanly with proper `pairedItem` linking.

## Installation
In n8n: **Settings → Community Nodes → Install** → enter `n8n-nodes-privatebyte`.

## Credentials
1. Sign in at [my.privatebyte.com/data](https://my.privatebyte.com/data) (new verified accounts include `$0.10` in free starter credit).
2. Create a Data API key (`pbs_...`) or use a general API key (`pb_...`).
3. In n8n, create a **PrivateByte Data API** credential and paste your key.

## Examples
- **Google Maps enriched leads:** platform `google_maps`, operation `leads`, payload `{"target": "dental clinics in Austin TX", "limit": 10}`
- **Website contacts & emails:** platform `web_reader`, operation `contacts`, payload `{"target": "stripe.com", "limit": 4}`
- **Greenhouse jobs:** platform `ats_jobs`, operation `greenhouse`, payload `{"target": "stripe", "query": "engineer", "limit": 25}`
- **Shopify catalog:** platform `shopify`, operation `products`, payload `{"target": "allbirds.com", "limit": 20}`

Browse all 195 live endpoints & schemas at [my.privatebyte.com/api/v1/data](https://my.privatebyte.com/api/v1/data).
