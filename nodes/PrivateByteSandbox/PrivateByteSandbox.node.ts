import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type INode,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
} from 'n8n-workflow';
import { emitListOrObject, parseJsonObject, pbRequest } from '../shared';

const SANDBOX_ID_RE = /^sbx_[a-f0-9]{16}$/;
const SNAPSHOT_ID_RE = /^snap_[a-f0-9]{16}$/;

function assertSandboxId(node: INode, raw: unknown): string {
	const id = String(raw ?? '').trim();
	if (!SANDBOX_ID_RE.test(id)) throw new NodeOperationError(node, 'Sandbox ID must match sbx_<16 hex chars>.');
	return id;
}

function assertSnapshotId(node: INode, raw: unknown): string {
	const id = String(raw ?? '').trim();
	if (!SNAPSHOT_ID_RE.test(id)) throw new NodeOperationError(node, 'Snapshot ID must match snap_<16 hex chars>.');
	return id;
}

export class PrivateByteSandbox implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PrivateByte Agent Sandbox',
		name: 'privateByteSandbox',
		icon: 'file:privatebyte.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["resource"] + ": " + $parameter["operation"]}}',
		description:
			'Spin up isolated ephemeral Linux sandboxes for n8n workflows and AI Agents — run one-shot Python/Node/Go/Shell commands with automatic cleanup, read/write workspace files, snapshot, sleep/wake, and destroy',
		defaults: { name: 'PrivateByte Agent Sandbox' },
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
				default: 'sandbox',
				options: [
					{ name: 'Sandbox', value: 'sandbox' },
					{ name: 'File', value: 'file' },
					{ name: 'Snapshot', value: 'snapshot' },
				],
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['sandbox'] } },
				default: 'runOneShot',
				options: [
					{ name: 'Create Sandbox', value: 'create', action: 'Create a persistent sandbox' },
					{ name: 'Destroy Sandbox', value: 'destroy', action: 'Destroy a sandbox and stop billing' },
					{ name: 'Exec Command', value: 'exec', action: 'Execute a shell command inside an existing sandbox' },
					{ name: 'Extend Timeout', value: 'extend', action: 'Extend sandbox ttl in seconds' },
					{ name: 'Get Sandbox', value: 'get', action: 'Get sandbox status and billing metrics' },
					{ name: 'List Sandboxes', value: 'list', action: 'List active sandboxes' },
					{
						name: 'Run Ephemeral Command (One-Shot)',
						value: 'runOneShot',
						description: 'Create sandbox → optionally write input file → run command → optionally read output file → auto-destroy',
						action: 'Run an ephemeral command in a fresh sandbox',
					},
					{ name: 'Sleep Sandbox', value: 'sleep', action: 'Pause a running sandbox' },
					{ name: 'Wake Sandbox', value: 'wake', action: 'Wake a sleeping sandbox' },
				],
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['file'] } },
				default: 'read',
				options: [
					{ name: 'Read File / List Directory', value: 'read', action: 'Read a file or list a directory inside a sandbox' },
					{ name: 'Write File', value: 'write', action: 'Write content to a file inside a sandbox' },
					{ name: 'Delete File', value: 'delete', action: 'Delete a file inside a sandbox' },
				],
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['snapshot'] } },
				default: 'list',
				options: [
					{ name: 'List Snapshots', value: 'list', action: 'List saved sandbox snapshots' },
					{ name: 'Create Snapshot', value: 'create', action: 'Snapshot a sandbox disk state' },
					{ name: 'Delete Snapshot', value: 'delete', action: 'Delete a saved snapshot' },
				],
			},
			// Sandbox ID (existing)
			{
				displayName: 'Sandbox ID',
				name: 'sandboxId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: {
					show: {
						resource: ['sandbox', 'file', 'snapshot'],
					},
					hide: {
						operation: ['runOneShot', 'list', 'create', 'delete'],
					},
				},
				description: 'Sandbox ID (format: sbx_&lt;16 hex chars&gt;)',
			},
			{
				displayName: 'Sandbox ID',
				name: 'snapshotSandboxId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { resource: ['snapshot'], operation: ['create'] } },
				description: 'Sandbox ID to snapshot (format: sbx_&lt;16 hex chars&gt;)',
			},
			{
				displayName: 'Sandbox ID',
				name: 'fileDeleteSandboxId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { resource: ['file'], operation: ['delete'] } },
				description: 'Sandbox ID (format: sbx_&lt;16 hex chars&gt;)',
			},
			// Create / One-Shot config
			{
				displayName: 'Template',
				name: 'template',
				type: 'options',
				default: 'python',
				displayOptions: { show: { resource: ['sandbox'], operation: ['runOneShot', 'create'] } },
				options: [
					{ name: 'Python', value: 'python' },
					{ name: 'Node.js', value: 'node' },
					{ name: 'Go', value: 'go' },
					{ name: 'Base Dev (Linux)', value: 'base-dev' },
				],
			},
			{
				displayName: 'Size',
				name: 'size',
				type: 'options',
				default: 'small',
				displayOptions: { show: { resource: ['sandbox'], operation: ['runOneShot', 'create'] } },
				options: [
					{ name: 'Demo (1 vCPU, 512 MB, Air-Gapped)', value: 'demo' },
					{ name: 'Small', value: 'small' },
					{ name: 'Medium', value: 'medium' },
					{ name: 'Large', value: 'large' },
				],
			},
			{
				displayName: 'Network Mode',
				name: 'network',
				type: 'options',
				default: 'none',
				displayOptions: { show: { resource: ['sandbox'], operation: ['runOneShot', 'create'] } },
				options: [
					{ name: 'None (Air-Gapped)', value: 'none' },
					{ name: 'Allowlist (Specific Domains)', value: 'allowlist' },
					{ name: 'Full Egress (Internet Access)', value: 'egress' },
				],
			},
			{
				displayName: 'Egress Allowlist (Comma-Separated Domains)',
				name: 'egressAllow',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['sandbox'], operation: ['runOneShot', 'create'], network: ['allowlist'] } },
				description: 'Comma-separated domains allowed for outbound network access (e.g. pypi.org,api.github.com)',
			},
			{
				displayName: 'Sandbox Timeout (Seconds)',
				name: 'sandboxTimeoutSeconds',
				type: 'number',
				typeOptions: { minValue: 10, maxValue: 14400 },
				default: 120,
				displayOptions: { show: { resource: ['sandbox'], operation: ['runOneShot', 'create'] } },
			},
			{
				displayName: 'Restore From Snapshot ID (Optional)',
				name: 'fromSnapshotId',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['sandbox'], operation: ['runOneShot', 'create'] } },
				description: 'Optional snapshot ID (snap_...) to boot from',
			},
			// Command for runOneShot & exec
			{
				displayName: 'Shell Command',
				name: 'command',
				type: 'string',
				typeOptions: { rows: 3 },
				default: 'python3 -c "print(sum(range(1, 101)))"',
				required: true,
				displayOptions: { show: { resource: ['sandbox'], operation: ['runOneShot', 'exec'] } },
				description: 'Shell command to execute inside the isolated Linux sandbox',
			},
			{
				displayName: 'Working Directory (Optional)',
				name: 'cwd',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['sandbox'], operation: ['runOneShot', 'exec'] } },
			},
			{
				displayName: 'Command Timeout (Seconds)',
				name: 'execTimeoutSeconds',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 300 },
				default: 60,
				displayOptions: { show: { resource: ['sandbox'], operation: ['runOneShot', 'exec'] } },
			},
			{
				displayName: 'Environment Variables (JSON Object)',
				name: 'envJson',
				type: 'json',
				default: '{}',
				displayOptions: { show: { resource: ['sandbox'], operation: ['runOneShot', 'create', 'exec'] } },
			},
			// One-shot optional input/output file convenience
			{
				displayName: 'Input File Path (Optional)',
				name: 'inputFilePath',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['sandbox'], operation: ['runOneShot'] } },
				description: 'Optional path to write before running the command (e.g. /workspace/script.py)',
			},
			{
				displayName: 'Input File Content',
				name: 'inputFileContent',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				displayOptions: { show: { resource: ['sandbox'], operation: ['runOneShot'] } },
			},
			{
				displayName: 'Output File Path To Read (Optional)',
				name: 'outputFilePath',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['sandbox'], operation: ['runOneShot'] } },
				description: 'Optional file path to read back as UTF-8 after the command finishes (e.g. /workspace/result.txt)',
			},
			{
				displayName: 'Keep Sandbox Alive After Run',
				name: 'keepAlive',
				type: 'boolean',
				default: false,
				displayOptions: { show: { resource: ['sandbox'], operation: ['runOneShot'] } },
				description: 'Whether to keep the sandbox alive after execution instead of auto-destroying it',
			},
			// Extend seconds
			{
				displayName: 'Add Seconds',
				name: 'addSeconds',
				type: 'number',
				typeOptions: { minValue: 10, maxValue: 14400 },
				default: 300,
				displayOptions: { show: { resource: ['sandbox'], operation: ['extend'] } },
			},
			// File fields
			{
				displayName: 'File / Directory Path',
				name: 'filePath',
				type: 'string',
				default: '/workspace',
				required: true,
				displayOptions: { show: { resource: ['file'] } },
			},
			{
				displayName: 'List Directory Entries',
				name: 'listDir',
				type: 'boolean',
				default: false,
				displayOptions: { show: { resource: ['file'], operation: ['read'] } },
			},
			{
				displayName: 'File Content',
				name: 'fileContent',
				type: 'string',
				typeOptions: { rows: 5 },
				default: '',
				required: true,
				displayOptions: { show: { resource: ['file'], operation: ['write'] } },
			},
			{
				displayName: 'Encoding',
				name: 'fileEncoding',
				type: 'options',
				default: 'utf8',
				displayOptions: { show: { resource: ['file'], operation: ['write'] } },
				options: [
					{ name: 'UTF-8 Text', value: 'utf8' },
					{ name: 'Base64 Binary', value: 'base64' },
				],
			},
			// Snapshot fields
			{
				displayName: 'Snapshot Name (Optional)',
				name: 'snapshotName',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['snapshot'], operation: ['create'] } },
			},
			{
				displayName: 'Snapshot ID',
				name: 'snapshotId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { resource: ['snapshot'], operation: ['delete'] } },
				description: 'Snapshot ID (format: snap_&lt;16 hex chars&gt;)',
			},
			{
				displayName: 'Split List Into Items',
				name: 'splitItems',
				type: 'boolean',
				default: true,
				displayOptions: { show: { operation: ['list'] } },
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

				if (resource === 'sandbox') {
					if (operation === 'list') {
						const splitItems = this.getNodeParameter('splitItems', i, true) as boolean;
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: '/api/v1/sandboxes' });
						out.push(...emitListOrObject(res, ['sandboxes', 'data'], i, splitItems));
					} else if (operation === 'create' || operation === 'runOneShot') {
						const template = this.getNodeParameter('template', i, 'python') as string;
						const size = this.getNodeParameter('size', i, 'small') as string;
						const network = this.getNodeParameter('network', i, 'none') as string;
						const timeoutSeconds = Number(this.getNodeParameter('sandboxTimeoutSeconds', i, 120));
						const fromSnap = (this.getNodeParameter('fromSnapshotId', i, '') as string).trim();
						const envObj = parseJsonObject(this.getNodeParameter('envJson', i, '{}'), 'Environment Variables');

						const createBody: IDataObject = {
							template,
							size,
							network,
							timeout_seconds: timeoutSeconds,
						};
						if (network === 'allowlist') {
							const allowRaw = (this.getNodeParameter('egressAllow', i, '') as string).trim();
							if (allowRaw) {
								createBody.egress_allow = allowRaw
									.split(',')
									.map((d) => d.trim())
									.filter(Boolean);
							}
						}
						if (fromSnap) createBody.snapshot_id = assertSnapshotId(this.getNode(), fromSnap);
						if (Object.keys(envObj).length > 0) createBody.env = envObj;

						const created = (await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: '/api/v1/sandboxes',
							body: createBody,
							idempotent: true,
						})) as IDataObject;

						if (operation === 'create') {
							out.push({ json: created, pairedItem: { item: i } });
							continue;
						}

						const createdId = String(created.id ?? created.sandbox_id ?? '').trim();
						if (!createdId) throw new NodeOperationError(this.getNode(), 'Sandbox create response did not include an id.', { itemIndex: i });
						const keepAlive = this.getNodeParameter('keepAlive', i, false) as boolean;
						const command = (this.getNodeParameter('command', i) as string).trim();
						const cwd = (this.getNodeParameter('cwd', i, '') as string).trim();
						const execTimeout = Number(this.getNodeParameter('execTimeoutSeconds', i, 60));
						const inputFilePath = (this.getNodeParameter('inputFilePath', i, '') as string).trim();
						const inputFileContent = this.getNodeParameter('inputFileContent', i, '') as string;
						const outputFilePath = (this.getNodeParameter('outputFilePath', i, '') as string).trim();

						let destroyed = false;
						try {
							if (inputFilePath) {
								await pbRequest(this, 'privateByteCloudApi', {
									method: 'PUT',
									path: `/api/v1/sandboxes/${encodeURIComponent(createdId)}/files`,
									qs: { path: inputFilePath },
									body: { path: inputFilePath, content: inputFileContent, encoding: 'utf8' },
								});
							}
							const execBody: IDataObject = { command, timeout_seconds: execTimeout };
							if (cwd) execBody.cwd = cwd;
							if (Object.keys(envObj).length > 0) execBody.env = envObj;

							const execRes = (await pbRequest(this, 'privateByteCloudApi', {
								method: 'POST',
								path: `/api/v1/sandboxes/${encodeURIComponent(createdId)}/exec`,
								body: execBody,
							})) as IDataObject;

							let outputFile: IDataObject | undefined;
							if (outputFilePath) {
								outputFile = (await pbRequest(this, 'privateByteCloudApi', {
									method: 'GET',
									path: `/api/v1/sandboxes/${encodeURIComponent(createdId)}/files`,
									qs: { path: outputFilePath, format: 'json' },
								})) as IDataObject;
							}
							if (!keepAlive) {
								await pbRequest(this, 'privateByteCloudApi', {
									method: 'DELETE',
									path: `/api/v1/sandboxes/${encodeURIComponent(createdId)}`,
								});
								destroyed = true;
							}
							out.push({
								json: {
									sandbox_id: createdId,
									template,
									size,
									destroyed,
									...execRes,
									...(outputFile ? { output_file: outputFile } : {}),
								},
								pairedItem: { item: i },
							});
						} catch (runErr) {
							if (!keepAlive && !destroyed) {
								await pbRequest(this, 'privateByteCloudApi', {
									method: 'DELETE',
									path: `/api/v1/sandboxes/${encodeURIComponent(createdId)}`,
								}).catch(() => undefined);
							}
							if (runErr instanceof NodeOperationError) {
								throw new NodeOperationError(this.getNode(), runErr.message, { itemIndex: i });
							}
							throw new NodeApiError(this.getNode(), runErr as JsonObject, { itemIndex: i });
						}
					} else if (operation === 'get') {
						const id = assertSandboxId(this.getNode(), this.getNodeParameter('sandboxId', i));
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: `/api/v1/sandboxes/${id}` });
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'exec') {
						const id = assertSandboxId(this.getNode(), this.getNodeParameter('sandboxId', i));
						const command = (this.getNodeParameter('command', i) as string).trim();
						const cwd = (this.getNodeParameter('cwd', i, '') as string).trim();
						const execTimeout = Number(this.getNodeParameter('execTimeoutSeconds', i, 60));
						const envObj = parseJsonObject(this.getNodeParameter('envJson', i, '{}'), 'Environment Variables');
						const body: IDataObject = { command, timeout_seconds: execTimeout };
						if (cwd) body.cwd = cwd;
						if (Object.keys(envObj).length > 0) body.env = envObj;
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/sandboxes/${id}/exec`,
							body,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'extend') {
						const id = assertSandboxId(this.getNode(), this.getNodeParameter('sandboxId', i));
						const addSeconds = Number(this.getNodeParameter('addSeconds', i, 300));
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/sandboxes/${id}/extend`,
							body: { add_seconds: addSeconds },
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'sleep') {
						const id = assertSandboxId(this.getNode(), this.getNodeParameter('sandboxId', i));
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'POST', path: `/api/v1/sandboxes/${id}/sleep` });
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'wake') {
						const id = assertSandboxId(this.getNode(), this.getNodeParameter('sandboxId', i));
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'POST', path: `/api/v1/sandboxes/${id}/wake` });
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'destroy') {
						const id = assertSandboxId(this.getNode(), this.getNodeParameter('sandboxId', i));
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'DELETE', path: `/api/v1/sandboxes/${id}` });
						out.push({ json: (res as IDataObject) || { ok: true, sandbox_id: id }, pairedItem: { item: i } });
					}
				} else if (resource === 'file') {
					const path = (this.getNodeParameter('filePath', i) as string).trim();
					if (!path) throw new NodeOperationError(this.getNode(), 'File / Directory Path is required.', { itemIndex: i });
					if (operation === 'read') {
						const id = assertSandboxId(this.getNode(), this.getNodeParameter('sandboxId', i));
						const listDir = this.getNodeParameter('listDir', i, false) as boolean;
						const qs: IDataObject = { path, format: 'json' };
						if (listDir) qs.list = '1';
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'GET',
							path: `/api/v1/sandboxes/${id}/files`,
							qs,
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'write') {
						const id = assertSandboxId(this.getNode(), this.getNodeParameter('sandboxId', i));
						const content = this.getNodeParameter('fileContent', i) as string;
						const encoding = this.getNodeParameter('fileEncoding', i, 'utf8') as string;
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'PUT',
							path: `/api/v1/sandboxes/${id}/files`,
							qs: { path },
							body: { path, content, encoding },
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'delete') {
						const id = assertSandboxId(this.getNode(), this.getNodeParameter('fileDeleteSandboxId', i));
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'DELETE',
							path: `/api/v1/sandboxes/${id}/files`,
							qs: { path },
						});
						out.push({ json: (res as IDataObject) || { ok: true, path }, pairedItem: { item: i } });
					}
				} else if (resource === 'snapshot') {
					if (operation === 'list') {
						const splitItems = this.getNodeParameter('splitItems', i, true) as boolean;
						const res = await pbRequest(this, 'privateByteCloudApi', { method: 'GET', path: '/api/v1/sandboxes/snapshots' });
						out.push(...emitListOrObject(res, ['snapshots', 'data'], i, splitItems));
					} else if (operation === 'create') {
						const id = assertSandboxId(this.getNode(), this.getNodeParameter('snapshotSandboxId', i));
						const name = (this.getNodeParameter('snapshotName', i, '') as string).trim();
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'POST',
							path: `/api/v1/sandboxes/${id}/snapshots`,
							body: name ? { name } : {},
						});
						out.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'delete') {
						const snapId = assertSnapshotId(this.getNode(), this.getNodeParameter('snapshotId', i));
						const res = await pbRequest(this, 'privateByteCloudApi', {
							method: 'DELETE',
							path: `/api/v1/sandboxes/snapshots/${snapId}`,
						});
						out.push({ json: (res as IDataObject) || { ok: true, snapshot_id: snapId }, pairedItem: { item: i } });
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
