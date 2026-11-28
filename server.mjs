import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createOffice, isInputError, tools } from './office.mjs';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const protocols = ['2025-11-25', '2025-06-18', '2025-03-26'];
const assetFiles = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/scene.js', ['scene.js', 'text/javascript']],
  ['/depth.js', ['depth.js', 'text/javascript']],
]);
const assets = new Map([...assetFiles].map(([path, [file, type]]) => [
  path, { type: type + '; charset=utf-8', bytes: readFileSync(new URL('./public/' + file, import.meta.url)) },
]));

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

function rpcError(response, status, id, code, message) {
  json(response, status, { jsonrpc: '2.0', id, error: { code, message } });
}

function validHost(host) {
  return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host ?? '');
}

async function readMessage(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 16_384) {
      request.resume();
      throw new RangeError('Request exceeds 16 KiB.');
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function createOfficeHandler({ office, token = '' }) {
  const listeners = new Set();
  const secret = Buffer.from(token ? 'Bearer ' + token : '');

  function broadcast() {
    const message = 'data: ' + JSON.stringify(office.snapshot()) + '\n\n';
    for (const listener of listeners) {
      if (listener.writableLength > 262_144) listener.destroy();
      else listener.write(message);
    }
  }

  async function mcp(request, response) {
    const credential = Buffer.from(request.headers.authorization ?? '');
    if (!secret.length) return json(response, 503, { error: 'Set OFFICE_TOKEN to enable MCP.' });
    if (credential.length !== secret.length || !timingSafeEqual(credential, secret)) {
      response.setHeader('WWW-Authenticate', 'Bearer realm="AI Agency Office"');
      return json(response, 401, { error: 'MCP bearer token required.' });
    }
    if (request.method !== 'POST') {
      response.writeHead(405, { Allow: 'POST' });
      return response.end();
    }
    if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return rpcError(response, 415, null, -32600, 'Use Content-Type: application/json.');
    }
    const protocol = request.headers['mcp-protocol-version'];
    if (protocol && !protocols.includes(protocol)) return rpcError(response, 400, null, -32600, 'Unsupported MCP protocol version.');

    let message;
    try {
      message = await readMessage(request);
    } catch (error) {
      if (error instanceof RangeError) return rpcError(response, 413, null, -32600, error.message);
      return rpcError(response, 400, null, -32700, 'Invalid JSON.');
    }
    if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string' ||
        (Object.hasOwn(message, 'id') && typeof message.id !== 'string' && !Number.isInteger(message.id))) {
      return rpcError(response, 400, null, -32600, 'Invalid JSON-RPC request.');
    }
    if (!Object.hasOwn(message, 'id')) {
      if (!message.method.startsWith('notifications/')) return rpcError(response, 400, null, -32600, 'A request ID is required.');
      response.writeHead(202);
      return response.end();
    }

    const reply = result => json(response, 200, { jsonrpc: '2.0', id: message.id, result });
    if (message.method === 'initialize') {
      const requested = message.params?.protocolVersion;
      if (typeof requested !== 'string') return rpcError(response, 200, message.id, -32602, 'A protocol version is required.');
      return reply({
        protocolVersion: protocols.includes(requested) ? requested : protocols[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'ai-agency-office', version },
        instructions: 'Register each project once per workflow run. Report working/idle transitions with a consistent activityId to update the local office.',
      });
    }
    if (message.method === 'ping') return reply({});
    if (message.method === 'tools/list') return reply({ tools });
    if (message.method !== 'tools/call') return rpcError(response, 200, message.id, -32601, 'Method not found.');
    const call = message.params;
    if (typeof call?.name !== 'string' || !tools.some(tool => tool.name === call.name)) {
      return rpcError(response, 200, message.id, -32602, 'Unknown office tool.');
    }
    try {
      const result = office.call(call.name, call.arguments ?? {});
      if (result.changed) broadcast();
      return reply({ content: [{ type: 'text', text: JSON.stringify(result) }] });
    } catch (error) {
      if (!isInputError(error)) console.error(error.message);
      return reply({
        isError: true,
        content: [{ type: 'text', text: isInputError(error) ? error.message : 'The office could not save this update.' }],
      });
    }
  }

  return async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    response.setHeader('Referrer-Policy', 'no-referrer');
    const { host, origin } = request.headers;
    if (!validHost(host) || (origin && origin !== 'http://' + host)) {
      return json(response, 403, { error: 'Invalid host or origin.' });
    }
    const path = new URL(request.url, 'http://' + host).pathname;
    if (path === '/mcp') return mcp(request, response);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' });
      return response.end();
    }
    if (path === '/api/state') return json(response, 200, office.snapshot());
    if (path === '/api/events' && request.method === 'GET') {
      if (listeners.size >= 32) return json(response, 503, { error: 'Too many open office views.' });
      response.writeHead(200, {
        'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no',
      });
      response.write('retry: 3000\ndata: ' + JSON.stringify(office.snapshot()) + '\n\n');
      listeners.add(response);
      const heartbeat = setInterval(() => {
        if (response.writableLength > 262_144) response.destroy();
        else response.write(': heartbeat\n\n');
      }, 20_000);
      response.on('close', () => {
        clearInterval(heartbeat);
        listeners.delete(response);
      });
      return;
    }
    const asset = assets.get(path);
    if (!asset) return json(response, 404, { error: 'Not found.' });
    response.writeHead(200, { 'Content-Type': asset.type, 'Cache-Control': 'no-cache' });
    response.end(request.method === 'HEAD' ? undefined : asset.bytes);
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT ?? 4173);
  const host = process.env.HOST ?? '127.0.0.1';
  const staleMinutes = Number(process.env.OFFICE_STALE_MINUTES ?? 30);
  if (!Number.isInteger(staleMinutes) || staleMinutes < 1 || staleMinutes > 1440) throw new Error('OFFICE_STALE_MINUTES must be an integer between 1 and 1440.');
  const office = createOffice(process.env.OFFICE_DATA_DIR ?? resolve('data'), { staleMs: staleMinutes * 60_000 });
  const handle = createOfficeHandler({ office, token: process.env.OFFICE_TOKEN });
  const server = createServer((request, response) => {
    handle(request, response).catch(error => {
      console.error(error.message);
      if (!response.headersSent) json(response, 500, { error: 'Internal server error.' });
      else response.destroy();
    });
  });
  server.listen(port, host, () => {
    console.log('AI Agency Office listening at http://' + host + ':' + server.address().port);
    if (!process.env.OFFICE_TOKEN) console.log('Demo UI available. Set OFFICE_TOKEN to enable MCP.');
  });
  const stop = () => {
    server.close();
    server.closeAllConnections();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
