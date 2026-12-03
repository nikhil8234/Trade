export type SignalDirection = 'BUY' | 'SELL' | 'WAIT';

export type TimeframeKey = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d';

export interface TimeframeConfig {
  k: TimeframeKey;
  td: string;
  min: number;
}

export interface Instrument {
  g: string;
  s: string;
  d: string;
  bin: string;
  fut: boolean;
  td: string;
  base: number;
  dp: number;
}

export interface Bar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface IndicatorVote {
  name: string;
  v: string;
  vote: number;
  w: number;
}

export interface SignalMarker {
  time: number;
  position: 'belowBar' | 'aboveBar';
  color: string;
  shape: 'arrowUp' | 'arrowDown';
  text: 'BUY' | 'SELL';
  px: number;
}

export interface SupportResistanceLevel {
  price: number;
  type: 'support' | 'resistance';
  label: 'S1' | 'S2' | 'R1' | 'R2';
  touches: number;
}

export interface SignalAnalysis {
  signal: SignalDirection;
  score: number;
  strength: number;
  parts: IndicatorVote[];
  ranging: boolean;
  entry: number;
  sl: number | null;
  tp1: number | null;
  tp2: number | null;
  sigTime: number;
  e9: number[];
  e21: number[];
  e50: number[];
  markers: SignalMarker[];
  srLevels: SupportResistanceLevel[];
  last: number;
  prev: number;
}

export interface CandleDataset {
  bars: Bar[];
  src: 'live' | 'demo';
  via: 'bn' | 'td' | '';
  err?: string;
  at: number;
}

export interface ChartVisibility {
  e9: boolean;
  e21: boolean;
  e50: boolean;
  ar: boolean;
  lv: boolean;
  sr: boolean;
}
