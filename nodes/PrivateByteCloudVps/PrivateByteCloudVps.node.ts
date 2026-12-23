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
import { emitListOrObject, parsePositiveIntId, pbRequest } from '../shared';

export class PrivateByteCloudVps implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PrivateByte Cloud VPS',
		name: 'privateByteCloudVps',
		icon: 'file:privatebyte.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["resource"] + ": " + $parameter["operation"]}}',
		description:
			'Automate PrivateByte KVM Cloud VPS servers — power controls, live CPU/RAM/disk/network usage, pre-deploy snapshots & backups, firewall rules, and reverse DNS (PTR) management',
		defaults: { name: 'PrivateByte Cloud VPS' },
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
				default: 'server',
				options: [
					{ name: 'Server', value: 'server' },
					{ name: 'Snapshot', value: 'snapshot' },
					{ name: 'Backup', value: 'backup' },
					{ name: 'Firewall', value: 'firewall' },
				],
			},
			// Server operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['server'] } },
				default: 'list',
				options: [
					{ name: 'Clear Reverse DNS (rDNS)', value: 'clearRdns', action: 'Clear ptr hostname for a server ip' },
					{ name: 'Force Stop Server', value: 'forceStop', action: 'Hard power off a server' },
					{ name: 'Get Resource Usage', value: 'usage', action: 'Get live resource metrics' },
					{ name: 'Get Server', value: 'get', action: 'Get server specs and power state' },
					{ name: 'List IP Addresses', value: 'listIps', action: 'List ip addresses assigned to a server' },
					{ name: 'List Servers', value: 'list', action: 'List all cloud vps servers' },
					{ name: 'Ping Server', value: 'ping', action: 'Run a reachability ping test against a server' },
					{ name: 'Restart Server', value: 'restart', action: 'Reboot a server' },
					{ name: 'Set Reverse DNS (rDNS)', value: 'setRdns', action: 'Set ptr hostname for a server ip' },
					{ name: 'Start Server', value: 'start', action: 'Boot a stopped server' },
					{ name: 'Stop Server', value: 'stop', action: 'Gracefully shut down a server' },
				],
			},
			// Snapshot operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['snapshot'] } },
				default: 'list',
				options: [
					{ name: 'List Snapshots', value: 'list', action: 'List snapshots for a server' },
					{ name: 'Create Snapshot', value: 'create', action: 'Create a disk snapshot for a server' },
					{ name: 'Restore Snapshot', value: 'restore', action: 'Roll a server disk back to a snapshot' },
					{ name: 'Delete Snapshot', value: 'delete', action: 'Permanently delete a snapshot' },
				],
			},
			// Backup operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['backup'] } },
				default: 'list',
				options: [
					{ name: 'List Backups', value: 'list', action: 'List full backups for a server' },
					{ name: 'Create Backup', value: 'create', action: 'Start a full background backup' },
				],
			},
			// Firewall operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['firewall'] } },
				default: 'list',
				options: [
					{ name: 'List Firewall Rules', value: 'list', action: 'List ordered firewall rules for a server' },
					{ name: 'Add Firewall Rule', value: 'addRule', action: 'Add an accept or drop firewall rule' },
					{ name: 'Remove Firewall Rule', value: 'removeRule', action: 'Remove a firewall rule by id' },
				],
			},
			// Server ID
			{
				displayName: 'Server ID',
				name: 'serverId',
				type: 'number',
				default: 0,
				required: true,
				displayOptions: {
					hide: {
						resource: ['server'],
						operation: ['list'],
					},
				},
				description: 'Numeric server ID (from List Servers)',
			},
			// rDNS fields
			{
				displayName: 'IP Address',
				name: 'ipAddress',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { resource: ['server'], operation: ['setRdns', 'clearRdns'] } },
			},
			{
				displayName: 'Hostname (FQDN)',
				name: 'hostname',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { resource: ['server'], operation: ['setRdns'] } },
			},
			// Snapshot fields
			{
				displayName: 'Snapshot Name (Optional)',
				name: 'snapshotName',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['snapshot'], operation: ['create'] } },
				description: '1–40 characters (e.g. pre-deploy-2026-12-21)',
			},
			{
				displayName: 'Snapshot ID',
				name: 'snapshotId',
				type: 'number',
				default: 0,
				required: true,
				displayOptions: { show: { resource: ['snapshot'], operation: ['restore', 'delete'] } },
			},
			// Firewall rule fields
			{
				displayName: 'Direction',
				name: 'fwDirection',
				type: 'options',
				default: 'in',
				displayOptions: { show: { resource: ['firewall'], operation: ['addRule'] } },
				options: [
					{ name: 'Inbound (In)', value: 'in' },
					{ name: 'Outbound (Out)', value: 'out' },
				],
			},
			{
				displayName: 'Protocol',
				name: 'fwProtocol',
				type: 'options',
				default: 'tcp',
				displayOptions: { show: { resource: ['firewall'], operation: ['addRule'] } },
				options: [
					{ name: 'TCP', value: 'tcp' },
					{ name: 'UDP', value: 'udp' },
					{ name: 'ICMP', value: 'icmp' },
					{ name: 'Any', value: 'any' },
				],
			},
			{
				displayName: 'Port or Range (Optional)',
				name: 'fwPort',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['firewall'], operation: ['addRule'] } },
				description: 'Empty for all ports, single port ("443"), or range ("8000-9000"). Leave empty for ICMP.',
			},
			{
				displayName: 'IPv4 Address or CIDR',
				name: 'fwIp',
				type: 'string',
				default: '0.0.0.0/0',
				required: true,
				displayOptions: { show: { resource: ['firewall'], operation: ['addRule'] } },
				description: 'Source IPv4/CIDR for inbound rules or destination IPv4/CIDR for outbound rules',
			},
			{
				displayName: 'Action',
				name: 'fwAction',
				type: 'options',
				default: 'drop',
				displayOptions: { show: { resource: ['firewall'], operation: ['addRule'] } },
				options: [
					{ name: 'Drop (Block)', value: 'drop' },
					{ name: 'Accept (Allow)', value: 'accept' },
				],
			},
			{
				displayName: 'Comment (Optional)',
				name: 'fwComment',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['firewall'], operation: ['addRule'] } },
				description: 'Note up to 80 characters (e.g. blocked-by-n8n)',
			},
			{
				displayName: 'Rule ID',
				name: 'ruleId',
				type: 'number',
				default: 0,
				required: true,
				displayOptions: { show: { resource: ['firewall'], operation: ['removeRule'] } },
			},
			// Safety confirmation for destructive operations
			{
				displayName: 'Confirm Destructive Action',
				name: 'confirmDestructive',
				type: 'boolean',
				default: false,
				displayOptions: {
					show: {
						operation: ['forceStop', 'restore', 'delete'],
					},
				},
				description: 'Whether to confirm this destructive action (force-stop, snapshot restore, or snapshot delete)',
			},
			{
				displayName: 'Split List Into Items',
				name: 'splitItems',
				type: 'boolean',
				default: true,
				displayOptions: { show: { operation: ['list', 'listIps'] } },
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;

				if (resource === 'server' && operation === 'list') {
					const splitItems = this.getNodeParameter('splitItems', i, true) as boolean;
					const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: '/api/v1/vms' });
					out.push(...emitListOrObject(res, ['data', 'servers', 'vms'], i, splitItems));
					continue;
				}

				const id = parsePositiveIntId(this.getNodeParameter('serverId', i), 'Server ID');

				if (resource === 'server') {
					if (operation === 'get') {
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: `/api/v1/vms/${id}` });
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'usage') {
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: `/api/v1/vms/${id}/usage` });
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'listIps') {
						const splitItems = this.getNodeParameter('splitItems', i, true) as boolean;
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: `/api/v1/vms/${id}/ips` });
						out.push(...emitListOrObject(res, ['data', 'ips'], i, splitItems));
					} else if (operation === 'start' || operation === 'stop' || operation === 'restart') {
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/vms/${id}/${operation}`,
							idempotent: true,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'forceStop') {
						const confirmed = this.getNodeParameter('confirmDestructive', i, false) as boolean;
						if (!confirmed) throw new NodeOperationError(this.getNode(), 'Enable "Confirm Destructive Action" to force-stop this server.', { itemIndex: i });
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/vms/${id}/force-stop`,
							body: { confirm: id },
							idempotent: true,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'ping') {
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'POST', path: `/api/v1/vms/${id}/ping` });
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'setRdns') {
						const ip = (this.getNodeParameter('ipAddress', i) as string).trim();
						const hostname = (this.getNodeParameter('hostname', i) as string).trim();
						if (!ip || !hostname) throw new NodeOperationError(this.getNode(), 'IP Address and Hostname are required.', { itemIndex: i });
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'PUT',
							path: `/api/v1/vms/${id}/ips/${encodeURIComponent(ip)}/rdns`,
							body: { hostname },
							idempotent: true,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'clearRdns') {
						const ip = (this.getNodeParameter('ipAddress', i) as string).trim();
						if (!ip) throw new NodeOperationError(this.getNode(), 'IP Address is required.', { itemIndex: i });
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'DELETE',
							path: `/api/v1/vms/${id}/ips/${encodeURIComponent(ip)}/rdns`,
							idempotent: true,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					}
				} else if (resource === 'snapshot') {
					if (operation === 'list') {
						const splitItems = this.getNodeParameter('splitItems', i, true) as boolean;
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: `/api/v1/vms/${id}/snapshots` });
						out.push(...emitListOrObject(res, ['data', 'snapshots'], i, splitItems));
					} else if (operation === 'create') {
						const name = (this.getNodeParameter('snapshotName', i, '') as string).trim();
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/vms/${id}/snapshots`,
							body: name ? { name } : undefined,
							idempotent: true,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'restore') {
						const confirmed = this.getNodeParameter('confirmDestructive', i, false) as boolean;
						if (!confirmed) throw new NodeOperationError(this.getNode(), 'Enable "Confirm Destructive Action" to restore this snapshot.', { itemIndex: i });
						const snapId = parsePositiveIntId(this.getNodeParameter('snapshotId', i), 'Snapshot ID');
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/vms/${id}/snapshots/${snapId}/restore`,
							body: { confirm: snapId },
							idempotent: true,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'delete') {
						const confirmed = this.getNodeParameter('confirmDestructive', i, false) as boolean;
						if (!confirmed) throw new NodeOperationError(this.getNode(), 'Enable "Confirm Destructive Action" to delete this snapshot.', { itemIndex: i });
						const snapId = parsePositiveIntId(this.getNodeParameter('snapshotId', i), 'Snapshot ID');
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'DELETE',
							path: `/api/v1/vms/${id}/snapshots/${snapId}`,
							qs: { confirm: String(snapId) },
							idempotent: true,
						});
						out.push({ json: (res as IDataObject) || { ok: true, snapshot_id: snapId }, pairedItem: { item: i } });
					}
				} else if (resource === 'backup') {
					if (operation === 'list') {
						const splitItems = this.getNodeParameter('splitItems', i, true) as boolean;
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: `/api/v1/vms/${id}/backups` });
						out.push(...emitListOrObject(res, ['data', 'backups'], i, splitItems));
					} else if (operation === 'create') {
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/vms/${id}/backups`,
							idempotent: true,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					}
				} else if (resource === 'firewall') {
					if (operation === 'list') {
						const splitItems = this.getNodeParameter('splitItems', i, true) as boolean;
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: `/api/v1/vms/${id}/firewall` });
						out.push(...emitListOrObject(res, ['rules', 'data'], i, splitItems));
					} else if (operation === 'addRule') {
						const direction = this.getNodeParameter('fwDirection', i, 'in') as string;
						const protocol = this.getNodeParameter('fwProtocol', i, 'tcp') as string;
						const port = (this.getNodeParameter('fwPort', i, '') as string).trim();
						const ip = (this.getNodeParameter('fwIp', i, '0.0.0.0/0') as string).trim();
						const action = this.getNodeParameter('fwAction', i, 'drop') as string;
						const comment = (this.getNodeParameter('fwComment', i, '') as string).trim();
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/vms/${id}/firewall`,
							body: {
								rule: { direction, protocol, port, ip, action, comment },
								confirm: id,
							},
							idempotent: true,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'removeRule') {
						const ruleId = parsePositiveIntId(this.getNodeParameter('ruleId', i), 'Rule ID');
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/vms/${id}/firewall/${ruleId}/delete`,
							body: { confirm: ruleId },
							idempotent: true,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					}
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
