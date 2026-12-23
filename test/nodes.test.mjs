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
		getNode: () => ({ id: '1', name: 'TestNode', type: 'n8n-nodes-privatebyte.test', typeVersion: 1, position: [0, 0], parameters: {} }),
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

test('package.json manifest registers 2 credentials and 7 nodes with SVG icons and .node.json codex files', () => {
	assert.equal(pkg.n8n.credentials.length, 2);
	assert.equal(pkg.n8n.nodes.length, 7);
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
		const codexPath = full.replace(/\.node\.js$/, '.node.json');
		assert.ok(fs.existsSync(codexPath), `Missing codex .node.json next to ${rel}`);
		const codex = JSON.parse(fs.readFileSync(codexPath, 'utf8'));
		assert.ok(Array.isArray(codex.alias) && codex.alias.length >= 5, `Codex aliases missing in ${codexPath}`);
		const mod = require(full);
		const Cls = Object.values(mod).find((v) => typeof v === 'function' && (v.prototype?.execute || v.prototype?.poll));
		const inst = new Cls();
		assert.equal(inst.description.icon, 'file:privatebyte.svg');
		if (inst.description.polling) {
			assert.deepEqual(inst.description.inputs, []);
		} else {
			assert.equal(inst.description.usableAsTool, true, `${inst.description.name} must set usableAsTool: true`);
		}
	}
});

test('PrivateByteScraper executes single Wave 14 request and 50x batch request', async () => {
	const { PrivateByteScraper } = require('../dist/nodes/PrivateByteScraper/PrivateByteScraper.node.js');
	const node = new PrivateByteScraper();

	// Single (v0.4 schema)
	const m1 = makeMockCtx(
		{
			operation: 'run',
			platform: 'sec_edgar',
			endpointAction: '13f',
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

	// Legacy v0.2 backwards-compat (operation holds endpoint action directly)
	const mLegacy = makeMockCtx(
		{
			platform: 'shopify',
			operation: 'products',
			payloadJson: '{"target":"allbirds.com"}',
			splitRecords: true,
			idempotencyKey: '',
		},
		() => ({ data: { records: [{ title: 'Runner' }] } }),
	);
	const [outLegacy] = await node.execute.call(mLegacy.ctx);
	assert.equal(outLegacy.length, 1);
	assert.equal(mLegacy.calls[0].opts.url, 'https://my.privatebyte.com/api/v1/data/run/shopify/products');

	// Batch
	const m2 = makeMockCtx(
		{
			operation: 'batch',
			platform: 'web_reader',
			endpointAction: 'contacts',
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
	const mp = makeMockCtx({ resource: 'whitelist', operation: 'removeWhitelist', ip: '203.0.113.10' }, () => ({ success: true }));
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

test('PrivateByteTrigger deduplicates ATS jobs, detects Shopify price drops, and guards Gateway/Proxy alerts', async () => {
	const { PrivateByteTrigger } = require('../dist/nodes/PrivateByteTrigger/PrivateByteTrigger.node.js');
	const trig = new PrivateByteTrigger();

	function makePollCtx(params, handler, { mode = 'trigger', staticData = {} } = {}) {
		return {
			staticData,
			ctx: {
				getNode: () => ({ id: '1', name: 'TestTrigger', type: 'n8n-nodes-privatebyte.privateByteTrigger', typeVersion: 1, position: [0, 0], parameters: {} }),
				getMode: () => mode,
				getWorkflowStaticData: () => staticData,
				getNodeParameter: (name, fallback) =>
					Object.prototype.hasOwnProperty.call(params, name) ? params[name] : fallback,
				helpers: {
					httpRequestWithAuthentication: async (_cred, opts) => handler(opts),
				},
			},
		};
	}

	// 1. ATS Jobs: first poll seeds silently, second poll emits only brand-new job
	const atsState = {};
	let pollNum = 0;
	const p1 = makePollCtx(
		{ triggerEvent: 'atsJobs', atsBoard: 'greenhouse', atsTarget: 'stripe', atsQuery: '', atsLocation: '', limit: 10 },
		() => {
			pollNum += 1;
			return {
				data: {
					records:
						pollNum === 1
							? [{ id: 'j1', title: 'Staff Eng' }]
							: [{ id: 'j1', title: 'Staff Eng' }, { id: 'j2', title: 'AI Eng' }],
				},
			};
		},
		{ staticData: atsState },
	);
	assert.equal(await trig.poll.call(p1.ctx), null);
	const [atsNew] = await trig.poll.call(p1.ctx);
	assert.equal(atsNew.length, 1);
	assert.equal(atsNew[0].json.id, 'j2');

	// 2. Shopify: detects price_drop + new_product
	const shopState = {};
	let sPoll = 0;
	const pShop = makePollCtx(
		{ triggerEvent: 'shopifyProducts', shopifyDomain: 'allbirds.com', limit: 10 },
		() => {
			sPoll += 1;
			return {
				data: {
					records:
						sPoll === 1
							? [{ id: 'p1', title: 'Runner', price: 110 }]
							: [
									{ id: 'p1', title: 'Runner', price: 89 },
									{ id: 'p2', title: 'Lounger', price: 95 },
								],
				},
			};
		},
		{ staticData: shopState },
	);
	assert.equal(await trig.poll.call(pShop.ctx), null);
	const [shopEvents] = await trig.poll.call(pShop.ctx);
	assert.equal(shopEvents.length, 2);
	assert.equal(shopEvents[0].json.change_type, 'price_drop');
	assert.equal(shopEvents[0].json.previous_price, 110);
	assert.equal(shopEvents[0].json.current_price, 89);
	assert.equal(shopEvents[1].json.change_type, 'new_product');

	// 3. Gateway health: silent when ok, fires when unhealthy
	const pGwOk = makePollCtx(
		{ triggerEvent: 'gatewayHealth', gatewayId: 42, alertOnlyOnIssue: true },
		() => ({ ok: true }),
	);
	assert.equal(await trig.poll.call(pGwOk.ctx), null);
	const pGwBad = makePollCtx(
		{ triggerEvent: 'gatewayHealth', gatewayId: 42, alertOnlyOnIssue: true },
		() => ({ ok: false, reason: 'no_handshake' }),
	);
	const [gwAlert] = await trig.poll.call(pGwBad.ctx);
	assert.equal(gwAlert[0].json.healthy, false);

	// 4. Proxy spend: fires once per UTC day when exceeded
	const proxyState = {};
	const pSpend = makePollCtx(
		{ triggerEvent: 'proxySpend', spendThresholdUsd: 10 },
		() => ({ total: { spend_minor: 1450 } }),
		{ staticData: proxyState },
	);
	const [spendAlert] = await trig.poll.call(pSpend.ctx);
	assert.equal(spendAlert[0].json.spend_usd, 14.5);
	assert.equal(await trig.poll.call(pSpend.ctx), null);
});
