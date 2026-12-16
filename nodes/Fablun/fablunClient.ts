import { sleep as n8nSleep } from 'n8n-workflow';

export const DEFAULT_BASE_URL = 'https://fablun.com';
export const USER_AGENT = 'n8n-nodes-fablun/0.2.0';
export const TERMINAL_STATUSES = new Set(['succeeded', 'failed', 'cancelled', 'expired']);
export const NATIVE_VIDEO_MODELS = new Set(['h3-pro', 'h3-standard']);
export const NATIVE_IMAGE_MODELS = new Set(['h3-image']);
export const H3_PRO_RATES_USD_PER_SEC: Record<string, number> = { '480p': 0.025, '720p': 0.052 };

const RETRYABLE_HTTP_STATUSES = new Set([429, 502, 503, 504]);

// Pure TypeScript SHA-256 (FIPS 180-4) — avoids importing node:crypto for n8n Cloud compatibility.
const SHA256_K = new Uint32Array([
	0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
	0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
	0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
	0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
	0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
	0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
	0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
	0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Hex(input: Uint8Array | string): string {
	const bytes = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
	const bitLenHi = Math.floor((bytes.length * 8) / 0x100000000);
	const bitLenLo = (bytes.length * 8) >>> 0;
	const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
	const buf = new Uint8Array(paddedLen);
	buf.set(bytes);
	buf[bytes.length] = 0x80;
	const view = new DataView(buf.buffer);
	view.setUint32(paddedLen - 8, bitLenHi, false);
	view.setUint32(paddedLen - 4, bitLenLo, false);

	let h0 = 0x6a09e667;
	let h1 = 0xbb67ae85;
	let h2 = 0x3c6ef372;
	let h3 = 0xa54ff53a;
	let h4 = 0x510e527f;
	let h5 = 0x9b05688c;
	let h6 = 0x1f83d9ab;
	let h7 = 0x5be0cd19;

	const w = new Uint32Array(64);
	for (let offset = 0; offset < paddedLen; offset += 64) {
		for (let i = 0; i < 16; i += 1) {
			w[i] = view.getUint32(offset + i * 4, false);
		}
		for (let i = 16; i < 64; i += 1) {
			const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
			const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
			w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
		}

		let a = h0;
		let b = h1;
		let c = h2;
		let d = h3;
		let e = h4;
		let f = h5;
		let g = h6;
		let h = h7;

		for (let i = 0; i < 64; i += 1) {
			const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
			const ch = (e & f) ^ (~e & g);
			const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
			const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
			const maj = (a & b) ^ (a & c) ^ (b & c);
			const temp2 = (S0 + maj) >>> 0;

			h = g;
			g = f;
			f = e;
			e = (d + temp1) >>> 0;
			d = c;
			c = b;
			b = a;
			a = (temp1 + temp2) >>> 0;
		}

		h0 = (h0 + a) >>> 0;
		h1 = (h1 + b) >>> 0;
		h2 = (h2 + c) >>> 0;
		h3 = (h3 + d) >>> 0;
		h4 = (h4 + e) >>> 0;
		h5 = (h5 + f) >>> 0;
		h6 = (h6 + g) >>> 0;
		h7 = (h7 + h) >>> 0;
	}

	return [h0, h1, h2, h3, h4, h5, h6, h7]
		.map((v) => v.toString(16).padStart(8, '0'))
		.join('');
}

let nonceCounter = 0;

function generateOpaqueId(prefix: string): string {
	nonceCounter = (nonceCounter + 1) % 1_000_000;
	const randPart = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
	const tsPart = Date.now().toString(36);
	return `${prefix}-${tsPart}-${nonceCounter.toString(36)}-${randPart}`.slice(0, 96);
}

function sanitizeFilenameHeader(filename: string): string {
	return String(filename || 'upload.bin').replace(/[\r\n"\\]/g, '_').slice(0, 128) || 'upload.bin';
}

export function buildMultipartFileBody(
	buffer: Buffer,
	filename: string,
	mime: string,
): { body: Buffer; contentType: string } {
	const boundary = `----FablunFormBoundary${generateOpaqueId('mp').replace(/[^A-Za-z0-9]/g, '')}`;
	const safeName = sanitizeFilenameHeader(filename);
	const safeMime = String(mime || 'application/octet-stream').replace(/[\r\n]/g, '').trim() || 'application/octet-stream';
	const header = Buffer.from(
		`--${boundary}\r\n` +
			`Content-Disposition: form-data; name="file"; filename="${safeName}"\r\n` +
			`Content-Type: ${safeMime}\r\n\r\n`,
		'utf8',
	);
	const footer = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
	return {
		body: Buffer.concat([header, buffer, footer]),
		contentType: `multipart/form-data; boundary=${boundary}`,
	};
}

export class FablunApiError extends Error {
	status: number;
	code: string;
	requestId: string;
	retryable: boolean;
	topupUrl: string | null;
	actionUrl: string | null;

	constructor(
		message: string,
		opts: {
			status?: number;
			code?: string;
			requestId?: string;
			retryable?: boolean;
			topupUrl?: string | null;
			actionUrl?: string | null;
		} = {},
	) {
		super(message);
		this.name = 'FablunApiError';
		this.status = opts.status ?? 0;
		this.code = opts.code ?? 'api_error';
		this.requestId = opts.requestId ?? '';
		this.retryable = opts.retryable ?? false;
		this.topupUrl = opts.topupUrl ?? null;
		this.actionUrl = opts.actionUrl ?? opts.topupUrl ?? null;
	}
}

export function detectTaskKind(taskId: string): 'ark' | 'router' | 'image' {
	const clean = String(taskId || '').trim();
	if (clean.startsWith('cgt-')) return 'ark';
	if (clean.startsWith('gen_')) return 'router';
	if (clean.startsWith('img_')) return 'image';
	throw new Error(
		`Unrecognized task ID "${clean}". Expected prefix cgt- (H3 video/swap), gen_ (unified router), or img_ (H3 image).`,
	);
}

export interface FablunHttpRequestOptions {
	method: 'GET' | 'POST' | 'DELETE';
	url: string;
	headers?: Record<string, string>;
	body?: Buffer | string;
	encoding?: 'arraybuffer' | 'text';
	timeoutMs?: number;
}

export interface FablunHttpResponse {
	statusCode: number;
	headers: Record<string, string | string[] | undefined>;
	body: unknown;
}

export type FablunHttpTransport = (options: FablunHttpRequestOptions) => Promise<FablunHttpResponse>;

export interface FablunClientOptions {
	apiKey: string;
	baseUrl?: string;
	httpRequestImpl: FablunHttpTransport;
	sleepImpl?: (ms: number) => Promise<void>;
	maxRetries?: number;
	requestTimeoutMs?: number;
}

// The node converts the final failure to a NodeApiError with the correct input item.
async function attemptRequest<T>(run: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
	try {
		return { ok: true, value: await run() };
	} catch (error) {
		return { ok: false, error };
	}
}

function getHeaderCaseInsensitive(
	headers: Record<string, string | string[] | undefined> | undefined,
	name: string,
): string {
	if (!headers) return '';
	const lower = name.toLowerCase();
	for (const [k, v] of Object.entries(headers)) {
		if (k.toLowerCase() === lower) {
			if (Array.isArray(v)) return String(v[0] ?? '');
			return String(v ?? '');
		}
	}
	return '';
}

function responseBodyToString(body: unknown): string {
	if (body === undefined || body === null) return '';
	if (typeof body === 'string') return body;
	if (Buffer.isBuffer(body)) return body.toString('utf8');
	if (body instanceof ArrayBuffer) return Buffer.from(body).toString('utf8');
	if (ArrayBuffer.isView(body)) {
		return Buffer.from(body.buffer, body.byteOffset, body.byteLength).toString('utf8');
	}
	if (typeof body === 'object') {
		try {
			return JSON.stringify(body);
		} catch {
			return '';
		}
	}
	return String(body);
}

function responseBodyToBuffer(body: unknown): Buffer {
	if (Buffer.isBuffer(body)) return body;
	if (body instanceof ArrayBuffer) return Buffer.from(body);
	if (ArrayBuffer.isView(body)) {
		return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
	}
	if (typeof body === 'string') return Buffer.from(body, 'binary');
	return Buffer.alloc(0);
}

export class FablunClient {
	apiKey: string;
	baseUrl: string;
	httpRequestImpl: FablunHttpTransport;
	sleepImpl: (ms: number) => Promise<void>;
	maxRetries: number;
	requestTimeoutMs: number;
	private uploadCache = new Map<string, { url: string; expiresAt: number }>();

	constructor(options: FablunClientOptions) {
		this.apiKey = String(options.apiKey || '').trim();
		const cleanBase = String(options.baseUrl || DEFAULT_BASE_URL)
			.trim()
			.replace(/\/+$/, '')
			.replace(/\/api\/v3$/, '');
		this.baseUrl = cleanBase || DEFAULT_BASE_URL;
		this.httpRequestImpl = options.httpRequestImpl;
		this.sleepImpl = options.sleepImpl ?? n8nSleep;
		this.maxRetries = Math.max(0, options.maxRetries ?? 2);
		this.requestTimeoutMs = Math.max(5_000, options.requestTimeoutMs ?? 60_000);
	}

	requireKey(): void {
		if (!this.apiKey) {
			const keysUrl = `${this.baseUrl}/console#keys`;
			throw new FablunApiError(
				`Missing Fablun API key. Add your key in Fablun API credentials from ${keysUrl} ` +
					`(H3 Pro Video Swap from $0.025/s / 缺少 Fablun API Key，请前往 ${keysUrl} 获取).`,
				{ status: 401, code: 'missing_api_key', actionUrl: keysUrl },
			);
		}
	}

	private makeIdempotencyKey(provided?: string): string {
		if (provided && /^[A-Za-z0-9_.:-]{1,128}$/.test(provided.trim())) {
			return provided.trim();
		}
		return generateOpaqueId('n8n');
	}

	async request<T = Record<string, unknown>>(
		method: 'GET' | 'POST' | 'DELETE',
		apiPath: string,
		opts: {
			body?: unknown;
			query?: Record<string, string | number | undefined | null>;
			idempotencyKey?: string;
			requireAuth?: boolean;
		} = {},
	): Promise<T> {
		const requireAuth = opts.requireAuth ?? true;
		if (requireAuth) this.requireKey();

		let url = `${this.baseUrl}${apiPath.startsWith('/') ? apiPath : `/${apiPath}`}`;
		if (opts.query) {
			const pairs: string[] = [];
			for (const [k, v] of Object.entries(opts.query)) {
				if (v !== undefined && v !== null && v !== '') {
					pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
				}
			}
			if (pairs.length > 0) {
				url += (url.includes('?') ? '&' : '?') + pairs.join('&');
			}
		}

		const headers: Record<string, string> = {
			Accept: 'application/json',
			'User-Agent': USER_AGENT,
		};
		if (requireAuth && this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
		if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
		if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;

		const rawBody = opts.body !== undefined ? JSON.stringify(opts.body) : undefined;
		const canRetryTransport = method === 'GET' || Boolean(opts.idempotencyKey);
		let attempt = 0;

		while (true) {
			const result = await attemptRequest(() => this.httpRequestImpl({
				method,
				url,
				headers,
				body: rawBody,
				encoding: 'text',
				timeoutMs: this.requestTimeoutMs,
			}));
			if (!result.ok) {
				if (canRetryTransport && attempt < this.maxRetries) {
					attempt += 1;
					await this.sleepImpl(Math.min(1000 * 2 ** (attempt - 1), 8000));
					continue;
				}
				const { error } = result;
				const detail = error instanceof Error ? error.message : String(error);
				throw new FablunApiError(`Network error calling Fablun API: ${detail}`, {
					status: 0,
					code: 'network_error',
					retryable: true,
				});
			}
			const res = result.value;
			const status = Number(res.statusCode || 0);
			const retryRaw = getHeaderCaseInsensitive(res.headers, 'retry-after');
			const retryAfter = retryRaw ? Number(retryRaw) : NaN;

			if (RETRYABLE_HTTP_STATUSES.has(status) && attempt < this.maxRetries) {
				attempt += 1;
				const delayMs =
					Number.isFinite(retryAfter) && retryAfter > 0
						? Math.min(retryAfter * 1000, 10_000)
						: Math.min(1000 * 2 ** (attempt - 1), 8000);
				await this.sleepImpl(delayMs);
				continue;
			}

			const text = responseBodyToString(res.body);
			let parsed: Record<string, unknown> | null = null;
			if (res.body && typeof res.body === 'object' && !Buffer.isBuffer(res.body) && !(res.body instanceof ArrayBuffer)) {
				parsed = res.body as Record<string, unknown>;
			} else {
				try {
					parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
				} catch {
					parsed = null;
				}
			}

			if (status < 200 || status >= 300) {
				const errObj = ((parsed?.error as Record<string, unknown>) || parsed || {}) as Record<string, unknown>;
				let message = String(errObj.message || errObj.detail || (text ? text.slice(0, 300) : `HTTP ${status}`));
				const code = String(errObj.code || `http_${status}`);
				const requestId = String(errObj.request_id || getHeaderCaseInsensitive(res.headers, 'x-request-id') || '');
				const keysUrl = `${this.baseUrl}/console#keys`;
				const billingUrl = `${this.baseUrl}/console#billing`;
				let topupUrl: string | null = null;
				let actionUrl: string | null = null;

				if (status === 401) {
					actionUrl = keysUrl;
					message +=
						` (Invalid or expired API key — check or create a key at ${keysUrl}` +
						` / API Key 无效或已过期，请前往 ${keysUrl} 检查)`;
				} else if (status === 402) {
					topupUrl = billingUrl;
					actionUrl = billingUrl;
					message +=
						` (Insufficient USD balance — top up pay-as-you-go at ${billingUrl};` +
						` H3 Pro Swap from $0.025/s with 100% auto-refund on failed/cancelled jobs` +
						` / 余额不足，请前往 ${billingUrl} 按量充值)`;
				}

				throw new FablunApiError(message, {
					status,
					code,
					requestId,
					retryable: RETRYABLE_HTTP_STATUSES.has(status),
					topupUrl,
					actionUrl,
				});
			}

			return (parsed ?? {}) as T;
		}
	}

	async uploadMedia(buffer: Buffer, filename: string, mime: string): Promise<{ url: string; cached: boolean }> {
		this.requireKey();
		const sha = sha256Hex(buffer);
		const keyFp = sha256Hex(this.apiKey).slice(0, 12);
		const cacheKey = `${this.baseUrl}|${keyFp}|${sha}`;
		const cached = this.uploadCache.get(cacheKey);
		if (cached && cached.expiresAt > Date.now()) {
			return { url: cached.url, cached: true };
		}

		const url = `${this.baseUrl}/api/v3/uploads`;
		const multipart = buildMultipartFileBody(buffer, filename, mime);
		let attempt = 0;

		while (true) {
			const result = await attemptRequest(() => this.httpRequestImpl({
				method: 'POST',
				url,
				headers: {
					Accept: 'application/json',
					Authorization: `Bearer ${this.apiKey}`,
					'Content-Type': multipart.contentType,
					'User-Agent': USER_AGENT,
				},
				body: multipart.body,
				encoding: 'text',
				timeoutMs: Math.max(this.requestTimeoutMs, 120_000),
			}));
			if (!result.ok) {
				if (attempt < this.maxRetries) {
					attempt += 1;
					await this.sleepImpl(Math.min(1000 * 2 ** (attempt - 1), 8000));
					continue;
				}
				const { error } = result;
				const detail = error instanceof Error ? error.message : String(error);
				throw new FablunApiError(`Network error uploading media to Fablun: ${detail}`, {
					status: 0,
					code: 'upload_network_error',
					retryable: true,
				});
			}
			const res = result.value;
			const status = Number(res.statusCode || 0);
			if (RETRYABLE_HTTP_STATUSES.has(status) && attempt < this.maxRetries) {
				attempt += 1;
				await this.sleepImpl(Math.min(1000 * 2 ** (attempt - 1), 8000));
				continue;
			}
			const text = responseBodyToString(res.body);
			let json: Record<string, unknown> = {};
			try {
				json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
			} catch {
				json = {};
			}
			if (status < 200 || status >= 300) {
				const errObj = (json.error as Record<string, unknown>) || json;
				let msg = String(errObj.message || `HTTP ${status}`);
				const billingUrl = `${this.baseUrl}/console#billing`;
				const keysUrl = `${this.baseUrl}/console#keys`;
				if (status === 401) msg += ` (Check your API key at ${keysUrl})`;
				else if (status === 402) msg += ` (Top up balance at ${billingUrl})`;
				throw new FablunApiError(msg, {
					status,
					code: String(errObj.code || `http_${status}`),
					retryable: RETRYABLE_HTTP_STATUSES.has(status),
					topupUrl: status === 402 ? billingUrl : null,
					actionUrl: status === 401 ? keysUrl : status === 402 ? billingUrl : null,
				});
			}
			const mediaUrl = String(json.url || '');
			if (mediaUrl) {
				this.uploadCache.set(cacheKey, { url: mediaUrl, expiresAt: Date.now() + 3_600_000 });
			}
			return { url: mediaUrl, cached: false };
		}
	}

	async getBalance(): Promise<Record<string, unknown>> {
		return this.request('GET', '/api/v3/balance');
	}

	async listModels(): Promise<Record<string, unknown>> {
		return this.request('GET', '/api/v3/catalog/models', { query: { display_currency: 'USD' } });
	}

	async quote(params: {
		model: string;
		mode?: string;
		resolution?: string;
		duration?: number;
		aspectRatio?: string;
		prompt?: string;
	}): Promise<Record<string, unknown>> {
		const slug = String(params.model || '').trim();
		if (NATIVE_VIDEO_MODELS.has(slug)) {
			const res = (params.resolution || '480p').toLowerCase();
			const dur = Number(params.duration ?? 5);
			const rate = H3_PRO_RATES_USD_PER_SEC[res];
			if (!rate) throw new Error(`Unsupported resolution "${params.resolution}" for ${slug}. Use 480p or 720p.`);
			const total = Number((rate * dur).toFixed(4));
			return {
				model: slug,
				protocol: 'ark',
				resolution: res,
				duration: dur,
				aspect_ratio: params.aspectRatio || '16:9',
				currency: 'USD',
				rate_per_second_usd: rate,
				estimated_usd: total,
				amount_micros: Math.round(total * 1_000_000),
			};
		}
		if (NATIVE_IMAGE_MODELS.has(slug)) {
			return this.request('GET', '/api/v3/images/models');
		}
		if (params.prompt) {
			return this.request('POST', '/api/v3/generations/quote', {
				body: {
					model: slug,
					mode: params.mode || undefined,
					resolution: params.resolution || undefined,
					duration: params.duration || undefined,
					aspect_ratio: params.aspectRatio || undefined,
					prompt: params.prompt,
				},
			});
		}
		return this.request('GET', '/api/v3/generations/quote', {
			query: {
				model: slug,
				mode: params.mode,
				resolution: params.resolution,
				duration: params.duration,
				aspect_ratio: params.aspectRatio,
			},
		});
	}

	async generateVideo(params: {
		model: string;
		prompt: string;
		mode?: string;
		resolution?: string;
		duration?: number;
		aspectRatio?: string;
		imageUrl?: string;
		lastImageUrl?: string;
		generateAudio?: boolean;
		seed?: number;
		idempotencyKey?: string;
	}): Promise<Record<string, unknown>> {
		const slug = String(params.model || '').trim();
		const cleanPrompt = String(params.prompt || '').trim();
		if (!slug) throw new Error('Model is required.');
		if (!cleanPrompt) throw new Error('Prompt is required for video generation.');
		const idem = this.makeIdempotencyKey(params.idempotencyKey);
		if (NATIVE_VIDEO_MODELS.has(slug)) {
			const content: Array<Record<string, unknown>> = [{ type: 'text', text: cleanPrompt }];
			if (params.imageUrl) content.push({ type: 'image_url', image_url: { url: params.imageUrl }, role: 'first_frame' });
			if (params.lastImageUrl) content.push({ type: 'image_url', image_url: { url: params.lastImageUrl }, role: 'last_frame' });
			return this.request('POST', '/api/v3/contents/generations/tasks', {
				body: {
					model: slug,
					content,
					resolution: (params.resolution || '480p').toLowerCase(),
					duration: Number(params.duration ?? 5),
					ratio: params.aspectRatio || '16:9',
					generate_audio: params.generateAudio ?? true,
					seed: Number(params.seed ?? -1),
				},
				idempotencyKey: idem,
			});
		}

		const body: Record<string, unknown> = {
			model: slug,
			prompt: cleanPrompt,
		};
		if (params.mode) body.mode = params.mode;
		if (params.resolution) body.resolution = params.resolution;
		if (params.duration) body.duration = Number(params.duration);
		if (params.aspectRatio) body.aspect_ratio = params.aspectRatio;
		if (params.imageUrl) {
			if (params.imageUrl.startsWith('data:')) body.image_base64 = params.imageUrl;
			else body.image_url = params.imageUrl;
		}
		if (params.lastImageUrl) {
			if (params.lastImageUrl.startsWith('data:')) body.last_image_base64 = params.lastImageUrl;
			else body.last_image_url = params.lastImageUrl;
		}
		return this.request('POST', '/api/v3/generations', { body, idempotencyKey: idem });
	}

	async swapVideo(params: {
		videoUrl: string;
		refImageUrls: string[];
		mode?: string;
		target?: string;
		prompt?: string;
		resolution?: string;
		duration?: number;
		ratio?: string;
		generateAudio?: boolean;
		seed?: number;
		idempotencyKey?: string;
	}): Promise<Record<string, unknown>> {
		if (!params.videoUrl?.trim()) {
			throw new Error('Source Video URL or Source Video Binary Property is required for video swap.');
		}
		if (!params.refImageUrls || params.refImageUrls.length < 1 || params.refImageUrls.length > 4) {
			throw new Error('Provide between 1 and 4 reference images (Reference Image URL(s) or Binary Property).');
		}
		const refMode = params.mode || 'object_swap';
		const content: Array<Record<string, unknown>> = [];
		if (params.prompt?.trim()) content.push({ type: 'text', text: params.prompt.trim() });
		content.push({ type: 'video_url', video_url: { url: params.videoUrl }, role: 'reference_video' });
		for (const u of params.refImageUrls) {
			content.push({ type: 'image_url', image_url: { url: u }, role: 'reference_image' });
		}
		const body: Record<string, unknown> = {
			model: 'h3-pro',
			reference_mode: refMode,
			content,
			resolution: (params.resolution || '480p').toLowerCase(),
			duration: Number(params.duration ?? 5),
			ratio: params.ratio || '16:9',
			generate_audio: params.generateAudio ?? true,
			seed: Number(params.seed ?? -1),
		};
		if (refMode !== 'character_swap' && params.target?.trim()) {
			body.reference_target = params.target.trim().slice(0, 200);
		}
		return this.request('POST', '/api/v3/contents/generations/tasks', {
			body,
			idempotencyKey: this.makeIdempotencyKey(params.idempotencyKey),
		});
	}

	async referenceVideo(params: {
		videoUrls?: string[];
		refImageUrls?: string[];
		prompt: string;
		resolution?: string;
		duration?: number;
		ratio?: string;
		generateAudio?: boolean;
		seed?: number;
		idempotencyKey?: string;
	}): Promise<Record<string, unknown>> {
		const cleanPrompt = String(params.prompt || '').trim();
		if (!cleanPrompt) throw new Error('Prompt is required for Reference to Video.');
		const content: Array<Record<string, unknown>> = [{ type: 'text', text: cleanPrompt }];
		for (const v of params.videoUrls ?? []) {
			content.push({ type: 'video_url', video_url: { url: v }, role: 'reference_video' });
		}
		for (const i of params.refImageUrls ?? []) {
			content.push({ type: 'image_url', image_url: { url: i }, role: 'reference_image' });
		}
		return this.request('POST', '/api/v3/contents/generations/tasks', {
			body: {
				model: 'h3-pro',
				reference_mode: 'standard',
				content,
				resolution: (params.resolution || '480p').toLowerCase(),
				duration: Number(params.duration ?? 5),
				ratio: params.ratio || '16:9',
				generate_audio: params.generateAudio ?? true,
				seed: Number(params.seed ?? -1),
			},
			idempotencyKey: this.makeIdempotencyKey(params.idempotencyKey),
		});
	}

	async generateImage(params: {
		model: string;
		prompt: string;
		size?: string;
		aspectRatio?: string;
		resolution?: string;
		referenceImage?: string;
		seed?: number;
		idempotencyKey?: string;
	}): Promise<Record<string, unknown>> {
		const slug = String(params.model || '').trim();
		const cleanPrompt = String(params.prompt || '').trim();
		if (!slug) throw new Error('Model is required.');
		if (!cleanPrompt) throw new Error('Prompt is required for image generation.');
		const idem = this.makeIdempotencyKey(params.idempotencyKey);
		if (NATIVE_IMAGE_MODELS.has(slug)) {
			const body: Record<string, unknown> = {
				model: 'h3-image',
				prompt: cleanPrompt,
				size: params.size || '1k-square',
				output_format: 'png',
			};
			if (params.seed !== undefined && params.seed >= 0) body.seed = params.seed;
			if (params.referenceImage) body.reference_image = params.referenceImage;
			return this.request('POST', '/api/v3/images/generations', { body, idempotencyKey: idem });
		}
		const body: Record<string, unknown> = {
			model: slug,
			prompt: cleanPrompt,
		};
		if (params.aspectRatio) body.aspect_ratio = params.aspectRatio;
		if (params.resolution) body.resolution = params.resolution;
		if (params.referenceImage) {
			if (params.referenceImage.startsWith('data:')) body.image_base64 = params.referenceImage;
			else body.image_url = params.referenceImage;
		}
		return this.request('POST', '/api/v3/generations', { body, idempotencyKey: idem });
	}

	async getTask(taskId: string): Promise<Record<string, unknown>> {
		const kind = detectTaskKind(taskId);
		if (kind === 'ark') return this.request('GET', `/api/v3/contents/generations/tasks/${encodeURIComponent(taskId)}`);
		if (kind === 'router') return this.request('GET', `/api/v3/generations/${encodeURIComponent(taskId)}`);
		return this.request('GET', `/api/v3/images/tasks/${encodeURIComponent(taskId)}`);
	}

	async cancelTask(taskId: string): Promise<Record<string, unknown>> {
		const kind = detectTaskKind(taskId);
		if (kind === 'ark') return this.request('DELETE', `/api/v3/contents/generations/tasks/${encodeURIComponent(taskId)}`);
		if (kind === 'router') return this.request('POST', `/api/v3/generations/${encodeURIComponent(taskId)}/cancel`);
		return this.request('POST', `/api/v3/images/tasks/${encodeURIComponent(taskId)}/cancel`);
	}

	async waitForTask(
		taskId: string,
		opts: { pollIntervalMs?: number; timeoutMs?: number; maxConsecutiveErrors?: number } = {},
	): Promise<Record<string, unknown>> {
		const pollMs = Math.max(50, opts.pollIntervalMs ?? 3000);
		const timeoutMs = Math.max(1000, opts.timeoutMs ?? 600_000);
		const maxConsecutiveErrors = Math.max(0, opts.maxConsecutiveErrors ?? 4);
		const start = Date.now();
		let consecutiveErrors = 0;

		while (true) {
			const result = await attemptRequest(() => this.getTask(taskId));
			if (!result.ok) {
				const err = result.error;
				const retryable = err instanceof FablunApiError && err.retryable;
				if (retryable && consecutiveErrors < maxConsecutiveErrors && Date.now() - start < timeoutMs) {
					consecutiveErrors += 1;
					const backoff = Math.min(1000 * 2 ** consecutiveErrors, 10_000);
					await this.sleepImpl(backoff);
					continue;
				}
				throw err;
			}
			const task = result.value;
			consecutiveErrors = 0;

			if (TERMINAL_STATUSES.has(String(task.status || ''))) return task;
			const elapsed = Date.now() - start;
			if (elapsed >= timeoutMs) {
				throw new FablunApiError(
					`Timed out after ${Math.round(timeoutMs / 1000)}s waiting for task ${taskId} (status=${String(task.status || '')}). ` +
						`Check or cancel at ${this.baseUrl}/console.`,
					{ status: 408, code: 'task_timeout', requestId: taskId, actionUrl: `${this.baseUrl}/console` },
				);
			}
			const suggestedMs = task.poll_after_seconds ? Number(task.poll_after_seconds) * 1000 : pollMs;
			const waitMs = Math.max(50, Math.min(suggestedMs, Math.max(50, timeoutMs - elapsed)));
			await this.sleepImpl(waitMs);
		}
	}

	resolveDownloadUrl(taskId: string, task: Record<string, unknown>): string | null {
		const kind = detectTaskKind(taskId);
		if (kind === 'router') {
			const direct =
				(typeof task.video_url === 'string' && task.video_url) ||
				(typeof task.image_url === 'string' && task.image_url) ||
				(typeof task.media_url === 'string' && task.media_url) ||
				'';
			return direct || `${this.baseUrl}/api/v3/generations/${encodeURIComponent(taskId)}/media`;
		}
		if (kind === 'ark') return ((task.content as Record<string, unknown> | undefined)?.video_url as string) || null;
		return (task.image_url as string) || null;
	}

	normalizeTaskOutput(
		taskId: string,
		task: Record<string, unknown>,
		meta: {
			resource: 'video' | 'image';
			model: string;
			resolution?: string;
			duration?: number;
			elapsedSeconds: number;
		},
	): Record<string, unknown> {
		const status = String(task.status || 'unknown');
		const mediaUrl = status === 'succeeded' ? this.resolveDownloadUrl(taskId, task) : null;
		let estimatedCostUsd: number | null = null;
		if (typeof task.cost_usd === 'number') {
			estimatedCostUsd = task.cost_usd;
		} else if (typeof task.actual_cost_usd === 'number') {
			estimatedCostUsd = task.actual_cost_usd;
		} else if (typeof task.estimated_usd === 'number') {
			estimatedCostUsd = task.estimated_usd;
		} else if (typeof task.cost_micros === 'number') {
			estimatedCostUsd = Number((task.cost_micros / 1_000_000).toFixed(6));
		} else if (NATIVE_VIDEO_MODELS.has(meta.model)) {
			const rate = H3_PRO_RATES_USD_PER_SEC[(meta.resolution || '480p').toLowerCase()];
			if (rate && meta.duration) {
				estimatedCostUsd = Number((rate * meta.duration).toFixed(4));
			}
		}

		return {
			...task,
			taskId,
			status,
			model: String(task.model || meta.model),
			mediaUrl,
			videoUrl: meta.resource === 'video' ? mediaUrl : null,
			imageUrl: meta.resource === 'image' ? mediaUrl : null,
			elapsedSeconds: Number(meta.elapsedSeconds.toFixed(2)),
			estimatedCostUsd,
			consoleUrl: `${this.baseUrl}/console`,
		};
	}

	assertTaskSucceeded(taskId: string, task: Record<string, unknown>): void {
		if (task.status === 'succeeded') return;
		const error = task.error as Record<string, unknown> | string | undefined;
		const detail = typeof error === 'object' && error ? String(error.message || '') : String(error || '');
		throw new FablunApiError(
			`Fablun task ${taskId} ended with status "${String(task.status || 'failed')}"` +
				`${detail ? `: ${detail}` : ''}. Failed or cancelled tasks are 100% auto-refunded.`,
			{ status: 500, code: 'task_failed', requestId: taskId, actionUrl: `${this.baseUrl}/console` },
		);
	}

	async downloadBinary(
		taskId: string,
		task: Record<string, unknown>,
	): Promise<{ buffer: Buffer; contentType: string; url: string }> {
		this.requireKey();
		this.assertTaskSucceeded(taskId, task);
		const mediaUrl = this.resolveDownloadUrl(taskId, task);
		if (!mediaUrl) {
			throw new FablunApiError(`No media URL available for ${taskId}.`, { code: 'missing_media', requestId: taskId });
		}
		const headers: Record<string, string> = { 'User-Agent': USER_AGENT };
		if (mediaUrl.startsWith(`${this.baseUrl}/api/`)) {
			headers.Authorization = `Bearer ${this.apiKey}`;
		}

		let attempt = 0;
		while (true) {
			const result = await attemptRequest(() => this.httpRequestImpl({
				method: 'GET',
				url: mediaUrl,
				headers,
				encoding: 'arraybuffer',
				timeoutMs: Math.max(this.requestTimeoutMs, 120_000),
			}));
			if (!result.ok) {
				if (attempt < this.maxRetries) {
					attempt += 1;
					await this.sleepImpl(Math.min(1000 * 2 ** (attempt - 1), 8000));
					continue;
				}
				const { error } = result;
				const detail = error instanceof Error ? error.message : String(error);
				throw new FablunApiError(`Network error downloading media for ${taskId}: ${detail}`, {
					code: 'download_network_error',
					requestId: taskId,
					retryable: true,
				});
			}
			const res = result.value;
			const status = Number(res.statusCode || 0);
			if (RETRYABLE_HTTP_STATUSES.has(status) && attempt < this.maxRetries) {
				attempt += 1;
				await this.sleepImpl(Math.min(1000 * 2 ** (attempt - 1), 8000));
				continue;
			}
			if (status < 200 || status >= 300) {
				throw new FablunApiError(`Failed downloading media for ${taskId}: HTTP ${status}`, {
					status,
					code: 'download_failed',
					requestId: taskId,
				});
			}

			const ct =
				getHeaderCaseInsensitive(res.headers, 'content-type') ||
				(detectTaskKind(taskId) === 'image' ? 'image/png' : 'video/mp4');
			return {
				buffer: responseBodyToBuffer(res.body),
				contentType: ct,
				url: mediaUrl,
			};
		}
	}
}
