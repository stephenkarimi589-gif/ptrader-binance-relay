# STEVE BEST TRADING AI — Binance Relay Component

This repository contains a supporting read-only Binance relay for **STEVE BEST TRADING AI**.

**Main application:** https://github.com/stephenkarimi589-gif/Steve-best-AI  
**Primary website:** https://steve-best-ai.vercel.app

The historical GitHub slug `ptrader-binance-relay` is retained for compatibility. This is an integrated infrastructure component, not a separate product.

## Security model

- The relay accepts only an authenticated internal transport request and forwards **GET-only** Binance API calls.
- The endpoint allowlist is limited to market time, exchange metadata, book ticker, account read, trade-history read and order-status read.
- Binance hosts are restricted to `api.binance.com` and `testnet.binance.vision` over HTTPS.
- All SAPI endpoints, withdrawals, transfers, order submission, and every other write method or unknown endpoint are blocked.
- Trade-history and order-status requests require a symbol parameter.
- The relay never receives the Binance API secret and cannot sign new requests.
- The relay token must be at least 32 characters and is compared in constant time.
- Requests are rate-limited per source IP; upstream requests have timeouts and responses are not cached.
- No secrets belong in source control, logs, chat, or client-side code.

The relay is intentionally read-only. Do not add write endpoints as a shortcut to enable live trading. Any future execution architecture must undergo a separate security review, explicit owner authorization, least-privilege key design, idempotency, risk enforcement, and reconciliation.

## Environment

- `RELAY_TOKEN`: required, at least 32 random characters. Configure the same value as a server-only secret in the main application.
- `PORT`: optional, defaults to `8080`.
- `BINANCE_BASE`: optional, defaults to `https://api.binance.com`; only `https://api.binance.com` and `https://testnet.binance.vision` are accepted.

## Run and test

Requires Node.js 22+.

```bash
npm test
npm start
```

Health check: `GET /healthz`  
Protected egress check: `GET /whoami` with `X-Relay-Token`  
Relay transport: `POST /binance` with `X-Relay-Token`, `X-Binance-Method: GET`, and an allowlisted `X-Binance-Path`.

The outer POST is only the relay's internal transport. The upstream Binance request is always GET; no request body is forwarded.
