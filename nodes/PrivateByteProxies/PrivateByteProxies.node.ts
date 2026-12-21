import type { IDataObject, IExecuteFunctions, INodeExecutionData, INodeType, INodeTypeDescription } from 'n8n-workflow';
import { emitListOrObject, pbRequest } from '../shared';

export class PrivateByteProxies implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PrivateByte Proxies',
		name: 'privateByteProxies',
		icon: 'file:privatebyte.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description:
			'Automate PrivateByte Residential, Mobile, Datacenter & Dedicated Static ISP Proxies — check balance/spend, manage IPv4 whitelist & whitelist-only ACL, inspect static ISP IPs, and run live geo exit-IP tests',
		defaults: { name: 'PrivateByte Proxies' },
		inputs: ['main'],
		outputs: ['main'],
		usableAsTool: true,
		credentials: [{ name: 'privateByteCloudApi', required: true }],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				default: 'getStatus',
				options: [
					{ name: 'Get Status & Connection Info', value: 'getStatus', action: 'Get proxy balance, today traffic, and host/ports' },
					{ name: 'Get Usage', value: 'getUsage', action: 'Get current proxy usage and tier' },
					{ name: 'Get Spend Breakdown', value: 'getSpend', action: 'Get 1d, 7d, or 30d spend breakdown per tier' },
					{ name: 'List Dedicated Static ISP IPs', value: 'listIspStatic', action: 'List pinned static ISP proxy IPs' },
					{ name: 'Test Proxy Exit IP', value: 'testProxy', action: 'Send a live test request through your proxy' },
					{ name: 'List IP Whitelist', value: 'listWhitelist', action: 'List whitelisted IPv4 addresses' },
					{ name: 'Add IP To Whitelist', value: 'addWhitelist', action: 'Add a public IPv4 address to the proxy whitelist' },
					{ name: 'Remove IP From Whitelist', value: 'removeWhitelist', action: 'Remove an IPv4 address from the proxy whitelist' },
					{ name: 'Get Whitelist-Only ACL', value: 'getAcl', action: 'Check whether whitelist-only ACL mode is active' },
					{ name: 'Set Whitelist-Only ACL', value: 'setAcl', action: 'Enable or disable whitelist-only ACL mode' },
					{ name: 'Rotate Proxy Credential', value: 'rotateCredential', action: 'Rotate the account proxy credential' },
				],
			},
			// Spend window
			{
				displayName: 'Period (Days)',
				name: 'days',
				type: 'options',
				default: '7',
				displayOptions: { show: { operation: ['getSpend'] } },
				options: [
					{ name: 'Last 24 Hours (1 Day)', value: '1' },
					{ name: 'Last 7 Days', value: '7' },
					{ name: 'Last 30 Days', value: '30' },
				],
			},
			// Proxy Test fields
			{
				displayName: 'Proxy Tier',
				name: 'tier',
				type: 'string',
				default: 'standard',
				displayOptions: { show: { operation: ['testProxy'] } },
				description: 'Tier key to test (e.g. standard, residential, mobile, datacenter)',
			},
			{
				displayName: 'Country Code (Optional)',
				name: 'country',
				type: 'string',
				default: '',
				displayOptions: { show: { operation: ['testProxy'] } },
				description: '2-letter ISO country code (e.g. us, gb, nl, de) or blank for any',
			},
			{
				displayName: 'Sticky Session ID (Optional)',
				name: 'session',
				type: 'string',
				default: '',
				displayOptions: { show: { operation: ['testProxy'] } },
				description: 'Optional sticky session identifier (leave blank for rotating)',
			},
			{
				displayName: 'Sticky TTL (Minutes, Optional)',
				name: 'ttlMinutes',
				type: 'number',
				typeOptions: { minValue: 0, maxValue: 1440 },
				default: 0,
				displayOptions: { show: { operation: ['testProxy'] } },
			},
			{
				displayName: 'Protocol',
				name: 'protocol',
				type: 'options',
				default: 'http',
				displayOptions: { show: { operation: ['testProxy'] } },
				options: [
					{ name: 'HTTP CONNECT', value: 'http' },
					{ name: 'SOCKS5', value: 'socks5' },
				],
			},
			// Whitelist IP
			{
				displayName: 'IPv4 Address',
				name: 'ip',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { operation: ['addWhitelist', 'removeWhitelist'] } },
				description: 'Public IPv4 address (e.g. 203.0.113.10)',
			},
			// ACL enabled
			{
				displayName: 'Require Whitelisted IP Only',
				name: 'aclEnabled',
				type: 'boolean',
				default: false,
				displayOptions: { show: { operation: ['setAcl'] } },
			},
			// Rotate safety confirmation
			{
				displayName: 'Confirm Credential Rotation',
				name: 'confirmRotate',
				type: 'boolean',
				default: false,
				displayOptions: { show: { operation: ['rotateCredential'] } },
				description: 'Required safety confirmation: rotating immediately invalidates the old proxy credential',
			},
			{
				displayName: 'Split List Into Items',
				name: 'splitItems',
				type: 'boolean',
				default: false,
				displayOptions: { show: { operation: ['listIspStatic', 'listWhitelist'] } },
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i) as string;

				if (operation === 'getStatus') {
					const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: '/api/v1/proxy' });
					out.push({ json: res as IDataObject, pairedItem: { item: i } });
				} else if (operation === 'getUsage') {
					const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: '/api/v1/proxy/usage' });
					out.push({ json: res as IDataObject, pairedItem: { item: i } });
				} else if (operation === 'getSpend') {
					const days = this.getNodeParameter('days', i, '7') as string;
					const res = await pbRequest(this, 'privateByteCloudApi', {
						method: 'GET',
						path: '/api/v1/proxy/spend-breakdown',
						qs: { days },
					});
					out.push({ json: res as IDataObject, pairedItem: { item: i } });
				} else if (operation === 'listIspStatic') {
					const splitItems = this.getNodeParameter('splitItems', i, false) as boolean;
					const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: '/api/v1/proxy/isp-static' });
					out.push(...emitListOrObject(res, ['ips', 'items', 'data'], i, splitItems));
				} else if (operation === 'testProxy') {
					const tier = (this.getNodeParameter('tier', i, 'standard') as string).trim() || 'standard';
					const country = (this.getNodeParameter('country', i, '') as string).trim();
					const session = (this.getNodeParameter('session', i, '') as string).trim();
					const ttlMinutes = Number(this.getNodeParameter('ttlMinutes', i, 0));
					const protocol = this.getNodeParameter('protocol', i, 'http') as string;
					const body: IDataObject = { tier, country, session, protocol };
					if (Number.isInteger(ttlMinutes) && ttlMinutes >= 1) body.ttl_minutes = ttlMinutes;
					const res = await pbRequest(this, 'privateByteCloudApi', {
						method: 'POST',
						path: '/api/v1/proxy/test',
						body,
					});
					out.push({ json: res as IDataObject, pairedItem: { item: i } });
				} else if (operation === 'listWhitelist') {
					const splitItems = this.getNodeParameter('splitItems', i, false) as boolean;
					const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: '/api/v1/proxy/whitelist' });
					out.push(...emitListOrObject(res, ['ips'], i, splitItems));
				} else if (operation === 'addWhitelist') {
					const ip = (this.getNodeParameter('ip', i) as string).trim();
					if (!ip) throw new Error('IPv4 Address is required.');
					const res = await pbRequest(this, 'privateByteCloudApi', {
						method: 'POST',
						path: '/api/v1/proxy/whitelist',
						body: { ip },
						idempotent: true,
					});
					out.push({ json: res as IDataObject, pairedItem: { item: i } });
				} else if (operation === 'removeWhitelist') {
					const ip = (this.getNodeParameter('ip', i) as string).trim();
					if (!ip) throw new Error('IPv4 Address is required.');
					const res = await pbRequest(this, 'privateByteCloudApi', {
						method: 'DELETE',
						path: '/api/v1/proxy/whitelist',
						qs: { ip },
						idempotent: true,
					});
					out.push({ json: res as IDataObject, pairedItem: { item: i } });
				} else if (operation === 'getAcl') {
					const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: '/api/v1/proxy/acl' });
					out.push({ json: res as IDataObject, pairedItem: { item: i } });
				} else if (operation === 'setAcl') {
					const enabled = this.getNodeParameter('aclEnabled', i, false) as boolean;
					const res = await pbRequest(this, 'privateByteCloudApi', {
						method: 'POST',
						path: '/api/v1/proxy/acl',
						body: { enabled },
						idempotent: true,
					});
					out.push({ json: res as IDataObject, pairedItem: { item: i } });
				} else if (operation === 'rotateCredential') {
					const confirmed = this.getNodeParameter('confirmRotate', i, false) as boolean;
					if (!confirmed) throw new Error('Enable "Confirm Credential Rotation" to rotate your proxy key.');
					const res = await pbRequest(this, 'privateByteCloudApi', {
						method: 'POST',
						path: '/api/v1/proxy/rotate',
						idempotent: true,
					});
					out.push({ json: res as IDataObject, pairedItem: { item: i } });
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
