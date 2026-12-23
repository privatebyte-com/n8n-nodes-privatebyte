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

export class PrivateByteProxies implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PrivateByte Proxies',
		name: 'privateByteProxies',
		icon: 'file:privatebyte.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["resource"] + ": " + $parameter["operation"]}}',
		description:
			'Automate PrivateByte Residential, Mobile, Datacenter & Dedicated Static ISP Proxies — check balance/spend, manage IPv4 whitelist & whitelist-only ACL, inspect static ISP IPs, and run live geo exit-IP tests',
		defaults: { name: 'PrivateByte Proxies' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'privateByteCloudApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				default: 'account',
				options: [
					{ name: 'Access Control', value: 'acl' },
					{ name: 'Account', value: 'account' },
					{ name: 'Whitelist', value: 'whitelist' },
				],
			},
			// Account operations (6)
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['account'] } },
				default: 'getStatus',
				options: [
					{ name: 'Get Spend Breakdown', value: 'getSpend', action: 'Get spend breakdown' },
					{ name: 'Get Status & Connection Info', value: 'getStatus', action: 'Get status and connection info' },
					{ name: 'Get Usage', value: 'getUsage', action: 'Get usage' },
					{ name: 'List Dedicated Static ISP IPs', value: 'listIspStatic', action: 'List dedicated static isp ips' },
					{ name: 'Rotate Proxy Credential', value: 'rotateCredential', action: 'Rotate proxy credential' },
					{ name: 'Test Proxy Exit IP', value: 'testProxy', action: 'Test proxy exit ip' },
				],
			},
			// Whitelist operations (3)
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['whitelist'] } },
				default: 'listWhitelist',
				options: [
					{ name: 'Add IP To Whitelist', value: 'addWhitelist', action: 'Add ip to whitelist' },
					{ name: 'List IP Whitelist', value: 'listWhitelist', action: 'List ip whitelist' },
					{ name: 'Remove IP From Whitelist', value: 'removeWhitelist', action: 'Remove ip from whitelist' },
				],
			},
			// ACL operations (2)
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['acl'] } },
				default: 'getAcl',
				options: [
					{ name: 'Get Whitelist-Only ACL', value: 'getAcl', action: 'Get whitelist only acl' },
					{ name: 'Set Whitelist-Only ACL', value: 'setAcl', action: 'Set whitelist only acl' },
				],
			},
			{
				displayName: 'Period (Days)',
				name: 'days',
				type: 'options',
				default: '7',
				displayOptions: { show: { resource: ['account'], operation: ['getSpend'] } },
				options: [
					{ name: 'Last 24 Hours (1 Day)', value: '1' },
					{ name: 'Last 30 Days', value: '30' },
					{ name: 'Last 7 Days', value: '7' },
				],
			},
			{
				displayName: 'Proxy Tier',
				name: 'tier',
				type: 'string',
				default: 'standard',
				displayOptions: { show: { resource: ['account'], operation: ['testProxy'] } },
				description: 'Tier key to test (e.g. standard, residential, mobile, datacenter)',
			},
			{
				displayName: 'Country Code (Optional)',
				name: 'country',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['account'], operation: ['testProxy'] } },
				description: '2-letter ISO country code (e.g. us, gb, nl, de) or blank for any',
			},
			{
				displayName: 'Sticky Session ID (Optional)',
				name: 'session',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['account'], operation: ['testProxy'] } },
				description: 'Optional sticky session identifier (leave blank for rotating)',
			},
			{
				displayName: 'Sticky TTL (Minutes, Optional)',
				name: 'ttlMinutes',
				type: 'number',
				typeOptions: { minValue: 0, maxValue: 1440 },
				default: 0,
				displayOptions: { show: { resource: ['account'], operation: ['testProxy'] } },
			},
			{
				displayName: 'Protocol',
				name: 'protocol',
				type: 'options',
				default: 'http',
				displayOptions: { show: { resource: ['account'], operation: ['testProxy'] } },
				options: [
					{ name: 'HTTP CONNECT', value: 'http' },
					{ name: 'SOCKS5', value: 'socks5' },
				],
			},
			{
				displayName: 'IPv4 Address',
				name: 'ip',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { resource: ['whitelist'], operation: ['addWhitelist', 'removeWhitelist'] } },
				description: 'Public IPv4 address (e.g. 203.0.113.10)',
			},
			{
				displayName: 'Require Whitelisted IP Only',
				name: 'aclEnabled',
				type: 'boolean',
				default: false,
				displayOptions: { show: { resource: ['acl'], operation: ['setAcl'] } },
				description: 'Whether to accept proxy connections from whitelisted IPv4 addresses only',
			},
			{
				displayName: 'Confirm Credential Rotation',
				name: 'confirmRotate',
				type: 'boolean',
				default: false,
				displayOptions: { show: { resource: ['account'], operation: ['rotateCredential'] } },
				description: 'Whether to confirm rotating the proxy credential (immediately invalidates the old credential)',
			},
			{
				displayName: 'Split List Into Items',
				name: 'splitItems',
				type: 'boolean',
				default: false,
				displayOptions: { show: { operation: ['listIspStatic', 'listWhitelist'] } },
				description: 'Whether to emit each IP address as its own n8n item',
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
					if (!ip) throw new NodeOperationError(this.getNode(), 'IPv4 Address is required.', { itemIndex: i });
					const res = await pbRequest(this, 'privateByteCloudApi', {
						method: 'POST',
						path: '/api/v1/proxy/whitelist',
						body: { ip },
						idempotent: true,
					});
					out.push({ json: res as IDataObject, pairedItem: { item: i } });
				} else if (operation === 'removeWhitelist') {
					const ip = (this.getNodeParameter('ip', i) as string).trim();
					if (!ip) throw new NodeOperationError(this.getNode(), 'IPv4 Address is required.', { itemIndex: i });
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
					if (!confirmed) {
						throw new NodeOperationError(this.getNode(), 'Enable "Confirm Credential Rotation" to rotate your proxy key.', {
							itemIndex: i,
						});
					}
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
				if (error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error.message, { itemIndex: i });
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
		}

		return [out];
	}
}
