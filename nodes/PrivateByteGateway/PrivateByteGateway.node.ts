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

const WG_PUBKEY_RE = /^[A-Za-z0-9+/]{43}=$/;
const FOLDER_ID_RE = /^fld_[0-9a-f]{12}$/;

export class PrivateByteGateway implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PrivateByte Gateway',
		name: 'privateByteGateway',
		icon: 'file:privatebyte.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["resource"] + ": " + $parameter["operation"]}}',
		description:
			'Automate PrivateByte Gateway Dedicated Static IP WireGuard VPNs — list gateways, fetch WireGuard configs, register/rotate device public keys, run tunnel/egress/reachability diagnostics, set rDNS, manage folders/labels, and adjust speed tiers',
		defaults: { name: 'PrivateByte Gateway' },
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
				default: 'gateway',
				options: [
					{ name: 'Gateway', value: 'gateway' },
					{ name: 'Diagnostic', value: 'diagnostics' },
					{ name: 'Folder', value: 'folder' },
				],
			},
			// Gateway operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['gateway'] } },
				default: 'list',
				options: [
					{ name: 'Cancel Gateway', value: 'cancel', action: 'Cancel gateway service' },
					{ name: 'Change Speed Tier', value: 'changeTier', action: 'Upgrade or schedule downgrade of gateway mbps tier' },
					{ name: 'Get Gateway', value: 'get', action: 'Get gateway details and live tunnel bytes' },
					{ name: 'Get Status', value: 'status', action: 'Get gateway live state and suspension info' },
					{ name: 'Get Traffic Stats', value: 'stats', action: 'Get 1h or 24h traffic telemetry' },
					{ name: 'Get WireGuard Config', value: 'getConfig', action: 'Download wireguard configuration' },
					{ name: 'List Gateways', value: 'list', action: 'List all gateways' },
					{ name: 'Register WireGuard Public Key', value: 'registerKey', action: 'Register initial device wireguard public key' },
					{ name: 'Rotate WireGuard Public Key', value: 'rotateKey', action: 'Replace device wireguard public key' },
					{ name: 'Set Name, Tags & Folder', value: 'setLabels', action: 'Update gateway display name and tags' },
					{ name: 'Set Reverse DNS (rDNS)', value: 'setRdns', action: 'Set ptr reverse dns hostname for gateway ip' },
				],
			},
			// Diagnostics operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['diagnostics'] } },
				default: 'testTunnel',
				options: [
					{ name: 'Test Tunnel', value: 'testTunnel', action: 'Verify live wireguard handshake and tunnel health' },
					{ name: 'Run Reachability Test', value: 'testReachable', action: 'Ping or probe the gateway dedicated ip' },
					{ name: 'Start Egress Check', value: 'startEgress', action: 'Generate an egress verification link or bound curl command' },
					{ name: 'Get Egress Check Result', value: 'getEgress', action: 'Read the result of an egress verification test' },
				],
			},
			// Folder operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['folder'] } },
				default: 'list',
				options: [
					{ name: 'List Folders', value: 'list', action: 'List gateway folders' },
					{ name: 'Create Folder', value: 'create', action: 'Create a gateway folder' },
					{ name: 'Rename Folder', value: 'rename', action: 'Rename a gateway folder' },
					{ name: 'Delete Folder', value: 'delete', action: 'Delete a gateway folder' },
				],
			},
			// Gateway ID
			{
				displayName: 'Gateway ID',
				name: 'gatewayId',
				type: 'number',
				default: 0,
				required: true,
				displayOptions: {
					show: {
						resource: ['gateway', 'diagnostics'],
					},
					hide: {
						operation: ['list'],
					},
				},
				description: 'Numeric Gateway service_id (from List Gateways)',
			},
			// Stats window
			{
				displayName: 'Window',
				name: 'statsWindow',
				type: 'options',
				default: '1h',
				displayOptions: { show: { resource: ['gateway'], operation: ['stats'] } },
				options: [
					{ name: 'Last 1 Hour', value: '1h' },
					{ name: 'Last 24 Hours', value: '24h' },
				],
			},
			// WireGuard config kind
			{
				displayName: 'Config Kind',
				name: 'configKind',
				type: 'options',
				default: 'device',
				displayOptions: { show: { resource: ['gateway'], operation: ['getConfig'] } },
				options: [
					{ name: 'Device (Desktop / Mobile WireGuard App)', value: 'device' },
					{ name: 'Linux (WireGuard Quick / Systemd)', value: 'linux' },
					{ name: 'Router (OpenWrt / MikroTik / pfSense)', value: 'router' },
				],
			},
			// WireGuard Public Key
			{
				displayName: 'WireGuard Public Key',
				name: 'publicKey',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { resource: ['gateway'], operation: ['registerKey', 'rotateKey'] } },
				description: '44-character base64 WireGuard PUBLIC key (never send a private key)',
			},
			{
				displayName: 'Device Label',
				name: 'deviceLabel',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['gateway'], operation: ['registerKey', 'rotateKey'] } },
				description: 'Optional human-friendly device name (up to 40 characters)',
			},
			// rDNS hostname
			{
				displayName: 'Hostname (FQDN)',
				name: 'hostname',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { resource: ['gateway'], operation: ['setRdns'] } },
				description: 'Fully qualified hostname whose A record already resolves to the Gateway dedicated IP',
			},
			// Speed Tier
			{
				displayName: 'Speed Tier (Mbps)',
				name: 'tier',
				type: 'options',
				default: 50,
				displayOptions: { show: { resource: ['gateway'], operation: ['changeTier'] } },
				options: [
					{ name: '25 Mbps (Unmetered)', value: 25 },
					{ name: '50 Mbps (Unmetered)', value: 50 },
					{ name: '100 Mbps (Unmetered)', value: 100 },
					{ name: '250 Mbps (Unmetered)', value: 250 },
				],
			},
			// Labels
			{
				displayName: 'Display Name',
				name: 'labelName',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['gateway'], operation: ['setLabels'] } },
				description: 'Friendly name for the Gateway (leave blank to skip updating name)',
			},
			{
				displayName: 'Tags (Comma-Separated)',
				name: 'tags',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['gateway'], operation: ['setLabels'] } },
				description: 'Comma-separated tags (e.g. prod, client-acme, us-east)',
			},
			{
				displayName: 'Folder ID',
				name: 'labelFolderId',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['gateway'], operation: ['setLabels'] } },
				description: 'Optional folder ID (fld_...) to assign this Gateway to',
			},
			// Reachability test port
			{
				displayName: 'TCP Port (Optional)',
				name: 'port',
				type: 'number',
				default: 0,
				displayOptions: { show: { resource: ['diagnostics'], operation: ['testReachable'] } },
				description: 'Optional TCP port to probe in addition to ICMP ping (leave 0 for ping-only)',
			},
			// Egress check options
			{
				displayName: 'Egress Check Mode',
				name: 'egressMode',
				type: 'options',
				default: 'bound',
				displayOptions: { show: { resource: ['diagnostics'], operation: ['startEgress'] } },
				options: [
					{ name: 'Bound (Server Curl Command)', value: 'bound' },
					{ name: 'Browser (Interactive Link)', value: 'browser' },
				],
			},
			{
				displayName: 'Issue Fresh Link',
				name: 'egressFresh',
				type: 'boolean',
				default: false,
				displayOptions: { show: { resource: ['diagnostics'], operation: ['startEgress'] } },
			},
			{
				displayName: 'Test ID (Optional)',
				name: 'testId',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['diagnostics'], operation: ['getEgress'] } },
				description: '16-character hex test_id returned by Start Egress Check (optional)',
			},
			// Folder fields
			{
				displayName: 'Folder ID',
				name: 'folderId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { resource: ['folder'], operation: ['rename', 'delete'] } },
				description: 'Folder ID (format: fld_12hexchars)',
			},
			{
				displayName: 'Folder Name',
				name: 'folderName',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { resource: ['folder'], operation: ['create', 'rename'] } },
			},
			// Safety confirmation for destructive/disconnecting actions
			{
				displayName: 'Confirm Action',
				name: 'confirmDestructive',
				type: 'boolean',
				default: false,
				displayOptions: { show: { resource: ['gateway'], operation: ['rotateKey', 'cancel'] } },
				description:
					'Whether to confirm this action (rotating a key disconnects the active device; cancelling terminates billing)',
			},
			{
				displayName: 'Split List Into Items',
				name: 'splitItems',
				type: 'boolean',
				default: true,
				displayOptions: { show: { operation: ['list'] } },
				description: 'Whether to emit each Gateway or folder as its own n8n item',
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

				if (resource === 'gateway') {
					if (operation === 'list') {
						const splitItems = this.getNodeParameter('splitItems', i, true) as boolean;
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: '/api/v1/gateways' });
						out.push(...emitListOrObject(res, ['gateways', 'data'], i, splitItems));
						continue;
					}
					const id = parsePositiveIntId(this.getNodeParameter('gatewayId', i), 'Gateway ID');

					if (operation === 'get') {
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: `/api/v1/gateways/${id}` });
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'status') {
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: `/api/v1/gateways/${id}/status` });
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'stats') {
						const windowVal = this.getNodeParameter('statsWindow', i, '1h') as string;
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'GET',
							path: `/api/v1/gateways/${id}/stats`,
							qs: { window: windowVal },
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'getConfig') {
						const kind = this.getNodeParameter('configKind', i, 'device') as string;
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'GET',
							path: `/api/v1/gateways/${id}/config`,
							qs: { kind },
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'registerKey') {
						const publicKey = (this.getNodeParameter('publicKey', i) as string).trim();
						if (!WG_PUBKEY_RE.test(publicKey)) {
							throw new NodeOperationError(this.getNode(), 'WireGuard public_key must be a valid 44-character base64 public key.', { itemIndex: i });
						}
						const deviceLabel = (this.getNodeParameter('deviceLabel', i, '') as string).trim();
						const body: IDataObject = { public_key: publicKey };
						if (deviceLabel) body.device_label = deviceLabel;
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/gateways/${id}/keys/register`,
							body,
							idempotent: true,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'rotateKey') {
						const confirmed = this.getNodeParameter('confirmDestructive', i, false) as boolean;
						if (!confirmed) throw new NodeOperationError(this.getNode(), 'Enable "Confirm Action" to rotate the active WireGuard key.', { itemIndex: i });
						const publicKey = (this.getNodeParameter('publicKey', i) as string).trim();
						if (!WG_PUBKEY_RE.test(publicKey)) {
							throw new NodeOperationError(this.getNode(), 'WireGuard public_key must be a valid 44-character base64 public key.', { itemIndex: i });
						}
						const deviceLabel = (this.getNodeParameter('deviceLabel', i, '') as string).trim();
						const body: IDataObject = { public_key: publicKey, confirm: id };
						if (deviceLabel) body.device_label = deviceLabel;
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/gateways/${id}/keys/rotate`,
							body,
							idempotent: true,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'setRdns') {
						const hostname = (this.getNodeParameter('hostname', i) as string).trim();
						if (!hostname) throw new NodeOperationError(this.getNode(), 'Hostname is required.', { itemIndex: i });
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'PUT',
							path: `/api/v1/gateways/${id}/rdns`,
							body: { hostname },
							idempotent: true,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'changeTier') {
						const tier = Number(this.getNodeParameter('tier', i));
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/gateways/${id}/tier`,
							body: { tier },
							idempotent: true,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'setLabels') {
						const name = (this.getNodeParameter('labelName', i, '') as string).trim();
						const rawTags = (this.getNodeParameter('tags', i, '') as string).trim();
						const folderId = (this.getNodeParameter('labelFolderId', i, '') as string).trim();
						const body: IDataObject = {};
						if (name) body.name = name;
						if (rawTags) {
							body.tags = rawTags
								.split(',')
								.map((t) => t.trim())
								.filter(Boolean);
						}
						if (folderId) {
							if (!FOLDER_ID_RE.test(folderId)) throw new NodeOperationError(this.getNode(), 'Folder ID must match fld_&lt;12 hex chars&gt;.', { itemIndex: i });
							body.folder_id = folderId;
						}
						if (Object.keys(body).length === 0) {
							throw new NodeOperationError(this.getNode(), 'Provide at least one of Display Name, Tags, or Folder ID.', { itemIndex: i });
						}
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'PATCH',
							path: `/api/v1/gateways/${id}/labels`,
							body,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'cancel') {
						const confirmed = this.getNodeParameter('confirmDestructive', i, false) as boolean;
						if (!confirmed) throw new NodeOperationError(this.getNode(), 'Enable "Confirm Action" to cancel this Gateway.', { itemIndex: i });
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/gateways/${id}/cancel`,
							body: { confirm: id },
							idempotent: true,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					}
				} else if (resource === 'diagnostics') {
					const id = parsePositiveIntId(this.getNodeParameter('gatewayId', i), 'Gateway ID');
					if (operation === 'testTunnel') {
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'GET',
							path: `/api/v1/gateways/${id}/test/tunnel`,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'testReachable') {
						const port = Number(this.getNodeParameter('port', i, 0));
						const body: IDataObject = {};
						if (Number.isInteger(port) && port > 0) body.port = port;
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/gateways/${id}/test/reachable`,
							body,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'startEgress') {
						const mode = this.getNodeParameter('egressMode', i, 'bound') as string;
						const fresh = this.getNodeParameter('egressFresh', i, false) as boolean;
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/gateways/${id}/test/egress`,
							body: { mode, fresh },
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'getEgress') {
						const testId = (this.getNodeParameter('testId', i, '') as string).trim();
						const qs: IDataObject = {};
						if (testId) qs.test_id = testId;
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'GET',
							path: `/api/v1/gateways/${id}/test/egress`,
							qs,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					}
				} else if (resource === 'folder') {
					if (operation === 'list') {
						const splitItems = this.getNodeParameter('splitItems', i, true) as boolean;
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'GET',
							path: '/api/v1/gateways/folders',
						});
						out.push(...emitListOrObject(res, ['folders', 'data'], i, splitItems));
					} else if (operation === 'create') {
						const name = (this.getNodeParameter('folderName', i) as string).trim();
						if (!name) throw new NodeOperationError(this.getNode(), 'Folder Name is required.', { itemIndex: i });
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: '/api/v1/gateways/folders',
							body: { name },
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'rename') {
						const folderId = (this.getNodeParameter('folderId', i) as string).trim();
						if (!FOLDER_ID_RE.test(folderId)) throw new NodeOperationError(this.getNode(), 'Folder ID must match fld_&lt;12 hex chars&gt;.', { itemIndex: i });
						const name = (this.getNodeParameter('folderName', i) as string).trim();
						if (!name) throw new NodeOperationError(this.getNode(), 'Folder Name is required.', { itemIndex: i });
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'PATCH',
							path: `/api/v1/gateways/folders/${encodeURIComponent(folderId)}`,
							body: { name },
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'delete') {
						const folderId = (this.getNodeParameter('folderId', i) as string).trim();
						if (!FOLDER_ID_RE.test(folderId)) throw new NodeOperationError(this.getNode(), 'Folder ID must match fld_&lt;12 hex chars&gt;.', { itemIndex: i });
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'DELETE',
							path: `/api/v1/gateways/folders/${encodeURIComponent(folderId)}`,
						});
						out.push({ json: (res as IDataObject) || { ok: true }, pairedItem: { item: i } });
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
