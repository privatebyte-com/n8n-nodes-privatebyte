import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function makeMockCtx(params, handler, { items = [{}], continueOnFail = false } = {}) {
	const calls = [];
	const ctx = {
		getInputData: () => items.map((j) => ({ json: j })),
		getNodeParameter: (name, _idx, fallback) => {
			if (Object.prototype.hasOwnProperty.call(params, name)) return params[name];
			if (fallback !== undefined) return fallback;
			throw new Error(`Missing test param: ${name}`);
		},
		continueOnFail: () => continueOnFail,
		helpers: {
			httpRequestWithAuthentication: async function (credName, opts) {
				calls.push({ credName, opts });
				return handler(credName, opts, calls.length);
			},
		},
	};
	return { ctx, calls };
}

test('package.json manifest registers 2 credentials and 6 usableAsTool nodes with SVG icons', () => {
	assert.equal(pkg.n8n.credentials.length, 2);
	assert.equal(pkg.n8n.nodes.length, 6);
	for (const rel of pkg.n8n.credentials) {
		const full = path.resolve(new URL('..', import.meta.url).pathname, rel);
		assert.ok(fs.existsSync(full), `Missing credential build: ${rel}`);
		const mod = require(full);
		const Cls = Object.values(mod)[0];
		const inst = new Cls();
		assert.ok(inst.name && inst.displayName && inst.test?.request?.url);
	}
	for (const rel of pkg.n8n.nodes) {
		const full = path.resolve(new URL('..', import.meta.url).pathname, rel);
		assert.ok(fs.existsSync(full), `Missing node build: ${rel}`);
		const svgPath = path.join(path.dirname(full), 'privatebyte.svg');
		assert.ok(fs.existsSync(svgPath), `Missing SVG icon next to ${rel}`);
		const mod = require(full);
		const Cls = Object.values(mod).find((v) => typeof v === 'function' && v.prototype?.execute);
		const inst = new Cls();
		assert.equal(inst.description.usableAsTool, true, `${inst.description.name} must set usableAsTool: true`);
		assert.equal(inst.description.icon, 'file:privatebyte.svg');
	}
});

test('PrivateByteScraper executes single Wave 14 request and 50x batch request', async () => {
	const { PrivateByteScraper } = require('../dist/nodes/PrivateByteScraper/PrivateByteScraper.node.js');
	const node = new PrivateByteScraper();

	// Single
	const m1 = makeMockCtx(
		{
			requestMode: 'single',
			platform: 'sec_edgar',
			operation: '13f',
			payloadJson: '{"target":"berkshire","limit":2}',
			splitRecords: true,
			idempotencyKey: 'test_key_123456',
		},
		() => ({ data: { records: [{ issuer: 'AMEX' }, { issuer: 'APPLE' }] } }),
	);
	const [out1] = await node.execute.call(m1.ctx);
	assert.equal(out1.length, 2);
	assert.equal(out1[0].json.issuer, 'AMEX');
	assert.equal(m1.calls[0].credName, 'privateByteApi');
	assert.equal(m1.calls[0].opts.url, 'https://my.privatebyte.com/api/v1/data/run/sec_edgar/13f');
	assert.equal(m1.calls[0].opts.headers['Idempotency-Key'], 'test_key_123456');

	// Batch
	const m2 = makeMockCtx(
		{
			requestMode: 'batch',
			platform: 'web_reader',
			operation: 'contacts',
			batchItemsJson: '[{"target":"stripe.com"},{"target":"vercel.com"}]',
			concurrency: 5,
			stopOnInsufficientBalance: true,
			splitRecords: true,
			idempotencyKey: '',
		},
		() => ({ results: [{ index: 0, status: 'succeeded' }, { index: 1, status: 'succeeded' }] }),
	);
	const [out2] = await node.execute.call(m2.ctx);
	assert.equal(out2.length, 2);
	assert.equal(m2.calls[0].opts.url, 'https://my.privatebyte.com/api/v1/data/batch');
	assert.equal(m2.calls[0].opts.body.endpoint, 'web_reader/contacts');
	assert.equal(m2.calls[0].opts.body.concurrency, 5);
});

test('PrivateByteWebUnlocker unlocks single URL and batch URLs with region', async () => {
	const { PrivateByteWebUnlocker } = require('../dist/nodes/PrivateByteWebUnlocker/PrivateByteWebUnlocker.node.js');
	const node = new PrivateByteWebUnlocker();

	const m1 = makeMockCtx(
		{ operation: 'unlock', url: 'https://example.com', format: 'markdown', country: 'gb', fresh: true, idempotencyKey: '' },
		() => ({ url: 'https://example.com', markdown: '# Example' }),
	);
	const [out1] = await node.execute.call(m1.ctx);
	assert.equal(out1[0].json.markdown, '# Example');
	assert.equal(m1.calls[0].credName, 'privateByteApi');
	assert.equal(m1.calls[0].opts.url, 'https://my.privatebyte.com/api/v1/unlocker');
	assert.deepEqual(m1.calls[0].opts.body, { url: 'https://example.com', format: 'markdown', country: 'gb', fresh: true });

	const m2 = makeMockCtx(
		{ operation: 'batch', urls: 'https://a.com\nhttps://b.com', format: 'markdown', country: 'nl', fresh: false, splitResults: true, idempotencyKey: '' },
		() => ({ results: [{ url: 'https://a.com' }, { url: 'https://b.com' }] }),
	);
	const [out2] = await node.execute.call(m2.ctx);
	assert.equal(out2.length, 2);
	assert.equal(m2.calls[0].opts.url, 'https://my.privatebyte.com/api/v1/unlocker/batch');
	assert.deepEqual(m2.calls[0].opts.body.urls, ['https://a.com', 'https://b.com']);
});

test('PrivateByteGateway enforces WG pubkey & confirm guards and hits exact strict routes', async () => {
	const { PrivateByteGateway } = require('../dist/nodes/PrivateByteGateway/PrivateByteGateway.node.js');
	const node = new PrivateByteGateway();
	const validWgKey = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

	// getConfig
	const m1 = makeMockCtx(
		{ resource: 'gateway', operation: 'getConfig', gatewayId: 42, configKind: 'linux' },
		() => ({ config: '[Interface]...' }),
	);
	await node.execute.call(m1.ctx);
	assert.equal(m1.calls[0].credName, 'privateByteCloudApi');
	assert.equal(m1.calls[0].opts.url, 'https://my.privatebyte.com/api/v1/gateways/42/config');
	assert.deepEqual(m1.calls[0].opts.qs, { kind: 'linux' });

	// rotateKey refused without confirmDestructive
	const mFail = makeMockCtx(
		{ resource: 'gateway', operation: 'rotateKey', gatewayId: 42, publicKey: validWgKey, deviceLabel: 'ops', confirmDestructive: false },
		() => ({}),
	);
	await assert.rejects(() => node.execute.call(mFail.ctx), /Confirm Action/);

	// rotateKey with confirmDestructive sends confirm: 42
	const mRot = makeMockCtx(
		{ resource: 'gateway', operation: 'rotateKey', gatewayId: 42, publicKey: validWgKey, deviceLabel: 'ops', confirmDestructive: true },
		() => ({ registered: true, replaced: true }),
	);
	await node.execute.call(mRot.ctx);
	assert.equal(mRot.calls[0].opts.url, 'https://my.privatebyte.com/api/v1/gateways/42/keys/rotate');
	assert.deepEqual(mRot.calls[0].opts.body, { public_key: validWgKey, device_label: 'ops', confirm: 42 });

	// diagnostics testReachable
	const mDiag = makeMockCtx(
		{ resource: 'diagnostics', operation: 'testReachable', gatewayId: 42, port: 443 },
		() => ({ reachable: true }),
	);
	await node.execute.call(mDiag.ctx);
	assert.equal(mDiag.calls[0].opts.url, 'https://my.privatebyte.com/api/v1/gateways/42/test/reachable');
	assert.deepEqual(mDiag.calls[0].opts.body, { port: 443 });
});

test('PrivateByteSandbox runOneShot creates, writes input, execs, reads output, and auto-destroys (even on error)', async () => {
	const { PrivateByteSandbox } = require('../dist/nodes/PrivateByteSandbox/PrivateByteSandbox.node.js');
	const node = new PrivateByteSandbox();

	// Happy path
	const mOk = makeMockCtx(
		{
			resource: 'sandbox',
			operation: 'runOneShot',
			template: 'python',
			size: 'small',
			network: 'none',
			sandboxTimeoutSeconds: 120,
			fromSnapshotId: '',
			envJson: '{"FOO":"bar"}',
			command: 'python3 /workspace/run.py',
			cwd: '/workspace',
			execTimeoutSeconds: 30,
			inputFilePath: '/workspace/run.py',
			inputFileContent: 'print(42)',
			outputFilePath: '/workspace/out.txt',
			keepAlive: false,
		},
		(_cred, opts) => {
			if (opts.method === 'POST' && opts.url.endsWith('/sandboxes')) return { id: 'sbx_0123456789abcdef' };
			if (opts.method === 'PUT') return { ok: true };
			if (opts.method === 'POST' && opts.url.endsWith('/exec')) return { exit_code: 0, stdout: '42\n' };
			if (opts.method === 'GET' && opts.url.includes('/files')) return { content: 'done' };
			if (opts.method === 'DELETE') return { ok: true };
			throw new Error(`Unexpected call: ${opts.method} ${opts.url}`);
		},
	);
	const [outOk] = await node.execute.call(mOk.ctx);
	assert.equal(outOk[0].json.sandbox_id, 'sbx_0123456789abcdef');
	assert.equal(outOk[0].json.destroyed, true);
	assert.equal(outOk[0].json.stdout, '42\n');
	assert.equal(outOk[0].json.output_file.content, 'done');
	assert.equal(mOk.calls.map((c) => c.opts.method).join(','), 'POST,PUT,POST,GET,DELETE');

	// Error path still destroys sandbox
	const mErr = makeMockCtx(
		{
			resource: 'sandbox',
			operation: 'runOneShot',
			template: 'python',
			size: 'demo',
			network: 'none',
			sandboxTimeoutSeconds: 60,
			fromSnapshotId: '',
			envJson: '{}',
			command: 'exit 1',
			cwd: '',
			execTimeoutSeconds: 10,
			inputFilePath: '',
			inputFileContent: '',
			outputFilePath: '',
			keepAlive: false,
		},
		(_cred, opts) => {
			if (opts.method === 'POST' && opts.url.endsWith('/sandboxes')) return { id: 'sbx_fedcba9876543210' };
			if (opts.method === 'POST' && opts.url.endsWith('/exec')) throw new Error('boom');
			if (opts.method === 'DELETE') return { ok: true };
			return {};
		},
	);
	await assert.rejects(() => node.execute.call(mErr.ctx), /boom/);
	assert.equal(mErr.calls.at(-1).opts.method, 'DELETE');
	assert.ok(mErr.calls.at(-1).opts.url.endsWith('/sandboxes/sbx_fedcba9876543210'));
});

test('PrivateByteProxies and PrivateByteCloudVps build strict contract requests', async () => {
	const { PrivateByteProxies } = require('../dist/nodes/PrivateByteProxies/PrivateByteProxies.node.js');
	const { PrivateByteCloudVps } = require('../dist/nodes/PrivateByteCloudVps/PrivateByteCloudVps.node.js');

	const pNode = new PrivateByteProxies();
	const mp = makeMockCtx({ operation: 'removeWhitelist', ip: '203.0.113.10' }, () => ({ success: true }));
	await pNode.execute.call(mp.ctx);
	assert.equal(mp.calls[0].opts.method, 'DELETE');
	assert.equal(mp.calls[0].opts.url, 'https://my.privatebyte.com/api/v1/proxy/whitelist');
	assert.deepEqual(mp.calls[0].opts.qs, { ip: '203.0.113.10' });

	const vNode = new PrivateByteCloudVps();
	const mv = makeMockCtx(
		{
			resource: 'firewall',
			operation: 'addRule',
			serverId: 99,
			fwDirection: 'in',
			fwProtocol: 'tcp',
			fwPort: '22',
			fwIp: '198.51.100.5',
			fwAction: 'drop',
			fwComment: 'n8n-ban',
		},
		() => ({ enabled: true, version: 2, rules: [] }),
	);
	await vNode.execute.call(mv.ctx);
	assert.equal(mv.calls[0].opts.url, 'https://my.privatebyte.com/api/v1/vms/99/firewall');
	assert.deepEqual(mv.calls[0].opts.body, {
		rule: { direction: 'in', protocol: 'tcp', port: '22', ip: '198.51.100.5', action: 'drop', comment: 'n8n-ban' },
		confirm: 99,
	});
});
