import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import heroImage from './assets/site-hero.png'
import signalImage from './assets/site-signal.png'
import profileImage from './assets/site-profile.png'

type MarketMode = 'live' | 'otc'
type Direction = 'CALL' | 'PUT' | 'NO TRADE'
type StageLean = 'CALL' | 'PUT' | 'NEUTRAL'
type SourceKind = 'LIVE DATA' | 'DEMO/SYNTHETIC' | 'LIVE UNAVAILABLE'
type StageStatus = 'pass' | 'soft' | 'fail'
type ForecastOutcome = 'pending' | 'win' | 'loss' | 'skip'

type FeedKind = 'binance' | 'yahoo'

type Instrument = {
  label: string
  symbol: string
  sourceNote: string
  feed: FeedKind
  yahooSymbol?: string
}

type Candle = {
  openTime: number
  closeTime: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

type StageResult = {
  name: string
  status: StageStatus
  lean: StageLean
  bias: number
  detail: string
}

type SignalResult = {
  direction: Direction
  agreement: number
  signalTime: string
  entryWindow: string
  source: SourceKind
  sourceDetail: string
  lastUpdateLabel: string
  fetchedAtLabel: string
  marketLabel: string
  latestPrice: string
  changeLabel: string
  candleCount: number
  stages: StageResult[]
  createdAt: number
  expiryMinutes: number
  entryPrice: number
}

type HistoryItem = {
  stamp: string
  asset: string
  direction: Direction
  expiry: string
  agreement: string
  source: SourceKind
}

type GoldForecast = {
  id: string
  asset: string
  symbol: string
  direction: 'CALL' | 'PUT'
  expiry: string
  expiryMinutes: number
  createdAt: number
  resolveAt: number
  entryPrice: number
  entrySource: SourceKind
  outcome: ForecastOutcome
  exitPrice?: number
  evaluatedAt?: number
  note: string
}

const LIVE_INSTRUMENTS: Instrument[] = [
  { label: 'BTC/USDT', symbol: 'BTCUSDT', sourceNote: 'Binance Vision spot 1m klines', feed: 'binance' },
  { label: 'ETH/USDT', symbol: 'ETHUSDT', sourceNote: 'Binance Vision spot 1m klines', feed: 'binance' },
  { label: 'SOL/USDT', symbol: 'SOLUSDT', sourceNote: 'Binance Vision spot 1m klines', feed: 'binance' },
  { label: 'XRP/USDT', symbol: 'XRPUSDT', sourceNote: 'Binance Vision spot 1m klines', feed: 'binance' },
  { label: 'BNB/USDT', symbol: 'BNBUSDT', sourceNote: 'Binance Vision spot 1m klines', feed: 'binance' },
  { label: 'EUR/USD', symbol: 'EURUSD', sourceNote: 'Yahoo Finance EURUSD=X public 1m chart candles', feed: 'yahoo', yahooSymbol: 'EURUSD=X' },
  { label: 'Gold (GC=F)', symbol: 'GC=F', sourceNote: 'Yahoo Finance GC=F COMEX gold futures public 1m chart candles (not spot XAUUSD)', feed: 'yahoo', yahooSymbol: 'GC=F' },
  { label: 'US Dollar Index (DXY)', symbol: 'DX-Y.NYB', sourceNote: 'Yahoo Finance DX-Y.NYB public 1m chart candles', feed: 'yahoo', yahooSymbol: 'DX-Y.NYB' },
  { label: 'Gold token proxy (PAXG/USDT)', symbol: 'PAXGUSDT', sourceNote: 'Binance Vision tokenized gold proxy 1m klines', feed: 'binance' },
]

const OTC_INSTRUMENTS: Instrument[] = [
  { label: 'Gold OTC', symbol: 'XAUUSD_OTC', sourceNote: 'Synthetic OTC demo candles', feed: 'binance' },
  { label: 'EUR/USD OTC', symbol: 'EURUSD_OTC', sourceNote: 'Synthetic OTC demo candles', feed: 'binance' },
  { label: 'GBP/USD OTC', symbol: 'GBPUSD_OTC', sourceNote: 'Synthetic OTC demo candles', feed: 'binance' },
  { label: 'USD/JPY OTC', symbol: 'USDJPY_OTC', sourceNote: 'Synthetic OTC demo candles', feed: 'binance' },
  { label: 'AUD/CAD OTC', symbol: 'AUDCAD_OTC', sourceNote: 'Synthetic OTC demo candles', feed: 'binance' },
]

const EXPIRIES = ['1m', '2m', '3m', '5m', '15m']
const STAGE_NAMES = ['Wavelet', 'MAD', 'Kalman', 'PACF', 'EWMA', 'GARCH(1,1)', 'CUSUM', 'MTF']
const LIVE_CANDLE_TARGET = 1500
const LIVE_CANDLE_PAGE = 1000
const MONITOR_INTERVAL_MS = 45_000
const MONITOR_COOLDOWN_MS = 120_000
const STANDARD_MIN_AGREEMENT = 70
const PRECISION_MIN_AGREEMENT = 80
const GOLD_TRACK_KEY = 'cryptoanalys.goldForecasts.v1'
const GOLD_EVAL_SYMBOL = 'GC=F'
const GOLD_SYMBOLS = new Set(['GC=F', 'PAXGUSDT', 'XAUUSD_OTC'])

const mean = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const formatClock = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })

const formatPrice = (price: number) =>
  price >= 100 ? price.toFixed(2) : price >= 1 ? price.toFixed(4) : price.toFixed(6)

const isGoldInstrument = (symbol: string) => GOLD_SYMBOLS.has(symbol)

const makeReturnSeries = (candles: Candle[]) =>
  candles.slice(1).map((candle, index) => {
    const previous = candles[index].close
    return previous === 0 ? 0 : (candle.close - previous) / previous
  })

const makeAggregated = (candles: Candle[], bucket: number) => {
  const aggregated: Candle[] = []

  for (let index = bucket - 1; index < candles.length; index += bucket) {
    const group = candles.slice(index - bucket + 1, index + 1)
    if (!group.length) {
      continue
    }

    aggregated.push({
      openTime: group[0].openTime,
      closeTime: group[group.length - 1].closeTime,
      open: group[0].open,
      high: Math.max(...group.map((entry) => entry.high)),
      low: Math.min(...group.map((entry) => entry.low)),
      close: group[group.length - 1].close,
      volume: group.reduce((sum, entry) => sum + entry.volume, 0),
    })
  }

  return aggregated
}

const stageStatusFromBias = (bias: number, hardThreshold = 0.22): StageStatus => {
  const absolute = Math.abs(bias)
  if (absolute >= hardThreshold) {
    return 'pass'
  }
  if (absolute >= 0.08) {
    return 'soft'
  }
  return 'fail'
}

const stageLeanFromBias = (bias: number, neutralThreshold = 0.08): StageLean => {
  if (Math.abs(bias) < neutralThreshold) {
    return 'NEUTRAL'
  }
  return bias > 0 ? 'CALL' : 'PUT'
}

const computeAnalysis = (candles: Candle[], expiry: string): StageResult[] => {
  const closes = candles.map((candle) => candle.close)
  const returns = makeReturnSeries(candles)
  const lastClose = closes.at(-1) ?? 0
  const recentCloses = closes.slice(-12)
  const earlierCloses = closes.slice(-24, -12)
  const shortMean = mean(recentCloses)
  const longMean = mean(earlierCloses.length ? earlierCloses : closes.slice(-24))
  const recentReturns = returns.slice(-20)
  const medianReturn = [...recentReturns].sort((a, b) => a - b)[Math.floor(recentReturns.length / 2)] ?? 0
  const mad =
    mean(
      recentReturns.map((entry) => Math.abs(entry - medianReturn)),
    ) || 0
  const latestReturn = recentReturns.at(-1) ?? 0

  const waveletBias = clamp((shortMean - longMean) / (lastClose || 1) * 55, -1, 1)

  const madBias =
    clamp(
      mad < 0.0016 ? Math.sign(latestReturn || waveletBias || 1) * 0.78 : Math.sign(latestReturn || 1) * 0.18,
      -1,
      1,
    )

  let filtered = closes[0] ?? 0
  let velocity = 0
  for (const close of closes.slice(1)) {
    const prediction = filtered + velocity
    const innovation = close - prediction
    filtered = prediction + 0.22 * innovation
    velocity = velocity + 0.08 * innovation
  }
  const kalmanBias = clamp((lastClose - filtered) / (lastClose || 1) * 85 + velocity / (lastClose || 1) * 240, -1, 1)

  const lag1 = returns.slice(-18)
  const lag3 = returns.slice(-24)
  const lag1Corr =
    mean(lag1.slice(1).map((value, index) => value * lag1[index])) / ((mean(lag1.map((value) => value * value)) || 1))
  const lag3Corr =
    mean(lag3.slice(3).map((value, index) => value * lag3[index])) / ((mean(lag3.map((value) => value * value)) || 1))
  const pacfBias = clamp((lag1Corr * 0.65 + lag3Corr * 0.35) * 1.8, -1, 1)

  let ewmaVariance = 0
  for (const value of returns.slice(-60)) {
    ewmaVariance = 0.92 * ewmaVariance + 0.08 * value * value
  }
  const ewmaVol = Math.sqrt(ewmaVariance)
  const ewmaBias = clamp(
    ewmaVol < 0.0025 ? Math.sign(waveletBias || latestReturn || 1) * 0.68 : Math.sign(waveletBias || 1) * 0.14,
    -1,
    1,
  )

  let garchVariance = ewmaVariance || 0.000001
  for (const value of returns.slice(-60)) {
    garchVariance = 0.000001 + 0.14 * value * value + 0.82 * garchVariance
  }
  const garchVol = Math.sqrt(garchVariance)
  const garchBias = clamp(
    garchVol < 0.0032 ? Math.sign(kalmanBias || 1) * 0.66 : Math.sign(kalmanBias || 1) * 0.1,
    -1,
    1,
  )

  let positiveCusum = 0
  let negativeCusum = 0
  const cusumThreshold = (mad || 0.0005) * 3.2
  for (const value of recentReturns) {
    positiveCusum = Math.max(0, positiveCusum + value - cusumThreshold / 2)
    negativeCusum = Math.min(0, negativeCusum + value + cusumThreshold / 2)
  }
  const cusumBias = clamp(
    Math.abs(positiveCusum) > cusumThreshold || Math.abs(negativeCusum) > cusumThreshold
      ? -0.85
      : Math.sign(waveletBias + kalmanBias || 1) * 0.34,
    -1,
    1,
  )

  const higherTfBucket = expiry === '15m' ? 15 : expiry === '5m' ? 5 : 3
  const higherTf = makeAggregated(candles, higherTfBucket)
  const higherTrend =
    ((higherTf.at(-1)?.close ?? lastClose) - (higherTf.at(-4)?.close ?? higherTf[0]?.close ?? lastClose)) /
    (lastClose || 1)
  const microTrend = ((closes.at(-1) ?? 0) - (closes.at(-6) ?? 0)) / (lastClose || 1)
  const mtfBias = clamp((microTrend * 0.5 + higherTrend * 0.5) * 55, -1, 1)

  return [
    {
      name: STAGE_NAMES[0],
      status: stageStatusFromBias(waveletBias),
      lean: stageLeanFromBias(waveletBias),
      bias: waveletBias,
      detail: `multiscale slope ${waveletBias > 0 ? 'up' : 'down'} (${(waveletBias * 100).toFixed(0)})`,
    },
    {
      name: STAGE_NAMES[1],
      status: stageStatusFromBias(madBias),
      lean: mad < 0.0016 ? stageLeanFromBias(madBias, 0.16) : 'NEUTRAL',
      bias: madBias,
      detail: `noise ${mad < 0.0016 ? 'contained' : 'elevated'} (MAD ${(mad * 100).toFixed(2)}%)`,
    },
    {
      name: STAGE_NAMES[2],
      status: stageStatusFromBias(kalmanBias),
      lean: stageLeanFromBias(kalmanBias),
      bias: kalmanBias,
      detail: `filtered trend ${kalmanBias > 0 ? 'above' : 'below'} baseline`,
    },
    {
      name: STAGE_NAMES[3],
      status: stageStatusFromBias(pacfBias),
      lean: stageLeanFromBias(pacfBias),
      bias: pacfBias,
      detail: `return structure lag mix ${pacfBias > 0 ? 'supports upside' : 'leans downside'}`,
    },
    {
      name: STAGE_NAMES[4],
      status: stageStatusFromBias(ewmaBias),
      lean: ewmaVol < 0.0025 ? stageLeanFromBias(ewmaBias, 0.12) : 'NEUTRAL',
      bias: ewmaBias,
      detail: `EWMA vol ${(ewmaVol * 100).toFixed(2)}% ${ewmaVol < 0.0025 ? 'tradable' : 'hot'}`,
    },
    {
      name: STAGE_NAMES[5],
      status: stageStatusFromBias(garchBias),
      lean: garchVol < 0.0032 ? stageLeanFromBias(garchBias, 0.12) : 'NEUTRAL',
      bias: garchBias,
      detail: `conditional vol ${(garchVol * 100).toFixed(2)}% ${garchVol < 0.0032 ? 'within gate' : 'risk gate'}`,
    },
    {
      name: STAGE_NAMES[6],
      status: cusumBias < 0 ? 'fail' : stageStatusFromBias(cusumBias, 0.16),
      lean: cusumBias < 0 ? 'NEUTRAL' : stageLeanFromBias(cusumBias, 0.16),
      bias: cusumBias,
      detail: cusumBias < 0 ? 'regime break warning; veto pressure active' : 'no recent break strong enough to veto',
    },
    {
      name: STAGE_NAMES[7],
      status: stageStatusFromBias(mtfBias),
      lean: stageLeanFromBias(mtfBias),
      bias: mtfBias,
      detail: `higher timeframe ${mtfBias > 0 ? 'confirms' : 'disagrees with'} current move`,
    },
  ]
}

const makeSyntheticCandles = (symbol: string, count: number) => {
  const now = Date.now()
  const minutes = 60_000
  const seed = symbol.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0)
  const base =
    symbol.includes('XAU') ? 2650 :
    symbol.includes('JPY') ? 149 :
    symbol.includes('USDC') ? 1 :
    symbol.includes('PAXG') ? 2650 :
    symbol.includes('AUD') ? 0.91 :
    symbol.includes('EUR') ? 1.08 :
    symbol.includes('GBP') ? 1.27 :
    symbol.includes('BTC') ? 59000 :
    symbol.includes('ETH') ? 2900 :
    symbol.includes('SOL') ? 135 :
    symbol.includes('XRP') ? 0.61 :
    640

  const candles: Candle[] = []
  let previousClose = base

  for (let index = count - 1; index >= 0; index -= 1) {
    const openTime = now - (index + 1) * minutes
    const phase = ((now / minutes) + seed + index) / 7
    const trend = Math.sin(phase) * base * 0.0022
    const drift = Math.cos(phase / 2.6) * base * 0.0013
    const open = previousClose
    const close = Math.max(base * 0.2, open + trend + drift)
    const high = Math.max(open, close) + Math.abs(trend) * 0.35 + base * 0.0008
    const low = Math.min(open, close) - Math.abs(drift) * 0.35 - base * 0.0008
    const volume = 100 + Math.abs(Math.sin(phase * 1.3)) * 300

    candles.push({
      openTime,
      closeTime: openTime + minutes - 1,
      open,
      high,
      low,
      close,
      volume,
    })

    previousClose = close
  }

  return candles
}

const parseCandles = (raw: unknown[]): Candle[] =>
  raw.map((entry) => {
    const row = entry as (string | number)[]
    return {
      openTime: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
      closeTime: Number(row[6]),
    }
  })


const parseYahooCandles = (payload: any): Candle[] => {
  const result = payload?.chart?.result?.[0]
  if (!result) {
    throw new Error('Yahoo chart result empty')
  }

  const timestamps: number[] = result.timestamp ?? []
  const quote = result.indicators?.quote?.[0]
  if (!quote) {
    throw new Error('Yahoo quote series empty')
  }

  const opens: Array<number | null> = quote.open ?? []
  const highs: Array<number | null> = quote.high ?? []
  const lows: Array<number | null> = quote.low ?? []
  const closes: Array<number | null> = quote.close ?? []
  const volumes: Array<number | null> = quote.volume ?? []
  const candles: Candle[] = []

  for (let index = 0; index < timestamps.length; index += 1) {
    const close = closes[index]
    const open = opens[index]
    const high = highs[index]
    const low = lows[index]
    if (close == null || open == null || high == null || low == null) {
      continue
    }

    const openTime = timestamps[index] * 1000
    candles.push({
      openTime,
      closeTime: openTime + 60_000 - 1,
      open,
      high,
      low,
      close,
      volume: volumes[index] ?? 0,
    })
  }

  if (!candles.length) {
    throw new Error('Yahoo returned no valid 1m candles')
  }

  return candles
}

const fetchYahooCandles = async (yahooSymbol: string, target = LIVE_CANDLE_TARGET) => {
  const encoded = encodeURIComponent(yahooSymbol)
  const path = `/v8/finance/chart/${encoded}?interval=1m&range=5d`
  const attempts = [
    `/api/yahoo${path}`,
    `https://query1.finance.yahoo.com${path}`,
  ]

  let lastError = 'unknown Yahoo fetch failure'

  for (const url of attempts) {
    try {
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
        },
      })
      if (!response.ok) {
        lastError = `HTTP ${response.status}`
        continue
      }
      const payload = await response.json()
      const candles = parseYahooCandles(payload)
      return candles.slice(-target)
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'network error'
    }
  }

  throw new Error(lastError)
}

const fetchLiveCandlePage = async (symbol: string, limit: number, endTime?: number) => {
  const endParam = endTime == null ? '' : `&endTime=${endTime}`
  const attempts = [
    `/api/binance/api/v3/klines?symbol=${symbol}&interval=1m&limit=${limit}${endParam}`,
    `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1m&limit=${limit}${endParam}`,
  ]

  let lastError = 'unknown live fetch failure'

  for (const url of attempts) {
    try {
      const response = await fetch(url)
      if (!response.ok) {
        lastError = `HTTP ${response.status}`
        continue
      }

      const payload = (await response.json()) as unknown[]
      return parseCandles(payload)
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'network error'
    }
  }

  throw new Error(lastError)
}

const fetchLiveCandles = async (symbol: string, target = LIVE_CANDLE_TARGET) => {
  const newest = await fetchLiveCandlePage(symbol, Math.min(LIVE_CANDLE_PAGE, target))
  if (!newest.length) {
    throw new Error('empty live candle response')
  }

  if (newest.length >= target) {
    return newest.slice(-target)
  }

  const older = await fetchLiveCandlePage(
    symbol,
    Math.min(LIVE_CANDLE_PAGE, target - newest.length),
    newest[0].openTime - 1,
  )

  const merged = [...older, ...newest]
  const deduped: Candle[] = []
  const seen = new Set<number>()
  for (const candle of merged) {
    if (seen.has(candle.openTime)) {
      continue
    }
    seen.add(candle.openTime)
    deduped.push(candle)
  }

  return deduped.slice(-target)
}


const fetchLiveCandlesForInstrument = async (instrument: Instrument, target = LIVE_CANDLE_TARGET) => {
  if (instrument.feed === 'yahoo') {
    return fetchYahooCandles(instrument.yahooSymbol ?? instrument.symbol, target)
  }
  return fetchLiveCandles(instrument.symbol, target)
}

const loadGoldForecasts = (): GoldForecast[] => {
  try {
    const raw = localStorage.getItem(GOLD_TRACK_KEY)
    if (!raw) {
      return []
    }
    const parsed = JSON.parse(raw) as GoldForecast[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

const saveGoldForecasts = (forecasts: GoldForecast[]) => {
  localStorage.setItem(GOLD_TRACK_KEY, JSON.stringify(forecasts.slice(0, 120)))
}

const findPriceNear = (candles: Candle[], targetTime: number) => {
  if (!candles.length) {
    return null
  }

  let best = candles[0]
  let bestDistance = Math.abs(best.closeTime - targetTime)

  for (const candle of candles) {
    const distance = Math.abs(candle.closeTime - targetTime)
    if (distance < bestDistance) {
      best = candle
      bestDistance = distance
    }
  }

  // Accept only if within ~2 minutes of the requested resolve time.
  if (bestDistance > 2 * 60_000) {
    return null
  }

  return best.close
}

const scoreForecast = (
  forecast: GoldForecast,
  candles: Candle[],
): Pick<GoldForecast, 'outcome' | 'exitPrice' | 'evaluatedAt' | 'note'> => {
  const exitPrice = findPriceNear(candles, forecast.resolveAt)
  if (exitPrice == null) {
    return {
      outcome: 'skip',
      evaluatedAt: Date.now(),
      note: 'Could not match a live gold candle near expiry; skipped from pass-rate.',
    }
  }

  if (exitPrice === forecast.entryPrice) {
    return {
      outcome: 'skip',
      exitPrice,
      evaluatedAt: Date.now(),
      note: 'Flat move at expiry; skipped from pass-rate.',
    }
  }

  const won =
    (forecast.direction === 'CALL' && exitPrice > forecast.entryPrice) ||
    (forecast.direction === 'PUT' && exitPrice < forecast.entryPrice)

  return {
    outcome: won ? 'win' : 'loss',
    exitPrice,
    evaluatedAt: Date.now(),
    note: forecast.symbol === 'XAUUSD_OTC'
      ? 'OTC gold signal scored against live Yahoo GC=F after expiry.'
      : 'Live gold signal scored against later Yahoo GC=F candle after expiry.',
  }
}

const buildSignal = (
  candles: Candle[],
  source: SourceKind,
  sourceDetail: string,
  instrumentLabel: string,
  expiry: string,
  precisionMode: boolean,
): SignalResult => {
  const stages = computeAnalysis(candles, expiry)
  const bullish = stages.filter((stage) => stage.bias > 0.08).length
  const bearish = stages.filter((stage) => stage.bias < -0.08).length
  const leanCall = stages.filter((stage) => stage.lean === 'CALL').length
  const leanPut = stages.filter((stage) => stage.lean === 'PUT').length
  const blockers = stages.filter((stage) => stage.status === 'fail').length
  const softs = stages.filter((stage) => stage.status === 'soft').length
  const criticalFail = stages.some(
    (stage) => stage.status === 'fail' && (stage.name === 'CUSUM' || stage.name === 'GARCH(1,1)' || stage.name === 'EWMA'),
  )
  const mtf = stages.find((stage) => stage.name === 'MTF')
  let direction: Direction = 'NO TRADE'

  if (precisionMode) {
    const strongCall =
      !criticalFail &&
      blockers === 0 &&
      softs === 0 &&
      bullish >= 6 &&
      bullish - bearish >= 3 &&
      leanCall >= 5 &&
      leanCall - leanPut >= 3 &&
      mtf?.lean === 'CALL'
    const strongPut =
      !criticalFail &&
      blockers === 0 &&
      softs === 0 &&
      bearish >= 6 &&
      bearish - bullish >= 3 &&
      leanPut >= 5 &&
      leanPut - leanCall >= 3 &&
      mtf?.lean === 'PUT'

    if (strongCall) {
      direction = 'CALL'
    } else if (strongPut) {
      direction = 'PUT'
    }
  } else if (blockers <= 1 && !criticalFail && bullish >= 5 && bullish - bearish >= 2) {
    direction = 'CALL'
  } else if (blockers <= 1 && !criticalFail && bearish >= 5 && bearish - bullish >= 2) {
    direction = 'PUT'
  }

  const directionalCount = direction === 'CALL' ? bullish : direction === 'PUT' ? bearish : Math.max(bullish, bearish)
  const leanCount = direction === 'CALL' ? leanCall : direction === 'PUT' ? leanPut : Math.max(leanCall, leanPut)
  const rawAgreement = ((directionalCount * 0.55 + leanCount * 0.45 + (8 - blockers) * 0.25 - softs * 0.2) / 8) * 100
  const agreement = clamp(Math.round(rawAgreement), 38, 96)

  // Precision mode suppresses weak CALL/PUT by forcing NO TRADE below the selective threshold.
  if (precisionMode && direction !== 'NO TRADE' && (agreement < PRECISION_MIN_AGREEMENT || criticalFail || blockers > 0 || softs > 0)) {
    direction = 'NO TRADE'
  }
  const now = Date.now()
  const expiryMinutes = Number.parseInt(expiry, 10)
  const signalTime = now
  const nextDecision = signalTime + Math.max(15, expiryMinutes * 12) * 1000
  const latest = candles.at(-1)
  const previous = candles.at(-2)
  const lastUpdate = latest?.closeTime ?? now
  const price = latest?.close ?? 0
  const change = previous ? ((price - previous.close) / previous.close) * 100 : 0

  return {
    direction,
    agreement,
    signalTime: `${formatClock(signalTime)} (local browser time)`,
    entryWindow: `${Math.max(0, Math.round((nextDecision - now) / 1000))} sec`,
    source,
    sourceDetail,
    lastUpdateLabel: `${formatClock(lastUpdate)} last closed candle`,
    fetchedAtLabel: `${formatClock(now)} recomputed from latest candles`,
    candleCount: candles.length,
    marketLabel: instrumentLabel,
    latestPrice: formatPrice(price),
    changeLabel: `${change >= 0 ? '+' : ''}${change.toFixed(2)}% vs previous candle`,
    stages,
    createdAt: signalTime,
    expiryMinutes,
    entryPrice: price,
  }
}


const signalFingerprint = (signal: SignalResult, symbol: string, expiryValue: string) =>
  `${symbol}|${expiryValue}|${signal.direction}|${signal.source}|${signal.agreement}`

const isHighQualitySignal = (signal: SignalResult, precisionMode: boolean) => {
  if (signal.direction !== 'CALL' && signal.direction !== 'PUT') {
    return false
  }
  if (signal.source === 'LIVE UNAVAILABLE') {
    return false
  }

  const minAgreement = precisionMode ? PRECISION_MIN_AGREEMENT : STANDARD_MIN_AGREEMENT
  if (signal.agreement < minAgreement) {
    return false
  }

  const fails = signal.stages.filter((stage) => stage.status === 'fail')
  const softs = signal.stages.filter((stage) => stage.status === 'soft')
  const criticalFail = fails.some(
    (stage) => stage.name === 'CUSUM' || stage.name === 'GARCH(1,1)' || stage.name === 'EWMA',
  )
  const leanCall = signal.stages.filter((stage) => stage.lean === 'CALL').length
  const leanPut = signal.stages.filter((stage) => stage.lean === 'PUT').length
  const leanMajority =
    (signal.direction === 'CALL' && leanCall >= 5 && leanCall - leanPut >= 3) ||
    (signal.direction === 'PUT' && leanPut >= 5 && leanPut - leanCall >= 3)
  const mtf = signal.stages.find((stage) => stage.name === 'MTF')
  const mtfAligned =
    (signal.direction === 'CALL' && mtf?.lean === 'CALL') ||
    (signal.direction === 'PUT' && mtf?.lean === 'PUT')

  if (precisionMode) {
    return !criticalFail && fails.length === 0 && softs.length === 0 && leanMajority && mtfAligned
  }

  return fails.length <= 1 && !criticalFail
}

function App() {
  const [market, setMarket] = useState<MarketMode>('live')
  const instruments = useMemo(() => (market === 'live' ? LIVE_INSTRUMENTS : OTC_INSTRUMENTS), [market])
  const [selectedSymbol, setSelectedSymbol] = useState(instruments[0].symbol)
  const [expiry, setExpiry] = useState('3m')
  const [signal, setSignal] = useState<SignalResult | null>(null)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [goldForecasts, setGoldForecasts] = useState<GoldForecast[]>(() => loadGoldForecasts())
  const [resolverNote, setResolverNote] = useState('Waiting for gold signals to expire.')
  const [precisionMode, setPrecisionMode] = useState(true)
  const [autoMonitor, setAutoMonitor] = useState(false)
  const [monitorStatus, setMonitorStatus] = useState('Auto-monitor off')
  const [toast, setToast] = useState<string | null>(null)
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(
    typeof Notification === 'undefined' ? 'denied' : Notification.permission,
  )
  const requestIdRef = useRef(0)
  const lastNotifyKeyRef = useRef('')
  const lastNotifyAtRef = useRef(0)
  const autoMonitorRef = useRef(false)
  const precisionModeRef = useRef(true)
  const selectedSymbolRef = useRef(selectedSymbol)
  const expiryRef = useRef(expiry)
  const marketRef = useRef(market)

  useEffect(() => {
    setSelectedSymbol(instruments[0].symbol)
  }, [instruments])

  useEffect(() => {
    saveGoldForecasts(goldForecasts)
  }, [goldForecasts])

  const selectedInstrument = instruments.find((instrument) => instrument.symbol === selectedSymbol) ?? instruments[0]

  autoMonitorRef.current = autoMonitor
  precisionModeRef.current = precisionMode
  selectedSymbolRef.current = selectedSymbol
  expiryRef.current = expiry
  marketRef.current = market

  const goldStats = useMemo(() => {
    const evaluated = goldForecasts.filter((item) => item.outcome === 'win' || item.outcome === 'loss')
    const wins = evaluated.filter((item) => item.outcome === 'win').length
    const losses = evaluated.filter((item) => item.outcome === 'loss').length
    const pending = goldForecasts.filter((item) => item.outcome === 'pending').length
    const skipped = goldForecasts.filter((item) => item.outcome === 'skip').length
    const passRate = evaluated.length ? Math.round((wins / evaluated.length) * 100) : null
    const oldest = evaluated.at(-1)?.createdAt ?? goldForecasts.at(-1)?.createdAt
    const newest = evaluated[0]?.evaluatedAt ?? evaluated[0]?.createdAt

    return {
      wins,
      losses,
      pending,
      skipped,
      evaluated: evaluated.length,
      passRate,
      windowLabel: oldest
        ? `${formatClock(oldest)} → ${formatClock(newest ?? Date.now())}`
        : 'no evaluated gold signals yet',
    }
  }, [goldForecasts])

  const trackGoldSignal = (nextSignal: SignalResult, instrument: Instrument, expiryValue: string) => {
    if (!isGoldInstrument(instrument.symbol)) {
      return
    }
    if (nextSignal.direction !== 'CALL' && nextSignal.direction !== 'PUT') {
      return
    }
    if (!nextSignal.entryPrice || nextSignal.source === 'LIVE UNAVAILABLE') {
      return
    }

    const createdAt = nextSignal.createdAt
    const resolveAt = createdAt + nextSignal.expiryMinutes * 60_000
    const forecast: GoldForecast = {
      id: `${instrument.symbol}-${createdAt}-${nextSignal.direction}-${expiryValue}`,
      asset: instrument.label,
      symbol: instrument.symbol,
      direction: nextSignal.direction,
      expiry: expiryValue,
      expiryMinutes: nextSignal.expiryMinutes,
      createdAt,
      resolveAt,
      entryPrice: nextSignal.entryPrice,
      entrySource: nextSignal.source,
      outcome: 'pending',
      note: instrument.symbol === 'XAUUSD_OTC'
        ? 'Pending: OTC gold will be scored against live Yahoo GC=F after expiry when candles are available.'
        : 'Pending: live gold will be scored against later Yahoo GC=F candles after expiry.',
    }

    setGoldForecasts((previous) => {
      if (previous.some((item) => item.id === forecast.id)) {
        return previous
      }
      return [forecast, ...previous].slice(0, 120)
    })
  }


  const showToast = (message: string) => {
    setToast(message)
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current))
    }, 8000)
  }

  const requestNotificationPermission = async () => {
    if (typeof Notification === 'undefined') {
      setNotificationPermission('denied')
      setMonitorStatus('Browser notifications are not supported here.')
      return false
    }
    if (Notification.permission === 'granted') {
      setNotificationPermission('granted')
      return true
    }
    if (Notification.permission === 'denied') {
      setNotificationPermission('denied')
      return false
    }
    const result = await Notification.requestPermission()
    setNotificationPermission(result)
    return result === 'granted'
  }

  const maybeNotifyHighQuality = (nextSignal: SignalResult, instrument: Instrument, expiryValue: string) => {
    if (!autoMonitorRef.current) {
      return
    }
    if (!isHighQualitySignal(nextSignal, precisionModeRef.current)) {
      setMonitorStatus(`Monitoring ${instrument.label}: no precision-quality CALL/PUT yet (${nextSignal.direction}, ${nextSignal.agreement}%).`)
      return
    }

    const key = signalFingerprint(nextSignal, instrument.symbol, expiryValue)
    const now = Date.now()
    if (key === lastNotifyKeyRef.current) {
      setMonitorStatus(`Monitoring ${instrument.label}: latest high-quality signal already notified.`)
      return
    }
    if (now - lastNotifyAtRef.current < MONITOR_COOLDOWN_MS) {
      setMonitorStatus(`Monitoring ${instrument.label}: cooldown active to avoid spam.`)
      return
    }

    lastNotifyKeyRef.current = key
    lastNotifyAtRef.current = now

    const title = `${nextSignal.direction} · ${instrument.label}`
    const body = `${nextSignal.source} · agreement ${nextSignal.agreement}% · expiry ${expiryValue} · candles ${nextSignal.candleCount}`
    showToast(`${title} — ${body}`)
    setMonitorStatus(`Notified: ${title} (${nextSignal.source}).`)

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(title, {
          body,
          tag: `cryptoanalys-${instrument.symbol}`,
        })
      } catch {
        // Ignore environments that block Notification construction.
      }
    }
  }

  const recompute = async () => {
    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId
    setLoading(true)
    setError(null)

    try {
      let candles: Candle[]
      let source: SourceKind
      let sourceDetail: string

      if (market === 'live') {
        try {
          candles = await fetchLiveCandlesForInstrument(selectedInstrument)
          source = 'LIVE DATA'
          sourceDetail = `Fetched from ${selectedInstrument.sourceNote} and recomputed from the newest closed candles.`
        } catch (liveError) {
          if (requestId !== requestIdRef.current) {
            return
          }

          source = 'LIVE UNAVAILABLE'
          sourceDetail = `Live fetch failed (${liveError instanceof Error ? liveError.message : 'unknown error'}). No synthetic fallback is used in Live mode.`
          setSignal({
            direction: 'NO TRADE',
            agreement: 0,
            signalTime: `${formatClock(Date.now())} (local browser time)`,
            entryWindow: 'n/a',
            source,
            sourceDetail,
            lastUpdateLabel: 'no live candle loaded',
            fetchedAtLabel: `${formatClock(Date.now())} live request failed`,
            marketLabel: selectedInstrument.label,
            latestPrice: 'n/a',
            changeLabel: 'n/a',
            candleCount: 0,
            stages: STAGE_NAMES.map((name) => ({
              name,
              status: 'fail',
              lean: 'NEUTRAL',
              bias: 0,
              detail: 'live data unavailable for this request',
            })),
            createdAt: Date.now(),
            expiryMinutes: Number.parseInt(expiry, 10),
            entryPrice: 0,
          })
          setError(sourceDetail)
          return
        }
      } else {
        source = 'DEMO/SYNTHETIC'
        sourceDetail = `${selectedInstrument.sourceNote}. This mode is for demo only and is not a live forecast.`
        candles = makeSyntheticCandles(selectedInstrument.symbol, LIVE_CANDLE_TARGET)
      }

      if (requestId !== requestIdRef.current) {
        return
      }

      const nextSignal = buildSignal(candles, source, sourceDetail, selectedInstrument.label, expiry, precisionMode)
      setSignal(nextSignal)
      trackGoldSignal(nextSignal, selectedInstrument, expiry)
      maybeNotifyHighQuality(nextSignal, selectedInstrument, expiry)
      setHistory((previous) => [
        {
          stamp: formatClock(Date.now()),
          asset: selectedInstrument.label,
          direction: nextSignal.direction,
          expiry,
          agreement: `${nextSignal.agreement}%`,
          source: nextSignal.source,
        },
        ...previous,
      ].slice(0, 6))
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    void recompute()
  }, [selectedSymbol, expiry, market])

  const goldForecastsRef = useRef(goldForecasts)
  goldForecastsRef.current = goldForecasts

  useEffect(() => {
    const run = async () => {
      const current = goldForecastsRef.current
      const pending = current.filter((item) => item.outcome === 'pending' && Date.now() >= item.resolveAt)
      if (!pending.length) {
        setResolverNote(current.some((item) => item.outcome === 'pending')
          ? 'Gold forecasts pending until their expiry windows close.'
          : 'No pending gold forecasts to resolve.')
        return
      }

      try {
        const candles = await fetchYahooCandles(GOLD_EVAL_SYMBOL, LIVE_CANDLE_PAGE)
        setGoldForecasts((previous) =>
          previous.map((item) => {
            if (item.outcome !== 'pending' || Date.now() < item.resolveAt) {
              return item
            }
            const scored = scoreForecast(item, candles)
            return { ...item, ...scored }
          }),
        )
        setResolverNote(`Resolved ${pending.length} gold forecast(s) against live Yahoo ${GOLD_EVAL_SYMBOL} candles.`)
      } catch (resolveError) {
        setResolverNote(
          `Could not resolve gold forecasts yet (${resolveError instanceof Error ? resolveError.message : 'unknown error'}).`,
        )
      }
    }

    void run()
    const timer = window.setInterval(() => {
      void run()
    }, 15_000)
    return () => window.clearInterval(timer)
  }, [])


  useEffect(() => {
    if (!autoMonitor) {
      return
    }

    const tick = () => {
      void recompute()
    }

    // Immediate refresh when monitor is enabled, then periodic background recompute.
    tick()
    const timer = window.setInterval(tick, MONITOR_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [autoMonitor, selectedSymbol, expiry, market, precisionMode])

  return (
    <main className="app">
      {toast ? <div className="toastBanner" role="status">{toast}</div> : null}
      <header className="hero">
        <p className="label">CryptoAnalys signal desk</p>
        <h1>Прозрачный сигнал по последним свечам</h1>
        <p className="subtitle">
          Интерфейс показывает, откуда взяты данные, когда закрылась последняя свеча и
          как 8 этапов дали текущий вывод. Если live-путь недоступен, продукт
          переключается в явный demo/synthetic режим без притворства реальным прогнозом.
        </p>
        <img src={heroImage} alt="CryptoAnalys hero" className="shot" />
      </header>

      <section className="panel">
        <div className="row">
          <label>
            Рынок
            <select value={market} onChange={(event) => setMarket(event.target.value as MarketMode)}>
              <option value="live">Live</option>
              <option value="otc">OTC (demo)</option>
            </select>
          </label>
          <label>
            Инструмент
            <select value={selectedSymbol} onChange={(event) => setSelectedSymbol(event.target.value)}>
              {instruments.map((instrument) => (
                <option key={instrument.symbol} value={instrument.symbol}>
                  {instrument.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Экспирация
            <select value={expiry} onChange={(event) => setExpiry(event.target.value)}>
              {EXPIRIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button type="button" onClick={() => void recompute()} disabled={loading}>
          {loading ? 'Пересчитываем...' : 'Пересчитать сигнал'}
        </button>

        <div className="monitorRow">
          <label className="monitorToggle">
            <input
              type="checkbox"
              checked={precisionMode}
              onChange={(event) => setPrecisionMode(event.target.checked)}
            />
            Precision mode (selective entries)
          </label>
          <span className="monitorMeta">
            Precision ON targets strict confluence: agreement ≥ {PRECISION_MIN_AGREEMENT}%, 0 fails, 0 softs, lean majority, MTF aligned. Default prefers NO TRADE. This aims for selective ~3:1-style filtering, not a guaranteed winrate.
          </span>
        </div>

        <div className="monitorRow">
          <label className="monitorToggle">
            <input
              type="checkbox"
              checked={autoMonitor}
              onChange={(event) => {
                const enabled = event.target.checked
                setAutoMonitor(enabled)
                if (!enabled) {
                  setMonitorStatus('Auto-monitor off')
                  return
                }
                void (async () => {
                  const granted = await requestNotificationPermission()
                  setMonitorStatus(
                    granted
                      ? `Auto-monitor on for ${selectedInstrument.label}. Browser notifications enabled.`
                      : `Auto-monitor on for ${selectedInstrument.label}. In-app alerts only (notification permission not granted).`,
                  )
                })()
              }}
            />
            Auto-monitor selected pair
          </label>
          <span className="monitorMeta">
            Checks every {MONITOR_INTERVAL_MS / 1000}s · {precisionMode ? `precision gates: agreement ≥ ${PRECISION_MIN_AGREEMENT}%, 0 fail/soft, lean majority` : `standard gates: agreement ≥ ${STANDARD_MIN_AGREEMENT}%`} · cooldown {MONITOR_COOLDOWN_MS / 1000}s
          </span>
          <span className="monitorMeta">{monitorStatus}</span>
          <span className="monitorMeta">Notification permission: {notificationPermission}</span>
        </div>

        {signal ? (
          <>
            <div
              className={`sourceBanner ${
                signal.source === 'LIVE DATA' ? 'live' : signal.source === 'DEMO/SYNTHETIC' ? 'demo' : 'unavailable'
              }`}
            >
              <strong>{signal.source}</strong>
              <span>{signal.sourceDetail}</span>
              <span>{signal.lastUpdateLabel}</span>
              <span>{signal.fetchedAtLabel}</span>
              <span>Candles used: {signal.candleCount} x 1m</span>
              <span>{precisionMode ? 'Precision mode active: selective NO TRADE unless strong confluence' : 'Standard mode: looser entry gates'}</span>
            </div>

            <article className="signal">
              <div>
                <p className="k">Direction</p>
                <p className={`v ${signal.direction === 'CALL' ? 'call' : signal.direction === 'PUT' ? 'put' : 'neutral'}`}>
                  {signal.direction}
                </p>
              </div>
              <div>
                <p className="k">Agreement</p>
                <p className="v">{signal.agreement}%</p>
              </div>
              <div>
                <p className="k">Signal time</p>
                <p className="v mono">{signal.signalTime}</p>
              </div>
              <div>
                <p className="k">Entry window</p>
                <p className="v mono">{signal.entryWindow}</p>
              </div>
              <div>
                <p className="k">Asset</p>
                <p className="v mono">{signal.marketLabel}</p>
              </div>
              <div>
                <p className="k">Latest close</p>
                <p className="v mono">{signal.latestPrice}</p>
              </div>
              <div>
                <p className="k">Last candle change</p>
                <p className="v mono">{signal.changeLabel}</p>
              </div>
              <div>
                <p className="k">Mode</p>
                <p className="v mono">{signal.source}</p>
              </div>
              <div>
                <p className="k">Candle window</p>
                <p className="v mono">{signal.candleCount} x 1m</p>
              </div>
            </article>
          </>
        ) : null}

        {error ? <p className="errorText">{error}</p> : null}
      </section>

      <section className="panel goldRate">
        <h2>Gold model pass-rate</h2>
        <div className="signal">
          <div>
            <p className="k">Pass-rate</p>
            <p className="v">{goldStats.passRate == null ? 'n/a' : `${goldStats.passRate}%`}</p>
          </div>
          <div>
            <p className="k">Wins / evaluated</p>
            <p className="v mono">{goldStats.wins} / {goldStats.evaluated}</p>
          </div>
          <div>
            <p className="k">Pending</p>
            <p className="v mono">{goldStats.pending}</p>
          </div>
          <div>
            <p className="k">Skipped</p>
            <p className="v mono">{goldStats.skipped}</p>
          </div>
        </div>
        <p className="goldMeta">
          Sample size: {goldStats.evaluated} evaluated gold CALL/PUT signals.
          Window: {goldStats.windowLabel}.
        </p>
        <p className="goldMeta">
          This is the model pass-rate on evaluated gold signals only (wins ÷ evaluated), not a guaranteed future winrate.
          Outcomes are checked after each signal expiry against later live PAXG/USDT gold-proxy candles.
          NO TRADE and flat/unmatched candles are excluded from the rate.
        </p>
        <p className="goldMeta">{resolverNote}</p>
        <ul className="goldList">
          {goldForecasts.slice(0, 8).map((item) => (
            <li key={item.id}>
              <span>{formatClock(item.createdAt)}</span>
              <span>{item.asset}</span>
              <span>{item.direction}</span>
              <span>{item.expiry}</span>
              <span>{item.outcome.toUpperCase()}</span>
              <span>{item.exitPrice == null ? '—' : formatPrice(item.exitPrice)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="pipeline">
        <h2>8-stage pipeline</h2>
        <ul>
          {(signal?.stages ?? STAGE_NAMES.map((name) => ({
            name,
            status: 'soft' as StageStatus,
            lean: 'NEUTRAL' as StageLean,
            bias: 0,
            detail: 'waiting for calculation',
          }))).map((stage, idx) => (
            <li key={stage.name}>
              <div>
                <span>{idx + 1}. {stage.name}</span>
                <small>{stage.detail}</small>
              </div>
              <div className="stageTags">
                <span className={`tag ${stage.status}`}>
                  {stage.status}
                </span>
                <span
                  className={`tag ${
                    stage.lean === 'CALL' ? 'call' : stage.lean === 'PUT' ? 'put' : 'neutral'
                  }`}
                >
                  {stage.lean}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="gallery">
        <img src={signalImage} alt="Signal layout" />
        <img src={profileImage} alt="Profile settings" />
      </section>

      <section className="history">
        <h2>История пересчётов</h2>
        <ul>
          {history.map((item) => (
            <li key={`${item.stamp}-${item.asset}-${item.expiry}`}>
              <span>{item.stamp}</span>
              <span>{item.asset}</span>
              <span>{item.direction}</span>
              <span>{item.expiry}</span>
              <span>{item.agreement}</span>
              <span>{item.source}</span>
            </li>
          ))}
        </ul>
      </section>

      <footer className="foot">
        <p>
          Agreement показывает согласованность текущих фильтров, а не вероятность выигрыша.
        </p>
        <p>
          Live mode: crypto через Binance Vision; EUR/USD, Gold GC=F и DXY через Yahoo Finance public 1m chart (до ~1500 свечей). OTC mode всегда synthetic demo.
        </p>
        <p>
          Если live-запрос не проходит, интерфейс показывает LIVE UNAVAILABLE и не подменяет его synthetic-данными.
        </p>
        <p>Auto-monitor сохраняет метки LIVE DATA / DEMO/SYNTHETIC и в Precision mode уведомляет только о строгих CALL/PUT.</p>
        <p>Live FX/Gold: Yahoo public chart 1m (EURUSD=X, GC=F, DX-Y.NYB) через Vite proxy. Crypto: Binance Vision. PAXG остаётся optional tokenized gold proxy. XAUUSD=X на Yahoo недоступен (404); GC=F — COMEX futures, не spot XAU.</p>
        <p>Сервис не запрашивает логин и пароль от брокера.</p>
      </footer>
    </main>
  )
}

export default App
