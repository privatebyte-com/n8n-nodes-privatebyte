import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IHttpRequestMethods,
	type IHttpRequestOptions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type IPollFunctions,
	type JsonObject,
} from 'n8n-workflow';
import { PB_BASE_URL, parsePositiveIntId } from '../shared';
import { extractRecords } from '../PrivateByteScraper/PrivateByteScraper.node';

const MAX_SEEN_IDS = 500;

function pollRequest(
	ctx: IPollFunctions,
	credentialName: 'privateByteApi' | 'privateByteCloudApi',
	method: IHttpRequestMethods,
	path: string,
	options?: { body?: IDataObject; qs?: IDataObject },
): Promise<unknown> {
	const req: IHttpRequestOptions = {
		method,
		url: `${PB_BASE_URL}${path}`,
		json: true,
	};
	if (options?.body !== undefined) req.body = options.body;
	if (options?.qs && Object.keys(options.qs).length > 0) req.qs = options.qs;
	return ctx.helpers.httpRequestWithAuthentication.call(ctx, credentialName, req);
}

function recordKey(rec: IDataObject, candidates: readonly string[]): string {
	for (const k of candidates) {
		const v = rec[k];
		if (v !== undefined && v !== null && String(v).trim() !== '') {
			return String(v).trim();
		}
	}
	return JSON.stringify(rec).slice(0, 160);
}

function firstProductPrice(rec: IDataObject): number | null {
	if (typeof rec.price === 'number') return rec.price;
	if (typeof rec.price === 'string' && rec.price.trim() !== '') {
		const n = Number(rec.price.replace(/[^0-9.]/g, ''));
		if (Number.isFinite(n)) return n;
	}
	const variants = rec.variants;
	if (Array.isArray(variants) && variants.length > 0 && variants[0] && typeof variants[0] === 'object') {
		const v = (variants[0] as IDataObject).price;
		const n = Number(String(v ?? '').replace(/[^0-9.]/g, ''));
		if (Number.isFinite(n)) return n;
	}
	return null;
}

export class PrivateByteTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PrivateByte Trigger',
		name: 'privateByteTrigger',
		icon: 'file:privatebyte.svg',
		group: ['trigger'],
		version: 1,
		polling: true,
		subtitle: '={{$parameter["triggerEvent"]}}',
		description:
			'Poll PrivateByte automatically on a schedule and trigger workflows on new ATS job postings, new SEC EDGAR Form 4/13F filings, Shopify product & price changes, Gateway tunnel disconnects, Proxy spend spikes, or Cloud VPS resource alerts',
		defaults: { name: 'PrivateByte Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'privateByteApi',
				required: true,
				displayOptions: {
					show: {
						triggerEvent: ['atsJobs', 'secFilings', 'shopifyProducts'],
					},
				},
			},
			{
				name: 'privateByteCloudApi',
				required: true,
				displayOptions: {
					show: {
						triggerEvent: ['gatewayHealth', 'proxySpend', 'vpsUsage'],
					},
				},
			},
		],
		properties: [
			{
				displayName: 'Trigger Event',
				name: 'triggerEvent',
				type: 'options',
				noDataExpression: true,
				default: 'atsJobs',
				options: [
					{
						name: 'Cloud VPS High CPU / RAM Alert',
						value: 'vpsUsage',
						description: 'Monitors a PrivateByte Cloud VPS and triggers when CPU or memory exceeds your threshold',
					},
					{
						name: 'Gateway Tunnel Health Alert',
						value: 'gatewayHealth',
						description: 'Monitors a PrivateByte Gateway WireGuard tunnel and triggers on disconnect or degraded state',
					},
					{
						name: 'New ATS Job Posting',
						value: 'atsJobs',
						description: 'Triggers when new matching roles appear on Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee, Breezy, HN Hiring, RemoteOK, or Remotive',
					},
					{
						name: 'New SEC EDGAR Filing / Form 4 / 13F',
						value: 'secFilings',
						description: 'Triggers on new SEC filings, Form 4 insider trades, or Form 13F-HR institutional updates',
					},
					{
						name: 'New Shopify Product Or Price Change',
						value: 'shopifyProducts',
						description: 'Triggers when a Shopify store launches a new product or changes an existing product price',
					},
					{
						name: 'Proxy Daily Spend Threshold',
						value: 'proxySpend',
						description: 'Triggers when 24-hour proxy spend exceeds a USD threshold (once per UTC day)',
					},
				],
			},
			// ATS Jobs options
			{
				displayName: 'ATS Board',
				name: 'atsBoard',
				type: 'options',
				default: 'greenhouse',
				displayOptions: { show: { triggerEvent: ['atsJobs'] } },
				options: [
					{ name: 'Ashby', value: 'ashby' },
					{ name: 'Breezy HR', value: 'breezy' },
					{ name: 'Greenhouse', value: 'greenhouse' },
					{ name: 'HN Who Is Hiring', value: 'hn_hiring' },
					{ name: 'Lever', value: 'lever' },
					{ name: 'Recruitee', value: 'recruitee' },
					{ name: 'RemoteOK', value: 'remoteok' },
					{ name: 'Remotive', value: 'remotive' },
					{ name: 'SmartRecruiters', value: 'smartrecruiters' },
					{ name: 'Workable', value: 'workable' },
				],
			},
			{
				displayName: 'Company Slug Or Keyword',
				name: 'atsTarget',
				type: 'string',
				default: 'stripe',
				required: true,
				displayOptions: { show: { triggerEvent: ['atsJobs'] } },
				description: 'Company board slug (e.g. stripe, palantir, linear, BoschGroup) or keyword for RemoteOK/Remotive/HN Hiring',
			},
			{
				displayName: 'Keyword Filter (Optional)',
				name: 'atsQuery',
				type: 'string',
				default: '',
				displayOptions: { show: { triggerEvent: ['atsJobs'] } },
			},
			{
				displayName: 'Location Filter (Optional)',
				name: 'atsLocation',
				type: 'string',
				default: '',
				displayOptions: { show: { triggerEvent: ['atsJobs'] } },
			},
			// SEC EDGAR options
			{
				displayName: 'SEC Endpoint',
				name: 'secAction',
				type: 'options',
				default: 'insider_trades',
				displayOptions: { show: { triggerEvent: ['secFilings'] } },
				options: [
					{ name: 'Form 4 Insider Trades', value: 'insider_trades' },
					{ name: 'Company Filings (10-K, 10-Q, 8-K)', value: 'filings' },
					{ name: 'Form 13F-HR Institutional Holdings', value: '13f' },
				],
			},
			{
				displayName: 'Ticker, CIK, Or Manager Name',
				name: 'secTarget',
				type: 'string',
				default: 'NVDA',
				required: true,
				displayOptions: { show: { triggerEvent: ['secFilings'] } },
				description: 'Stock ticker (e.g. NVDA, AAPL), CIK, or 13F manager name (e.g. berkshire).',
			},
			// Shopify options
			{
				displayName: 'Shopify Store Domain',
				name: 'shopifyDomain',
				type: 'string',
				default: 'allbirds.com',
				required: true,
				displayOptions: { show: { triggerEvent: ['shopifyProducts'] } },
			},
			// Shared Data limit
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 100 },
				default: 50,
				description: 'Max number of results to return',
				displayOptions: { show: { triggerEvent: ['atsJobs', 'secFilings', 'shopifyProducts'] } },
			},
			// Gateway Health options
			{
				displayName: 'Gateway ID',
				name: 'gatewayId',
				type: 'number',
				default: 0,
				required: true,
				displayOptions: { show: { triggerEvent: ['gatewayHealth'] } },
			},
			{
				displayName: 'Only Trigger On Issue / Disconnect',
				name: 'alertOnlyOnIssue',
				type: 'boolean',
				default: true,
				displayOptions: { show: { triggerEvent: ['gatewayHealth'] } },
				description: 'Whether to emit only if the tunnel test fails or handshake is unhealthy (always emits on manual test)',
			},
			// Proxy Spend options
			{
				displayName: '24h Spend Alert Threshold (USD)',
				name: 'spendThresholdUsd',
				type: 'number',
				typeOptions: { minValue: 0.01, numberPrecision: 2 },
				default: 10,
				displayOptions: { show: { triggerEvent: ['proxySpend'] } },
			},
			// VPS Usage options
			{
				displayName: 'Server ID',
				name: 'serverId',
				type: 'number',
				default: 0,
				required: true,
				displayOptions: { show: { triggerEvent: ['vpsUsage'] } },
			},
			{
				displayName: 'CPU Alert Threshold (%)',
				name: 'cpuThresholdPercent',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 100 },
				default: 85,
				displayOptions: { show: { triggerEvent: ['vpsUsage'] } },
			},
			{
				displayName: 'Memory Alert Threshold (%)',
				name: 'memoryThresholdPercent',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 100 },
				default: 90,
				displayOptions: { show: { triggerEvent: ['vpsUsage'] } },
			},
			{
				displayName: 'Only Trigger When Threshold Exceeded',
				name: 'alertOnlyOnThreshold',
				type: 'boolean',
				default: true,
				displayOptions: { show: { triggerEvent: ['vpsUsage'] } },
			},
		],
	};

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		try {
		const triggerEvent = this.getNodeParameter('triggerEvent') as string;
		const staticData = this.getWorkflowStaticData('node');
		const isManual = this.getMode() === 'manual';

		if (triggerEvent === 'atsJobs') {
			const board = this.getNodeParameter('atsBoard') as string;
			const target = (this.getNodeParameter('atsTarget') as string).trim();
			const query = (this.getNodeParameter('atsQuery', '') as string).trim();
			const location = (this.getNodeParameter('atsLocation', '') as string).trim();
			const limit = Number(this.getNodeParameter('limit', 25));

			const body: IDataObject = { target, limit };
			if (query) body.query = query;
			if (location) body.location = location;

			const res = (await pollRequest(
				this,
				'privateByteApi',
				'POST',
				`/api/v1/data/run/ats_jobs/${encodeURIComponent(board)}`,
				{ body },
			)) as IDataObject;
			const records = extractRecords(res) ?? [];
			if (records.length === 0) return null;

			const seen = new Set<string>(Array.isArray(staticData.seenIds) ? (staticData.seenIds as string[]) : []);
			const firstRun = !staticData.initialized;
			const fresh: INodeExecutionData[] = [];

			for (const rec of records) {
				const key = recordKey(rec, ['id', 'url', 'title']);
				if (isManual || (!firstRun && !seen.has(key))) {
					fresh.push({ json: rec });
				}
				seen.add(key);
			}

			staticData.initialized = true;
			staticData.seenIds = Array.from(seen).slice(-MAX_SEEN_IDS);

			if (isManual) return [fresh.slice(0, 5)];
			return fresh.length > 0 ? [fresh] : null;
		}

		if (triggerEvent === 'secFilings') {
			const action = this.getNodeParameter('secAction') as string;
			const target = (this.getNodeParameter('secTarget') as string).trim();
			const limit = Number(this.getNodeParameter('limit', 25));

			const res = (await pollRequest(
				this,
				'privateByteApi',
				'POST',
				`/api/v1/data/run/sec_edgar/${encodeURIComponent(action)}`,
				{ body: { target, limit } },
			)) as IDataObject;
			const records = extractRecords(res) ?? [];
			if (records.length === 0) return null;

			const seen = new Set<string>(Array.isArray(staticData.seenIds) ? (staticData.seenIds as string[]) : []);
			const firstRun = !staticData.initialized;
			const fresh: INodeExecutionData[] = [];

			for (const rec of records) {
				const key =
					action === '13f'
						? `${String(rec.accession_number ?? '')}:${String(rec.cusip ?? '')}:${String(rec.shares ?? '')}`
						: recordKey(rec, ['accession_number', 'id', 'url']);
				if (isManual || (!firstRun && !seen.has(key))) {
					fresh.push({ json: rec });
				}
				seen.add(key);
			}

			staticData.initialized = true;
			staticData.seenIds = Array.from(seen).slice(-MAX_SEEN_IDS);

			if (isManual) return [fresh.slice(0, 5)];
			return fresh.length > 0 ? [fresh] : null;
		}

		if (triggerEvent === 'shopifyProducts') {
			const domain = (this.getNodeParameter('shopifyDomain') as string).trim();
			const limit = Number(this.getNodeParameter('limit', 25));

			const res = (await pollRequest(this, 'privateByteApi', 'POST', '/api/v1/data/run/shopify/products', {
				body: { target: domain, limit },
			})) as IDataObject;
			const records = extractRecords(res) ?? [];
			if (records.length === 0) return null;

			const priceMap: Record<string, number | null> =
				staticData.priceMap && typeof staticData.priceMap === 'object'
					? { ...(staticData.priceMap as Record<string, number | null>) }
					: {};
			const firstRun = !staticData.initialized;
			const events: INodeExecutionData[] = [];

			for (const rec of records) {
				const key = recordKey(rec, ['id', 'handle', 'url', 'title']);
				const currentPrice = firstProductPrice(rec);
				const existed = Object.prototype.hasOwnProperty.call(priceMap, key);
				const prevPrice = existed ? priceMap[key] : null;

				if (isManual) {
					events.push({ json: { ...rec, change_type: 'snapshot', current_price: currentPrice } });
				} else if (!firstRun && !existed) {
					events.push({ json: { ...rec, change_type: 'new_product', current_price: currentPrice } });
				} else if (!firstRun && existed && prevPrice !== null && currentPrice !== null && prevPrice !== currentPrice) {
					events.push({
						json: {
							...rec,
							change_type: currentPrice < prevPrice ? 'price_drop' : 'price_increase',
							previous_price: prevPrice,
							current_price: currentPrice,
						},
					});
				}
				priceMap[key] = currentPrice;
			}

			staticData.initialized = true;
			// Cap map size to prevent unbounded growth
			const entries = Object.entries(priceMap).slice(-MAX_SEEN_IDS);
			staticData.priceMap = Object.fromEntries(entries);

			if (isManual) return [events.slice(0, 5)];
			return events.length > 0 ? [events] : null;
		}

		if (triggerEvent === 'gatewayHealth') {
			const id = parsePositiveIntId(this.getNodeParameter('gatewayId'), 'Gateway ID');
			const alertOnlyOnIssue = this.getNodeParameter('alertOnlyOnIssue', true) as boolean;

			const tunnel = (await pollRequest(
				this,
				'privateByteCloudApi',
				'GET',
				`/api/v1/gateways/${id}/test/tunnel`,
			)) as IDataObject;
			const healthy = tunnel.ok === true || tunnel.connected === true || tunnel.status === 'ok';
			if (!isManual && alertOnlyOnIssue && healthy) return null;
			return [[{ json: { gateway_id: id, healthy, checked_at: new Date().toISOString(), ...tunnel } }]];
		}

		if (triggerEvent === 'proxySpend') {
			const thresholdUsd = Number(this.getNodeParameter('spendThresholdUsd', 10));
			const spend = (await pollRequest(this, 'privateByteCloudApi', 'GET', '/api/v1/proxy/spend-breakdown', {
				qs: { days: '1' },
			})) as IDataObject;
			const total = (spend.total && typeof spend.total === 'object' ? (spend.total as IDataObject) : {}) as IDataObject;
			const spendUsd = Number(total.spend_minor ?? 0) / 100;
			const today = new Date().toISOString().slice(0, 10);

			if (!isManual) {
				if (spendUsd < thresholdUsd) return null;
				if (staticData.lastAlertDate === today) return null;
				staticData.lastAlertDate = today;
			}
			return [
				[
					{
						json: {
							date: today,
							spend_usd: Number(spendUsd.toFixed(2)),
							threshold_usd: thresholdUsd,
							exceeded: spendUsd >= thresholdUsd,
							...spend,
						},
					},
				],
			];
		}

		if (triggerEvent === 'vpsUsage') {
			const id = parsePositiveIntId(this.getNodeParameter('serverId'), 'Server ID');
			const cpuThresh = Number(this.getNodeParameter('cpuThresholdPercent', 85));
			const memThresh = Number(this.getNodeParameter('memoryThresholdPercent', 90));
			const alertOnly = this.getNodeParameter('alertOnlyOnThreshold', true) as boolean;

			const usage = (await pollRequest(this, 'privateByteCloudApi', 'GET', `/api/v1/vms/${id}/usage`)) as IDataObject;
			const cpu = Number(usage.cpu_usage_percent ?? usage.cpu ?? 0);
			const mem = Number(usage.memory_usage_percent ?? 0);
			const exceeded = cpu >= cpuThresh || mem >= memThresh;

			if (!isManual && alertOnly && !exceeded) return null;
			return [
				[
					{
						json: {
							server_id: id,
							exceeded,
							cpu_threshold_percent: cpuThresh,
							memory_threshold_percent: memThresh,
							checked_at: new Date().toISOString(),
							...usage,
						},
					},
				],
			];
		}

		return null;
		} catch (error) {
			if (error instanceof NodeOperationError) {
				throw new NodeOperationError(this.getNode(), error.message);
			}
			throw new NodeApiError(this.getNode(), error as JsonObject);
		}
	}
}