import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { after, before, test } from 'node:test';

import { Fablun } from '../dist/nodes/Fablun/Fablun.node.js';
import { FablunApiError, FablunClient, sha256Hex } from '../dist/nodes/Fablun/fablunClient.js';

let server;
let baseUrl = '';
const state = {
	posts: [],
	uploads: [],
	cancelled: [],
	force401: false,
	force402: false,
	transientPoll503s: 0,
	taskStatuses: [],
	failRemoteTask: false,
};

function createTestHttpTransport() {
	return async (req) => {
		const res = await fetch(req.url, {
			method: req.method,
			headers: req.headers,
			body: req.body,
		});
		const headers = {};
		for (const [k, v] of res.headers.entries()) {
			headers[k] = v;
		}
		const body = req.encoding === 'arraybuffer' ? Buffer.from(await res.arrayBuffer()) : await res.text();
		return { statusCode: res.status, headers, body };
	};
}

before(async () => {
	const mp4 = Buffer.from('0000001c6674797069736f6d', 'hex');
	const png = Buffer.from('89504e470d0a1a0a', 'hex');

	server = http.createServer(async (req, res) => {
		const chunks = [];
		for await (const c of req) chunks.push(c);
		const rawBuf = Buffer.concat(chunks);
		const raw = rawBuf.toString('utf8');

		const jsonReply = (code, obj) => {
			const payload = JSON.stringify(obj);
			res.writeHead(code, { 'Content-Type': 'application/json' });
			res.end(payload);
		};

		if (req.method === 'POST' && req.url === '/api/v3/uploads') {
			state.uploads.push({
				contentType: req.headers['content-type'] || '',
				size: rawBuf.length,
				raw,
			});
			return jsonReply(200, {
				id: `up_${state.uploads.length}`,
				url: `https://uploads.fablun.invalid/${state.uploads.length}.bin`,
			});
		}

		if (req.method === 'DELETE' && req.url?.startsWith('/api/v3/contents/generations/tasks/')) {
			const tid = req.url.split('/').pop();
			state.cancelled.push(tid);
			return jsonReply(200, { id: tid, status: 'cancelled' });
		}

		if (req.method === 'POST') {
			const body = raw ? JSON.parse(raw) : {};
			state.posts.push({ url: req.url, body, idempotencyKey: req.headers['idempotency-key'] });
			if (state.force401) {
				return jsonReply(401, { error: { code: 'invalid_api_key', message: 'Invalid API key' } });
			}
			if (state.force402) {
				return jsonReply(402, { error: { code: 'insufficient_balance', message: 'Insufficient balance' } });
			}
			if (req.url === '/api/v3/contents/generations/tasks') {
				return jsonReply(200, { id: 'cgt-n8n001', status: 'queued' });
			}
			if (req.url === '/api/v3/generations') {
				return jsonReply(200, { id: 'gen_n8n002', status: 'queued' });
			}
			if (req.url === '/api/v3/images/generations') {
				return jsonReply(200, { id: 'img_n8n003', status: 'queued' });
			}
			if (req.url === '/api/v3/generations/quote') {
				return jsonReply(200, { model: body.model, estimated_cost_micros: 209000 });
			}
			if (req.url?.endsWith('/cancel')) {
				const tid = req.url.split('/').slice(-2)[0];
				state.cancelled.push(tid);
				return jsonReply(200, { id: tid, status: 'cancelled' });
			}
		}

		if (req.method === 'GET') {
			if (req.url === '/api/v3/balance') {
				return jsonReply(200, { available_usd: 12.5 });
			}
			if (req.url?.startsWith('/api/v3/catalog/models')) {
				return jsonReply(200, { data: [{ id: 'h3-pro', name: 'H3 Pro' }] });
			}
			if (req.url === '/api/v3/contents/generations/tasks/cgt-n8n001') {
				if (state.transientPoll503s > 0) {
					state.transientPoll503s -= 1;
					return jsonReply(503, { error: { code: 'service_unavailable', message: 'Temporary busy' } });
				}
				if (state.failRemoteTask) {
					return jsonReply(200, {
						id: 'cgt-n8n001',
						status: 'failed',
						error: { message: 'Safety check failed' },
					});
				}
				if (state.taskStatuses.length > 0) {
					const st = state.taskStatuses.shift();
					const payload = { id: 'cgt-n8n001', status: st, poll_after_seconds: 0.05 };
					if (st === 'succeeded') payload.content = { video_url: `${baseUrl}/cdn/cgt.mp4` };
					return jsonReply(200, payload);
				}
				return jsonReply(200, {
					id: 'cgt-n8n001',
					status: 'succeeded',
					content: { video_url: `${baseUrl}/cdn/cgt.mp4` },
				});
			}
			if (req.url === '/api/v3/generations/gen_n8n002') {
				return jsonReply(200, { id: 'gen_n8n002', status: 'succeeded' });
			}
			if (req.url === '/api/v3/images/tasks/img_n8n003') {
				return jsonReply(200, {
					id: 'img_n8n003',
					status: 'succeeded',
					image_url: `${baseUrl}/cdn/img.png`,
				});
			}
			if (req.url === '/cdn/cgt.mp4' || req.url === '/api/v3/generations/gen_n8n002/media') {
				res.writeHead(200, { 'Content-Type': 'video/mp4' });
				return res.end(mp4);
			}
			if (req.url === '/cdn/img.png') {
				res.writeHead(200, { 'Content-Type': 'image/png' });
				return res.end(png);
			}
		}

		return jsonReply(404, { error: { message: 'Not found' } });
	});

	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	const addr = server.address();
	baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
	await new Promise((resolve) => server.close(resolve));
});

test('pure-TS sha256Hex matches Node crypto SHA-256 exactly', () => {
	for (const sample of ['', 'fablun-h3-pro', 'x'.repeat(1024)]) {
		const expected = crypto.createHash('sha256').update(sample, 'utf8').digest('hex');
		assert.equal(sha256Hex(sample), expected);
	}
});

test('upload multipart + caching, swap, router generate, image, cancel, and polling retries work', async () => {
	const client = new FablunClient({
		apiKey: 'sk-n8n-test',
		baseUrl,
		httpRequestImpl: createTestHttpTransport(),
		sleepImpl: async () => {},
	});

	const up1 = await client.uploadMedia(Buffer.from('fake-mp4-bytes'), 'clip.mp4', 'video/mp4');
	const up2 = await client.uploadMedia(Buffer.from('fake-mp4-bytes'), 'clip.mp4', 'video/mp4');
	assert.equal(up1.cached, false);
	assert.equal(up2.cached, true);
	assert.equal(state.uploads.length, 1);
	assert.match(state.uploads[0].contentType, /^multipart\/form-data; boundary=/);
	assert.ok(state.uploads[0].raw.includes('filename="clip.mp4"'));
	assert.ok(state.uploads[0].raw.includes('fake-mp4-bytes'));

	state.transientPoll503s = 1;
	state.taskStatuses = ['queued', 'running', 'succeeded'];
	const swapRes = await client.swapVideo({
		videoUrl: up1.url,
		refImageUrls: ['https://example.com/product.png'],
		mode: 'object_swap',
		target: 'bottle',
		idempotencyKey: 'sku-test-1',
	});
	assert.equal(swapRes.id, 'cgt-n8n001');
	const swapTask = await client.waitForTask('cgt-n8n001', { pollIntervalMs: 50 });
	assert.equal(swapTask.status, 'succeeded');
	const swapBin = await client.downloadBinary('cgt-n8n001', swapTask);
	assert.ok(swapBin.buffer.length > 0);

	const genRes = await client.generateVideo({
		model: 'h3-max-turbo',
		prompt: 'Sunset ridge',
		resolution: '768P',
		duration: 5,
		aspectRatio: '16:9',
	});
	assert.equal(genRes.id, 'gen_n8n002');
	const genTask = await client.waitForTask('gen_n8n002', { pollIntervalMs: 50 });
	const genBin = await client.downloadBinary('gen_n8n002', genTask);
	assert.ok(genBin.buffer.length > 0);

	const imgRes = await client.generateImage({ model: 'h3-image', prompt: 'Minimalist bottle' });
	assert.equal(imgRes.id, 'img_n8n003');
	const imgTask = await client.waitForTask('img_n8n003', { pollIntervalMs: 50 });
	const imgBin = await client.downloadBinary('img_n8n003', imgTask);
	assert.ok(imgBin.buffer.length > 0);

	const q1 = await client.quote({ model: 'h3-pro', resolution: '480p', duration: 5 });
	assert.equal(q1.estimated_usd, 0.125);
	const q2 = await client.quote({ model: 'h3-max-turbo', resolution: '768P', duration: 5, prompt: 'test' });
	assert.equal(q2.estimated_cost_micros, 209000);

	await client.cancelTask('cgt-n8n001');
	await client.cancelTask('gen_n8n002');
	assert.ok(state.cancelled.includes('cgt-n8n001'));
	assert.ok(state.cancelled.includes('gen_n8n002'));
});

test('missing credentials give English guidance and a link without making a request', () => {
	const client = new FablunClient({
		apiKey: '',
		baseUrl,
		httpRequestImpl: async () => assert.fail('Missing credentials must stop before the request'),
	});
	assert.throws(() => client.requireKey(), (err) =>
		err instanceof FablunApiError && err.status === 401 && err.code === 'missing_api_key' &&
		err.actionUrl === `${baseUrl}/console#keys` && /Missing Fablun API key/.test(err.message) &&
		!/\p{Script=Han}/u.test(err.message));
});

test('401 and 402 errors attach /console#keys and /console#billing guidance without $1 free bait', async () => {
	const client = new FablunClient({
		apiKey: 'sk-n8n-test',
		baseUrl,
		httpRequestImpl: createTestHttpTransport(),
		sleepImpl: async () => {},
	});

	state.force402 = true;
	try {
		await assert.rejects(
			() => client.generateVideo({ model: 'h3-max-turbo', prompt: 'blocked' }),
			(err) =>
				err instanceof FablunApiError &&
				err.status === 402 &&
				err.actionUrl === `${baseUrl}/console#billing` &&
				!/\p{Script=Han}/u.test(err.message) &&
				String(err.message).includes('/console#billing') &&
				!String(err.message).toLowerCase().includes('$1.00 free'),
		);
	} finally {
		state.force402 = false;
	}

	state.force401 = true;
	try {
		await assert.rejects(
			() => client.generateVideo({ model: 'h3-pro', prompt: 'bad key' }),
			(err) =>
				err instanceof FablunApiError &&
				err.status === 401 &&
				err.actionUrl === `${baseUrl}/console#keys` &&
				!/\p{Script=Han}/u.test(err.message) &&
				String(err.message).includes('/console#keys'),
		);
	} finally {
		state.force401 = false;
	}
});

test('Fablun.execute() runs end-to-end via n8n helpers.httpRequest with normalized output and error handling', async () => {
	const node = new Fablun();
	const transport = createTestHttpTransport();

	const makeExecContext = (params, opts = {}) => ({
		getInputData: () => [{ json: { sku: 'SKU-100' }, binary: opts.binary }],
		getCredentials: async () => ({ apiKey: 'sk-n8n-test', baseUrl }),
		getNodeParameter: (name, _idx, fallback) => (name in params ? params[name] : fallback),
		getNode: () => ({ name: 'Fablun', type: 'n8n-nodes-fablun.fablun', typeVersion: 1, position: [0, 0], id: 'n1', parameters: {} }),
		continueOnFail: () => Boolean(opts.continueOnFail),
		helpers: {
			httpRequest: async (reqOpts) =>
				transport({
					method: reqOpts.method,
					url: reqOpts.url,
					headers: reqOpts.headers,
					body: reqOpts.body,
					encoding: reqOpts.encoding,
				}),
			assertBinaryData: (_idx, prop) => opts.binary[prop],
			getBinaryDataBuffer: async (_idx, prop) => opts.binary[prop].buffer,
			prepareBinaryData: async (buffer, fileName, mimeType) => ({
				data: buffer.toString('base64'),
				fileName,
				mimeType,
			}),
		},
	});

	// 1. Successful swap returns normalized fields + custom binary output property
	const ctxSuccess = makeExecContext({
		resource: 'video',
		operation: 'swap',
		swapMode: 'object_swap',
		target: 'bottle',
		videoUrl: 'https://example.com/clip.mp4',
		refImageUrls: 'https://example.com/sku.png',
		prompt: 'Replace bottle with <Picture 1>',
		resolution: '480p',
		duration: 5,
		aspectRatio: '9:16',
		generateAudio: true,
		waitForCompletion: true,
		downloadBinary: true,
		additionalOptions: {
			binaryOutputProperty: 'swappedVideo',
			idempotencyKey: 'exec-idem-1',
			pollIntervalSeconds: 1,
			timeoutSeconds: 60,
		},
	});

	const [out] = await node.execute.call(ctxSuccess);
	assert.equal(out.length, 1);
	assert.equal(out[0].json.taskId, 'cgt-n8n001');
	assert.equal(out[0].json.status, 'succeeded');
	assert.equal(out[0].json.videoUrl, `${baseUrl}/cdn/cgt.mp4`);
	assert.equal(out[0].json.estimatedCostUsd, 0.125);
	assert.equal(typeof out[0].json.elapsedSeconds, 'number');
	assert.ok(out[0].binary?.swappedVideo?.fileName === 'cgt-n8n001.mp4');

	// 2. Remote task failure with continueOnFail=true surfaces structured error cleanly
	state.failRemoteTask = true;
	try {
		const ctxFail = makeExecContext(
			{
				resource: 'video',
				operation: 'swap',
				swapMode: 'object_swap',
				videoUrl: 'https://example.com/clip.mp4',
				refImageUrls: 'https://example.com/sku.png',
				resolution: '480p',
				duration: 5,
				waitForCompletion: true,
				downloadBinary: false,
				additionalOptions: { failOnTaskError: true },
			},
			{ continueOnFail: true },
		);
		const [failOut] = await node.execute.call(ctxFail);
		assert.equal(failOut.length, 1);
		assert.match(String(failOut[0].json.error), /auto-refunded/i);
		assert.equal(failOut[0].json.errorCode, 'task_failed');

		// 3. Remote task failure with continueOnFail=false throws NodeApiError
		const ctxFailThrow = makeExecContext(
			{
				resource: 'video',
				operation: 'swap',
				swapMode: 'object_swap',
				videoUrl: 'https://example.com/clip.mp4',
				refImageUrls: 'https://example.com/sku.png',
				resolution: '480p',
				duration: 5,
				waitForCompletion: true,
				downloadBinary: false,
				additionalOptions: { failOnTaskError: true },
			},
			{ continueOnFail: false },
		);
		await assert.rejects(
			() => node.execute.call(ctxFailThrow),
			(err) => err?.name === 'NodeApiError' && /auto-refunded/i.test(String(err.message)),
		);
	} finally {
		state.failRemoteTask = false;
	}

	// 4. Binary video + binary ref image inputs upload automatically via /api/v3/uploads
	const uploadsBefore = state.uploads.length;
	const ctxBinary = makeExecContext(
		{
			resource: 'video',
			operation: 'swap',
			swapMode: 'character_swap',
			videoUrl: '',
			videoBinaryProperty: 'srcClip',
			refImageUrls: '',
			refBinaryProperty: 'srcChar',
			resolution: '720p',
			duration: 5,
			aspectRatio: '9:16',
			generateAudio: true,
			waitForCompletion: true,
			downloadBinary: false,
		},
		{
			binary: {
				srcClip: {
					fileName: 'dance.mp4',
					mimeType: 'video/mp4',
					buffer: Buffer.from('binary-video-payload-unique-1'),
				},
				srcChar: {
					fileName: 'hero.png',
					mimeType: 'image/png',
					buffer: Buffer.from('binary-image-payload-unique-2'),
				},
			},
		},
	);
	const [binOut] = await node.execute.call(ctxBinary);
	assert.equal(state.uploads.length, uploadsBefore + 2);
	assert.equal(binOut[0].json.estimatedCostUsd, 0.26);
	assert.equal(binOut[0].json.taskId, 'cgt-n8n001');
});

test('waitForTask times out cleanly with console guidance', async () => {
	let clock = 0;
	const client = new FablunClient({
		apiKey: 'sk-n8n-test',
		baseUrl,
		httpRequestImpl: async () => ({
			statusCode: 200,
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ id: 'cgt-slow1', status: 'running', poll_after_seconds: 0.05 }),
		}),
		sleepImpl: async () => {
			clock += 1;
			await new Promise((r) => setTimeout(r, 25));
		},
	});
	await assert.rejects(
		() => client.waitForTask('cgt-slow1', { pollIntervalMs: 50, timeoutMs: 1000 }),
		(err) => err instanceof FablunApiError && err.code === 'task_timeout' && String(err.message).includes('/console'),
	);
	assert.ok(clock > 0);
});

test('transport failures keep retry limits and error codes across requests, uploads, downloads and polling', async () => {
	const calls = [];
	const delays = [];
	const client = new FablunClient({
		apiKey: 'test-only',
		baseUrl,
		maxRetries: 1,
		httpRequestImpl: async ({ method }) => {
			calls.push(method);
			throw new Error('connection dropped');
		},
		sleepImpl: async (ms) => { delays.push(ms); },
	});
	for (const [run, code, expectedCalls] of [
		[() => client.getBalance(), 'network_error', ['GET', 'GET']],
		[() => client.uploadMedia(Buffer.from('test'), 'item.png', 'image/png'), 'upload_network_error', ['POST', 'POST']],
		[() => client.downloadBinary('gen_one', { status: 'succeeded', video_url: 'https://example.com/result.mp4' }), 'download_network_error', ['GET', 'GET']],
		[() => client.cancelTask('gen_one'), 'network_error', ['POST']],
		[() => client.waitForTask('gen_one', { maxConsecutiveErrors: 1 }), 'network_error', ['GET', 'GET', 'GET', 'GET']],
	]) {
		await assert.rejects(run, (err) => err instanceof FablunApiError && err.code === code && err.retryable);
		assert.deepEqual(calls.splice(0), expectedCalls);
	}
	assert.deepEqual(delays, [1000, 1000, 1000, 1000, 2000, 1000]);
});

test('invalid media input reports the item index without exposing the supplied URL', async () => {
	const node = new Fablun();
	const params = { resource: 'video', operation: 'swap', videoUrl: 'http://example.com/private-clip' };
	const ctx = {
		getInputData: () => [{ json: {} }],
		getCredentials: async () => ({ apiKey: 'test-only', baseUrl }),
		getNodeParameter: (key, _index, fallback) => params[key] ?? fallback,
		getNode: () => ({ name: 'Fablun', type: 'n8n-nodes-fablun.fablun', typeVersion: 1, position: [0, 0], id: 'n1', parameters: {} }),
		continueOnFail: () => false,
	};
	await assert.rejects(() => node.execute.call(ctx), (error) =>
		error.name === 'NodeOperationError' && error.context.itemIndex === 0 &&
		error.message.includes('HTTPS') && !error.message.includes('private-clip'));
	ctx.continueOnFail = () => true;
	const [[item]] = await node.execute.call(ctx);
	assert.equal(item.pairedItem.item, 0);
	assert.match(item.json.error, /HTTPS/);
	assert.doesNotMatch(item.json.error, /private-clip/);
});
