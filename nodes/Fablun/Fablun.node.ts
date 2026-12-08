import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { FablunClient } from './fablunClient';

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
		throw new Error(`Expected https:// URL or binary property input (got "${trimmed}").`);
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

export class Fablun implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Fablun',
		name: 'fablun',
		icon: 'file:fablun.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["resource"] + ": " + $parameter["operation"]}}',
		description:
			'Generate AI videos & images or run H3 Pro Object/Character Video Swap with Fablun API.',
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
					{ name: 'Video', value: 'video' },
					{ name: 'Image', value: 'image' },
					{ name: 'Task', value: 'task' },
					{ name: 'Account & Catalog', value: 'account' },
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
						name: 'Swap Product / Character (H3 Pro)',
						value: 'swap',
						action: 'Swap object or character in video',
					},
					{
						name: 'Generate Video',
						value: 'generate',
						action: 'Generate video',
					},
					{
						name: 'Reference to Video (H3 Pro)',
						value: 'reference',
						action: 'Generate reference video',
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
					{ name: 'Get Status', value: 'getStatus', action: 'Get task status' },
					{ name: 'Cancel Task', value: 'cancel', action: 'Cancel task' },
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
					{ name: 'List Models', value: 'listModels', action: 'List available models' },
					{ name: 'Quote Cost (USD)', value: 'quote', action: 'Quote generation cost' },
					{ name: 'Get Balance', value: 'getBalance', action: 'Get USD balance' },
				],
				default: 'listModels',
			},

			// Shared Model Picker
			{
				displayName: 'Model',
				name: 'model',
				type: 'string',
				default: 'h3-max-turbo',
				displayOptions: {
					show: { resource: ['video', 'image', 'account'], operation: ['generate', 'quote'] },
				},
				description:
					'Model slug (e.g. h3-pro, h3-max, h3-max-turbo, magi-2, seedance-2.5, kling-4.0, veo-3.1, h3-image, flux-3, gpt-image-2).',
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
			},
			// Swap parameters
			{
				displayName: 'Swap Mode',
				name: 'swapMode',
				type: 'options',
				displayOptions: { show: { resource: ['video'], operation: ['swap'] } },
				options: [
					{ name: 'Object / Product Swap', value: 'object_swap' },
					{ name: 'Character Swap', value: 'character_swap' },
					{ name: 'Preserve Scene (Custom Reference)', value: 'preserve_scene' },
				],
				default: 'object_swap',
			},
			{
				displayName: 'Target Object',
				name: 'target',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['video'], operation: ['swap'] } },
				description: 'Object in the source video to replace (e.g. "earbuds case" or "handheld bottle").',
			},
			{
				displayName: 'Source Video URL',
				name: 'videoUrl',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['video'], operation: ['swap', 'reference'] } },
				description: 'Public https:// MP4 URL, or leave blank and set Source Video Binary Property.',
			},
			{
				displayName: 'Source Video Binary Property',
				name: 'videoBinaryProperty',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['video'], operation: ['swap', 'reference'] } },
				description: 'Optional binary property containing MP4 bytes to auto-upload via /api/v3/uploads.',
			},
			{
				displayName: 'Reference Image URL(s)',
				name: 'refImageUrls',
				type: 'string',
				default: '',
				displayOptions: {
					show: { resource: ['video', 'image'], operation: ['swap', 'reference', 'generate'] },
				},
				description: 'Comma-separated https:// URLs (or data URI) for first frame / reference images.',
			},
			{
				displayName: 'Reference Image Binary Property',
				name: 'refBinaryProperty',
				type: 'string',
				default: '',
				displayOptions: {
					show: { resource: ['video', 'image'], operation: ['swap', 'reference', 'generate'] },
				},
				description: 'Optional binary property containing PNG/JPEG/WebP image to auto-upload.',
			},
			{
				displayName: 'Last Frame Image URL',
				name: 'lastImageUrl',
				type: 'string',
				default: '',
				displayOptions: { show: { resource: ['video'], operation: ['generate'] } },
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
			},
			{
				displayName: 'Duration (Seconds)',
				name: 'duration',
				type: 'number',
				default: 5,
				displayOptions: {
					show: { resource: ['video', 'account'], operation: ['generate', 'swap', 'reference', 'quote'] },
				},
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
			},
			{
				displayName: 'Image Size (H3 Image)',
				name: 'size',
				type: 'string',
				default: '1k-square',
				displayOptions: { show: { resource: ['image'], operation: ['generate'] } },
			},
			{
				displayName: 'Generate Audio',
				name: 'generateAudio',
				type: 'boolean',
				default: true,
				displayOptions: { show: { resource: ['video'], operation: ['generate', 'swap', 'reference'] } },
			},
			{
				displayName: 'Task ID',
				name: 'taskId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { resource: ['task'], operation: ['getStatus', 'cancel'] } },
			},
			{
				displayName: 'Wait For Completion',
				name: 'waitForCompletion',
				type: 'boolean',
				default: true,
				displayOptions: {
					show: { resource: ['video', 'image'], operation: ['generate', 'swap', 'reference'] },
				},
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

				let created: Record<string, unknown>;

				if (resource === 'video' && operation === 'swap') {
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
						resolution: this.getNodeParameter('resolution', i, '480p') as string,
						duration: this.getNodeParameter('duration', i, 5) as number,
						ratio: this.getNodeParameter('aspectRatio', i, '16:9') as string,
						generateAudio: this.getNodeParameter('generateAudio', i, true) as boolean,
					});
				} else if (resource === 'video' && operation === 'reference') {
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
						resolution: this.getNodeParameter('resolution', i, '480p') as string,
						duration: this.getNodeParameter('duration', i, 5) as number,
						ratio: this.getNodeParameter('aspectRatio', i, '16:9') as string,
						generateAudio: this.getNodeParameter('generateAudio', i, true) as boolean,
					});
				} else if (resource === 'video') {
					const rawRef = (this.getNodeParameter('refImageUrls', i, '') as string)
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
					created = await client.generateVideo({
						model: this.getNodeParameter('model', i) as string,
						prompt: this.getNodeParameter('prompt', i) as string,
						resolution: this.getNodeParameter('resolution', i, '') as string,
						duration: this.getNodeParameter('duration', i, 5) as number,
						aspectRatio: this.getNodeParameter('aspectRatio', i, '16:9') as string,
						imageUrl: firstFrame || undefined,
						lastImageUrl: (this.getNodeParameter('lastImageUrl', i, '') as string) || undefined,
						generateAudio: this.getNodeParameter('generateAudio', i, true) as boolean,
					});
				} else {
					const rawRef = (this.getNodeParameter('refImageUrls', i, '') as string)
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
						model: this.getNodeParameter('model', i) as string,
						prompt: this.getNodeParameter('prompt', i) as string,
						size: this.getNodeParameter('size', i, '1k-square') as string,
						aspectRatio: this.getNodeParameter('aspectRatio', i, '1:1') as string,
						resolution: this.getNodeParameter('resolution', i, '') as string,
						referenceImage: refImg || undefined,
					});
				}

				const taskId = String(created.id || created.request_id || '');
				const wait = this.getNodeParameter('waitForCompletion', i, true) as boolean;
				if (!wait) {
					returnData.push({ json: created as IDataObject, pairedItem: { item: i } });
					continue;
				}

				const task = await client.waitForTask(taskId);
				const download = this.getNodeParameter('downloadBinary', i, true) as boolean;
				const outItem: INodeExecutionData = {
					json: task as IDataObject,
					pairedItem: { item: i },
				};
				if (download && task.status === 'succeeded') {
					const downloaded = await client.downloadBinary(taskId, task);
					const ext = downloaded.contentType.includes('image') ? 'png' : 'mp4';
					outItem.binary = {
						data: await this.helpers.prepareBinaryData(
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
						json: { error: err instanceof Error ? err.message : String(err) },
						pairedItem: { item: i },
					});
					continue;
				}
				throw new NodeOperationError(this.getNode(), err as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
