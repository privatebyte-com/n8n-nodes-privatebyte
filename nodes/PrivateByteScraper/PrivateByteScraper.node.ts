import type { IExecuteFunctions, INodeExecutionData, INodeType, INodeTypeDescription, IDataObject } from 'n8n-workflow';

const RECORD_LIST_KEYS = [
	'records',
	'items',
	'results',
	'posts',
	'videos',
	'comments',
	'products',
	'jobs',
	'places',
	'reviews',
	'tweets',
	'markets',
	'events',
	'repos',
	'models',
	'datasets',
	'companies',
	'filings',
	'channels',
	'episodes',
] as const;

function normalizePlatformSlug(platform: string): string {
	const slug = platform.trim();
	if (slug === 'truth_social') return 'truth-social';
	return slug;
}

function extractRecords(res: IDataObject): IDataObject[] | null {
	const container = res.data !== undefined && res.data !== null && typeof res.data === 'object' ? res.data : res;
	if (Array.isArray(container)) {
		return container.map((item) =>
			item !== null && typeof item === 'object' && !Array.isArray(item)
				? (item as IDataObject)
				: ({ value: item } as IDataObject),
		);
	}
	const obj = container as IDataObject;
	for (const key of RECORD_LIST_KEYS) {
		if (Array.isArray(obj[key])) {
			return (obj[key] as unknown[]).map((item) =>
				item !== null && typeof item === 'object' && !Array.isArray(item)
					? (item as IDataObject)
					: ({ value: item } as IDataObject),
			);
		}
	}
	return null;
}

export class PrivateByteScraper implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PrivateByte Data API',
		name: 'privateByteScraper',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["platform"] + "/" + $parameter["operation"]}}',
		description: 'Extract structured JSON from 56 platforms / 195 live Data API endpoints (Web Reader Pro, ATS Jobs, Google Maps Leads, Google Play, TikTok, YouTube, Instagram, Amazon, Shopify, LinkedIn, X/Twitter, Reddit, Polymarket, SEC EDGAR & more) — pay-per-success, $0 on failed calls',
		defaults: { name: 'PrivateByte Data API' },
		inputs: ['main'],
		outputs: ['main'],
		credentials: [{ name: 'privateByteApi', required: true }],
		properties: [
			{
				displayName: 'Platform',
				name: 'platform',
				type: 'options',
				default: 'shopify',
				options: [
					{ name: 'Amazon', value: 'amazon' },
					{ name: 'Apple App Store', value: 'app_store' },
					{ name: 'arXiv', value: 'arxiv' },
					{ name: 'ATS Jobs (Greenhouse, Lever, Ashby, RemoteOK, Remotive)', value: 'ats_jobs' },
					{ name: 'BBB (Better Business Bureau)', value: 'bbb' },
					{ name: 'Bluesky', value: 'bluesky' },
					{ name: 'Chrome Web Store', value: 'chrome_web_store' },
					{ name: 'ClinicalTrials.gov', value: 'clinicaltrials' },
					{ name: 'CoinGecko', value: 'coingecko' },
					{ name: 'Company Enrichment', value: 'company_enrich' },
					{ name: 'crates.io', value: 'crates_io' },
					{ name: 'DefiLlama', value: 'defillama' },
					{ name: 'DexScreener', value: 'dexscreener' },
					{ name: 'Domain Intel', value: 'domain_intel' },
					{ name: 'Facebook & Ad Library', value: 'facebook' },
					{ name: 'GitHub', value: 'github' },
					{ name: 'GLEIF (LEI Registry)', value: 'gleif' },
					{ name: 'Google Search & Ad Transparency', value: 'google' },
					{ name: 'Google Maps & Enriched Leads', value: 'google_maps' },
					{ name: 'Google News', value: 'google_news' },
					{ name: 'Google Play Store', value: 'google_play' },
					{ name: 'Hacker News', value: 'hackernews' },
					{ name: 'Hugging Face', value: 'huggingface' },
					{ name: 'Instagram', value: 'instagram' },
					{ name: 'Kalshi', value: 'kalshi' },
					{ name: 'Kick', value: 'kick' },
					{ name: 'LinkedIn & Ad Library', value: 'linkedin' },
					{ name: 'LinkedIn Jobs', value: 'linkedin_jobs' },
					{ name: 'Linktree', value: 'linktree' },
					{ name: 'npm', value: 'npm' },
					{ name: 'OpenFDA', value: 'open_fda' },
					{ name: 'Podcasts (Apple)', value: 'podcasts' },
					{ name: 'Polymarket', value: 'polymarket' },
					{ name: 'Product Hunt', value: 'producthunt' },
					{ name: 'PyPI', value: 'pypi' },
					{ name: 'Reddit', value: 'reddit' },
					{ name: 'SEC EDGAR', value: 'sec_edgar' },
					{ name: 'Shopify', value: 'shopify' },
					{ name: 'Snapchat', value: 'snapchat' },
					{ name: 'SoundCloud', value: 'soundcloud' },
					{ name: 'Spotify', value: 'spotify' },
					{ name: 'Steam', value: 'steam' },
					{ name: 'Substack', value: 'substack' },
					{ name: 'Threads', value: 'threads' },
					{ name: 'TikTok', value: 'tiktok' },
					{ name: 'Truth Social', value: 'truth-social' },
					{ name: 'Twitch', value: 'twitch' },
					{ name: 'X / Twitter', value: 'twitter' },
					{ name: 'UK Companies House', value: 'uk_companies_house' },
					{ name: 'USASpending.gov', value: 'usaspending' },
					{ name: 'Web Reader Pro (Markdown, Map, Crawl, Contacts)', value: 'web_reader' },
					{ name: 'Web SERP & Autocomplete', value: 'web_serp' },
					{ name: 'WordPress Plugins', value: 'wordpress_plugins' },
					{ name: 'Yahoo Finance', value: 'yahoo_finance' },
					{ name: 'Y Combinator', value: 'yc' },
					{ name: 'YouTube', value: 'youtube' },
				],
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'string',
				default: 'products',
				required: true,
				description: 'Endpoint action (e.g. products, leads, greenhouse, lever, ashby, markdown, map, crawl, contacts, app, reviews, profile, search, markets, insider_trades). Browse all actions at https://my.privatebyte.com/api/v1/data',
			},
			{
				displayName: 'Payload (JSON)',
				name: 'payloadJson',
				type: 'json',
				default: '{"target": "allbirds.com", "limit": 20}',
				required: true,
				description: 'Request JSON body for the selected platform/operation (see https://privatebyte.com/data or GET https://my.privatebyte.com/api/v1/data)',
			},
			{
				displayName: 'Split Records Into Items',
				name: 'splitRecords',
				type: 'boolean',
				default: true,
				description: 'Whether to emit each record in the response payload as its own n8n item (disable to return the full Data API response envelope including request_id and charged_micros)',
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];
		for (let i = 0; i < items.length; i++) {
			try {
				const platform = normalizePlatformSlug(this.getNodeParameter('platform', i) as string);
				const operation = (this.getNodeParameter('operation', i) as string).trim();
				const rawPayload = this.getNodeParameter('payloadJson', i);
				const splitRecords = this.getNodeParameter('splitRecords', i) as boolean;
				const body = typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload;
				const res = (await this.helpers.httpRequestWithAuthentication.call(this, 'privateByteApi', {
					method: 'POST',
					url: `https://my.privatebyte.com/api/v1/data/run/${encodeURIComponent(platform)}/${encodeURIComponent(operation)}`,
					body,
					json: true,
				})) as IDataObject;
				if (splitRecords) {
					const records = extractRecords(res);
					if (records !== null) {
						for (const rec of records) {
							out.push({ json: rec, pairedItem: { item: i } });
						}
					} else if (res.data && typeof res.data === 'object' && !Array.isArray(res.data)) {
						out.push({ json: res.data as IDataObject, pairedItem: { item: i } });
					} else {
						out.push({ json: res, pairedItem: { item: i } });
					}
				} else {
					out.push({ json: res, pairedItem: { item: i } });
				}
			} catch (error) {
				if (this.continueOnFail()) {
					out.push({
						json: { error: error instanceof Error ? error.message : String(error) },
						pairedItem: { item: i },
					});
					continue;
				}
				throw error;
			}
		}
		return [out];
	}
}
