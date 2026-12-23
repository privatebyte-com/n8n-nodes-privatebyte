import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
} from 'n8n-workflow';
import { emitListOrObject, pbRequest } from '../shared';

function parseUrlsInput(raw: unknown): string[] {
	if (Array.isArray(raw)) {
		return raw.map((u) => String(u).trim()).filter(Boolean);
	}
	const text = String(raw ?? '').trim();
	if (!text) return [];
	if (text.startsWith('[')) {
		const parsed: unknown = JSON.parse(text);
		if (Array.isArray(parsed)) {
			return parsed.map((u) => String(u).trim()).filter(Boolean);
		}
	}
	return text
		.split(/[\r\n,]+/)
		.map((u) => u.trim())
		.filter(Boolean);
}

export class PrivateByteWebUnlocker implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PrivateByte Web Unlocker',
		name: 'privateByteWebUnlocker',
		icon: 'file:privatebyte.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + " (" + $parameter["country"] + ", " + $parameter["format"] + ")"}}',
		description:
			'Fetch JS-rendered or anti-bot protected URLs as clean LLM-ready Markdown, HTML, or JSON across US (Dallas), UK (London), and NL (Amsterdam) edge regions with automatic failover — single URL or 20x parallel batch',
		defaults: { name: 'PrivateByte Web Unlocker' },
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
				default: 'unlock',
				options: [
					{
						name: 'Unlock URL',
						value: 'unlock',
						description: 'Fetch a single JS-rendered or protected public URL via POST /api/v1/unlocker',
						action: 'Unlock a url',
					},
					{
						name: 'Batch Unlock URLs (Up to 20)',
						value: 'batch',
						description: 'Fetch up to 20 URLs in parallel via POST /api/v1/unlocker/batch',
						action: 'Batch unlock urls',
					},
				],
			},
			{
				displayName: 'URL',
				name: 'url',
				type: 'string',
				default: 'https://example.com',
				required: true,
				displayOptions: { show: { operation: ['unlock'] } },
				description: 'Public HTTP(S) URL to unlock and extract',
			},
			{
				displayName: 'URLs (Newline-Separated or JSON Array)',
				name: 'urls',
				type: 'string',
				typeOptions: { rows: 4 },
				default: 'https://example.com\nhttps://news.ycombinator.com',
				required: true,
				displayOptions: { show: { operation: ['batch'] } },
				description: 'Up to 20 public HTTP(S) URLs separated by newlines, commas, or as a JSON array',
			},
			{
				displayName: 'Format',
				name: 'format',
				type: 'options',
				default: 'markdown',
				options: [
					{ name: 'Markdown (LLM-Ready)', value: 'markdown' },
					{ name: 'HTML', value: 'html' },
					{ name: 'JSON (Single URL Only)', value: 'json' },
				],
				description: 'Output format returned by Web Unlocker',
			},
			{
				displayName: 'Edge Region',
				name: 'country',
				type: 'options',
				default: 'auto',
				options: [
					{ name: 'Auto (Fastest Available + Failover)', value: 'auto' },
					{ name: 'US — Dallas', value: 'us' },
					{ name: 'UK — London', value: 'gb' },
					{ name: 'NL — Amsterdam', value: 'nl' },
				],
				description: 'Geo-targeted egress region with automatic cross-region failover',
			},
			{
				displayName: 'Bypass Cache (Fresh Fetch)',
				name: 'fresh',
				type: 'boolean',
				default: false,
				description: 'Whether to force a fresh live fetch instead of returning a recently cached page',
			},
			{
				displayName: 'Idempotency Key',
				name: 'idempotencyKey',
				type: 'string',
				default: '',
				description: 'Optional idempotency key to prevent duplicate billing on retries',
			},
			{
				displayName: 'Split Batch Results Into Items',
				name: 'splitResults',
				type: 'boolean',
				default: true,
				displayOptions: { show: { operation: ['batch'] } },
				description: 'Whether to emit each unlocked URL result as its own n8n item',
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];
		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i) as string;
				const format = this.getNodeParameter('format', i, 'markdown') as string;
				const country = this.getNodeParameter('country', i, 'auto') as string;
				const fresh = this.getNodeParameter('fresh', i, false) as boolean;
				const customIdem = (this.getNodeParameter('idempotencyKey', i, '') as string).trim();

				if (operation === 'unlock') {
					const url = (this.getNodeParameter('url', i) as string).trim();
					if (!url) throw new NodeOperationError(this.getNode(), 'URL is required.', { itemIndex: i });
					const body: IDataObject = { url, format, country };
					if (fresh) body.fresh = true;
					const res = (await pbRequest(this, 'privateByteApi', {
						method: 'POST',
						path: '/api/v1/unlocker',
						body,
						idempotent: true,
						idempotencyKey: customIdem || undefined,
					})) as IDataObject;
					out.push({ json: res, pairedItem: { item: i } });
				} else {
					const rawUrls = this.getNodeParameter('urls', i);
					const urls = parseUrlsInput(rawUrls);
					if (urls.length === 0 || urls.length > 20) {
						throw new NodeOperationError(this.getNode(), 'Batch Unlock requires between 1 and 20 URLs.', { itemIndex: i });
					}
					const splitResults = this.getNodeParameter('splitResults', i, true) as boolean;
					const batchFormat = format === 'html' ? 'html' : 'markdown';
					const body: IDataObject = { urls, format: batchFormat, country };
					if (fresh) body.fresh = true;
					const res = await pbRequest(this, 'privateByteApi', {
						method: 'POST',
						path: '/api/v1/unlocker/batch',
						body,
						idempotent: true,
						idempotencyKey: customIdem || undefined,
					});
					out.push(...emitListOrObject(res, ['results', 'items', 'data'], i, splitResults));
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
