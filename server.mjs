/**
 * Read-only Binance relay component for STEVE BEST TRADING AI.
 * It forwards only allowlisted GET requests. It cannot submit orders,
 * withdraw, transfer, or call arbitrary Binance/SAPI endpoints.
 *
 * Environment:
 *   RELAY_TOKEN  32+ random characters; same value as the main app's relay token
 *   PORT         default 8080
 *   BINANCE_BASE https://api.binance.com or https://testnet.binance.vision
 *
 * Relay transport: POST /binance with X-Relay-Token,
 * X-Binance-Method: GET, X-Binance-Path: /api/v3/...
 */
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { resolveReadOnlyTarget, validateBinanceBase } from './relay-policy.mjs';

const PORT = Number(process.env.PORT || 8080);
const TOKEN = String(process.env.RELAY_TOKEN || '');
const BASE = String(process.env.BINANCE_BASE || 'https://api.binance.com');
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 120;
const rate = new Map();

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error('PORT must be a valid TCP port.');
  process.exit(1);
}
if (TOKEN.length < 32) {
  console.error('RELAY_TOKEN is missing or too short (use at least 32 random characters).');
  process.exit(1);
}
try { validateBinanceBase(BASE); } catch (error) {
  console.error(error.message);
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
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(text);
};

function rateAllowed(req) {
  const now = Date.now();
  const key = String(req.socket.remoteAddress || 'unknown');
  const prior = rate.get(key);
  if (!prior || now - prior.startedAt >= RATE_WINDOW_MS) {
    rate.set(key, { startedAt: now, count: 1 });
    if (rate.size > 10_000) {
      for (const [ip, entry] of rate) if (now - entry.startedAt >= RATE_WINDOW_MS) rate.delete(ip);
    }
    return true;
  }
  if (prior.count >= RATE_MAX) return false;
  prior.count += 1;
  return true;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://relay.local');

  if (req.method === 'GET' && url.pathname === '/healthz') {
    try {
      const ping = await fetch(new URL('/api/v3/time', validateBinanceBase(BASE)), {
        signal: AbortSignal.timeout(8000),
        cache: 'no-store',
      });
      return send(res, 200, { ok: true, relay: 'up', binance: 'HTTP ' + ping.status });
    } catch {
      return send(res, 200, { ok: true, relay: 'up', binance: 'unreachable' });
    }
  }

  if (req.method === 'GET' && url.pathname === '/whoami') {
    if (!sameToken(req.headers['x-relay-token'])) {
      return send(res, 401, { ok: false, message: 'Unauthorized' });
    }
    try {
      const probe = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(8000), cache: 'no-store' });
      const body = await probe.json();
      return send(res, 200, { ok: true, ip: String(body.ip || 'unknown') });
    } catch {
      return send(res, 503, { ok: false, message: 'Egress IP lookup unavailable.' });
    }
  }

  if (req.method !== 'POST' || url.pathname !== '/binance') {
    return send(res, 404, { ok: false, message: 'Not found' });
  }
  if (!sameToken(req.headers['x-relay-token'])) {
    return send(res, 401, { ok: false, message: 'Unauthorized' });
  }
  if (!rateAllowed(req)) return send(res, 429, { ok: false, message: 'Relay rate limit exceeded.' });
  if (Number(req.headers['content-length'] || 0) > 0 || req.headers['transfer-encoding']) {
    req.resume();
    return send(res, 400, { ok: false, message: 'Request bodies are not accepted by this read-only relay.' });
  }

  let target;
  try {
    const method = String(req.headers['x-binance-method'] || 'GET').toUpperCase();
    const path = String(req.headers['x-binance-path'] || '');
    target = resolveReadOnlyTarget(BASE, path, method);
  } catch (error) {
    return send(res, 403, { ok: false, message: error.message });
  }

  const headers = { Accept: 'application/json' };
  const apiKey = req.headers['x-mbx-apikey'];
  if (apiKey !== undefined) {
    const key = String(apiKey);
    if (key.length > 128 || !/^[A-Za-z0-9_-]+$/.test(key)) {
      return send(res, 400, { ok: false, message: 'Invalid Binance API key header.' });
    }
    headers['X-MBX-APIKEY'] = key;
  }

  try {
    const upstream = await fetch(target, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(12_000),
      cache: 'no-store',
    });
    const text = await upstream.text();
    console.log(new Date().toISOString() + ' GET ' + target.pathname + ' -> ' + upstream.status);
    return send(res, upstream.status, text || '{}');
  } catch {
    console.error('Read-only Binance relay upstream request failed.');
    return send(res, 502, { ok: false, message: 'Binance upstream request failed or timed out.' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('STEVE BEST TRADING AI read-only Binance relay listening on port ' + PORT);
});
