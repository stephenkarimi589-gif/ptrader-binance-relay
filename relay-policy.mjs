const ALLOWED_HOSTS = new Set(['api.binance.com', 'testnet.binance.vision']);
const READ_ONLY_PATHS = new Set([
  '/api/v3/time',
  '/api/v3/exchangeInfo',
  '/api/v3/ticker/bookTicker',
  '/api/v3/account',
  '/api/v3/myTrades',
  '/api/v3/order'
]);

export function validateBinanceBase(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('BINANCE_BASE must be a valid HTTPS URL.'); }
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname) || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new Error('BINANCE_BASE must use an approved Binance HTTPS host without a path or credentials.');
  }
  return url;
}

export function resolveReadOnlyTarget(base, path, method = 'GET') {
  const baseUrl = validateBinanceBase(base);
  if (String(method).toUpperCase() !== 'GET') throw new Error('Only read-only GET requests are permitted by this relay.');
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) throw new Error('Invalid Binance request path.');
  let target;
  try { target = new URL(path, baseUrl); } catch { throw new Error('Invalid Binance request URL.'); }
  if (target.origin !== baseUrl.origin || !READ_ONLY_PATHS.has(target.pathname) || target.hash) {
    throw new Error('Binance endpoint is not on the read-only allowlist.');
  }
  if (target.pathname === '/api/v3/myTrades' && !target.searchParams.has('symbol')) {
    throw new Error('Trade-history requests must be restricted to one symbol.');
  }
  if (target.pathname === '/api/v3/order' && !target.searchParams.has('symbol')) {
    throw new Error('Order lookups must be restricted to one symbol.');
  }
  return target;
}
