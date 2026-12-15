import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

import { FablunApiError, FablunClient } from './fablunClient';
import type { FablunHttpResponse, FablunHttpTransport } from './fablunClient';

async function resolveMediaInput(
	ctx: IExecuteFunctions,
	client: FablunClient,
	itemIndex: number,
	value: string,
	binaryPropertyName: string,
	defaultFilename: string,
	defaultMime: string,
): Promise<string> {
	const trimmed = String(value || '').trim();
	if (trimmed) {
		if (trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
			return trimmed;
		}
		throw new Error(
			`Expected a public https:// URL (or data: URI), or leave blank and provide a Binary Property name (got "${trimmed}").`,
		);
	}
	const prop = String(binaryPropertyName || '').trim();
	if (prop) {
		const bin = ctx.helpers.assertBinaryData(itemIndex, prop);
		const buf = await ctx.helpers.getBinaryDataBuffer(itemIndex, prop);
		const uploaded = await client.uploadMedia(
			buf,
			bin.fileName || defaultFilename,
			bin.mimeType || defaultMime,
		);
		return uploaded.url;
	}
	return '';
}

function createN8nTransport(ctx: IExecuteFunctions): FablunHttpTransport {
	return async (req): Promise<FablunHttpResponse> => {
		const options: IHttpRequestOptions = {
			method: req.method,
			url: req.url,
			headers: req.headers as IDataObject | undefined,
			body: req.body as IHttpRequestOptions['body'],
			encoding: req.encoding === 'arraybuffer' ? 'arraybuffer' : 'text',
			json: false,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
			timeout: req.timeoutMs ?? 60_000,
			sendCredentialsOnCrossOriginRedirect: false,
		};
		const res = (await ctx.helpers.httpRequest(options)) as {
			statusCode?: number;
			headers?: Record<string, string | string[] | undefined>;
			body?: unknown;
		};
		return {
			statusCode: Number(res.statusCode ?? 0),
			headers: res.headers ?? {},
			body: res.body,
		};
	};
}

export class Fablun implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Fablun',
		name: 'fablun',
		icon: 'file:fablun.svg',
		group: ['transform'],
		version: 1,
		usableAsTool: true,
		subtitle: '={{$parameter["resource"] + ": " + $parameter["operation"]}}',
		description:
			'Run $0.025/s ($0.125/5s) H3 Pro Object/Character Video Swap and generate AI videos & images across 19+ models via Fablun API',
		defaults: {
			name: 'Fablun',
		},
		inputs: ['main'] as INodeTypeDescription['inputs'],
		outputs: ['main'] as INodeTypeDescription['outputs'],
		credentials: [
			{
				name: 'fablunApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Account & Catalog', value: 'account' },
					{ name: 'Image', value: 'image' },
					{ name: 'Task', value: 'task' },
					{ name: 'Video', value: 'video' },
				],
				default: 'video',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['video'] } },
				options: [
					{
						name: 'Generate Video',
						value: 'generate',
						description: 'Generate video from text, first frame, or first+last frames across 19+ models',
						action: 'Generate video',
					},
					{
						name: 'Reference to Video (H3 Pro)',
						value: 'reference',
						description: 'Multi-reference video remix with up to 2 videos and 4 images',
						action: 'Generate reference video',
					},
					{
						name: 'Swap Product / Character (H3 Pro)',
						value: 'swap',
						description: 'Replace products or characters in real MP4 footage at $0.025/s ($0.125/5s)',
						action: 'Swap object or character in video',
					},
				],
				default: 'swap',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['image'] } },
				options: [
					{
						name: 'Generate Image',
						value: 'generate',
						description: 'Generate or edit images across FLUX 3, GPT Image 2, H3 Image, Nano Banana, and Seedream',
						action: 'Generate image',
					},
				],
				default: 'generate',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['task'] } },
				options: [
					{
						name: 'Cancel Task',
						value: 'cancel',
						description: 'Cancel a queued or running task for 100% automatic USD refund',
						action: 'Cancel task',
					},
					{
						name: 'Get Status',
						value: 'getStatus',
						description: 'Poll the status and output media URL of an existing Fablun task',
						action: 'Get task status',
					},
				],
				default: 'getStatus',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['account'] } },
				options: [
					{
						name: 'Get Balance',
						value: 'getBalance',
						description: 'Check current pay-as-you-go USD balance',
						action: 'Get USD balance',
					},
					{
						name: 'List Models',
						value: 'listModels',
						description: 'List all live Fablun video & image models with USD rates',
						action: 'List available models',
					},
					{
						name: 'Quote Cost (USD)',
						value: 'quote',
						description: 'Preview exact USD generation cost before running batch jobs',
						action: 'Quote generation cost',
					},
				],
				default: 'listModels',
			},

			// Shared Model Picker
			{
				displayName: 'Model',
				name: 'model',
				type: 'string',
				default: 'h3-pro',
				displayOptions: {
					show: { resource: ['video', 'image', 'account'], operation: ['generate', 'quote'] },
				},
				description:
					'Model slug (e.g. h3-pro, h3-max, h3-max-turbo, magi-2, seedance-2.5, kling-4.0, veo-3.1, h3-image, flux-3, gpt-image-2, nano-banana-pro)',
			},
			{
				displayName: 'Prompt',
				name: 'prompt',
				type: 'string',
				typeOptions: { rows: 3 },
				default: '',
				displayOptions: {
					show: {
						resource: ['video', 'image', 'account'],
						operation: ['generate', 'swap', 'reference', 'quote'],
					},
				},
				description: 'Visual prompt or swap instruction (reference uploaded images as &lt;Picture 1&gt;..&lt;Picture 4&gt;)',
			},

			// Swap parameters
			{
				displayName: 'Swap Mode',
				name: 'swapMode',
				type: 'options',
				displayOptions: { show: { resource: ['video'], operation: ['swap'] } },
				options: [
					{ name: 'Character Swap', value: 'character_swap' },
					{ name: 'Object / Product Swap', value: 'object_swap' },
					{ name: 'Preserve Scene (Custom Reference)', value: 'preserve_scene' },
				],
				default: 'object_swap',
				description: 'Object/Product Swap for e-commerce SKUs, or Character Swap to replace the performer while locking motion',
			},
			{
				displayName: 'Target Object',
				name: 'target',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['video'], operation: ['swap'] } },
				description: 'Object in the source video to replace (e.g. "earbuds case" or "handheld bottle"; optional for Character Swap)',
			},
			{
				displayName: 'Source Video URL',
				name: 'videoUrl',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['video'], operation: ['swap', 'reference'] } },
				description: 'Public https:// MP4 URL, or leave blank and set Source Video Binary Property',
			},
			{
				displayName: 'Source Video Binary Property',
				name: 'videoBinaryProperty',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['video'], operation: ['swap', 'reference'] } },
				description: 'Optional input binary property name (e.g. "data") containing MP4 bytes to auto-upload via /api/v3/uploads',
			},
			{
				displayName: 'Reference Image URL(s)',
				name: 'refImageUrls',
				type: 'string',
				default: '',
				displayOptions: {
					show: { resource: ['video', 'image'], operation: ['swap', 'reference', 'generate'] },
				},
				description: 'Comma-separated https:// URLs (or data URI) for product/character references or first frame',
			},
			{
				displayName: 'Reference Image Binary Property',
				name: 'refBinaryProperty',
				type: 'string',
				default: '',
				displayOptions: {
					show: { resource: ['video', 'image'], operation: ['swap', 'reference', 'generate'] },
				},
				description: 'Optional input binary property containing PNG/JPEG/WebP image to auto-upload',
			},
			{
				displayName: 'Last Frame Image URL',
				name: 'lastImageUrl',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['video'], operation: ['generate'] } },
				description: 'Optional https:// URL or data URI for ending keyframe transition',
			},
			{
				displayName: 'Last Frame Binary Property',
				name: 'lastImageBinaryProperty',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['video'], operation: ['generate'] } },
				description: 'Optional input binary property containing ending keyframe PNG/JPEG/WebP',
			},

			// Generation specs
			{
				displayName: 'Resolution',
				name: 'resolution',
				type: 'string',
				default: '480p',
				displayOptions: {
					show: {
						resource: ['video', 'image', 'account'],
						operation: ['generate', 'swap', 'reference', 'quote'],
					},
				},
				description: 'H3 Pro: 480p ($0.025/s) or 720p ($0.052/s). Router models: 720P, 768P, 1080P, 1K, 2K, 4K.',
			},
			{
				displayName: 'Duration (Seconds)',
				name: 'duration',
				type: 'number',
				default: 5,
				displayOptions: {
					show: { resource: ['video', 'account'], operation: ['generate', 'swap', 'reference', 'quote'] },
				},
				description: 'Video clip duration in seconds (H3 Pro supports 5, 10, or 12 seconds)',
			},
			{
				displayName: 'Aspect Ratio',
				name: 'aspectRatio',
				type: 'string',
				default: '16:9',
				displayOptions: {
					show: {
						resource: ['video', 'image', 'account'],
						operation: ['generate', 'swap', 'reference', 'quote'],
					},
				},
				description: 'Output aspect ratio (e.g. 9:16 for TikTok/Reels, 16:9 for landscape, 1:1, or adaptive)',
			},
			{
				displayName: 'Image Size (H3 Image)',
				name: 'size',
				type: 'string',
				default: '1k-square',
				displayOptions: { show: { resource: ['image'], operation: ['generate'] } },
				description: 'Native H3 Image preset (1k-square, 2k-square, 4k-square, 1k-landscape, 1k-portrait)',
			},
			{
				displayName: 'Generate Audio',
				name: 'generateAudio',
				type: 'boolean',
				default: true,
				displayOptions: { show: { resource: ['video'], operation: ['generate', 'swap', 'reference'] } },
				description: 'Whether to preserve or synthesize synchronized native audio',
			},
			{
				displayName: 'Task ID',
				name: 'taskId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { resource: ['task'], operation: ['getStatus', 'cancel'] } },
				description: 'Fablun task ID starting with cgt-, gen_, or img_',
			},
			{
				displayName: 'Wait for Completion',
				name: 'waitForCompletion',
				type: 'boolean',
				default: true,
				displayOptions: {
					show: { resource: ['video', 'image'], operation: ['generate', 'swap', 'reference'] },
				},
				description: 'Whether to poll asynchronously until the video/image finishes (25s-120s typical)',
			},
			{
				displayName: 'Download Binary Output',
				name: 'downloadBinary',
				type: 'boolean',
				default: true,
				displayOptions: {
					show: {
						resource: ['video', 'image'],
						operation: ['generate', 'swap', 'reference'],
						waitForCompletion: [true],
					},
				},
				description: 'Whether to attach the completed MP4/PNG as n8n binary data alongside normalized JSON fields',
			},
			{
				displayName: 'Additional Options',
				name: 'additionalOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: {
					show: { resource: ['video', 'image'], operation: ['generate', 'swap', 'reference'] },
				},
				options: [
					{
						displayName: 'Binary Output Property',
						name: 'binaryOutputProperty',
						type: 'string',
						default: 'data',
						description: 'Binary property name to store the downloaded MP4/PNG file',
					},
					{
						displayName: 'Fail on Remote Task Error',
						name: 'failOnTaskError',
						type: 'boolean',
						default: true,
						description: 'Whether to throw an error if the remote Fablun task ends in failed/cancelled/expired (supports Retry On Fail & Continue On Fail)',
					},
					{
						displayName: 'Idempotency Key',
						name: 'idempotencyKey',
						type: 'string',
						default: '',
						description: 'Optional deduplication key (e.g. sku-{{$json.sku_id}}-{{$execution.id}}) to prevent double-billing on retries',
					},
					{
						displayName: 'Poll Interval (Seconds)',
						name: 'pollIntervalSeconds',
						type: 'number',
						typeOptions: { minValue: 1, maxValue: 30 },
						default: 3,
						description: 'Seconds between status checks while waiting for async render completion',
					},
					{
						displayName: 'Seed',
						name: 'seed',
						type: 'number',
						default: -1,
						description: 'Deterministic random seed (-1 for random)',
					},
					{
						displayName: 'Timeout (Seconds)',
						name: 'timeoutSeconds',
						type: 'number',
						typeOptions: { minValue: 30, maxValue: 1800 },
						default: 600,
						description: 'Maximum seconds to wait for completion before timing out',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		const creds = await this.getCredentials('fablunApi');
		const client = new FablunClient({
			apiKey: String(creds.apiKey || ''),
			baseUrl: String(creds.baseUrl || 'https://fablun.com'),
			httpRequestImpl: createN8nTransport(this),
		});

		for (let i = 0; i < items.length; i += 1) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;

				if (resource === 'account') {
					if (operation === 'listModels') {
						const res = await client.listModels();
						returnData.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'getBalance') {
						const res = await client.getBalance();
						returnData.push({ json: res as IDataObject, pairedItem: { item: i } });
					} else if (operation === 'quote') {
						const res = await client.quote({
							model: this.getNodeParameter('model', i) as string,
							resolution: this.getNodeParameter('resolution', i, '') as string,
							duration: this.getNodeParameter('duration', i, 5) as number,
							aspectRatio: this.getNodeParameter('aspectRatio', i, '16:9') as string,
							prompt: this.getNodeParameter('prompt', i, '') as string,
						});
						returnData.push({ json: res as IDataObject, pairedItem: { item: i } });
					}
					continue;
				}

				if (resource === 'task') {
					const taskId = this.getNodeParameter('taskId', i) as string;
					const res =
						operation === 'cancel' ? await client.cancelTask(taskId) : await client.getTask(taskId);
					returnData.push({ json: res as IDataObject, pairedItem: { item: i } });
					continue;
				}

				const startedAt = Date.now();
				const extra = (this.getNodeParameter('additionalOptions', i, {}) || {}) as {
					pollIntervalSeconds?: number;
					timeoutSeconds?: number;
					seed?: number;
					idempotencyKey?: string;
					binaryOutputProperty?: string;
					failOnTaskError?: boolean;
				};
				const seed = typeof extra.seed === 'number' ? extra.seed : -1;
				const idempotencyKey = extra.idempotencyKey?.trim() || undefined;
				const pollIntervalMs = Math.max(1, Number(extra.pollIntervalSeconds ?? 3)) * 1000;
				const timeoutMs = Math.max(30, Number(extra.timeoutSeconds ?? 600)) * 1000;
				const binaryOutputProperty = (extra.binaryOutputProperty || 'data').trim() || 'data';
				const failOnTaskError = extra.failOnTaskError !== false;

				let created: Record<string, unknown>;
				let effectiveModel = 'h3-pro';
				let effectiveResolution = this.getNodeParameter('resolution', i, '480p') as string;
				let effectiveDuration: number | undefined = undefined;

				if (resource === 'video' && operation === 'swap') {
					effectiveModel = 'h3-pro';
					effectiveDuration = this.getNodeParameter('duration', i, 5) as number;
					const videoUrl = await resolveMediaInput(
						this,
						client,
						i,
						this.getNodeParameter('videoUrl', i, '') as string,
						this.getNodeParameter('videoBinaryProperty', i, '') as string,
						'source.mp4',
						'video/mp4',
					);
					const rawRefs = (this.getNodeParameter('refImageUrls', i, '') as string)
						.split(',')
						.map((s) => s.trim())
						.filter(Boolean);
					const refBin = await resolveMediaInput(
						this,
						client,
						i,
						'',
						this.getNodeParameter('refBinaryProperty', i, '') as string,
						'ref.png',
						'image/png',
					);
					if (refBin) rawRefs.push(refBin);

					created = await client.swapVideo({
						videoUrl,
						refImageUrls: rawRefs,
						mode: this.getNodeParameter('swapMode', i, 'object_swap') as string,
						target: this.getNodeParameter('target', i, '') as string,
						prompt: this.getNodeParameter('prompt', i, '') as string,
						resolution: effectiveResolution,
						duration: effectiveDuration,
						ratio: this.getNodeParameter('aspectRatio', i, '16:9') as string,
						generateAudio: this.getNodeParameter('generateAudio', i, true) as boolean,
						seed,
						idempotencyKey,
					});
				} else if (resource === 'video' && operation === 'reference') {
					effectiveModel = 'h3-pro';
					effectiveDuration = this.getNodeParameter('duration', i, 5) as number;
					const videoUrl = await resolveMediaInput(
						this,
						client,
						i,
						this.getNodeParameter('videoUrl', i, '') as string,
						this.getNodeParameter('videoBinaryProperty', i, '') as string,
						'source.mp4',
						'video/mp4',
					);
					const rawRefs = (this.getNodeParameter('refImageUrls', i, '') as string)
						.split(',')
						.map((s) => s.trim())
						.filter(Boolean);
					const refBin = await resolveMediaInput(
						this,
						client,
						i,
						'',
						this.getNodeParameter('refBinaryProperty', i, '') as string,
						'ref.png',
						'image/png',
					);
					if (refBin) rawRefs.push(refBin);

					created = await client.referenceVideo({
						videoUrls: videoUrl ? [videoUrl] : [],
						refImageUrls: rawRefs,
						prompt: this.getNodeParameter('prompt', i, '') as string,
						resolution: effectiveResolution,
						duration: effectiveDuration,
						ratio: this.getNodeParameter('aspectRatio', i, '16:9') as string,
						generateAudio: this.getNodeParameter('generateAudio', i, true) as boolean,
						seed,
						idempotencyKey,
					});
				} else if (resource === 'video') {
					effectiveModel = this.getNodeParameter('model', i) as string;
					effectiveDuration = this.getNodeParameter('duration', i, 5) as number;
					const rawRef =
						(this.getNodeParameter('refImageUrls', i, '') as string)
							.split(',')
							.map((s) => s.trim())
							.filter(Boolean)[0] || '';
					const firstFrame = await resolveMediaInput(
						this,
						client,
						i,
						rawRef,
						this.getNodeParameter('refBinaryProperty', i, '') as string,
						'first_frame.png',
						'image/png',
					);
					const lastFrame = await resolveMediaInput(
						this,
						client,
						i,
						this.getNodeParameter('lastImageUrl', i, '') as string,
						this.getNodeParameter('lastImageBinaryProperty', i, '') as string,
						'last_frame.png',
						'image/png',
					);
					created = await client.generateVideo({
						model: effectiveModel,
						prompt: this.getNodeParameter('prompt', i) as string,
						resolution: effectiveResolution,
						duration: effectiveDuration,
						aspectRatio: this.getNodeParameter('aspectRatio', i, '16:9') as string,
						imageUrl: firstFrame || undefined,
						lastImageUrl: lastFrame || undefined,
						generateAudio: this.getNodeParameter('generateAudio', i, true) as boolean,
						seed,
						idempotencyKey,
					});
				} else {
					effectiveModel = this.getNodeParameter('model', i) as string;
					const rawRef =
						(this.getNodeParameter('refImageUrls', i, '') as string)
							.split(',')
							.map((s) => s.trim())
							.filter(Boolean)[0] || '';
					const refImg = await resolveMediaInput(
						this,
						client,
						i,
						rawRef,
						this.getNodeParameter('refBinaryProperty', i, '') as string,
						'ref.png',
						'image/png',
					);
					created = await client.generateImage({
						model: effectiveModel,
						prompt: this.getNodeParameter('prompt', i) as string,
						size: this.getNodeParameter('size', i, '1k-square') as string,
						aspectRatio: this.getNodeParameter('aspectRatio', i, '1:1') as string,
						resolution: effectiveResolution,
						referenceImage: refImg || undefined,
						seed: seed >= 0 ? seed : undefined,
						idempotencyKey,
					});
				}

				const taskId = String(created.id || created.request_id || '');
				const wait = this.getNodeParameter('waitForCompletion', i, true) as boolean;
				const mediaResource: 'video' | 'image' = resource === 'image' ? 'image' : 'video';

				if (!wait) {
					const normalizedSubmitted = client.normalizeTaskOutput(taskId, created, {
						resource: mediaResource,
						model: effectiveModel,
						resolution: effectiveResolution,
						duration: effectiveDuration,
						elapsedSeconds: (Date.now() - startedAt) / 1000,
					});
					returnData.push({ json: normalizedSubmitted as IDataObject, pairedItem: { item: i } });
					continue;
				}

				const task = await client.waitForTask(taskId, { pollIntervalMs, timeoutMs });
				const normalized = client.normalizeTaskOutput(taskId, task, {
					resource: mediaResource,
					model: effectiveModel,
					resolution: effectiveResolution,
					duration: effectiveDuration,
					elapsedSeconds: (Date.now() - startedAt) / 1000,
				});

				if (failOnTaskError && task.status !== 'succeeded') {
					const errObj = task.error as Record<string, unknown> | string | undefined;
					const errDetail =
						typeof errObj === 'object' && errObj ? String(errObj.message || '') : String(errObj || '');
					throw new FablunApiError(
						`Fablun task ${taskId} ended with status "${String(task.status || 'failed')}"` +
							`${errDetail ? `: ${errDetail}` : ''}. Failed or cancelled tasks are 100% auto-refunded.`,
						{ status: 500, code: 'task_failed', requestId: taskId, actionUrl: `${client.baseUrl}/console` },
					);
				}

				const download = this.getNodeParameter('downloadBinary', i, true) as boolean;
				const outItem: INodeExecutionData = {
					json: normalized as IDataObject,
					pairedItem: { item: i },
				};
				if (download && task.status === 'succeeded') {
					const downloaded = await client.downloadBinary(taskId, task);
					const ext = downloaded.contentType.includes('image') ? 'png' : 'mp4';
					outItem.binary = {
						[binaryOutputProperty]: await this.helpers.prepareBinaryData(
							downloaded.buffer,
							`${taskId}.${ext}`,
							downloaded.contentType,
						),
					};
				}
				returnData.push(outItem);
			} catch (err) {
				if (this.continueOnFail()) {
					returnData.push({
						json: {
							error: err instanceof Error ? err.message : String(err),
							statusCode: err instanceof FablunApiError ? err.status : undefined,
							errorCode: err instanceof FablunApiError ? err.code : undefined,
							actionUrl: err instanceof FablunApiError ? err.actionUrl : undefined,
						},
						pairedItem: { item: i },
					});
					continue;
				}
				if (err instanceof FablunApiError) {
					throw new NodeApiError(
						this.getNode(),
						{
							message: err.message,
							code: err.code,
							requestId: err.requestId,
							actionUrl: err.actionUrl ?? undefined,
						} as JsonObject,
						{
							itemIndex: i,
							message: err.message,
							httpCode: err.status ? String(err.status) : undefined,
							description: err.actionUrl ? `Manage keys & billing at ${err.actionUrl}` : undefined,
						},
					);
				}
				throw new NodeOperationError(this.getNode(), err as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
