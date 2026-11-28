import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { createOffice } from './office.mjs';
import { createOfficeHandler } from './server.mjs';

const registration = { projectId: 'onra', name: 'ONRA', agents: [{ agentId: 'backend', role: 'Backend Engineer' }] };
const working = { projectId: 'onra', agentId: 'backend', status: 'working', activityId: 'ticket-1-backend', summary: 'Checking booking logic' };

function setup(t, options) {
  const directory = mkdtempSync(join(tmpdir(), 'agency-office-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const office = createOffice(directory, options);
  const handler = createOfficeHandler({ office, token: 'test-token' });

  async function request(url, { method = 'GET', headers = {}, raw = '' } = {}) {
    const req = Readable.from(raw ? [Buffer.from(raw)] : []);
    Object.assign(req, { url, method, headers: { host: 'localhost:4173', ...headers } });
    const res = Object.assign(new EventEmitter(), {
      status: 200, chunks: [], headers: {},
      setHeader(name, value) { this.headers[name] = value; },
      writeHead(status, headers) { this.status = status; Object.assign(this.headers, headers); },
      write(chunk) { this.chunks.push(String(chunk)); return true; },
      end(chunk) { if (chunk) this.write(chunk); this.emit('close'); },
      destroy() { this.emit('close'); },
    });
    Object.defineProperties(res, {
      body: { get() { return this.chunks.join(''); } },
      json: { get() { return JSON.parse(this.body); } },
    });
    await handler(req, res);
    return res;
  }

  async function rpc(method, params, options = {}) {
    const headers = {
      authorization: 'Bearer test-token', 'content-type': 'application/json',
      accept: 'application/json, text/event-stream', ...options.headers,
    };
    const message = { jsonrpc: '2.0', method, params, ...(!options.notification && { id: 1 }) };
    return request('/mcp', { method: 'POST', headers, raw: JSON.stringify(message) });
  }

  return { office, directory, request, rpc };
}

test('MCP handshake and tool calls broadcast stable project floors to the dashboard', async t => {
  const { request, rpc } = setup(t);
  const init = await rpc('initialize', { protocolVersion: '2025-11-25', clientInfo: { name: 'test', version: '1' }, capabilities: {} });
  assert.equal(init.json.result.protocolVersion, '2025-11-25');
  assert.equal((await rpc('notifications/initialized', undefined, { notification: true })).status, 202);
  assert.equal((await rpc('tools/list', {}, { headers: { 'mcp-protocol-version': '2025-11-25' } })).json.result.tools.length, 2);

  const stream = await request('/api/events');
  t.after(() => stream.destroy());
  assert.match(stream.headers['Content-Type'], /text\/event-stream/);
  assert.match(stream.body, /"projects":\[\]/);
  const register = args => rpc('tools/call', { name: 'office_register_project', arguments: args });
  const report = args => rpc('tools/call', { name: 'office_report_agent_status', arguments: args });
  await register(registration);
  await register({ projectId: 'catalog', name: 'Catalog', agents: [{ agentId: 'backend', role: 'Backend Engineer' }] });
  await register(registration);
  assert.equal((await report(working)).json.result.isError, undefined);
  const live = (await request('/api/state')).json;
  assert.deepEqual(live.projects.map(({ id, floor }) => [id, floor]), [['onra', 1], ['catalog', 2]]);
  assert.deepEqual(live.projects.map(project => project.agents[0].status), ['working', 'idle']);
  assert.equal(live.events.length, 3);
  assert.match(stream.chunks.at(-1), /Checking booking logic/);

  await report({ ...working, status: 'idle' });
  assert.match(stream.chunks.at(-1), /"status":"idle"/);
  assert.equal((await request('/')).status, 200);
  assert.equal((await request('/scene.js')).headers['Content-Type'], 'text/javascript; charset=utf-8');
  assert.equal((await request('/depth.js')).headers['Content-Type'], 'text/javascript; charset=utf-8');
  assert.equal((await request('/package.json')).status, 404);
});

test('MCP rejects bad credentials, foreign origins, and invalid writes', async t => {
  const { request, rpc } = setup(t);
  assert.equal((await rpc('tools/list', {}, { headers: { authorization: 'Bearer incorrect' } })).status, 401);
  assert.equal((await rpc('tools/list', {}, { headers: { origin: 'https://outside.example' } })).status, 403);
  assert.equal((await rpc('tools/list', {}, { headers: { host: 'outside.example' } })).status, 403);
  assert.equal((await request('/mcp', { headers: { authorization: 'Bearer test-token' } })).status, 405);
  assert.equal((await rpc('tools/list', {}, { headers: { 'mcp-protocol-version': 'unsupported' } })).status, 400);
  assert.equal((await request('/mcp', {
    method: 'POST', headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' }, raw: 'x'.repeat(16_385),
  })).status, 413);
  const invalid = await rpc('tools/call', { name: 'office_register_project', arguments: { ...registration, projectId: '../onra' } });
  assert.equal(invalid.json.result.isError, true);
  assert.equal((await request('/api/state')).json.projects.length, 0);
});

test('persisted agent work expires and delayed completions preserve a newer assignment', t => {
  let clock = 100_000;
  const { office, directory } = setup(t, { staleMs: 1000, now: () => clock });
  office.call('office_register_project', registration);
  office.call('office_report_agent_status', working);
  clock += 500;
  office.call('office_report_agent_status', working);
  assert.equal(office.snapshot().events.length, 2);
  office.call('office_report_agent_status', { ...working, activityId: 'ticket-2-backend' });
  assert.equal(office.call('office_report_agent_status', { ...working, status: 'idle' }).ignored, true);
  assert.equal(office.call('office_report_agent_status', working).ignored, true);

  const restored = createOffice(directory, { now: () => clock });
  assert.equal(restored.snapshot().projects[0].agents[0].status, 'working');
  clock += 1001;
  assert.equal(restored.snapshot().projects[0].agents[0].status, 'idle');
  assert.equal(restored.snapshot().events.length, 3);
});
