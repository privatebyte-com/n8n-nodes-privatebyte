# Ready-to-Import n8n Workflow Templates

Drop any `.json` file below straight into n8n (**Workflows → Add Workflow → Menu (`⋯`) → Import from File**), select your **PrivateByte Data API** credential (`pbs_...` key from [my.privatebyte.com/data](https://my.privatebyte.com/data)), and click **Execute**.

| Template | Endpoints Used | What It Does |
|---|---|---|
| [`01-google-maps-leads-to-sheets.json`](./01-google-maps-leads-to-sheets.json) | `google_maps/leads` | Searches Google Maps, concurrently crawls each business website for emails/phones/socials/tech stack, flattens columns, and appends to Google Sheets. |
| [`02-ats-jobs-monitor-to-slack.json`](./02-ats-jobs-monitor-to-slack.json) | `ats_jobs/{greenhouse,lever,ashby}` | Runs daily at 09:00 to track new engineering openings across target company boards and posts a formatted digest to Slack. |
| [`03-shopify-competitor-price-monitor.json`](./03-shopify-competitor-price-monitor.json) | `shopify/products` | Pulls daily competitor Shopify catalog prices & stock availability and logs dated price snapshots to Google Sheets. |
| [`04-bulk-website-contacts-enrichment.json`](./04-bulk-website-contacts-enrichment.json) | `web_reader/contacts` | Enriches a list of company domains with verified emails, phone numbers, social links, and detected tech stack (`continueOnFail` enabled). |
| [`05-sec-edgar-polymarket-quant-alert.json`](./05-sec-edgar-polymarket-quant-alert.json) | `sec_edgar/insider_trades`, `polymarket/markets` | Pulls SEC Form 4 insider filings + top Polymarket prediction markets every 6 hours into a single quant alert payload. |

> **Need bulk runs (up to 50 targets per request) or CSV export?** Use `POST https://my.privatebyte.com/api/v1/data/batch` or the official SDKs at [privatebyte-com/privatebyte-data-sdk](https://github.com/privatebyte-com/privatebyte-data-sdk).
