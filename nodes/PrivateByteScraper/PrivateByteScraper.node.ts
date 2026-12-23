import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	type IExecuteFunctions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type IDataObject,
	type JsonObject,
} from 'n8n-workflow';
import { makeIdempotencyKey, pbRequest } from '../shared';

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

export function extractRecords(res: IDataObject): IDataObject[] | null {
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
		icon: 'file:privatebyte.svg',
		group: ['transform'],
		version: 1,
		subtitle:
			'={{$parameter["operation"] === "batch" ? "batch: " + $parameter["platform"] + "/" + $parameter["endpointAction"] : $parameter["platform"] + "/" + $parameter["endpointAction"]}}',
		description:
			'Extract structured JSON (single or 50x parallel batch) from 57 platforms / 206 live Data API endpoints — Web Reader Pro, Domain Intel, 10 ATS Job Boards, Google Maps Leads, Google Play, OpenAlex, Wikipedia, SEC EDGAR 13F/Form 4, TikTok, YouTube, Amazon, Shopify, Polymarket & more ($0 on failed calls)',
		defaults: { name: 'PrivateByte Data API' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'privateByteApi', required: true }],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				default: 'run',
				options: [
					{
						name: 'Run Endpoint',
						value: 'run',
						description: 'Run one platform/action call via POST /api/v1/data/run/{platform}/{action}',
						action: 'Run a data api endpoint',
					},
					{
						name: 'Batch Run (Up to 50 Items)',
						value: 'batch',
						description: 'Run 1–50 items in parallel via POST /api/v1/data/batch with atomic $0-on-failure refunds',
						action: 'Run a batch data api enrichment',
					},
				],
			},
			{
				displayName: 'Platform',
				name: 'platform',
				type: 'options',
				default: 'shopify',
				options: [
					{ name: 'Amazon', value: 'amazon' },
					{ name: 'Apple App Store', value: 'app_store' },
					{ name: 'arXiv', value: 'arxiv' },
					{ name: 'ATS Jobs (10 Boards: Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee, Breezy, HN Hiring, RemoteOK, Remotive)', value: 'ats_jobs' },
					{ name: 'BBB (Better Business Bureau)', value: 'bbb' },
					{ name: 'Bluesky', value: 'bluesky' },
					{ name: 'Chrome Web Store', value: 'chrome_web_store' },
					{ name: 'ClinicalTrials.gov', value: 'clinicaltrials' },
					{ name: 'CoinGecko', value: 'coingecko' },
					{ name: 'Company Enrichment', value: 'company_enrich' },
					{ name: 'crates.io', value: 'crates_io' },
					{ name: 'DefiLlama', value: 'defillama' },
					{ name: 'DexScreener', value: 'dexscreener' },
					{ name: 'Domain Intel (DNS, 65+ Tech Stack, CT Subdomains)', value: 'domain_intel' },
					{ name: 'Facebook & Ad Library', value: 'facebook' },
					{ name: 'GitHub', value: 'github' },
					{ name: 'GLEIF (LEI Registry)', value: 'gleif' },
					{ name: 'Google Maps & Enriched Leads', value: 'google_maps' },
					{ name: 'Google News', value: 'google_news' },
					{ name: 'Google Play Store', value: 'google_play' },
					{ name: 'Google Search & Ad Transparency', value: 'google' },
					{ name: 'Hacker News', value: 'hackernews' },
					{ name: 'Hugging Face', value: 'huggingface' },
					{ name: 'Instagram', value: 'instagram' },
					{ name: 'Kalshi', value: 'kalshi' },
					{ name: 'Kick', value: 'kick' },
					{ name: 'LinkedIn & Ad Library', value: 'linkedin' },
					{ name: 'LinkedIn Jobs', value: 'linkedin_jobs' },
					{ name: 'Linktree', value: 'linktree' },
					{ name: 'NPM', value: 'npm' },
					{ name: 'OpenAlex (250M+ Academic Works, Authors, Institutions)', value: 'openalex' },
					{ name: 'OpenFDA', value: 'open_fda' },
					{ name: 'Podcasts (Apple)', value: 'podcasts' },
					{ name: 'Polymarket', value: 'polymarket' },
					{ name: 'Product Hunt', value: 'producthunt' },
					{ name: 'PyPI', value: 'pypi' },
					{ name: 'Reddit', value: 'reddit' },
					{ name: 'SEC EDGAR (Filings, Form 4 Insiders, Form 13F Whales)', value: 'sec_edgar' },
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
					{ name: 'UK Companies House', value: 'uk_companies_house' },
					{ name: 'USASpending.gov', value: 'usaspending' },
					{ name: 'Web Reader Pro (Markdown, Map, Crawl, Contacts, Product)', value: 'web_reader' },
					{ name: 'Web SERP & Autocomplete', value: 'web_serp' },
					{ name: 'Wikipedia (Search, Summary, RAG Article)', value: 'wikipedia' },
					{ name: 'WordPress Plugins', value: 'wordpress_plugins' },
					{ name: 'X (Twitter)', value: 'twitter' },
					{ name: 'Y Combinator', value: 'yc' },
					{ name: 'Yahoo Finance', value: 'yahoo_finance' },
					{ name: 'YouTube', value: 'youtube' },
				],
			},
			{
				displayName: 'Endpoint Action',
				name: 'endpointAction',
				type: 'string',
				default: 'products',
				required: true,
				description:
					'Endpoint action (e.g. products, leads, greenhouse, smartrecruiters, hn_hiring, markdown, contacts, product, tech, subdomains, works, summary, 13f, insider_trades). Browse all 206 actions at https://my.privatebyte.com/api/v1/data.',
			},
			{
				displayName: 'Payload (JSON)',
				name: 'payloadJson',
				type: 'json',
				default: '{"target": "allbirds.com", "limit": 20}',
				required: true,
				displayOptions: { show: { operation: ['run'] } },
				description: 'Request JSON body for the selected platform/action (see https://privatebyte.com/data)',
			},
			{
				displayName: 'Batch Items (JSON Array)',
				name: 'batchItemsJson',
				type: 'json',
				default: '[{"target": "stripe.com"}, {"target": "linear.app"}, {"target": "vercel.com"}]',
				required: true,
				displayOptions: { show: { operation: ['batch'] } },
				description: 'Array of 1 to 50 input objects to run in parallel against the selected platform/action',
			},
			{
				displayName: 'Concurrency',
				name: 'concurrency',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 6 },
				default: 4,
				displayOptions: { show: { operation: ['batch'] } },
				description: 'Parallel workers (1 to 6)',
			},
			{
				displayName: 'Stop On Insufficient Balance',
				name: 'stopOnInsufficientBalance',
				type: 'boolean',
				default: true,
				displayOptions: { show: { operation: ['batch'] } },
				description: 'Whether to stop remaining queued items immediately if a 402 insufficient balance error occurs',
			},
			{
				displayName: 'Idempotency Key',
				name: 'idempotencyKey',
				type: 'string',
				default: '',
				description: 'Optional idempotency key to prevent duplicate charges on retries (auto-generated when left blank)',
			},
			{
				displayName: 'Split Records Into Items',
				name: 'splitRecords',
				type: 'boolean',
				default: true,
				description:
					'Whether to emit each record in the response payload (or batch results[]) as its own n8n item',
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];
		for (let i = 0; i < items.length; i++) {
			try {
				const rawOperation = (this.getNodeParameter('operation', i, 'run') as string).trim();
				const legacyMode = (this.getNodeParameter('requestMode', i, '') as string).trim();
				const isBatch = rawOperation === 'batch' || legacyMode === 'batch';
				const platform = normalizePlatformSlug(this.getNodeParameter('platform', i) as string);
				const endpointAction =
					rawOperation !== 'run' && rawOperation !== 'batch'
						? rawOperation
						: (this.getNodeParameter('endpointAction', i, 'products') as string).trim();
				const splitRecords = this.getNodeParameter('splitRecords', i) as boolean;
				const customIdem = (this.getNodeParameter('idempotencyKey', i, '') as string).trim();

				if (isBatch) {
					const rawBatch = this.getNodeParameter('batchItemsJson', i);
					const batchItems = typeof rawBatch === 'string' ? JSON.parse(rawBatch) : rawBatch;
					if (!Array.isArray(batchItems) || batchItems.length === 0 || batchItems.length > 50) {
						throw new NodeOperationError(this.getNode(), 'Batch Items must be a JSON array containing 1 to 50 items.', { itemIndex: i });
					}
					const concurrency = this.getNodeParameter('concurrency', i, 4) as number;
					const stopOnInsufficientBalance = this.getNodeParameter(
						'stopOnInsufficientBalance',
						i,
						true,
					) as boolean;
					const res = (await pbRequest(this, 'privateByteApi', {
						method: 'POST',
						path: '/api/v1/data/batch',
						body: {
							endpoint: `${platform}/${endpointAction}`,
							concurrency,
							stopOnInsufficientBalance,
							items: batchItems,
						},
						idempotent: true,
						idempotencyKey: customIdem || makeIdempotencyKey(),
					})) as IDataObject;
					if (splitRecords && Array.isArray(res.results)) {
						for (const r of res.results) {
							out.push({
								json:
									r !== null && typeof r === 'object' && !Array.isArray(r)
										? (r as IDataObject)
										: ({ value: r } as IDataObject),
								pairedItem: { item: i },
							});
						}
					} else {
						out.push({ json: res, pairedItem: { item: i } });
					}
					continue;
				}

				const rawPayload = this.getNodeParameter('payloadJson', i);
				const body = (typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload) as IDataObject;
				const res = (await pbRequest(this, 'privateByteApi', {
					method: 'POST',
					path: `/api/v1/data/run/${encodeURIComponent(platform)}/${encodeURIComponent(endpointAction)}`,
					body,
					idempotent: true,
					idempotencyKey: customIdem || undefined,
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
				if (error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error.message, { itemIndex: i });
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
		}
		return [out];
	}
}
