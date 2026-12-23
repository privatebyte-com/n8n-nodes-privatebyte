# n8n-nodes-privatebyte

Official **PrivateByte** node suite for [n8n](https://n8n.io/) — **7 first-class nodes (6 AI-Agent-ready `usableAsTool: true` action nodes + 1 24/7 polling Trigger)** with `.node.json` search aliases and zero runtime dependencies:

| Node | SKU | Credential | Highlights |
|---|---|---|---|
| **PrivateByte Trigger** | 24/7 Polling Triggers | `Data API` or `Cloud API` | Auto-deduplicated polling triggers for **New ATS Job Postings** (10 boards), **New SEC Form 4/13F Filings**, **Shopify New Products & Price Drops**, **Gateway Tunnel Health Alerts**, **Proxy Daily Spend Guardrails**, and **Cloud VPS High CPU/RAM Alerts**. |
| **PrivateByte Data API** | Structured Data & Batch API | `PrivateByte Data API` (`pbs_...`) | **57 platforms / 206 endpoints** + **50x Parallel Batch** (`POST /api/v1/data/batch`). Web Reader Pro (`markdown`, `map`, `crawl`, `contacts`, `product`), Domain Intel (`lookup`, `tech`, `subdomains`), 10 ATS Job Boards, Google Maps Leads, Google Play, OpenAlex, Wikipedia, SEC EDGAR (`13f`, `insider_trades`), Shopify, TikTok, YouTube, Polymarket & more. `$0` on failed calls. |
| **PrivateByte Web Unlocker** | Phantom Web Unlocker | `PrivateByte Data API` (`pbs_...`) | Fetch JS-rendered or anti-bot protected URLs as clean LLM-ready Markdown, HTML, or JSON across **US (Dallas), UK (London), and NL (Amsterdam)** with automatic failover. Single URL or **20x parallel batch**. |
| **PrivateByte Gateway** | Dedicated Static IP WireGuard VPN | `PrivateByte Cloud API` (`pb_...`) | List/inspect Gateways, download WireGuard configs (`device`, `linux`, `router`), register/rotate device public keys, run live tunnel/reachability/egress diagnostics, set rDNS (PTR), change Mbps tiers, organize folders & tags. |
| **PrivateByte Agent Sandbox** | Ephemeral Linux Sandboxes | `PrivateByte Cloud API` (`pb_...`) | **One-Shot Ephemeral Code Runner** (create → upload file → execute Python/Node/Go/Shell → read output → auto-destroy even on error!), plus persistent sandbox lifecycle (`create`, `exec`, `files`, `snapshots`, `sleep`, `wake`, `extend`, `destroy`). |
| **PrivateByte Proxies** | Residential / Mobile / Static ISP | `PrivateByte Cloud API` (`pb_...`) | Live balance/usage, 1d/7d/30d spend breakdown, dedicated static ISP IP inventory, live geo exit-IP testing, dynamic IPv4 whitelist add/remove, whitelist-only ACL toggle, and credential rotation. |
| **PrivateByte Cloud VPS** | KVM Cloud Compute | `PrivateByte Cloud API` (`pb_...`) | List/inspect servers, live CPU/RAM/disk/network usage, power controls (`start`, `stop`, `restart`, `forceStop`, `ping`), pre-deploy snapshots & backups, ordered firewall rules, and rDNS (PTR). |

---

## Installation

### In n8n (Community Nodes)
1. Open **Settings → Community Nodes** in your n8n instance.
2. Click **Install** and enter `n8n-nodes-privatebyte`.
3. Restart n8n if prompted — all 6 PrivateByte nodes appear in your node picker and AI Agent tool list.

### Credentials
1. **PrivateByte Data API (`pbs_...`):** Powers **PrivateByte Data API** and **PrivateByte Web Unlocker**. Create a key at [my.privatebyte.com/data](https://my.privatebyte.com/data) (new verified accounts include `$0.10` free starter credit, no card required, `$0` on failed calls).
2. **PrivateByte Cloud API (`pb_...`):** Powers **PrivateByte Gateway**, **PrivateByte Agent Sandbox**, **PrivateByte Proxies**, and **PrivateByte Cloud VPS**. Create a scoped API key at [my.privatebyte.com/account/api-keys](https://my.privatebyte.com/account/api-keys).

---

## Ready-to-Import Workflow Templates (`templates/`)

See [`templates/README.md`](./templates/README.md) for all **15 copy-paste JSON workflows** (each with an inline 30-second Sticky Note setup guide):
1. `01-google-maps-leads-to-sheets.json` — Local business leads + crawled emails → Google Sheets
2. `02-ats-jobs-monitor-to-slack.json` — Greenhouse/Lever/Ashby/SmartRecruiters ATS watcher → Slack
3. `03-shopify-competitor-price-monitor.json` — Shopify store product & price tracker
4. `04-bulk-website-contacts-enrichment.json` — 50-domain bulk website contacts & tech stack enricher
5. `05-sec-edgar-polymarket-quant-alert.json` — SEC Form 4 / 13F + Polymarket quant digest
6. `06-gateway-onboarding-wireguard-to-slack.json` — Webhook → Register WireGuard Key → Fetch Config → Tag Gateway
7. `07-gateway-tunnel-health-monitor.json` — Hourly Gateway tunnel & 1h traffic health monitor
8. `08-ai-agent-sandbox-python-runner.json` — Isolated One-Shot Python sandbox runner with automatic cleanup
9. `09-web-unlocker-protected-page-monitor.json` — Multi-region Batch Web Unlocker Markdown page monitor
10. `10-proxy-dynamic-ip-whitelist-sync.json` — Dynamic server IP → Proxy IPv4 whitelist + exit-IP test
11. `11-vps-incident-snapshot-and-restart.json` — Alert webhook → Forensic Cloud VPS snapshot → Restart
12. `12-trigger-ats-jobs-new-roles-to-slack.json` — **Trigger:** Real-time auto-deduplicated new ATS job postings
13. `13-trigger-shopify-price-drop-alert.json` — **Trigger:** Competitor Shopify new products & price drops
14. `14-trigger-sec-13f-and-form4-whale-alert.json` — **Trigger:** SEC Form 4 insider & Form 13F whale alerts
15. `15-trigger-proxy-spend-and-vps-cpu-guard.json` — **Trigger:** Gateway tunnel disconnect & Proxy spend guardrail

---

## Self-Host Unlimited n8n on PrivateByte
Running heavy polling triggers or scraping pipelines? Self-host n8n with unlimited executions on a **PrivateByte Cloud VPS** (`https://privatebyte.com/n8n`) paired with a **PrivateByte Gateway Dedicated Static IP** so outgoing APIs and enterprise webhooks always originate from a clean, allowlistable IPv4.

---

## Development & Testing

```bash
npm install
npm run build
npm test
```

## Links
- Data API Docs & Catalog: https://privatebyte.com/data
- Portal & API Keys: https://my.privatebyte.com
- Official TypeScript & Python SDKs: https://github.com/privatebyte-com/privatebyte-data-sdk
- Remote MCP Server (`49` tools): `https://mcp.privatebyte.com/mcp`
