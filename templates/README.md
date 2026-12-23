# PrivateByte n8n Workflow Templates (15 Ready-to-Import Workflows)

Import any `.json` file below directly via **n8n → Workflows → Import from File** (every template includes an inline Sticky Note setup guide), then select your **PrivateByte Data API** (`pbs_...`) or **PrivateByte Cloud API** (`pb_...`) credential.

## 24/7 Polling Trigger Templates (`PrivateByte Trigger` node)
12. **[`12-trigger-ats-jobs-new-roles-to-slack.json`](./12-trigger-ats-jobs-new-roles-to-slack.json)** — Auto-deduplicated real-time trigger whenever target companies publish matching roles across 10 ATS boards.
13. **[`13-trigger-shopify-price-drop-alert.json`](./13-trigger-shopify-price-drop-alert.json)** — Automatically detects brand-new Shopify product launches (`new_product`) and price changes (`price_drop` / `price_increase`).
14. **[`14-trigger-sec-13f-and-form4-whale-alert.json`](./14-trigger-sec-13f-and-form4-whale-alert.json)** — Triggers on new SEC EDGAR Form 4 insider filings or Form 13F-HR institutional holdings updates.
15. **[`15-trigger-proxy-spend-and-vps-cpu-guard.json`](./15-trigger-proxy-spend-and-vps-cpu-guard.json)** — Monitors Gateway WireGuard tunnel health (every 15m) and Proxy 24h spend thresholds (once per UTC day).

## Data API & Web Unlocker Templates (`PrivateByte Data API` credential)
1. **[`01-google-maps-leads-to-sheets.json`](./01-google-maps-leads-to-sheets.json)** — Search Google Maps businesses + crawl websites for emails, phones, socials, and tech stacks (`google_maps/leads`) and append rows to Google Sheets.
2. **[`02-ats-jobs-monitor-to-slack.json`](./02-ats-jobs-monitor-to-slack.json)** — Daily watcher across ATS job boards (`ats_jobs/*`) posting matching open roles to Slack.
3. **[`03-shopify-competitor-price-monitor.json`](./03-shopify-competitor-price-monitor.json)** — Track Shopify store product catalogs and pricing changes (`shopify/products`).
4. **[`04-bulk-website-contacts-enrichment.json`](./04-bulk-website-contacts-enrichment.json)** — Enrich domains with emails, social profiles, and tech stacks (`web_reader/contacts` or 50x Batch).
5. **[`05-sec-edgar-polymarket-quant-alert.json`](./05-sec-edgar-polymarket-quant-alert.json)** — Combine SEC EDGAR Form 4 / 13F filings with live Polymarket odds.
6. **[`09-web-unlocker-protected-page-monitor.json`](./09-web-unlocker-protected-page-monitor.json)** — Multi-region Batch Web Unlocker (US/UK/NL auto-failover) returning LLM-ready Markdown every 6 hours.

## Gateway, Sandbox, Proxies & Cloud VPS Templates (`PrivateByte Cloud API` credential)
7. **[`06-gateway-onboarding-wireguard-to-slack.json`](./06-gateway-onboarding-wireguard-to-slack.json)** — Onboarding webhook → register employee WireGuard public key → fetch device config → tag Gateway.
8. **[`07-gateway-tunnel-health-monitor.json`](./07-gateway-tunnel-health-monitor.json)** — Hourly schedule listing all Gateways, running WireGuard tunnel health checks, and fetching 1h traffic telemetry.
9. **[`08-ai-agent-sandbox-python-runner.json`](./08-ai-agent-sandbox-python-runner.json)** — Isolated one-shot air-gapped Python sandbox code execution with automatic cleanup (zero leaked container billing).
10. **[`10-proxy-dynamic-ip-whitelist-sync.json`](./10-proxy-dynamic-ip-whitelist-sync.json)** — Webhook for new server/CI IPv4 → add to PrivateByte Proxy whitelist → verify exit IP.
11. **[`11-vps-incident-snapshot-and-restart.json`](./11-vps-incident-snapshot-and-restart.json)** — Monitoring alert webhook → take forensic KVM snapshot → gracefully restart Cloud VPS.
