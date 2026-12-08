import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';

import { FablunApiError, FablunClient } from '../dist/nodes/Fablun/fablunClient.js';

let server;
let baseUrl = '';
const state = {
  posts: [],
  uploadCount: 0,
  force402: false,
};

before(async () => {
  const mp4 = Buffer.from('0000001c6674797069736f6d', 'hex');
  const png = Buffer.from('89504e470d0a1a0a', 'hex');

  server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('utf8');

    const jsonReply = (code, obj) => {
      const payload = JSON.stringify(obj);
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(payload);
    };

    if (req.method === 'POST' && req.url === '/api/v3/uploads') {
      state.uploadCount += 1;
      return jsonReply(200, {
        id: `up_${state.uploadCount}`,
        url: `https://uploads.fablun.invalid/${state.uploadCount}.bin`,
      });
    }

    if (req.method === 'POST') {
      const body = raw ? JSON.parse(raw) : {};
      state.posts.push({ url: req.url, body });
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
    }

    if (req.method === 'GET') {
      if (req.url === '/api/v3/balance') {
        return jsonReply(200, { available_usd: 12.5 });
      }
      if (req.url?.startsWith('/api/v3/catalog/models')) {
        return jsonReply(200, { data: [{ id: 'h3-max-turbo', name: 'H3 Max Turbo' }] });
      }
      if (req.url === '/api/v3/contents/generations/tasks/cgt-n8n001') {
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

test('upload caching, swap, router generate, image, and download work', async () => {
  const client = new FablunClient({ apiKey: 'sk-n8n-test', baseUrl });

  const up1 = await client.uploadMedia(Buffer.from('fake-mp4-bytes'), 'clip.mp4', 'video/mp4');
  const up2 = await client.uploadMedia(Buffer.from('fake-mp4-bytes'), 'clip.mp4', 'video/mp4');
  assert.equal(up1.cached, false);
  assert.equal(up2.cached, true);
  assert.equal(state.uploadCount, 1);

  const swapRes = await client.swapVideo({
    videoUrl: up1.url,
    refImageUrls: ['https://example.com/product.png'],
    mode: 'object_swap',
    target: 'bottle',
  });
  assert.equal(swapRes.id, 'cgt-n8n001');
  const swapTask = await client.waitForTask('cgt-n8n001', { pollIntervalMs: 50 });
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
});

test('402 error attaches topup URL guidance', async () => {
  const client = new FablunClient({ apiKey: 'sk-n8n-test', baseUrl });
  state.force402 = true;
  try {
    await assert.rejects(
      () => client.generateVideo({ model: 'h3-max-turbo', prompt: 'blocked' }),
      (err) => err instanceof FablunApiError && err.status === 402 && String(err.message).includes('/topup'),
    );
  } finally {
    state.force402 = false;
  }
});
