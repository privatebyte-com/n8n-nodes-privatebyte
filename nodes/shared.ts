import type { IDataObject, IExecuteFunctions, IHttpRequestMethods, IHttpRequestOptions, INodeExecutionData } from 'n8n-workflow';

export const PB_BASE_URL = 'https://my.privatebyte.com';

export function makeIdempotencyKey(custom?: string): string {
	const cleaned = (custom ?? '').trim().replace(/[^A-Za-z0-9_-]/g, '');
	if (cleaned.length >= 8 && cleaned.length <= 128) {
		return cleaned;
	}
	const ts = Date.now().toString(36);
	const r1 = Math.random().toString(36).slice(2, 10);
	const r2 = Math.random().toString(36).slice(2, 10);
	return `pb_n8n_${ts}_${r1}${r2}`;
}

export function parseJsonObject(raw: unknown, fieldName: string): IDataObject {
	if (raw === undefined || raw === null || raw === '') return {};
	if (typeof raw === 'object' && !Array.isArray(raw)) {
		return raw as IDataObject;
	}
	if (typeof raw === 'string') {
		const trimmed = raw.trim();
		if (!trimmed) return {};
		const parsed: unknown = JSON.parse(trimmed);
		if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
			throw new Error(`${fieldName} must be a JSON object`);
		}
		return parsed as IDataObject;
	}
	throw new Error(`${fieldName} must be a JSON object`);
}

export function parsePositiveIntId(raw: unknown, label: string): number {
	const num = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim());
	if (!Number.isInteger(num) || num <= 0 || num > 2_147_483_647) {
		throw new Error(`${label} must be a positive integer`);
	}
	return num;
}

export function pbRequest(
	ctx: IExecuteFunctions,
	credentialName: 'privateByteApi' | 'privateByteCloudApi',
	options: {
		method: IHttpRequestMethods;
		path: string;
		body?: IDataObject;
		qs?: IDataObject;
		idempotent?: boolean;
		idempotencyKey?: string;
		json?: boolean;
	},
): Promise<unknown> {
	const headers: IDataObject = {};
	if (options.idempotent || options.idempotencyKey) {
		headers['Idempotency-Key'] = makeIdempotencyKey(options.idempotencyKey);
	}
	const req: IHttpRequestOptions = {
		method: options.method,
		url: `${PB_BASE_URL}${options.path}`,
		json: options.json ?? true,
	};
	if (Object.keys(headers).length > 0) req.headers = headers;
	if (options.qs && Object.keys(options.qs).length > 0) req.qs = options.qs;
	if (options.body !== undefined) req.body = options.body;
	return ctx.helpers.httpRequestWithAuthentication.call(ctx, credentialName, req);
}

export function emitListOrObject(
	res: unknown,
	listKeys: readonly string[],
	itemIndex: number,
	splitItems: boolean,
): INodeExecutionData[] {
	if (res === null || res === undefined) {
		return [{ json: { ok: true }, pairedItem: { item: itemIndex } }];
	}
	if (typeof res !== 'object') {
		return [{ json: { value: res }, pairedItem: { item: itemIndex } }];
	}
	if (Array.isArray(res)) {
		if (!splitItems) return [{ json: { items: res }, pairedItem: { item: itemIndex } }];
		return res.map((entry) => ({
			json:
				entry !== null && typeof entry === 'object' && !Array.isArray(entry)
					? (entry as IDataObject)
					: ({ value: entry } as IDataObject),
			pairedItem: { item: itemIndex },
		}));
	}
	const obj = res as IDataObject;
	if (splitItems) {
		for (const key of listKeys) {
			const val = obj[key];
			if (Array.isArray(val)) {
				return val.map((entry) => ({
					json:
						entry !== null && typeof entry === 'object' && !Array.isArray(entry)
							? (entry as IDataObject)
							: ({ value: entry } as IDataObject),
					pairedItem: { item: itemIndex },
				}));
			}
		}
	}
	return [{ json: obj, pairedItem: { item: itemIndex } }];
}
