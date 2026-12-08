import crypto from 'node:crypto';

export const DEFAULT_BASE_URL = 'https://fablun.com';
export const USER_AGENT = 'n8n-nodes-fablun/0.1.0';
export const TERMINAL_STATUSES = new Set(['succeeded', 'failed', 'cancelled', 'expired']);
export const NATIVE_VIDEO_MODELS = new Set(['h3-pro', 'h3-standard']);
export const NATIVE_IMAGE_MODELS = new Set(['h3-image']);
export const H3_PRO_RATES_USD_PER_SEC: Record<string, number> = { '480p': 0.025, '720p': 0.052 };

export class FablunApiError extends Error {
	status: number;
	code: string;
	requestId: string;
	topupUrl: string | null;

	constructor(
		message: string,
		opts: { status?: number; code?: string; requestId?: string; topupUrl?: string | null } = {},
	) {
		super(message);
		this.name = 'FablunApiError';
		this.status = opts.status ?? 0;
		this.code = opts.code ?? 'api_error';
		this.requestId = opts.requestId ?? '';
		this.topupUrl = opts.topupUrl ?? null;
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

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface FablunClientOptions {
	apiKey: string;
	baseUrl?: string;
	fetchImpl?: typeof fetch;
	maxRetries?: number;
}

export class FablunClient {
	apiKey: string;
	baseUrl: string;
	fetchImpl: typeof fetch;
	maxRetries: number;
	private uploadCache = new Map<string, { url: string; expiresAt: number }>();

	constructor(options: FablunClientOptions) {
		this.apiKey = String(options.apiKey || '').trim();
		const cleanBase = String(options.baseUrl || DEFAULT_BASE_URL)
			.trim()
			.replace(/\/+$/, '')
			.replace(/\/api\/v3$/, '');
		this.baseUrl = cleanBase || DEFAULT_BASE_URL;
		this.fetchImpl = options.fetchImpl ?? fetch;
		this.maxRetries = options.maxRetries ?? 2;
	}

	requireKey(): void {
		if (!this.apiKey) {
			throw new FablunApiError(
				'Missing Fablun API key. Configure Fablun API credentials (includes $1.00 free H3 Pro credit on signup).',
				{ status: 401, code: 'missing_api_key' },
			);
		}
	}

	private makeIdempotencyKey(provided?: string): string {
		if (provided && /^[A-Za-z0-9_.:-]{1,128}$/.test(provided.trim())) {
			return provided.trim();
		}
		return `n8n-${crypto.randomUUID()}`;
	}

	async request<T = Record<string, unknown>>(
		method: string,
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
			const qs = new URLSearchParams();
			for (const [k, v] of Object.entries(opts.query)) {
				if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
			}
			const qstr = qs.toString();
			if (qstr) url += (url.includes('?') ? '&' : '?') + qstr;
		}

		const headers: Record<string, string> = {
			Accept: 'application/json',
			'User-Agent': USER_AGENT,
		};
		if (requireAuth && this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
		if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
		if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;

		const rawBody = opts.body !== undefined ? JSON.stringify(opts.body) : undefined;
		let attempt = 0;

		while (true) {
			const res = await this.fetchImpl(url, { method, headers, body: rawBody });
			const retryRaw = res.headers?.get?.('retry-after');
			const retryAfter = retryRaw ? Number(retryRaw) : NaN;

			if ((res.status === 429 || res.status === 502 || res.status === 503) && attempt < this.maxRetries) {
				attempt += 1;
				const delayMs =
					Number.isFinite(retryAfter) && retryAfter > 0
						? Math.min(retryAfter * 1000, 10_000)
						: Math.min(1000 * 2 ** (attempt - 1), 8000);
				await sleep(delayMs);
				continue;
			}

			const text = await res.text();
			let parsed: Record<string, unknown> | null = null;
			try {
				parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
			} catch {
				parsed = null;
			}

			if (!res.ok) {
				const errObj = ((parsed?.error as Record<string, unknown>) || parsed || {}) as Record<string, unknown>;
				let message = String(errObj.message || errObj.detail || (text ? text.slice(0, 300) : `HTTP ${res.status}`));
				const code = String(errObj.code || `http_${res.status}`);
				const requestId = String(errObj.request_id || res.headers?.get?.('x-request-id') || '');
				const is402 = res.status === 402;
				const topupUrl = is402 ? `${this.baseUrl}/topup` : null;
				if (is402 && !apiPath.includes('/contents/generations/')) {
					message += ` (Note: $1.00 free signup credit covers h3-pro only; top up from $5 at ${topupUrl} to unlock all models.)`;
				} else if (is402) {
					message += ` (Top up at ${topupUrl} to continue.)`;
				}
				throw new FablunApiError(message, { status: res.status, code, requestId, topupUrl });
			}

			return (parsed ?? {}) as T;
		}
	}

	async uploadMedia(buffer: Buffer, filename: string, mime: string): Promise<{ url: string; cached: boolean }> {
		this.requireKey();
		const sha = crypto.createHash('sha256').update(buffer).digest('hex');
		const keyFp = crypto.createHash('sha256').update(this.apiKey).digest('hex').slice(0, 12);
		const cacheKey = `${this.baseUrl}|${keyFp}|${sha}`;
		const cached = this.uploadCache.get(cacheKey);
		if (cached && cached.expiresAt > Date.now()) {
			return { url: cached.url, cached: true };
		}

		const url = `${this.baseUrl}/api/v3/uploads`;
		let attempt = 0;

		while (true) {
			const form = new FormData();
			form.append('file', new Blob([new Uint8Array(buffer)], { type: mime }), filename);
			const res = await this.fetchImpl(url, {
				method: 'POST',
				headers: {
					Accept: 'application/json',
					Authorization: `Bearer ${this.apiKey}`,
					'User-Agent': USER_AGENT,
				},
				body: form,
			});
			if ((res.status === 429 || res.status === 502 || res.status === 503) && attempt < this.maxRetries) {
				attempt += 1;
				await sleep(Math.min(1000 * 2 ** (attempt - 1), 8000));
				continue;
			}
			const text = await res.text();
			const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
			if (!res.ok) {
				const errObj = (json.error as Record<string, unknown>) || json;
				throw new FablunApiError(String(errObj.message || `HTTP ${res.status}`), { status: res.status });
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
		const idem = this.makeIdempotencyKey(params.idempotencyKey);
		if (NATIVE_VIDEO_MODELS.has(slug)) {
			const content: Array<Record<string, unknown>> = [{ type: 'text', text: params.prompt }];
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
			prompt: params.prompt,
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
		const content: Array<Record<string, unknown>> = [{ type: 'text', text: params.prompt }];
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
		const idem = this.makeIdempotencyKey(params.idempotencyKey);
		if (NATIVE_IMAGE_MODELS.has(slug)) {
			const body: Record<string, unknown> = {
				model: 'h3-image',
				prompt: params.prompt,
				size: params.size || '1k-square',
				output_format: 'png',
			};
			if (params.seed !== undefined && params.seed >= 0) body.seed = params.seed;
			if (params.referenceImage) body.reference_image = params.referenceImage;
			return this.request('POST', '/api/v3/images/generations', { body, idempotencyKey: idem });
		}
		const body: Record<string, unknown> = {
			model: slug,
			prompt: params.prompt,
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
		opts: { pollIntervalMs?: number; timeoutMs?: number } = {},
	): Promise<Record<string, unknown>> {
		const pollMs = opts.pollIntervalMs ?? 3000;
		const timeoutMs = opts.timeoutMs ?? 900_000;
		const start = Date.now();
		while (true) {
			const task = await this.getTask(taskId);
			if (TERMINAL_STATUSES.has(String(task.status || ''))) return task;
			if (Date.now() - start >= timeoutMs) {
				throw new Error(`Timed out waiting for task ${taskId} (status=${String(task.status || '')}).`);
			}
			const waitMs = Math.max(50, Number(task.poll_after_seconds ? Number(task.poll_after_seconds) * 1000 : pollMs));
			await sleep(waitMs);
		}
	}

	resolveDownloadUrl(taskId: string, task: Record<string, unknown>): string | null {
		const kind = detectTaskKind(taskId);
		if (kind === 'router') return `${this.baseUrl}/api/v3/generations/${encodeURIComponent(taskId)}/media`;
		if (kind === 'ark') return ((task.content as Record<string, unknown> | undefined)?.video_url as string) || null;
		return (task.image_url as string) || null;
	}

	async downloadBinary(taskId: string, task: Record<string, unknown>): Promise<{ buffer: Buffer; contentType: string; url: string }> {
		this.requireKey();
		if (task.status !== 'succeeded') {
			throw new FablunApiError(`Task ${taskId} did not succeed (status=${String(task.status || '')}).`, {
				code: 'task_failed',
				requestId: taskId,
			});
		}
		const mediaUrl = this.resolveDownloadUrl(taskId, task);
		if (!mediaUrl) {
			throw new FablunApiError(`No media URL available for ${taskId}.`, { code: 'missing_media' });
		}
		const headers: Record<string, string> = { 'User-Agent': USER_AGENT };
		if (mediaUrl.startsWith(this.baseUrl)) headers.Authorization = `Bearer ${this.apiKey}`;
		const res = await this.fetchImpl(mediaUrl, { headers });
		if (!res.ok) {
			throw new FablunApiError(`Failed downloading media for ${taskId}: HTTP ${res.status}`, { status: res.status });
		}
		const ab = await res.arrayBuffer();
		return {
			buffer: Buffer.from(ab),
			contentType: res.headers?.get?.('content-type') || (detectTaskKind(taskId) === 'image' ? 'image/png' : 'video/mp4'),
			url: mediaUrl,
		};
	}
}
