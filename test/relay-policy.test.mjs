import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveReadOnlyTarget, validateBinanceBase } from '../relay-policy.mjs';

test('accepts only approved Binance HTTPS hosts', () => {
  assert.equal(validateBinanceBase('https://api.binance.com').hostname, 'api.binance.com');
  assert.equal(validateBinanceBase('https://testnet.binance.vision').hostname, 'testnet.binance.vision');
  for (const value of ['http://api.binance.com', 'https://evil.example', 'https://api.binance.com/proxy', 'https://user:pass@api.binance.com']) {
    assert.throws(() => validateBinanceBase(value));
  }
});

test('permits allowlisted read-only market and account endpoints', () => {
  const url = resolveReadOnlyTarget('https://api.binance.com', '/api/v3/account?timestamp=1&signature=abc', 'GET');
  assert.equal(url.pathname, '/api/v3/account');
  assert.equal(url.searchParams.get('signature'), 'abc');
  assert.equal(resolveReadOnlyTarget('https://api.binance.com', '/api/v3/time', 'GET').pathname, '/api/v3/time');
});

test('requires symbol scoping for trade history and order lookups', () => {
  assert.throws(() => resolveReadOnlyTarget('https://api.binance.com', '/api/v3/myTrades', 'GET'));
  assert.throws(() => resolveReadOnlyTarget('https://api.binance.com', '/api/v3/order?orderId=1', 'GET'));
  assert.equal(resolveReadOnlyTarget('https://api.binance.com', '/api/v3/myTrades?symbol=BTCUSDT', 'GET').searchParams.get('symbol'), 'BTCUSDT');
});

test('blocks every write method and non-allowlisted or cross-origin path', () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    assert.throws(() => resolveReadOnlyTarget('https://api.binance.com', '/api/v3/order', method));
  }
  for (const path of ['/sapi/v1/capital/withdraw/apply', '/api/v3/order', '/api/v3/openOrders', '//evil.example/api/v3/time', 'https://evil.example/api/v3/time', '/api/v3/time#fragment']) {
    assert.throws(() => resolveReadOnlyTarget('https://api.binance.com', path, 'GET'));
  }
});

test('keeps testnet target on its configured origin', () => {
  const target = resolveReadOnlyTarget('https://testnet.binance.vision', '/api/v3/exchangeInfo', 'GET');
  assert.equal(target.origin, 'https://testnet.binance.vision');
});
