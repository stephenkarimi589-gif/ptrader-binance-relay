/**
 * Binance relay — a small forwarder for the P. Trader site.
 *
 * Run this in a country that Binance allows (not the United States). The site's
 * Worker sends a signed request here, this program sends it to
 * https://api.binance.com and returns the answer unchanged.
 *
 * The program never sees BINANCE_API_SECRET. It sees the public API key and the
 * request signature only, so it cannot sign a new request.
 *
 * Environment:
 *   RELAY_TOKEN  a long random string; must equal the site secret BINANCE_RELAY_TOKEN
 *   PORT         default 8080
 *   BINANCE_BASE default https://api.binance.com
 *
 * Health check: GET /healthz
 * Egress IP:    GET /whoami   with header X-Relay-Token
 * Calls:        POST /binance  with headers X-Relay-Token, X-Binance-Method,
 *               X-Binance-Path, X-MBX-APIKEY
 */

import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';

const PORT = Number(process.env.PORT || 8080);
const TOKEN = String(process.env.RELAY_TOKEN || '');
const BASE = String(process.env.BINANCE_BASE || 'https://api.binance.com').replace(/\/+$/, '');

if (TOKEN.length < 16) {
  console.error('RELAY_TOKEN is missing or too short (use 32+ random characters).');
  process.exit(1);
}

const sameToken = (given) => {
  const a = Buffer.from(String(given || ''));
  const b = Buffer.from(TOKEN);
  return a.length === b.length && timingSafeEqual(a, b);
};

const send = (res, status, body) => {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(text);
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://relay.local');

  if (req.method === 'GET' && url.pathname === '/healthz') {
    let binance = 'unknown';
    try {
      const ping = await fetch(`${BASE}/api/v3/time`, { signal: AbortSignal.timeout(8000) });
      binance = `HTTP ${ping.status}`;
    } catch (error) {
      binance = `unreachable: ${String(error.message || error)}`;
    }
    return send(res, 200, { ok: true, relay: 'up', binance });
  }

  if (req.method === 'GET' && url.pathname === '/whoami') {
    if (!sameToken(req.headers['x-relay-token'])) {
      return send(res, 401, { ok: false, message: 'Bad relay token' });
    }
    let ip = 'unknown';
    try {
      const probe = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(8000) });
      const body = await probe.json();
      ip = String(body.ip || 'unknown');
    } catch (error) {
      ip = `error: ${String(error.message || error)}`;
    }
    return send(res, 200, { ok: true, ip });
  }

  if (req.method !== 'POST' || url.pathname !== '/binance') {
    return send(res, 404, { ok: false, message: 'Not found' });
  }
  if (!sameToken(req.headers['x-relay-token'])) {
    return send(res, 401, { ok: false, message: 'Bad relay token' });
  }

  const method = String(req.headers['x-binance-method'] || 'GET').toUpperCase();
  const path = String(req.headers['x-binance-path'] || '');
  if (!path.startsWith('/api/') && !path.startsWith('/sapi/')) {
    return send(res, 400, { ok: false, message: 'Bad Binance path' });
  }
  if (method !== 'GET' && method !== 'POST') {
    return send(res, 400, { ok: false, message: 'Bad method' });
  }

  const headers = { Accept: 'application/json' };
  const apiKey = req.headers['x-mbx-apikey'];
  if (apiKey) headers['X-MBX-APIKEY'] = String(apiKey);

  try {
    const upstream = await fetch(`${BASE}${path}`, {
      method,
      headers,
      signal: AbortSignal.timeout(15000),
    });
    const text = await upstream.text();
    console.log(`${new Date().toISOString()} ${method} ${path.split('?')[0]} -> ${upstream.status}`);
    return send(res, upstream.status, text || '{}');
  } catch (error) {
    console.error(`relay error ${String(error.message || error)}`);
    return send(res, 502, { ok: false, message: `Relay could not reach Binance: ${String(error.message || error)}` });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Binance relay listening on port ${PORT}, forwarding to ${BASE}`);
});
