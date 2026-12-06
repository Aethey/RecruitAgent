import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { zstdDecompressSync } from 'node:zlib';
import { createApp } from '../src/app/http.ts';
import { PiAI } from '../src/integrations/pi/client.ts';

test('the account catalog drives selection, saved preferences, and Pi requests for new models', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'recruit-models-test-'));
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  t.after(async () => {
    try { if (app?.server.listening) await app.close(); }
    finally { await rm(dataDir, { recursive: true, force: true }); }
  });
  const token = `test.${Buffer.from(JSON.stringify({ 'https://api.openai.com/auth': { chatgpt_account_id: 'fixture-account' } })).toString('base64url')}.test`;
  const newModel = { slug: 'new-codex-model', display_name: 'New Codex Model', visibility: 'list', priority: 0, context_window: 200_000,
    input_modalities: ['text', 'image'], supported_reasoning_levels: [{ effort: 'low' }], default_reasoning_level: 'low', supported_in_api: false };
  const savedModel = { slug: 'saved-account-model', display_name: 'Saved Account Model', visibility: 'list', priority: 1, input_modalities: ['text'] };
  const hiddenModel = { slug: 'hidden-account-model', visibility: 'hide' };
  let upstreamModels: unknown[] = [savedModel, hiddenModel, newModel];
  let catalogRequests = 0, unavailable = false, releaseUnavailable = false;
  let currentRelease = '0.201.0';
  const catalogVersions: string[] = [];
  const sent: { model: string; reasoning?: { effort: string } }[] = [];
  const realFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname === '127.0.0.1') return realFetch(input, init);
    const headers = new Headers(init?.headers);
    if (url.hostname === 'registry.npmjs.org') {
      assert.equal(url.pathname, '/@openai%2fcodex/latest');
      assert.equal(headers.has('authorization'), false);
      assert.equal(headers.has('chatgpt-account-id'), false);
      return releaseUnavailable ? new Response(null, { status: 503 }) : Response.json({ version: currentRelease });
    }
    assert.equal(url.origin, 'https://chatgpt.com');
    assert.equal(headers.get('authorization'), `Bearer ${token}`);
    assert.equal(headers.get('chatgpt-account-id'), 'fixture-account');
    if (url.pathname === '/backend-api/codex/models') {
      catalogRequests++;
      assert.equal(headers.get('accept-encoding'), 'identity');
      catalogVersions.push(url.searchParams.get('client_version') ?? '');
      return unavailable ? new Response(null, { status: 503 }) : Response.json({ models: upstreamModels });
    }
    assert.equal(url.pathname, '/backend-api/codex/responses');
    const request = headers.get('content-encoding') === 'zstd'
      ? zstdDecompressSync(init!.body as Uint8Array).toString() : String(init?.body);
    sent.push(JSON.parse(request));
    const item = { type: 'message', id: 'msg_fixture', role: 'assistant', content: [{ type: 'output_text', text: 'OK' }] };
    const events = [
      { type: 'response.output_item.added', output_index: 0, item: { ...item, content: [] } },
      { type: 'response.output_item.done', output_index: 0, item },
      { type: 'response.completed', response: { id: 'resp_fixture', status: 'completed', output: [item] } },
    ];
    return new Response(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''), { headers: { 'Content-Type': 'text/event-stream' } });
  });
  // The real Pi provider stays in the request path and uses SSE inside the fixture.
  t.mock.method(globalThis, 'WebSocket', () => { throw new Error('WebSocket disabled in this fixture'); });
  await writeFile(join(dataDir, 'state.json'), JSON.stringify({ version: 1, problems: [], settings: { model: savedModel.slug } }));
  const ai = await PiAI.create(dataDir, () => 'Fixture prompt', undefined, savedModel.slug);
  app = await createApp({ dataDir, ai, sourceDir: null });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const address = app.server.address();
  assert(address && typeof address !== 'string');
  const request = (path: string, body?: unknown) => fetch(`http://127.0.0.1:${address.port}${path}`, body ? {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : undefined);

  assert.deepEqual(await request('/api/models').then(r => r.json()), { models: [], status: 'disconnected', model: '', visibleModels: [] });
  assert.equal(catalogRequests, 0);
  await writeFile(join(dataDir, 'auth.json'), JSON.stringify({ 'openai-codex': { type: 'oauth', access: token, refresh: 'fixture-refresh', expires: Date.now() + 3_600_000 } }));
  releaseUnavailable = true;
  assert.equal((await request('/api/models').then(r => r.json())).status, 'unavailable');
  assert.equal(catalogRequests, 0, 'a first release lookup failure does not send a fixed version to Codex');
  releaseUnavailable = false;
  const list = await request('/api/models?refresh=1').then(r => r.json());
  assert.deepEqual(list, { models: [
    { id: newModel.slug, name: newModel.display_name, vision: true },
    { id: savedModel.slug, name: savedModel.display_name, vision: false },
  ], status: 'ready', model: savedModel.slug, visibleModels: [newModel.slug, savedModel.slug] });
  assert.equal((await request('/api/models')).status, 200);
  assert.equal(catalogRequests, 1, 'opening a second page uses the recent result');
  assert.deepEqual(catalogVersions, ['0.201.0']);
  assert.equal((await request('/api/model', { model: hiddenModel.slug })).status, 400);
  assert.equal((await request('/api/model', { model: newModel.slug })).status, 200);
  assert.equal(await ai.ask('Fixture request', AbortSignal.timeout(3_000), () => {}), 'OK');
  assert.equal(sent.at(-1)?.model, newModel.slug);
  assert.equal(sent.at(-1)?.reasoning?.effort, 'low');

  unavailable = true;
  const failed = await request('/api/models?refresh=1').then(r => r.json());
  assert.equal(failed.status, 'unavailable');
  assert.deepEqual(failed.models, list.models);
  assert.equal(failed.model, newModel.slug);
  unavailable = false;
  currentRelease = '0.202.0';
  upstreamModels = [savedModel];
  const refreshed = await request('/api/models?refresh=1').then(r => r.json());
  assert.equal(refreshed.status, 'ready');
  assert.equal(catalogVersions.at(-1), currentRelease, 'manual refresh uses the newly published release');
  assert.deepEqual(refreshed.models, [list.models[1]]);
  assert.equal(refreshed.model, savedModel.slug);
  assert.equal(app.store.snapshot().settings?.model, newModel.slug, 'catalog refresh does not overwrite the saved selection');

  releaseUnavailable = true;
  assert.equal((await request('/api/models?refresh=1').then(r => r.json())).status, 'ready');
  assert.equal(catalogVersions.at(-1), currentRelease, 'a registry outage keeps the last working catalog version');
});
