import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import heroImage from './assets/site-hero.png'
import signalImage from './assets/site-signal.png'
import profileImage from './assets/site-profile.png'

type MarketMode = 'live' | 'otc'
type AppLanguage = 'ru' | 'en'
type SignalMode = 'strict' | 'light' | 'forced'
type ProfileSettings = {
  language: AppLanguage
  timezone: string
  extraDelaySec: number
  showPercentages: boolean
  showHigherLower: boolean
}
type Direction = 'CALL' | 'PUT' | 'NO TRADE'
type StageLean = 'CALL' | 'PUT' | 'NEUTRAL'
type CheckLean = 'HIGHER' | 'LOWER' | 'SIDEWAYS'
type SourceKind = 'LIVE DATA' | 'DEMO/SYNTHETIC' | 'LIVE UNAVAILABLE'
type StageStatus = 'pass' | 'soft' | 'fail'
type ForecastOutcome = 'pending' | 'win' | 'loss' | 'skip'

type FableCheck = {
  name: string
  lean: CheckLean
  score: number
  detail: string
}

type EightChecksResult = {
  checks: FableCheck[]
  sideways: boolean
  higherVotes: number
  lowerVotes: number
  directionalVotes: number
  consensusLean: CheckLean
  consensusLabel: string
  netScore: number
}

type FeedKind = 'binance' | 'yahoo' | 'synthetic'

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

type EntryFilters = {
  atr: number
  volBandOk: boolean
  spikeOk: boolean
  slopeOk: boolean
  chopOk: boolean
  mtfHardOk: boolean
  microTrend: number
  higherTrend: number
  summary: string
}

type SignalResult = {
  direction: Direction
  binaryLabel: 'HIGHER' | 'LOWER' | null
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
  filterSummary: string
  stages: StageResult[]
  checks: EightChecksResult
  createdAt: number
  expirySeconds: number
  expiryLabel: string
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
  expirySeconds: number
  createdAt: number
  resolveAt: number
  entryPrice: number
  entrySource: SourceKind
  evalMode: 'binance' | 'yahoo' | 'otc-unscored'
  evalSymbol: string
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
  { label: 'Gold OTC', symbol: 'XAUUSD_OTC', sourceNote: 'Synthetic OTC demo candles', feed: 'synthetic' },
  { label: 'EUR/USD OTC', symbol: 'EURUSD_OTC', sourceNote: 'Synthetic OTC demo candles', feed: 'synthetic' },
  { label: 'GBP/USD OTC', symbol: 'GBPUSD_OTC', sourceNote: 'Synthetic OTC demo candles', feed: 'synthetic' },
  { label: 'USD/JPY OTC', symbol: 'USDJPY_OTC', sourceNote: 'Synthetic OTC demo candles', feed: 'synthetic' },
  { label: 'AUD/CAD OTC', symbol: 'AUDCAD_OTC', sourceNote: 'Synthetic OTC demo candles', feed: 'synthetic' },
]

const EXPIRIES = ['5s', '15s', '1m', '2m', '3m', '5m', '15m'] as const

type ExpiryInfo = {
  label: string
  seconds: number
  /** 1m candle bars spanned (fractional for sub-minute). */
  bars: number
}

const parseExpiry = (expiry: string): ExpiryInfo => {
  const raw = (expiry || '3m').trim().toLowerCase()
  if (raw.endsWith('s')) {
    const seconds = Math.max(1, Number.parseInt(raw, 10) || 5)
    return { label: `${seconds}s`, seconds, bars: seconds / 60 }
  }
  if (raw.endsWith('m')) {
    const minutes = Math.max(1, Number.parseInt(raw, 10) || 3)
    return { label: `${minutes}m`, seconds: minutes * 60, bars: minutes }
  }
  // Bare number → minutes (legacy)
  const minutes = Math.max(1, Number.parseInt(raw, 10) || 3)
  return { label: `${minutes}m`, seconds: minutes * 60, bars: minutes }
}

const higherTfBucketForExpiry = (expiry: string) => {
  const { seconds } = parseExpiry(expiry)
  if (seconds <= 60) return 1
  if (seconds <= 180) return 3
  if (seconds <= 300) return 5
  return 15
}

const PROFILE_KEY = 'cryptoanalys.profile.v1'
const DEFAULT_PROFILE: ProfileSettings = {
  language: 'ru',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  extraDelaySec: 0,
  showPercentages: true,
  showHigherLower: true,
}

const TIMEZONE_OPTIONS = [
  'Asia/Qyzylorda',
  'Asia/Almaty',
  'Europe/Moscow',
  'Europe/Berlin',
  'UTC',
  'America/New_York',
]

const loadProfile = (): ProfileSettings => {
  try {
    const raw = localStorage.getItem(PROFILE_KEY)
    if (!raw) return { ...DEFAULT_PROFILE }
    const parsed = JSON.parse(raw) as Partial<ProfileSettings>
    return {
      language: parsed.language === 'en' ? 'en' : 'ru',
      timezone: typeof parsed.timezone === 'string' && parsed.timezone ? parsed.timezone : DEFAULT_PROFILE.timezone,
      extraDelaySec: Number.isFinite(Number(parsed.extraDelaySec)) ? Math.max(0, Math.min(300, Number(parsed.extraDelaySec))) : 0,
      showPercentages: parsed.showPercentages !== false,
      showHigherLower: parsed.showHigherLower !== false,
    }
  } catch {
    return { ...DEFAULT_PROFILE }
  }
}

const saveProfile = (profile: ProfileSettings) => {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile))
}

const copy = (language: AppLanguage) =>
  language === 'en'
    ? {
        title: 'Transparent signals from latest candles',
        subtitle: 'Source, last closed candle, and the 8-stage confluence are always visible. Live failures stay LIVE UNAVAILABLE — no silent synthetic swap.',
        market: 'Market',
        instrument: 'Instrument',
        expiry: 'Expiry',
        recompute: 'Get signal',
        recomputing: 'Computing...',
        profile: 'Profile',
        language: 'Language',
        timezone: 'Timezone',
        delay: 'Extra delay (sec)',
        showPct: 'Show agreement %',
        showHL: 'Show HIGHER/LOWER labels',
        signalTime: 'Signal time',
        entryWindow: 'Expiry window',
        history: 'Recompute history',
        pipeline: '8-stage pipeline',
        checks: '8 checks',
        sideways: 'Sideways filter',
      }
    : {
        title: 'Прозрачный сигнал по последним свечам',
        subtitle: 'Источник, последняя закрытая свеча и 8 этапов всегда на виду. Сбой live → LIVE UNAVAILABLE без тихой подмены synthetic.',
        market: 'Рынок',
        instrument: 'Инструмент',
        expiry: 'Экспирация',
        recompute: 'Получить сигнал',
        recomputing: 'Считаем...',
        profile: 'Профиль',
        language: 'Язык',
        timezone: 'Таймзона',
        delay: 'Extra delay (сек)',
        showPct: 'Показывать agreement %',
        showHL: 'Показывать HIGHER/LOWER',
        signalTime: 'Время сигнала',
        entryWindow: 'Окно экспирации',
        history: 'История пересчётов',
        pipeline: '8-stage pipeline',
        checks: '8 checks',
        sideways: 'Фильтр флэта',
      }

const STAGE_NAMES = ['Wavelet', 'MAD', 'Kalman', 'PACF', 'EWMA', 'GARCH(1,1)', 'CUSUM', 'MTF']
const LIVE_CANDLE_TARGET = 1500
const LIVE_CANDLE_PAGE = 1000
const MONITOR_INTERVAL_MS = 45_000
const MONITOR_COOLDOWN_MS = 120_000
const LIGHT_MIN_AGREEMENT = 58
const STRICT_MIN_AGREEMENT = 80
const GOLD_TRACK_KEY = 'cryptoanalys.goldForecasts.v1'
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

const formatInTimezone = (timestamp: number, timeZone: string) => {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZone,
      timeZoneName: 'short',
    }).format(new Date(timestamp))
  } catch {
    return `${formatClock(timestamp)} (local)`
  }
}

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


const trueRanges = (candles: Candle[]) =>
  candles.slice(1).map((candle, index) => {
    const previousClose = candles[index].close
    return Math.max(
      candle.high - candle.low,
      Math.abs(candle.high - previousClose),
      Math.abs(candle.low - previousClose),
    )
  })

const computeAtr = (candles: Candle[], period = 14) => {
  const ranges = trueRanges(candles)
  if (ranges.length < period) {
    return mean(ranges) || 0
  }
  return mean(ranges.slice(-period))
}

const computeEmaSeries = (values: number[], period: number) => {
  if (!values.length) {
    return [] as number[]
  }
  const alpha = 2 / (period + 1)
  const series: number[] = []
  let ema = values[0]
  for (const value of values) {
    ema = alpha * value + (1 - alpha) * ema
    series.push(ema)
  }
  return series
}

const computeRsi = (closes: number[], period = 21) => {
  if (closes.length <= period) {
    return 50
  }
  let gains = 0
  let losses = 0
  for (let index = closes.length - period; index < closes.length; index += 1) {
    const change = closes[index] - closes[index - 1]
    if (change >= 0) {
      gains += change
    } else {
      losses -= change
    }
  }
  const avgGain = gains / period
  const avgLoss = losses / period
  if (avgLoss === 0) {
    return 100
  }
  const rs = avgGain / avgLoss
  return 100 - 100 / (1 + rs)
}

const leanFromScore = (score: number, deadband = 0.08): CheckLean => {
  if (Math.abs(score) < deadband) {
    return 'SIDEWAYS'
  }
  return score > 0 ? 'HIGHER' : 'LOWER'
}

const emptyEightChecks = (): EightChecksResult => ({
  checks: [],
  sideways: true,
  higherVotes: 0,
  lowerVotes: 0,
  directionalVotes: 0,
  consensusLean: 'SIDEWAYS',
  consensusLabel: '0 of 8 · SIDEWAYS',
  netScore: 0,
})

const computeEightChecks = (candles: Candle[], expiry: string): EightChecksResult => {
  if (candles.length < 30) {
    return emptyEightChecks()
  }

  const closes = candles.map((candle) => candle.close)
  const highs = candles.map((candle) => candle.high)
  const lows = candles.map((candle) => candle.low)
  const lastClose = closes.at(-1) ?? 0
  const atr = computeAtr(candles, 14) || lastClose * 0.001
  const expiryInfo = parseExpiry(expiry)
  const expiryBars = Math.max(1, Math.ceil(expiryInfo.bars))
  const atrHorizon = Math.sqrt(Math.max(expiryInfo.bars, 1 / 12))

  // 1) Trend 1h — slope of last ~60 1m closes vs ATR
  const trendWindow = closes.slice(-60)
  const trendStart = trendWindow[0] ?? lastClose
  const trendScore = clamp((lastClose - trendStart) / (atr * 4 || 1), -1, 1)

  // 2) Support — distance from recent swing low / mid-range position
  const lookback = Math.min(48, lows.length)
  const recentLows = lows.slice(-lookback)
  const recentHighs = highs.slice(-lookback)
  const support = Math.min(...recentLows)
  const resistance = Math.max(...recentHighs)
  const range = Math.max(resistance - support, atr)
  const distToSupport = (lastClose - support) / range
  const distToResistance = (resistance - lastClose) / range
  const supportScore = clamp((distToResistance - distToSupport) * 0.9, -1, 1)

  // 3) Move over expiry window — for sub-minute use last candle open→close; else N 1m bars
  const lastCandle = candles.at(-1)
  const moveStart =
    expiryInfo.seconds < 60
      ? (lastCandle?.open ?? closes.at(-2) ?? lastClose)
      : (closes.at(-(expiryBars + 1)) ?? closes[0])
  const moveScore = clamp((lastClose - moveStart) / (atr * atrHorizon || 1), -1, 1)

  // 4) Market speed — abs velocity of last few candles, signed by direction
  const speedSpan = Math.min(5, closes.length - 1)
  const speedMove = lastClose - (closes.at(-(speedSpan + 1)) ?? lastClose)
  const speedAbs = Math.abs(speedMove) / (atr || 1)
  const speedScore = clamp(Math.sign(speedMove || 0) * clamp(speedAbs / 1.4, 0, 1), -1, 1)

  // 5) Momentum — rate of change over 14 bars
  const momLook = Math.min(14, closes.length - 1)
  const momBase = closes.at(-(momLook + 1)) ?? lastClose
  const momScore = clamp(((lastClose - momBase) / (momBase || 1)) / 0.004, -1, 1)

  // 6) EMA 50/200
  const ema50 = computeEmaSeries(closes, 50)
  const ema200 = computeEmaSeries(closes, Math.min(200, Math.max(50, closes.length - 1)))
  const ema50Now = ema50.at(-1) ?? lastClose
  const ema200Now = ema200.at(-1) ?? lastClose
  const emaSpread = (ema50Now - ema200Now) / (atr * 3 || 1)
  const priceVsEma = (lastClose - ema50Now) / (atr * 2 || 1)
  const emaScore = clamp(emaSpread * 0.65 + priceVsEma * 0.35, -1, 1)

  // 7) Price at level — near support → bounce HIGHER, near resistance → LOWER
  const nearSupport = distToSupport <= 0.18
  const nearResistance = distToResistance <= 0.18
  let levelScore = 0
  if (nearSupport && !nearResistance) {
    levelScore = 0.7
  } else if (nearResistance && !nearSupport) {
    levelScore = -0.7
  } else if (nearSupport && nearResistance) {
    levelScore = 0
  } else {
    levelScore = clamp((0.5 - distToSupport) * 0.5, -0.35, 0.35)
  }

  // 8) RSI 21
  const rsi = computeRsi(closes, 21)
  const rsiScore = clamp((rsi - 50) / 25, -1, 1)

  const checks: FableCheck[] = [
    {
      name: 'Trend 1h',
      lean: leanFromScore(trendScore, 0.12),
      score: trendScore,
      detail: `1h net ${(trendScore >= 0 ? '+' : '')}${(trendScore * 100).toFixed(0)} vs ATR`,
    },
    {
      name: 'Support',
      lean: leanFromScore(supportScore, 0.1),
      score: supportScore,
      detail: `range pos support ${(distToSupport * 100).toFixed(0)}% / resist ${(distToResistance * 100).toFixed(0)}%`,
    },
    {
      name: 'Move over expiry window',
      lean: leanFromScore(moveScore, 0.1),
      score: moveScore,
      detail: `last ${expiryInfo.label} move ${(moveScore >= 0 ? '+' : '')}${(moveScore * 100).toFixed(0)} ATR-norm`,
    },
    {
      name: 'Market speed',
      lean: leanFromScore(speedScore, 0.12),
      score: speedScore,
      detail: `speed ${speedAbs.toFixed(2)}×ATR ${speedScore >= 0 ? 'up' : 'down'}`,
    },
    {
      name: 'Momentum',
      lean: leanFromScore(momScore, 0.1),
      score: momScore,
      detail: `ROC(${momLook}) ${(((lastClose - momBase) / (momBase || 1)) * 100).toFixed(2)}%`,
    },
    {
      name: 'EMA 50/200',
      lean: leanFromScore(emaScore, 0.08),
      score: emaScore,
      detail: `EMA50 ${ema50Now >= ema200Now ? '>' : '<'} EMA200 · price ${lastClose >= ema50Now ? 'above' : 'below'} EMA50`,
    },
    {
      name: 'Price at level',
      lean: leanFromScore(levelScore, 0.15),
      score: levelScore,
      detail: nearSupport
        ? 'near support (bounce bias)'
        : nearResistance
          ? 'near resistance (fade bias)'
          : 'mid-range',
    },
    {
      name: 'RSI 21',
      lean: leanFromScore(rsiScore, 0.12),
      score: rsiScore,
      detail: `RSI(21)=${rsi.toFixed(1)}`,
    },
  ]

  // Sideways filter: flat 1h trend + low speed + RSI mid + choppy range position
  const returns = makeReturnSeries(candles).slice(-30)
  const absRet = mean(returns.map((value) => Math.abs(value)))
  const sideways =
    Math.abs(trendScore) < 0.14 &&
    speedAbs < 0.55 &&
    rsi > 42 &&
    rsi < 58 &&
    absRet < 0.0009

  const higherVotes = checks.filter((check) => check.lean === 'HIGHER').length
  const lowerVotes = checks.filter((check) => check.lean === 'LOWER').length
  const directionalVotes = Math.max(higherVotes, lowerVotes)
  const netScore = checks.reduce((sum, check) => sum + check.score, 0) / checks.length
  let consensusLean: CheckLean = 'SIDEWAYS'
  if (!sideways && higherVotes !== lowerVotes) {
    consensusLean = higherVotes > lowerVotes ? 'HIGHER' : 'LOWER'
  } else if (!sideways && Math.abs(netScore) >= 0.08) {
    consensusLean = netScore > 0 ? 'HIGHER' : 'LOWER'
  } else if (sideways) {
    consensusLean = 'SIDEWAYS'
  } else if (higherVotes > 0 || lowerVotes > 0) {
    consensusLean = higherVotes >= lowerVotes ? 'HIGHER' : 'LOWER'
  }

  const ofCount = consensusLean === 'SIDEWAYS' ? Math.max(higherVotes, lowerVotes) : directionalVotes
  const consensusLabel = `${ofCount} of 8 · ${consensusLean}`

  return {
    checks,
    sideways,
    higherVotes,
    lowerVotes,
    directionalVotes,
    consensusLean,
    consensusLabel,
    netScore,
  }
}

const evaluateEntryFilters = (candles: Candle[], expiry: string): EntryFilters => {
  const closes = candles.map((candle) => candle.close)
  const lastClose = closes.at(-1) ?? 0
  const atr = computeAtr(candles, 14)
  const last = candles.at(-1)
  const lastRange = last ? last.high - last.low : 0
  const spikeOk = atr > 0 ? lastRange <= atr * 2 : true

  const returns = makeReturnSeries(candles).slice(-60)
  let ewmaVariance = 0
  for (const value of returns) {
    ewmaVariance = 0.92 * ewmaVariance + 0.08 * value * value
  }
  const ewmaVol = Math.sqrt(ewmaVariance)
  // Quiet markets lack follow-through; extreme vol is unstable for short expiry.
  const volBandOk = ewmaVol >= 0.00035 && ewmaVol <= 0.0045

  const maPeriod = 50
  const maWindow = closes.slice(-maPeriod)
  const maNow = mean(maWindow.length ? maWindow : closes)
  const maPrevWindow = closes.slice(-(maPeriod + 10), -10)
  const maPrev = mean(maPrevWindow.length ? maPrevWindow : closes.slice(0, Math.max(1, closes.length - 10)))
  const slopeVsAtr = atr > 0 ? (maNow - maPrev) / atr : 0
  const slopeOk = Math.abs(slopeVsAtr) >= 1

  let crosses = 0
  const lookback = Math.min(20, closes.length - 1)
  for (let index = closes.length - lookback; index < closes.length; index += 1) {
    if (index <= 0) continue
    const prevSide = closes[index - 1] >= maNow
    const side = closes[index] >= maNow
    if (prevSide !== side) crosses += 1
  }
  const chopOk = crosses <= 2

  const higherTfBucket = higherTfBucketForExpiry(expiry)
  const higherTf = makeAggregated(candles, higherTfBucket)
  const higherTrend =
    ((higherTf.at(-1)?.close ?? lastClose) - (higherTf.at(-4)?.close ?? higherTf[0]?.close ?? lastClose)) /
    (lastClose || 1)
  const microLook = parseExpiry(expiry).seconds < 60 ? 3 : 6
  const microTrend = ((closes.at(-1) ?? 0) - (closes.at(-(microLook + 1)) ?? 0)) / (lastClose || 1)
  const mtfHardOk = Math.sign(microTrend || 0) !== 0 && Math.sign(microTrend) === Math.sign(higherTrend)

  const failed: string[] = []
  if (!volBandOk) failed.push('vol-band')
  if (!spikeOk) failed.push('post-spike')
  if (!slopeOk) failed.push('flat-slope')
  if (!chopOk) failed.push('chop')
  if (!mtfHardOk) failed.push('mtf-conflict')

  return {
    atr,
    volBandOk,
    spikeOk,
    slopeOk,
    chopOk,
    mtfHardOk,
    microTrend,
    higherTrend,
    summary: failed.length ? `filters blocked: ${failed.join(', ')}` : 'filters clear for selective entry',
  }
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

const stageLeanFromBias = (bias: number, neutralThreshold = 0.012): StageLean => {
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

  const waveletBias = clamp((shortMean - longMean) / (lastClose || 1) * 220, -1, 1)

  let filtered = closes[0] ?? 0
  let velocity = 0
  for (const close of closes.slice(1)) {
    const prediction = filtered + velocity
    const innovation = close - prediction
    filtered = prediction + 0.22 * innovation
    velocity = velocity + 0.08 * innovation
  }
  const kalmanBias = clamp((lastClose - filtered) / (lastClose || 1) * 180 + velocity / (lastClose || 1) * 400, -1, 1)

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
  const ewmaTradable = ewmaVol >= 0.00035 && ewmaVol <= 0.0045
  const ewmaBias = clamp(
    ewmaTradable ? Math.sign(waveletBias || latestReturn || 1) * 0.55 : 0,
    -1,
    1,
  )

  let garchVariance = ewmaVariance || 0.000001
  for (const value of returns.slice(-60)) {
    garchVariance = 0.000001 + 0.14 * value * value + 0.82 * garchVariance
  }
  const garchVol = Math.sqrt(garchVariance)
  const garchTradable = garchVol >= 0.0004 && garchVol <= 0.005
  const garchBias = clamp(
    garchTradable ? Math.sign(kalmanBias || 1) * 0.55 : 0,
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

  const higherTfBucket = higherTfBucketForExpiry(expiry)
  const higherTf = makeAggregated(candles, higherTfBucket)
  const higherTrend =
    ((higherTf.at(-1)?.close ?? lastClose) - (higherTf.at(-4)?.close ?? higherTf[0]?.close ?? lastClose)) /
    (lastClose || 1)
  const microLook = parseExpiry(expiry).seconds < 60 ? 3 : 6
  const microTrend = ((closes.at(-1) ?? 0) - (closes.at(-(microLook + 1)) ?? 0)) / (lastClose || 1)
  // Hard MTF: only confirm when micro and higher TF share direction; otherwise veto-ish soft/fail.
  const mtfAligned = Math.sign(microTrend || 0) !== 0 && Math.sign(microTrend) === Math.sign(higherTrend)
  const mtfBias = mtfAligned
    ? clamp(Math.sign(microTrend) * Math.min(1, (Math.abs(microTrend) + Math.abs(higherTrend)) * 90), -1, 1)
    : clamp(Math.sign(microTrend || higherTrend || 0) * 0.05, -1, 1)

  return [
    {
      name: STAGE_NAMES[0],
      status: stageStatusFromBias(waveletBias, 0.05),
      lean: stageLeanFromBias(waveletBias, 0.01),
      bias: waveletBias,
      detail: `multiscale slope ${waveletBias > 0 ? 'up' : waveletBias < 0 ? 'down' : 'flat'} (${(waveletBias * 100).toFixed(1)})`,
    },
    {
      name: STAGE_NAMES[1],
      status: mad < 0.0018 ? 'pass' : 'fail',
      lean: 'NEUTRAL',
      bias: mad < 0.0018 ? 0.2 : -0.2,
      detail: `noise gate MAD ${(mad * 100).toFixed(3)}% ${mad < 0.0018 ? 'ok' : 'too noisy'}`,
    },
    {
      name: STAGE_NAMES[2],
      status: stageStatusFromBias(kalmanBias, 0.05),
      lean: stageLeanFromBias(kalmanBias, 0.01),
      bias: kalmanBias,
      detail: `filtered trend ${kalmanBias > 0 ? 'above' : kalmanBias < 0 ? 'below' : 'flat'} baseline`,
    },
    {
      name: STAGE_NAMES[3],
      status: stageStatusFromBias(pacfBias, 0.05),
      lean: stageLeanFromBias(pacfBias, 0.01),
      bias: pacfBias,
      detail: `return structure lag mix ${pacfBias > 0 ? 'supports upside' : pacfBias < 0 ? 'leans downside' : 'unclear'}`,
    },
    {
      name: STAGE_NAMES[4],
      status: ewmaTradable ? 'pass' : 'fail',
      lean: 'NEUTRAL',
      bias: ewmaBias,
      detail: `EWMA vol-band ${(ewmaVol * 100).toFixed(3)}% ${ewmaTradable ? 'ok' : 'reject quiet/hot'}`,
    },
    {
      name: STAGE_NAMES[5],
      status: garchTradable ? 'pass' : 'fail',
      lean: 'NEUTRAL',
      bias: garchBias,
      detail: `GARCH vol-band ${(garchVol * 100).toFixed(3)}% ${garchTradable ? 'ok' : 'reject quiet/hot'}`,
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
      status: mtfAligned ? stageStatusFromBias(mtfBias, 0.05) : 'fail',
      lean: mtfAligned ? stageLeanFromBias(mtfBias, 0.01) : 'NEUTRAL',
      bias: mtfBias,
      detail: mtfAligned
        ? `hard MTF confirm ${mtfBias > 0 ? 'up' : 'down'}`
        : 'hard MTF conflict: micro vs higher TF disagree',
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
  // Binance Vision sends Access-Control-Allow-Origin: *, so direct browser fetch is preferred;
  // same-origin proxy remains as a publish/dev helper.
  const attempts = [
    `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1m&limit=${limit}${endParam}`,
    `/api/binance/api/v3/klines?symbol=${symbol}&interval=1m&limit=${limit}${endParam}`,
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
    const parsed = JSON.parse(raw) as Array<Partial<GoldForecast>>
    if (!Array.isArray(parsed)) return []
    return parsed.map((item) => {
      const symbol = String(item.symbol || '')
      const evalMode =
        item.evalMode === 'binance' || item.evalMode === 'yahoo' || item.evalMode === 'otc-unscored'
          ? item.evalMode
          : symbol === 'PAXGUSDT'
            ? 'binance'
            : symbol === 'XAUUSD_OTC'
              ? 'otc-unscored'
              : 'yahoo'
      return {
        id: String(item.id || `${symbol}-${item.createdAt}`),
        asset: String(item.asset || symbol),
        symbol,
        direction: item.direction === 'PUT' ? 'PUT' : 'CALL',
        expiry: String(item.expiry || '3m'),
        expirySeconds: Number(
          item.expirySeconds ??
            (item.expiry
              ? parseExpiry(String(item.expiry)).seconds
              : (Number((item as { expiryMinutes?: number }).expiryMinutes) || 3) * 60),
        ),
        createdAt: Number(item.createdAt || Date.now()),
        resolveAt: Number(item.resolveAt || Date.now()),
        entryPrice: Number(item.entryPrice || 0),
        entrySource: (item.entrySource as SourceKind) || 'DEMO/SYNTHETIC',
        evalMode,
        evalSymbol: String(item.evalSymbol || (evalMode === 'binance' ? 'PAXGUSDT' : evalMode === 'yahoo' ? 'GC=F' : 'XAUUSD_OTC')),
        outcome: evalMode === 'otc-unscored' ? 'skip' : ((item.outcome as ForecastOutcome) || 'pending'),
        exitPrice: item.exitPrice,
        evaluatedAt: item.evaluatedAt,
        note: String(item.note || ''),
      } satisfies GoldForecast
    })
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

  // Accept within ~2 minutes, or a bit more than the horizon for very short expiries.
  if (bestDistance > 2 * 60_000) {
    return null
  }

  return best.close
}

const findPriceNearForExpiry = (candles: Candle[], targetTime: number, expirySeconds: number) => {
  const price = findPriceNear(candles, targetTime)
  if (price != null) {
    return price
  }
  // Sub-minute: still try nearest close if within one 1m bar of resolve.
  if (expirySeconds < 60 && candles.length) {
    let best = candles[0]
    let bestDistance = Math.abs(best.closeTime - targetTime)
    for (const candle of candles) {
      const distance = Math.abs(candle.closeTime - targetTime)
      if (distance < bestDistance) {
        best = candle
        bestDistance = distance
      }
    }
    if (bestDistance <= 60_000) {
      return best.close
    }
  }
  return null
}

const scoreForecast = (
  forecast: GoldForecast,
  candles: Candle[],
): Pick<GoldForecast, 'outcome' | 'exitPrice' | 'evaluatedAt' | 'note'> => {
  const exitPrice = findPriceNearForExpiry(candles, forecast.resolveAt, forecast.expirySeconds)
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
    note:
      forecast.evalMode === 'binance'
        ? 'PAXG live signal scored against later Binance PAXGUSDT candle after expiry.'
        : 'GC=F live signal scored against later Yahoo GC=F candle after expiry.',
  }
}

const buildSignal = (
  candles: Candle[],
  source: SourceKind,
  sourceDetail: string,
  instrumentLabel: string,
  expiry: string,
  signalMode: SignalMode,
  profile: ProfileSettings,
): SignalResult => {
  const stages = computeAnalysis(candles, expiry)
  const filters = evaluateEntryFilters(candles, expiry)
  const checks = computeEightChecks(candles, expiry)
  const bullish = stages.filter((stage) => stage.bias > 0.08 && stage.lean === 'CALL').length
  const bearish = stages.filter((stage) => stage.bias < -0.08 && stage.lean === 'PUT').length
  const leanCall = stages.filter((stage) => stage.lean === 'CALL').length
  const leanPut = stages.filter((stage) => stage.lean === 'PUT').length
  const blockers = stages.filter((stage) => stage.status === 'fail').length
  const softs = stages.filter((stage) => stage.status === 'soft').length
  const criticalFail = stages.some(
    (stage) => stage.status === 'fail' && (stage.name === 'CUSUM' || stage.name === 'GARCH(1,1)' || stage.name === 'EWMA' || stage.name === 'MAD' || stage.name === 'MTF'),
  )
  const mtf = stages.find((stage) => stage.name === 'MTF')
  const wavelet = stages.find((stage) => stage.name === 'Wavelet')
  const kalman = stages.find((stage) => stage.name === 'Kalman')
  const contextClear = filters.volBandOk && filters.spikeOk && filters.slopeOk && filters.chopOk && filters.mtfHardOk
  let direction: Direction = 'NO TRADE'

  if (signalMode === 'forced') {
    // Forced / Always direction: never NO TRADE — pick CALL/PUT from checks + stage leans.
    const stageNet = stages.reduce((sum, stage) => sum + stage.bias, 0)
    const forcedScore = checks.netScore * 0.65 + (stageNet / Math.max(1, stages.length)) * 0.35
    const checkLean = checks.higherVotes === checks.lowerVotes
      ? forcedScore >= 0
        ? 'HIGHER'
        : 'LOWER'
      : checks.higherVotes > checks.lowerVotes
        ? 'HIGHER'
        : 'LOWER'
    if (checkLean === 'HIGHER' || (checkLean !== 'LOWER' && forcedScore >= 0)) {
      direction = 'CALL'
    } else {
      direction = 'PUT'
    }
    // Tie-break with classic leans if scores are tiny.
    if (Math.abs(forcedScore) < 0.02 && leanCall !== leanPut) {
      direction = leanCall > leanPut ? 'CALL' : 'PUT'
    }
  } else if (signalMode === 'strict') {
    const coreCall = wavelet?.lean === 'CALL' && kalman?.lean === 'CALL' && mtf?.lean === 'CALL'
    const corePut = wavelet?.lean === 'PUT' && kalman?.lean === 'PUT' && mtf?.lean === 'PUT'
    const strongCall =
      contextClear &&
      !criticalFail &&
      blockers === 0 &&
      softs === 0 &&
      coreCall &&
      bullish >= 3 &&
      leanCall >= 3 &&
      leanCall - leanPut >= 2
    const strongPut =
      contextClear &&
      !criticalFail &&
      blockers === 0 &&
      softs === 0 &&
      corePut &&
      bearish >= 3 &&
      leanPut >= 3 &&
      leanPut - leanCall >= 2

    if (strongCall) {
      direction = 'CALL'
    } else if (strongPut) {
      direction = 'PUT'
    }
  } else {
    // Light mode: more CALL/PUT, still blocks hard critical fails and extreme context breaks.
    const lightContextOk = filters.spikeOk && filters.volBandOk
    if (
      lightContextOk &&
      !criticalFail &&
      blockers <= 2 &&
      leanCall >= 2 &&
      leanCall > leanPut &&
      (wavelet?.lean === 'CALL' || kalman?.lean === 'CALL' || mtf?.lean === 'CALL')
    ) {
      direction = 'CALL'
    } else if (
      lightContextOk &&
      !criticalFail &&
      blockers <= 2 &&
      leanPut >= 2 &&
      leanPut > leanCall &&
      (wavelet?.lean === 'PUT' || kalman?.lean === 'PUT' || mtf?.lean === 'PUT')
    ) {
      direction = 'PUT'
    }
  }

  const directionalCount = direction === 'CALL' ? Math.max(bullish, leanCall) : direction === 'PUT' ? Math.max(bearish, leanPut) : Math.max(bullish, bearish, leanCall, leanPut)
  const checkBoost =
    direction === 'CALL'
      ? checks.higherVotes
      : direction === 'PUT'
        ? checks.lowerVotes
        : checks.directionalVotes
  const rawAgreement =
    signalMode === 'forced'
      ? ((checkBoost + (8 - blockers) * 0.35 + Math.abs(checks.netScore) * 4) / 12) * 100
      : ((directionalCount * 0.5 + (contextClear ? 2.5 : 0) + (8 - blockers) * 0.25 - softs * 0.25) / 8) * 100
  const agreement = clamp(Math.round(rawAgreement), signalMode === 'forced' ? 40 : 35, 96)
  const minAgreement = signalMode === 'strict' ? STRICT_MIN_AGREEMENT : LIGHT_MIN_AGREEMENT

  if (signalMode !== 'forced') {
    if (direction !== 'NO TRADE' && agreement < minAgreement) {
      direction = 'NO TRADE'
    }
    if (signalMode === 'strict' && direction !== 'NO TRADE' && (!contextClear || criticalFail || blockers > 0 || softs > 0)) {
      direction = 'NO TRADE'
    }
  }

  const binaryLabel: 'HIGHER' | 'LOWER' | null =
    direction === 'CALL' ? 'HIGHER' : direction === 'PUT' ? 'LOWER' : null

  const now = Date.now()
  const expiryInfo = parseExpiry(expiry)
  const signalAt = now + profile.extraDelaySec * 1000
  const resolveAt = signalAt + expiryInfo.seconds * 1000
  const latest = candles.at(-1)
  const previous = candles.at(-2)
  const lastUpdate = latest?.closeTime ?? now
  const price = latest?.close ?? 0
  const change = previous ? ((price - previous.close) / previous.close) * 100 : 0
  const entryWindowSec = Math.max(0, Math.round((resolveAt - now) / 1000))
  const filterSummary =
    signalMode === 'forced'
      ? `Forced direction · ${checks.consensusLabel}${checks.sideways ? ' · sideways filter ON (still forced)' : ''}`
      : filters.summary

  return {
    direction,
    binaryLabel,
    agreement,
    signalTime: `${formatInTimezone(signalAt, profile.timezone)} (+${profile.extraDelaySec}s delay)`,
    entryWindow: `${entryWindowSec}s remaining · expiry ${expiryInfo.label}`,
    source,
    sourceDetail,
    lastUpdateLabel: `${formatClock(lastUpdate)} last closed candle`,
    fetchedAtLabel: `${formatClock(now)} recomputed from latest candles`,
    candleCount: candles.length,
    filterSummary,
    marketLabel: instrumentLabel,
    latestPrice: formatPrice(price),
    changeLabel: `${change >= 0 ? '+' : ''}${change.toFixed(2)}% vs previous candle`,
    stages,
    checks,
    createdAt: signalAt,
    expirySeconds: expiryInfo.seconds,
    expiryLabel: expiryInfo.label,
    entryPrice: price,
  }
}


const signalFingerprint = (signal: SignalResult, symbol: string, expiryValue: string) =>
  `${symbol}|${expiryValue}|${signal.direction}|${signal.source}|${signal.agreement}`

const isHighQualitySignal = (signal: SignalResult, signalMode: SignalMode) => {
  if (signal.direction !== 'CALL' && signal.direction !== 'PUT') {
    return false
  }
  if (signal.source === 'LIVE UNAVAILABLE') {
    return false
  }

  if (signalMode === 'forced') {
    // Forced always emits a direction; notify when check consensus is not empty/sideways-only noise.
    return signal.checks.directionalVotes >= 4 || Math.abs(signal.checks.netScore) >= 0.12
  }

  const minAgreement = signalMode === 'strict' ? STRICT_MIN_AGREEMENT : LIGHT_MIN_AGREEMENT
  if (signal.agreement < minAgreement) {
    return false
  }

  const fails = signal.stages.filter((stage) => stage.status === 'fail')
  const softs = signal.stages.filter((stage) => stage.status === 'soft')
  const criticalFail = fails.some(
    (stage) => stage.name === 'CUSUM' || stage.name === 'GARCH(1,1)' || stage.name === 'EWMA' || stage.name === 'MAD' || stage.name === 'MTF',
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

  if (signalMode === 'strict') {
    const filtersClear = !signal.filterSummary.startsWith('filters blocked')
    return !criticalFail && fails.length === 0 && softs.length === 0 && leanMajority && mtfAligned && filtersClear
  }

  return fails.length <= 2 && !criticalFail && signal.agreement >= LIGHT_MIN_AGREEMENT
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
  const [profile, setProfile] = useState<ProfileSettings>(() => loadProfile())
  const [signalMode, setSignalMode] = useState<SignalMode>('strict')
  const [compactDocked, setCompactDocked] = useState(false)
  const [pipSupported] = useState(() => typeof window !== 'undefined' && 'documentPictureInPicture' in window)
  const [pipActive, setPipActive] = useState(false)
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
  const signalModeRef = useRef<SignalMode>('strict')
  const pipWindowRef = useRef<Window | null>(null)
  const signalRef = useRef<SignalResult | null>(null)
  const selectedSymbolRef = useRef(selectedSymbol)
  const expiryRef = useRef(expiry)
  const marketRef = useRef(market)

  useEffect(() => {
    if (!instruments.some((item) => item.symbol === selectedSymbol)) {
      setSelectedSymbol(instruments[0].symbol)
    }
  }, [instruments, selectedSymbol])

  useEffect(() => {
    saveGoldForecasts(goldForecasts)
  }, [goldForecasts])

  useEffect(() => {
    saveProfile(profile)
  }, [profile])

  const selectedInstrument = instruments.find((instrument) => instrument.symbol === selectedSymbol) ?? instruments[0]
  const t = copy(profile.language)

  autoMonitorRef.current = autoMonitor
  signalModeRef.current = signalMode
  signalRef.current = signal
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
    const resolveAt = createdAt + nextSignal.expirySeconds * 1000
    const evalMode =
      instrument.symbol === 'XAUUSD_OTC'
        ? 'otc-unscored'
        : instrument.symbol === 'PAXGUSDT'
          ? 'binance'
          : 'yahoo'
    const evalSymbol =
      evalMode === 'binance' ? 'PAXGUSDT' : evalMode === 'yahoo' ? 'GC=F' : 'XAUUSD_OTC'
    const forecast: GoldForecast = {
      id: `${instrument.symbol}-${createdAt}-${nextSignal.direction}-${expiryValue}`,
      asset: instrument.label,
      symbol: instrument.symbol,
      direction: nextSignal.direction,
      expiry: expiryValue,
      expirySeconds: nextSignal.expirySeconds,
      createdAt,
      resolveAt,
      entryPrice: nextSignal.entryPrice,
      entrySource: nextSignal.source,
      evalMode,
      evalSymbol,
      outcome: evalMode === 'otc-unscored' ? 'skip' : 'pending',
      note:
        evalMode === 'otc-unscored'
          ? 'OTC gold is demo/synthetic and is not auto-scored against live GC=F (excluded from pass-rate).'
          : evalMode === 'binance'
            ? 'Pending: PAXG live signal will be scored against later Binance PAXGUSDT candles after expiry.'
            : 'Pending: GC=F live signal will be scored against later Yahoo GC=F candles after expiry.',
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
    if (!isHighQualitySignal(nextSignal, signalModeRef.current)) {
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


  const renderCompactMarkup = (current: SignalResult | null) => {
    const direction = current?.direction ?? '—'
    const binary =
      profile.showHigherLower && current?.binaryLabel ? ` · ${current.binaryLabel}` : ''
    const agreement = current ? `${current.agreement}%` : '—'
    const source = current?.source ?? '—'
    const asset = current?.marketLabel ?? selectedInstrument.label
    const filters = current?.filterSummary ?? 'waiting'
    const checksLabel = current?.checks.consensusLabel ?? '—'
    return `
      <div class="mini">
        <div class="mini-title">CryptoAnalys · pinned</div>
        <div class="mini-asset">${asset}</div>
        <div class="mini-dir ${direction === 'CALL' ? 'call' : direction === 'PUT' ? 'put' : 'neutral'}">${direction}${binary}</div>
        <div class="mini-row"><span>Agreement</span><strong>${agreement}</strong></div>
        <div class="mini-row"><span>8 checks</span><strong>${checksLabel}</strong></div>
        <div class="mini-row"><span>Source</span><strong>${source}</strong></div>
        <div class="mini-row"><span>Expiry</span><strong>${expiry}</strong></div>
        <div class="mini-filters">${filters}</div>
        <div class="mini-note">${signalMode === 'forced' ? 'Forced direction · always LONG/SHORT' : 'Precision-first · not a guaranteed winrate'}</div>
      </div>
    `
  }

  const compactCss = `
    body { margin:0; background:#0b1220; color:#e5edf8; font-family:Segoe UI,Arial,sans-serif; }
    .mini { padding:14px; }
    .mini-title { font-size:11px; letter-spacing:.08em; text-transform:uppercase; color:#7bb2ff; }
    .mini-asset { margin-top:8px; font-size:14px; color:#9bb0c8; }
    .mini-dir { margin:8px 0; font-size:28px; font-weight:700; }
    .mini-dir.call { color:#3ed3a3; }
    .mini-dir.put { color:#ff9a62; }
    .mini-dir.neutral { color:#ffd166; }
    .mini-row { display:flex; justify-content:space-between; gap:12px; padding:4px 0; font-size:13px; color:#9bb0c8; }
    .mini-row strong { color:#e5edf8; }
    .mini-filters { margin-top:10px; font-size:12px; color:#8ca3bf; }
    .mini-note { margin-top:10px; font-size:11px; color:#7f92ab; }
  `

  const syncPipContent = () => {
    const pipWindow = pipWindowRef.current
    if (!pipWindow || pipWindow.closed) {
      return
    }
    pipWindow.document.body.innerHTML = renderCompactMarkup(signalRef.current)
  }

  const closePip = () => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close()
    }
    pipWindowRef.current = null
    setPipActive(false)
  }

  const openPinnedWindow = async () => {
    const dpi = (window as any).documentPictureInPicture
    if (dpi?.requestWindow) {
      try {
        if (dpi.window) {
          closePip()
        }
        const pipWindow: Window = await dpi.requestWindow({ width: 320, height: 280 })
        pipWindowRef.current = pipWindow
        const style = pipWindow.document.createElement('style')
        style.textContent = compactCss
        pipWindow.document.head.append(style)
        pipWindow.document.body.innerHTML = renderCompactMarkup(signal)
        pipWindow.addEventListener('pagehide', () => {
          pipWindowRef.current = null
          setPipActive(false)
        })
        setPipActive(true)
        setCompactDocked(false)
        setMonitorStatus('Pinned via Document Picture-in-Picture (always-on-top where supported).')
        return
      } catch (error) {
        setMonitorStatus(`PiP unavailable (${error instanceof Error ? error.message : 'error'}); using docked compact mode.`)
      }
    }

    setCompactDocked(true)
    setPipActive(false)
    setMonitorStatus('Docked compact mode on. For always-on-top outside the browser, use an OS always-on-top tool if needed; Document PiP unsupported here.')
  }

  const recompute = async () => {
    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId
    setLoading(true)
    setError(null)
    // Clear previous instrument stages immediately so UI cannot look "stuck" on old leans.
    setSignal((previous) =>
      previous && previous.marketLabel === selectedInstrument.label
        ? previous
        : previous
          ? {
              ...previous,
              marketLabel: selectedInstrument.label,
              stages: STAGE_NAMES.map((name) => ({
                name,
                status: 'soft' as StageStatus,
                lean: 'NEUTRAL' as StageLean,
                bias: 0,
                detail: 'recomputing for new selection...',
              })),
              filterSummary: 'recomputing...',
              direction: 'NO TRADE',
              binaryLabel: null,
              checks: emptyEightChecks(),
            }
          : previous,
    )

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
            binaryLabel: null,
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
            filterSummary: 'live data unavailable',
            stages: STAGE_NAMES.map((name) => ({
              name,
              status: 'fail',
              lean: 'NEUTRAL',
              bias: 0,
              detail: 'live data unavailable for this request',
            })),
            checks: emptyEightChecks(),
            createdAt: Date.now(),
            expirySeconds: parseExpiry(expiry).seconds,
            expiryLabel: parseExpiry(expiry).label,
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

      const nextSignal = buildSignal(candles, source, sourceDetail, selectedInstrument.label, expiry, signalMode, profile)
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
  }, [selectedSymbol, expiry, market, signalMode, profile.language, profile.timezone, profile.extraDelaySec, profile.showPercentages])

  const goldForecastsRef = useRef(goldForecasts)
  goldForecastsRef.current = goldForecasts

  useEffect(() => {
    const run = async () => {
      const current = goldForecastsRef.current
      const pending = current.filter((item) => item.outcome === 'pending' && Date.now() >= item.resolveAt)
      if (!pending.length) {
        setResolverNote(current.some((item) => item.outcome === 'pending')
          ? 'Gold forecasts pending until their expiry windows close.'
          : 'No pending gold forecasts to resolve (OTC gold stays unscored).')
        return
      }

      try {
        const needYahoo = pending.some((item) => item.evalMode === 'yahoo')
        const needBinance = pending.some((item) => item.evalMode === 'binance')
        const yahooCandles = needYahoo ? await fetchYahooCandles('GC=F', LIVE_CANDLE_PAGE) : []
        const paxgCandles = needBinance ? await fetchLiveCandles('PAXGUSDT', LIVE_CANDLE_PAGE) : []

        setGoldForecasts((previous) =>
          previous.map((item) => {
            if (item.outcome !== 'pending' || Date.now() < item.resolveAt) {
              return item
            }
            if (item.evalMode === 'otc-unscored') {
              return {
                ...item,
                outcome: 'skip',
                evaluatedAt: Date.now(),
                note: 'OTC gold is demo/synthetic and is not auto-scored against live GC=F.',
              }
            }
            const candles = item.evalMode === 'binance' ? paxgCandles : yahooCandles
            const scored = scoreForecast(item, candles)
            return {
              ...item,
              ...scored,
              note:
                scored.note ||
                (item.evalMode === 'binance'
                  ? 'Scored against Binance PAXGUSDT after expiry.'
                  : 'Scored against Yahoo GC=F after expiry.'),
            }
          }),
        )
        setResolverNote(
          `Resolved ${pending.length} gold forecast(s) against own live feeds (PAXG→Binance, GC=F→Yahoo; OTC unscored).`,
        )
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
    syncPipContent()
  }, [signal, selectedSymbol, expiry])

  useEffect(() => {
    if (!autoMonitor) {
      return
    }
    // Interval only — selection/profile changes are handled by the primary recompute effect.
    const timer = window.setInterval(() => {
      void recompute()
    }, MONITOR_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [autoMonitor])

  return (
    <main className="app">
      {toast ? <div className="toastBanner" role="status">{toast}</div> : null}
      <header className="hero">
        <p className="label">CryptoAnalys signal desk</p>
        <h1>{t.title}</h1>
        <p className="subtitle">{t.subtitle}</p>
        <img src={heroImage} alt="CryptoAnalys hero" className="shot" />
      </header>

      <section className="panel">
        <div className="row">
          <label>
            {t.market}
            <select
              value={market}
              onChange={(event) => {
                const next = event.target.value as MarketMode
                setMarket(next)
                const nextInstruments = next === 'live' ? LIVE_INSTRUMENTS : OTC_INSTRUMENTS
                setSelectedSymbol(nextInstruments[0].symbol)
              }}
            >
              <option value="live">Live</option>
              <option value="otc">OTC (demo)</option>
            </select>
          </label>
          <label>
            {t.instrument}
            <select value={selectedSymbol} onChange={(event) => setSelectedSymbol(event.target.value)}>
              {instruments.map((instrument) => (
                <option key={instrument.symbol} value={instrument.symbol}>
                  {instrument.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.expiry}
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
          {loading ? t.recomputing : t.recompute}
        </button>

        <div className="monitorRow">
          <label>
            Signal mode
            <select
              value={signalMode}
              onChange={(event) => setSignalMode(event.target.value as SignalMode)}
            >
              <option value="strict">Strict (selective)</option>
              <option value="light">Light (more forecasts)</option>
              <option value="forced">Forced / Always direction</option>
            </select>
          </label>
          <span className="monitorMeta">
            {signalMode === 'strict'
              ? `Strict: agreement ≥ ${STRICT_MIN_AGREEMENT}%, 0 fails/softs, Wavelet+Kalman+MTF aligned, context filters clear. Prefers NO TRADE.`
              : signalMode === 'light'
                ? `Light: looser gates (agreement ≥ ${LIGHT_MIN_AGREEMENT}%, ≤2 fails, partial lean). More CALL/PUT, still not a guaranteed winrate.`
                : 'Forced / Always direction: never NO TRADE — always LONG/SHORT (CALL/PUT) from 8-check + stage net score. Still not a guaranteed winrate.'}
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
            Checks every {MONITOR_INTERVAL_MS / 1000}s ·{' '}
            {signalMode === 'strict'
              ? `strict gates ≥ ${STRICT_MIN_AGREEMENT}%`
              : signalMode === 'light'
                ? `light gates ≥ ${LIGHT_MIN_AGREEMENT}%`
                : 'forced: always CALL/PUT when data loads'}{' '}
            · cooldown {MONITOR_COOLDOWN_MS / 1000}s
          </span>
          <span className="monitorMeta">{monitorStatus}</span>
          <span className="monitorMeta">Notification permission: {notificationPermission}</span>
        </div>


        <div className="monitorRow">
          <div className="pinActions">
            <button type="button" className="secondaryBtn" onClick={() => void openPinnedWindow()}>
              Закрепить mini-window
            </button>
            <button
              type="button"
              className="secondaryBtn"
              onClick={() => {
                closePip()
                setCompactDocked((value) => !value)
              }}
            >
              {compactDocked ? 'Hide docked compact' : 'Dock compact view'}
            </button>
          </div>
          <span className="monitorMeta">
            {pipSupported
              ? 'Document Picture-in-Picture supported in this browser (always-on-top floating window).'
              : 'Document PiP not supported here — use docked compact fallback. OS always-on-top utilities can keep the browser window visible.'}
          </span>
          <span className="monitorMeta">{pipActive ? 'PiP pin active' : compactDocked ? 'Docked compact active' : 'Pin off'}</span>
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
              <span>
                {signalMode === 'strict'
                  ? 'Strict mode: selective NO TRADE unless strong confluence'
                  : signalMode === 'light'
                    ? 'Light mode: more CALL/PUT, looser gates'
                    : 'Forced / Always direction: never skips — CALL/PUT only'}
              </span>
              <span>{signal.filterSummary}</span>
            </div>

            <article className="signal">
              <div>
                <p className="k">Direction</p>
                <p className={`v ${signal.direction === 'CALL' ? 'call' : signal.direction === 'PUT' ? 'put' : 'neutral'}`}>
                  {signal.direction}
                  {profile.showHigherLower && signal.binaryLabel ? ` · ${signal.binaryLabel}` : ''}
                </p>
              </div>
              <div>
                <p className="k">8 checks</p>
                <p className={`v ${signal.checks.consensusLean === 'HIGHER' ? 'call' : signal.checks.consensusLean === 'LOWER' ? 'put' : 'neutral'}`}>
                  {signal.checks.consensusLabel}
                </p>
              </div>
              <div>
                <p className="k">Agreement</p>
                <p className="v">{profile.showPercentages ? `${signal.agreement}%` : 'hidden'}</p>
              </div>
              <div>
                <p className="k">{t.signalTime}</p>
                <p className="v mono">{signal.signalTime}</p>
              </div>
              <div>
                <p className="k">{t.entryWindow}</p>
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
          GC=F scores vs Yahoo GC=F; PAXG scores vs Binance PAXGUSDT; OTC gold is excluded (demo, not live-scored).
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

      <section className="pipeline checksPanel">
        <h2>{t.checks}</h2>
        <div className="checksSummary">
          <strong className={signal?.checks.consensusLean === 'HIGHER' ? 'call' : signal?.checks.consensusLean === 'LOWER' ? 'put' : 'neutral'}>
            {signal?.checks.consensusLabel ?? '— of 8 · waiting'}
          </strong>
          <span>
            {t.sideways}:{' '}
            {signal
              ? signal.checks.sideways
                ? profile.language === 'en'
                  ? 'ON (range / flat)'
                  : 'ВКЛ (флэт / range)'
                : profile.language === 'en'
                  ? 'OFF'
                  : 'ВЫКЛ'
              : '—'}
          </span>
          <span>
            HIGHER {signal?.checks.higherVotes ?? 0} · LOWER {signal?.checks.lowerVotes ?? 0}
          </span>
        </div>
        <ul>
          {(signal?.checks.checks?.length
            ? signal.checks.checks
            : [
                'Trend 1h',
                'Support',
                'Move over expiry window',
                'Market speed',
                'Momentum',
                'EMA 50/200',
                'Price at level',
                'RSI 21',
              ].map((name) => ({
                name,
                lean: 'SIDEWAYS' as CheckLean,
                score: 0,
                detail: 'waiting for calculation',
              }))
          ).map((check, idx) => (
            <li key={check.name}>
              <div>
                <span>{idx + 1}. {check.name}</span>
                <small>{check.detail}</small>
              </div>
              <div className="stageTags">
                <span
                  className={`tag ${
                    check.lean === 'HIGHER' ? 'call' : check.lean === 'LOWER' ? 'put' : 'neutral'
                  }`}
                >
                  {check.lean}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="pipeline">
        <h2>{t.pipeline}</h2>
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
                  {profile.showHigherLower && stage.lean === 'CALL'
                    ? ' · HIGHER'
                    : profile.showHigherLower && stage.lean === 'PUT'
                      ? ' · LOWER'
                      : ''}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel profilePanel">
        <h2>{t.profile}</h2>
        <div className="row">
          <label>
            {t.language}
            <select
              value={profile.language}
              onChange={(event) =>
                setProfile((prev) => ({ ...prev, language: event.target.value as AppLanguage }))
              }
            >
              <option value="ru">RU</option>
              <option value="en">EN</option>
            </select>
          </label>
          <label>
            {t.timezone}
            <select
              value={profile.timezone}
              onChange={(event) => setProfile((prev) => ({ ...prev, timezone: event.target.value }))}
            >
              {[profile.timezone, ...TIMEZONE_OPTIONS].filter((value, index, arr) => arr.indexOf(value) === index).map((tz) => (
                <option key={tz} value={tz}>{tz}</option>
              ))}
            </select>
          </label>
          <label>
            {t.delay}
            <input
              type="number"
              min={0}
              max={300}
              value={profile.extraDelaySec}
              onChange={(event) =>
                setProfile((prev) => ({
                  ...prev,
                  extraDelaySec: Math.max(0, Math.min(300, Number(event.target.value) || 0)),
                }))
              }
            />
          </label>
        </div>
        <label className="monitorToggle">
          <input
            type="checkbox"
            checked={profile.showPercentages}
            onChange={(event) =>
              setProfile((prev) => ({ ...prev, showPercentages: event.target.checked }))
            }
          />
          {t.showPct}
        </label>
        <label className="monitorToggle">
          <input
            type="checkbox"
            checked={profile.showHigherLower}
            onChange={(event) =>
              setProfile((prev) => ({ ...prev, showHigherLower: event.target.checked }))
            }
          />
          {t.showHL}
        </label>
        <p className="monitorMeta">
          Signal time uses timezone + extra delay. Expiry window matches gold pass-rate resolve horizon (delay + expiry seconds, including 5s/15s).
          CALL = HIGHER / LONG, PUT = LOWER / SHORT. 5s/15s available for all instruments including FX.
        </p>
        <div className="gallery">
          <img src={signalImage} alt="Signal layout reference" />
          <img src={profileImage} alt="Profile layout reference" />
        </div>
      </section>

      <section className="history">
        <h2>{t.history}</h2>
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
        <p>Auto-monitor сохраняет метки LIVE DATA / DEMO/SYNTHETIC; Strict — только строгие CALL/PUT; Light — чаще; Forced / Always direction — всегда CALL/PUT (без NO TRADE), уведомляет при достаточном консенсусе 8 checks.</p>
        <p>Панель «8 checks» считает Trend 1h, Support, Move over expiry, Market speed, Momentum, EMA 50/200, Price at level, RSI 21 + sideways filter по свечам; консенсус вида «6 of 8 · LOWER».</p>
        <p>Live FX/Gold: Yahoo public chart 1m (EURUSD=X, GC=F, DX-Y.NYB) через Vite proxy. Crypto: Binance Vision. PAXG остаётся optional tokenized gold proxy. XAUUSD=X на Yahoo недоступен (404); GC=F — COMEX futures, не spot XAU.</p>
        <p>Сервис не запрашивает логин и пароль от брокера.</p>
      </footer>
    </main>
  )
}

export default App
