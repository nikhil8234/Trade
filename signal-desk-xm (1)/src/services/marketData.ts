import { getTimeframe } from '../data/instruments';
import type {
  Bar,
  CandleDataset,
  Instrument,
  SignalAnalysis,
  TimeframeConfig,
  TimeframeKey,
} from '../types/market';
import { analyzeBars } from '../utils/indicators';

const datasetCache = new Map<string, CandleDataset>();
const analysisCache = new Map<string, SignalAnalysis | null>();
const pendingRequests = new Map<string, Promise<CandleDataset>>();

interface QueueItem {
  job: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  front: boolean;
}

const tdQueue: QueueItem[] = [];
let queueBusy = false;
let lastTdCallAt = 0;

function seededRng(seed: number): () => number {
  let s = seed;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateDemoBars(
  instrument: Instrument,
  tf: TimeframeConfig
): Bar[] {
  const stepSec = tf.min * 60;
  const now = Math.floor(Date.now() / 1000 / stepSec) * stepSec;
  let hash = 0;
  const seedKey = instrument.s + tf.k;
  for (let i = 0; i < seedKey.length; i++) {
    hash = (hash * 31 + seedKey.charCodeAt(i)) | 0;
  }

  const rand = seededRng(hash);
  const volatility = instrument.base * 0.00035 * Math.sqrt(tf.min);
  let price = instrument.base;
  let drift = 0;
  const bars: Bar[] = [];

  for (let i = 299; i >= 0; i--) {
    if (rand() < 0.04) {
      drift = (rand() - 0.5) * volatility * 0.35;
    }
    const open = price;
    const close = open + drift + (rand() - 0.5) * volatility;
    bars.push({
      time: now - i * stepSec,
      open,
      high: Math.max(open, close) + rand() * volatility * 0.5,
      low: Math.min(open, close) - rand() * volatility * 0.5,
      close,
    });
    price = close;
  }

  return bars;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

async function fetchBinanceKlines(
  instrument: Instrument,
  tf: TimeframeConfig
): Promise<Bar[]> {
  const host = instrument.fut ? 'fapi.binance.com' : 'api.binance.com';
  const path = instrument.fut ? 'fapi/v1' : 'api/v3';
  const raw = await fetchJson<(string | number)[][]>(
    `https://${host}/${path}/klines?symbol=${instrument.bin}&interval=${tf.k}&limit=300`
  );
  return raw.map((k) => ({
    time: Number(k[0]) / 1000,
    open: Number(k[1]),
    high: Number(k[2]),
    low: Number(k[3]),
    close: Number(k[4]),
  }));
}

async function processTdQueue(): Promise<void> {
  if (queueBusy) return;
  queueBusy = true;

  while (tdQueue.length > 0) {
    const waitMs = lastTdCallAt + 8200 - Date.now();
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, waitMs));
    }
    const item = tdQueue.shift();
    if (!item) continue;
    lastTdCallAt = Date.now();
    try {
      const result = await item.job();
      item.resolve(result);
    } catch (err) {
      item.reject(err);
    }
  }

  queueBusy = false;
}

function enqueueTd<T>(job: () => Promise<T>, front = false): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const item: QueueItem = {
      job,
      resolve: resolve as (v: unknown) => void,
      reject,
      front,
    };
    if (front) {
      tdQueue.unshift(item);
    } else {
      tdQueue.push(item);
    }
    void processTdQueue();
  });
}

export function cancelBackgroundQueue(): void {
  const frontItems = tdQueue.filter((item) => item.front);
  tdQueue
    .filter((item) => !item.front)
    .forEach((item) => item.reject(new Error('cancelled')));
  tdQueue.length = 0;
  tdQueue.push(...frontItems);
}

interface TwelveDataSeriesResponse {
  status: string;
  message?: string;
  values?: Array<{
    datetime: string;
    open: string;
    high: string;
    low: string;
    close: string;
  }>;
}

async function fetchTwelveDataBars(
  instrument: Instrument,
  tf: TimeframeConfig,
  apiKey: string
): Promise<Bar[]> {
  const json = await fetchJson<TwelveDataSeriesResponse>(
    `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(
      instrument.td
    )}&interval=${tf.td}&outputsize=300&timezone=UTC&apikey=${encodeURIComponent(
      apiKey
    )}`
  );

  if (json.status !== 'ok' || !json.values) {
    throw new Error(json.message || 'Twelve Data error');
  }

  return json.values
    .map((v) => ({
      time:
        Date.parse(
          v.datetime.length > 10
            ? v.datetime.replace(' ', 'T') + 'Z'
            : v.datetime + 'T00:00:00Z'
        ) / 1000,
      open: Number(v.open),
      high: Number(v.high),
      low: Number(v.low),
      close: Number(v.close),
    }))
    .reverse();
}

export function getCacheId(symbol: string, tfKey: TimeframeKey): string {
  return `${symbol}|${tfKey}`;
}

export function getCachedDataset(
  symbol: string,
  tfKey: TimeframeKey
): CandleDataset | undefined {
  return datasetCache.get(getCacheId(symbol, tfKey));
}

export function getCachedAnalysis(
  symbol: string,
  tfKey: TimeframeKey
): SignalAnalysis | null | undefined {
  return analysisCache.get(getCacheId(symbol, tfKey));
}

export function reanalyzeAll(threshold: number): void {
  for (const [id, dataset] of datasetCache.entries()) {
    analysisCache.set(id, analyzeBars(dataset.bars, threshold));
  }
}

export function clearNonBinanceCache(instruments: Instrument[]): void {
  const bySymbol = new Map(instruments.map((a) => [a.s, a]));
  for (const id of Array.from(datasetCache.keys())) {
    const symbol = id.split('|')[0];
    const inst = bySymbol.get(symbol);
    if (!inst || !inst.bin) {
      datasetCache.delete(id);
      analysisCache.delete(id);
    }
  }
}

export async function loadInstrumentData(
  instrument: Instrument,
  tfKey: TimeframeKey,
  apiKey: string,
  threshold: number,
  front = false,
  force = false
): Promise<CandleDataset> {
  const tf = getTimeframe(tfKey);
  const id = getCacheId(instrument.s, tfKey);
  const cached = datasetCache.get(id);

  const stepSec = tf.min * 60;
  const currentBucket = Math.floor(Date.now() / 1000 / stepSec) * stepSec;
  const lastCachedBarTime = cached?.bars[cached.bars.length - 1]?.time ?? 0;
  const candleRolled = currentBucket > lastCachedBarTime;
  const ttlMs = instrument.bin ? 15000 : cached?.via === 'td' ? 60000 : 30000;

  if (!force && !candleRolled && cached && Date.now() - cached.at < ttlMs) {
    return cached;
  }

  const existingPromise = pendingRequests.get(id);
  if (existingPromise) {
    return existingPromise;
  }

  const demoFallback = (): CandleDataset => ({
    bars: cached ? cached.bars : generateDemoBars(instrument, tf),
    src: cached ? cached.src : 'demo',
    via: cached ? cached.via : '',
    at: Date.now(),
  });

  const twelveDataLoader = (): Promise<CandleDataset> => {
    if (!apiKey || instrument.td === '-') {
      return Promise.resolve({
        bars: generateDemoBars(instrument, tf),
        src: 'demo',
        via: '',
        at: Date.now(),
      });
    }

    return enqueueTd(
      () => fetchTwelveDataBars(instrument, tf, apiKey),
      front
    ).then(
      (bars) => ({
        bars,
        src: 'live' as const,
        via: 'td' as const,
        at: Date.now(),
      }),
      (err: Error) => {
        if (err.message === 'cancelled') {
          throw err;
        }
        return {
          ...demoFallback(),
          err: err.message,
        };
      }
    );
  };

  const requestPromise = instrument.bin
    ? fetchBinanceKlines(instrument, tf)
        .then(
          (bars): CandleDataset => ({
            bars,
            src: 'live',
            via: 'bn',
            at: Date.now(),
          })
        )
        .catch(() => (instrument.fut ? twelveDataLoader() : demoFallback()))
    : twelveDataLoader();

  const wrapped = requestPromise.then(
    (dataset) => {
      dataset.at = Date.now();
      datasetCache.set(id, dataset);
      analysisCache.set(id, analyzeBars(dataset.bars, threshold));
      pendingRequests.delete(id);
      return dataset;
    },
    (err) => {
      pendingRequests.delete(id);
      throw err;
    }
  );

  pendingRequests.set(id, wrapped);
  return wrapped;
}

export interface LiveTickEvent {
  id: string;
  bar: Bar;
  newBar: boolean;
  prevClose: number;
}

export function subscribeLiveFeed(
  instrument: Instrument,
  tfKey: TimeframeKey,
  apiKey: string,
  threshold: number,
  onTick: (event: LiveTickEvent) => void
): () => void {
  const id = getCacheId(instrument.s, tfKey);
  const dataset = datasetCache.get(id);
  if (!dataset) {
    return () => {};
  }

  const tf = getTimeframe(tfKey);
  let ws: WebSocket | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let polling = false;
  let disposed = false;

  const applyBar = (bar: Bar) => {
    if (disposed) return;
    const currentDataset = datasetCache.get(id);
    if (!currentDataset) return;

    const bars = currentDataset.bars;
    const lastBar = bars[bars.length - 1];
    let isNewBar = false;

    if (bar.time > lastBar.time) {
      bars.push(bar);
      if (bars.length > 400) {
        bars.shift();
      }
      isNewBar = true;
    } else if (bar.time === lastBar.time) {
      bars[bars.length - 1] = bar;
    } else {
      return;
    }

    currentDataset.at = Date.now();

    if (isNewBar) {
      datasetCache.set(id, {
        ...currentDataset,
        bars: [...bars],
        at: Date.now(),
      });
      analysisCache.set(id, analyzeBars(bars, threshold));
      onTick({
        id,
        bar,
        newBar: true,
        prevClose: lastBar.close,
      });
      return;
    }

    const analysis = analysisCache.get(id);
    const prevClose = analysis ? analysis.last : lastBar.close;
    if (analysis) {
      analysis.last = bar.close;
    }

    onTick({
      id,
      bar,
      newBar: false,
      prevClose,
    });
  };

  const applyPriceTick = (price: number) => {
    if (!Number.isFinite(price)) return;
    const currentDataset = datasetCache.get(id);
    if (!currentDataset) return;
    const stepSec = tf.min * 60;
    const bucket = Math.floor(Date.now() / 1000 / stepSec) * stepSec;
    const lastBar = currentDataset.bars[currentDataset.bars.length - 1];

    const bar: Bar =
      bucket > lastBar.time
        ? {
            time: bucket,
            open: lastBar.close,
            high: price,
            low: price,
            close: price,
          }
        : {
            time: lastBar.time,
            open: lastBar.open,
            high: Math.max(lastBar.high, price),
            low: Math.min(lastBar.low, price),
            close: price,
          };

    applyBar(bar);
  };

  if (dataset.via === 'bn') {
    let lastWsMsgAt = Date.now();
    let lastTickPrice: number | null = null;
    const sym = instrument.bin.toLowerCase();

    const connectWs = () => {
      if (disposed) return;
      const wsHost = instrument.fut ? 'fstream.binance.com' : 'stream.binance.com';
      ws = new WebSocket(`wss://${wsHost}/ws`);

      ws.onopen = () => {
        if (disposed || !ws || ws.readyState !== WebSocket.OPEN) return;
        ws.send(
          JSON.stringify({
            method: 'SUBSCRIBE',
            params: [
              `${sym}@kline_${tf.k}`,
              `${sym}@aggTrade`,
              `${sym}@bookTicker`,
            ],
            id: 1,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data as string);
          if (parsed.result === null && parsed.id) return;
          lastWsMsgAt = Date.now();

          if (parsed.e === 'kline' && parsed.k) {
            const k = parsed.k;
            const currentDataset = datasetCache.get(id);
            const curLast =
              currentDataset?.bars[currentDataset.bars.length - 1];
            const kTime = Number(k.t) / 1000;
            const kOpen = Number(k.o);
            const kHigh = Number(k.h);
            const kLow = Number(k.l);
            const kClose = Number(k.c);
            lastTickPrice = kClose;

            if (curLast && curLast.time === kTime) {
              applyBar({
                time: kTime,
                open: kOpen,
                high: Math.max(kHigh, curLast.high),
                low: Math.min(kLow, curLast.low),
                close: kClose,
              });
            } else {
              applyBar({
                time: kTime,
                open: kOpen,
                high: kHigh,
                low: kLow,
                close: kClose,
              });
            }
            return;
          }

          if (parsed.e === 'aggTrade' && parsed.p != null) {
            const tradePrice = Number(parsed.p);
            if (tradePrice !== lastTickPrice) {
              lastTickPrice = tradePrice;
              applyPriceTick(tradePrice);
            }
            return;
          }

          if (parsed.b != null && parsed.a != null) {
            const bid = Number(parsed.b);
            const ask = Number(parsed.a);
            const mid = Number(((bid + ask) / 2).toFixed(instrument.dp));
            if (mid !== lastTickPrice) {
              lastTickPrice = mid;
              applyPriceTick(mid);
            }
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (!disposed) {
          reconnectTimer = setTimeout(connectWs, 3000);
        }
      };
      ws.onerror = () => {
        ws?.close();
      };
    };

    connectWs();

    // REST safety fallback if WebSocket messages stall or are blocked by network
    timer = setInterval(() => {
      if (disposed || document.hidden) return;
      if (Date.now() - lastWsMsgAt < 3000 || polling) return;
      polling = true;
      const host = instrument.fut ? 'fapi.binance.com' : 'api.binance.com';
      const path = instrument.fut ? 'fapi/v1' : 'api/v3';
      fetchJson<{ price?: string }>(
        `https://${host}/${path}/ticker/price?symbol=${instrument.bin}`
      )
        .then((res) => {
          if (res.price && !disposed) {
            const p = Number(res.price);
            lastTickPrice = p;
            applyPriceTick(p);
          }
        })
        .catch(() => {})
        .finally(() => {
          polling = false;
        });
    }, 2500);
  } else if (dataset.via === 'td' && apiKey) {
    const pollPrice = () => {
      if (polling || document.hidden || disposed) return;
      polling = true;
      enqueueTd(
        () =>
          fetchJson<{ price?: string }>(
            `https://api.twelvedata.com/price?symbol=${encodeURIComponent(
              instrument.td
            )}&apikey=${encodeURIComponent(apiKey)}`
          ),
        true
      )
        .then((res) => {
          if (res.price && !disposed) {
            applyPriceTick(Number(res.price));
          }
        })
        .catch(() => {
          // Ignore transient polling failures
        })
        .finally(() => {
          polling = false;
        });
    };

    pollPrice();
    timer = setInterval(pollPrice, 15000);
  } else {
    timer = setInterval(() => {
      const currentDataset = datasetCache.get(id);
      if (!currentDataset || disposed) return;
      const bars = currentDataset.bars;
      const lastClose = bars[bars.length - 1].close;
      const delta = (Math.random() - 0.5) * instrument.base * 0.00014;
      applyPriceTick(lastClose + delta);
    }, 600);
  }

  return () => {
    disposed = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (timer) clearInterval(timer);
    if (ws) {
      ws.onclose = null;
      ws.onerror = null;
      ws.close();
      ws = null;
    }
  };
}
