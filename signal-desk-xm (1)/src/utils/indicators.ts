import { IST_OFFSET_SEC } from '../data/instruments';
import type {
  Bar,
  IndicatorVote,
  SignalAnalysis,
  SignalDirection,
  SignalMarker,
  SupportResistanceLevel,
} from '../types/market';

function ema(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const out = [values[0]];
  for (let i = 1; i < values.length; i++) {
    out.push(values[i] * k + out[i - 1] * (1 - k));
  }
  return out;
}

function sma(values: number[], period: number): (number | null)[] {
  return values.map((_, idx) => {
    if (idx < period - 1) return null;
    let sum = 0;
    for (let j = idx - period + 1; j <= idx; j++) {
      sum += values[j];
    }
    return sum / period;
  });
}

function rsi(closes: number[], period = 14): number[] {
  const out = Array<number>(closes.length).fill(50);
  let gain = 0;
  let loss = 0;
  for (let i = 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const up = Math.max(diff, 0);
    const down = Math.max(-diff, 0);
    if (i <= period) {
      gain += up / period;
      loss += down / period;
    } else {
      gain = (gain * (period - 1) + up) / period;
      loss = (loss * (period - 1) + down) / period;
    }
    if (i >= period) {
      out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    }
  }
  return out;
}

function atrAdx(bars: Bar[], period = 14): { atr: number[]; adx: number[] } {
  const n = bars.length;
  const atr = Array<number>(n).fill(0);
  const adx = Array<number>(n).fill(0);
  let tr = 0;
  let pd = 0;
  let md = 0;
  let ad = 0;

  for (let i = 1; i < n; i++) {
    const high = bars[i].high;
    const low = bars[i].low;
    const prevClose = bars[i - 1].close;
    const trueRange = Math.max(
      high - low,
      Math.abs(high - prevClose),
      Math.abs(low - prevClose)
    );
    const upMove = high - bars[i - 1].high;
    const downMove = bars[i - 1].low - low;
    const plusDM = upMove > downMove && upMove > 0 ? upMove : 0;
    const minusDM = downMove > upMove && downMove > 0 ? downMove : 0;

    if (i <= period) {
      tr += trueRange / period;
      pd += plusDM / period;
      md += minusDM / period;
    } else {
      tr = (tr * (period - 1) + trueRange) / period;
      pd = (pd * (period - 1) + plusDM) / period;
      md = (md * (period - 1) + minusDM) / period;
    }

    const dx = pd + md ? (Math.abs(pd - md) / (pd + md)) * 100 : 0;
    ad = i <= 2 * period ? ad + dx / (2 * period) : (ad * (period - 1) + dx) / period;
    atr[i] = tr;
    adx[i] = ad;
  }

  return { atr, adx };
}

function computeSupportResistance(
  bars: Bar[],
  atrValue: number,
  currentPrice: number
): SupportResistanceLevel[] {
  const n = bars.length;
  if (n < 20) return [];

  const end = n - 2; // closed candles only
  const windowSize = 5;
  const tol = Math.max(atrValue * 0.45, currentPrice * 0.0012);

  interface PivotCluster {
    price: number;
    touches: number;
    lastIdx: number;
  }

  const addPivot = (clusters: PivotCluster[], price: number, idx: number) => {
    const match = clusters.find((c) => Math.abs(c.price - price) <= tol);
    if (match) {
      match.price = (match.price * match.touches + price) / (match.touches + 1);
      match.touches += 1;
      match.lastIdx = Math.max(match.lastIdx, idx);
    } else {
      clusters.push({ price, touches: 1, lastIdx: idx });
    }
  };

  const highClusters: PivotCluster[] = [];
  const lowClusters: PivotCluster[] = [];

  for (let j = windowSize; j <= end - windowSize; j++) {
    let isHigh = true;
    let isLow = true;
    let strictlyHigher = false;
    let strictlyLower = false;

    for (let k = j - windowSize; k <= j + windowSize; k++) {
      if (k === j) continue;
      if (bars[k].high > bars[j].high) isHigh = false;
      if (bars[k].high < bars[j].high) strictlyHigher = true;
      if (bars[k].low < bars[j].low) isLow = false;
      if (bars[k].low > bars[j].low) strictlyLower = true;
      if (!isHigh && !isLow) break;
    }

    if (isHigh && strictlyHigher) addPivot(highClusters, bars[j].high, j);
    if (isLow && strictlyLower) addPivot(lowClusters, bars[j].low, j);
  }

  const minGap = tol * 1.1;
  const resistances: SupportResistanceLevel[] = [];
  const supports: SupportResistanceLevel[] = [];

  // Resistance candidates strictly above current price (sorted nearest first, breaking ties by touches/recency)
  const above = highClusters
    .filter((c) => c.price > currentPrice + tol * 0.15)
    .sort((a, b) => a.price - b.price);

  if (above.length > 0) {
    // Pick nearest resistance zone (prefer multi-touch if two zones are very close)
    const r1 = above[0];
    resistances.push({
      price: r1.price,
      type: 'resistance',
      label: 'R1',
      touches: r1.touches,
    });

    const furtherAbove = above.filter((c) => c.price >= r1.price + minGap);
    if (furtherAbove.length > 0) {
      // Pick strongest / most touched distinct higher resistance
      const r2 = [...furtherAbove].sort(
        (a, b) => b.touches - a.touches || a.price - b.price
      )[0];
      resistances.push({
        price: r2.price,
        type: 'resistance',
        label: 'R2',
        touches: r2.touches,
      });
    }
  } else {
    let maxHigh = -Infinity;
    for (let j = Math.max(0, end - 120); j <= end; j++) {
      if (bars[j].high > maxHigh) maxHigh = bars[j].high;
    }
    if (maxHigh > currentPrice) {
      resistances.push({
        price: maxHigh,
        type: 'resistance',
        label: 'R1',
        touches: 1,
      });
    }
  }

  // Support candidates strictly below current price (sorted nearest first)
  const below = lowClusters
    .filter((c) => c.price < currentPrice - tol * 0.15)
    .sort((a, b) => b.price - a.price);

  if (below.length > 0) {
    const s1 = below[0];
    supports.push({
      price: s1.price,
      type: 'support',
      label: 'S1',
      touches: s1.touches,
    });

    const furtherBelow = below.filter((c) => c.price <= s1.price - minGap);
    if (furtherBelow.length > 0) {
      const s2 = [...furtherBelow].sort(
        (a, b) => b.touches - a.touches || b.price - a.price
      )[0];
      supports.push({
        price: s2.price,
        type: 'support',
        label: 'S2',
        touches: s2.touches,
      });
    }
  } else {
    let minLow = Infinity;
    for (let j = Math.max(0, end - 120); j <= end; j++) {
      if (bars[j].low < minLow) minLow = bars[j].low;
    }
    if (minLow < currentPrice) {
      supports.push({
        price: minLow,
        type: 'support',
        label: 'S1',
        touches: 1,
      });
    }
  }

  return [...resistances, ...supports];
}

export function analyzeBars(bars: Bar[], threshold: number): SignalAnalysis | null {
  if (!bars || bars.length < 60) {
    return null;
  }

  const closes = bars.map((b) => b.close);
  const n = bars.length;
  const i = n - 2; // last closed candle

  const e9 = ema(closes, 9);
  const e21 = ema(closes, 21);
  const e50 = ema(closes, 50);
  const r = rsi(closes, 14);

  const a12 = ema(closes, 12);
  const a26 = ema(closes, 26);
  const macdLine = a12.map((v, j) => v - a26[j]);
  const macdSignal = ema(macdLine, 9);
  const macdHist = macdLine.map((v, j) => v - macdSignal[j]);

  const rawStoch = bars.map((_, j) => {
    if (j < 13) return 50;
    const windowBars = bars.slice(j - 13, j + 1);
    const highest = Math.max(...windowBars.map((x) => x.high));
    const lowest = Math.min(...windowBars.map((x) => x.low));
    return highest === lowest ? 50 : ((closes[j] - lowest) / (highest - lowest)) * 100;
  });
  const stochK = sma(rawStoch, 3).map((v) => v ?? 50);
  const stochD = sma(stochK, 3).map((v) => v ?? 50);

  const mid = sma(closes, 20);
  const stdDev = closes.map((_, j) => {
    if (j < 19 || mid[j] == null) return 0;
    const mean = mid[j]!;
    let sqSum = 0;
    for (let k = j - 19; k <= j; k++) {
      sqSum += (closes[k] - mean) ** 2;
    }
    return Math.sqrt(sqSum / 20);
  });

  const { atr, adx } = atrAdx(bars, 14);

  const parts: IndicatorVote[] = [];
  const add = (name: string, v: string, vote: number, w: number) => {
    parts.push({ name, v, vote, w });
  };

  add(
    'EMA 9 / 21 trend',
    e9[i] > e21[i] ? '9 above 21' : '9 below 21',
    e9[i] > e21[i] ? 1 : -1,
    2
  );

  add(
    'Price vs EMA 50',
    closes[i] > e50[i] ? 'above' : 'below',
    closes[i] > e50[i] ? 1 : -1,
    1.5
  );

  add(
    'MACD histogram',
    macdHist[i].toPrecision(3),
    macdHist[i] > 0
      ? macdHist[i] > macdHist[i - 1]
        ? 1
        : 0.5
      : macdHist[i] < macdHist[i - 1]
      ? -1
      : -0.5,
    1.5
  );

  add(
    'RSI 14',
    r[i].toFixed(1),
    r[i] < 30 ? 1 : r[i] > 70 ? -1 : r[i] >= 50 ? 0.5 : -0.5,
    1.5
  );

  add(
    'Stochastic 14,3',
    `${stochK[i].toFixed(0)} / ${stochD[i].toFixed(0)}`,
    stochK[i] > stochD[i] && stochK[i] < 80
      ? 1
      : stochK[i] < stochD[i] && stochK[i] > 20
      ? -1
      : 0,
    1
  );

  const upperBand = (mid[i] ?? closes[i]) + 2 * stdDev[i];
  const lowerBand = (mid[i] ?? closes[i]) - 2 * stdDev[i];
  add(
    'Bollinger 20,2',
    closes[i] > upperBand
      ? 'above upper'
      : closes[i] < lowerBand
      ? 'below lower'
      : 'inside',
    closes[i] < lowerBand ? 1 : closes[i] > upperBand ? -1 : 0,
    1
  );

  const totalWeight = parts.reduce((sum, p) => sum + p.w, 0);
  let score =
    (parts.reduce((sum, p) => sum + p.vote * p.w, 0) / totalWeight) * 100;

  const ranging = adx[i] < 20;
  if (ranging) {
    score *= 0.7;
  }

  add(
    'ADX 14',
    `${adx[i].toFixed(1)}${ranging ? ' · ranging' : ' · trending'}`,
    0,
    0
  );

  const signal: SignalDirection =
    score >= threshold ? 'BUY' : score <= -threshold ? 'SELL' : 'WAIT';
  const direction = signal === 'SELL' ? -1 : 1;
  const currentAtr = atr[i];
  const entry = closes[n - 1];

  const markers: SignalMarker[] = [];
  for (let j = 22; j < n; j++) {
    if (e9[j - 1] <= e21[j - 1] && e9[j] > e21[j] && r[j] > 45) {
      markers.push({
        time: bars[j].time + IST_OFFSET_SEC,
        position: 'belowBar',
        color: '#16c784',
        shape: 'arrowUp',
        text: 'BUY',
        px: closes[j],
      });
    }
    if (e9[j - 1] >= e21[j - 1] && e9[j] < e21[j] && r[j] < 55) {
      markers.push({
        time: bars[j].time + IST_OFFSET_SEC,
        position: 'aboveBar',
        color: '#ea3943',
        shape: 'arrowDown',
        text: 'SELL',
        px: closes[j],
      });
    }
  }

  return {
    signal,
    score: Math.round(score),
    strength: Math.min(100, Math.round(Math.abs(score))),
    parts,
    ranging,
    entry,
    sl: signal === 'WAIT' ? null : entry - direction * 1.5 * currentAtr,
    tp1: signal === 'WAIT' ? null : entry + direction * 1.5 * currentAtr,
    tp2: signal === 'WAIT' ? null : entry + direction * 3 * currentAtr,
    sigTime: bars[i].time,
    e9,
    e21,
    e50,
    markers: markers.slice(-40),
    srLevels: computeSupportResistance(bars, currentAtr, entry),
    last: closes[n - 1],
    prev: closes[0],
  };
}
