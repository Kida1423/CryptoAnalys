# CryptoAnalys

Live / OTC signal desk: instrument + expiry → CALL / PUT / NO TRADE with an 8-stage confluence pipeline.

## Run

```bash
npm install
npm run dev
```

Dev URL: http://127.0.0.1:5173

Production-like (static `dist` + Yahoo/Binance proxies):

```bash
npm run build
npm start
```

Or: `npm run preview` (Vite preview also proxies `/api/yahoo` and `/api/binance`).

## Data sources

- **Crypto Live:** Binance Vision 1m klines (browser CORS-friendly; proxy optional).
- **EUR/USD, Gold GC=F, DXY Live:** Yahoo Finance public 1m chart API via same-origin `/api/yahoo` proxy (required in browsers because Yahoo does not send CORS headers).
- **OTC:** labeled synthetic demo only.

## Product notes

- Precision mode prefers NO TRADE unless confluence and context filters pass.
- Profile: language (RU/EN), timezone, extra delay, show/hide agreement %.
- Gold pass-rate scores each gold instrument against its own live feed when possible; OTC gold is not auto-scored as live GC=F.
