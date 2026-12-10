# CryptoAnalys

Live / OTC signal desk: instrument + expiry → CALL / PUT / NO TRADE (or always CALL/PUT in Forced mode), with an 8-stage pipeline plus a secondary **8 checks** panel (Trend 1h, Support, Move over expiry, Market speed, Momentum, EMA 50/200, Price at level, RSI 21 + sideways filter).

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

## How to use

1. Choose **Live** or **OTC (demo)**, instrument, and expiry (`5s`, `15s`, `1m`…`15m` — including FX).
2. Pick **Signal mode**:
   - **Strict** — selective; prefers NO TRADE unless strong confluence.
   - **Light** — more CALL/PUT, looser gates.
   - **Forced / Always direction** — never NO TRADE; always LONG/SHORT (CALL/PUT) from 8-check + stage net score.
3. Click **Получить сигнал / Get signal**.
4. Read primary direction (`CALL · HIGHER` / `PUT · LOWER` when labels are on) and the **8 checks** consensus (`6 of 8 · LOWER`).
5. Profile: language, timezone, delay, show %, show HIGHER/LOWER.

## Data sources

- **Crypto Live:** Binance Vision 1m klines (browser CORS-friendly; proxy optional).
- **EUR/USD, Gold GC=F, DXY Live:** Yahoo Finance public 1m chart API via same-origin `/api/yahoo` proxy (required in browsers because Yahoo does not send CORS headers).
- **OTC:** labeled synthetic demo only.

## Product notes

- Strict prefers NO TRADE unless confluence and context filters pass.
- Forced mode always emits CALL/PUT when candles load (still honest about LIVE UNAVAILABLE).
- 8 checks are computed from the same candle series — consensus is filter agreement, not a winrate.
- Profile: language (RU/EN), timezone, extra delay, show/hide agreement %, show HIGHER/LOWER.
- Gold pass-rate scores each gold instrument against its own live feed when possible; OTC gold is not auto-scored as live GC=F.
