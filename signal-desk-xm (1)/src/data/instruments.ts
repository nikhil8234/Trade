import type { Instrument, TimeframeConfig, TimeframeKey } from '../types/market';

export const IST_OFFSET_SEC = 19800;

const CURRENCY_NAMES: Record<string, string> = {
  EUR: 'Euro',
  USD: 'US Dollar',
  GBP: 'British Pound',
  JPY: 'Japanese Yen',
  CHF: 'Swiss Franc',
  CAD: 'Canadian Dollar',
  AUD: 'Australian Dollar',
  NZD: 'New Zealand Dollar',
  TRY: 'Turkish Lira',
  ZAR: 'South African Rand',
  MXN: 'Mexican Peso',
  SGD: 'Singapore Dollar',
  HKD: 'Hong Kong Dollar',
  NOK: 'Norwegian Krone',
  SEK: 'Swedish Krona',
  DKK: 'Danish Krone',
  PLN: 'Polish Zloty',
  HUF: 'Hungarian Forint',
  CNH: 'Chinese Yuan',
};

const FOREX_LIST =
  'EURUSD 1.08216,GBPUSD 1.27,USDJPY 160.941,USDCHF .88,USDCAD 1.37,AUDUSD .66,NZDUSD .6,EURGBP .85,EURJPY 174,EURCHF .95,EURAUD 1.64,EURCAD 1.48,EURNZD 1.8,GBPJPY 204,GBPCHF 1.12,GBPAUD 1.93,GBPCAD 1.74,GBPNZD 2.12,AUDJPY 106,AUDCHF .58,AUDCAD .9,AUDNZD 1.1,NZDJPY 96,NZDCHF .53,NZDCAD .82,CADJPY 117,CADCHF .64,CHFJPY 183,USDTRY 34,USDZAR 18,USDMXN 19,USDSGD 1.34,USDHKD 7.78,USDNOK 10.9,USDSEK 10.6,USDDKK 6.9,USDPLN 4,USDHUF 380,USDCNH 7.2,EURTRY 37,EURNOK 11.7,EURSEK 11.4,EURPLN 4.3,EURHUF 410,EURDKK 7.46,EURSGD 1.45,GBPSEK 13.5,GBPNOK 13.8,GBPSGD 1.7,CHFSGD 1.52,EURHKD 8.4,EURZAR 19.5,GBPDKK 8.8,NZDSGD .8,SGDJPY 120';

const OTHER_INSTRUMENTS = `Metals|GOLD.i#|GOLD|f:XAUUSDT|XAU/USD|3684.4|2
Metals|SILVER.i#|SILVER|f:XAGUSDT|XAG/USD|46.017|3
Metals|XPTUSD#|Platinum vs US Dollar|-|XPT/USD|1500|2
Metals|XPDUSD#|Palladium vs US Dollar|-|XPD/USD|1200|2
Metals|COPPER#|High Grade Copper|-|-|5|4
Energies|OILCash#|WTI Oil Cash|-|WTI/USD|87.59|2
Energies|BRENTCash#|Brent Oil Cash|-|XBR/USD|91|2
Energies|NGASCash#|Natural Gas Cash|-|NG/USD|3.2|3
Energies|GASOILCash#|London Gas Oil|-|-|700|2
Energies|OILMn#|WTI Oil Mini|-|WTI/USD|87.59|2
Commodities|COCOA#|Cocoa|-|-|6000|0
Commodities|COFFEE#|Coffee|-|-|3.5|3
Commodities|CORN#|Corn|-|-|4.5|3
Commodities|COTTON#|Cotton|-|-|.7|4
Commodities|SOYBEAN#|Soybean|-|-|11|3
Commodities|SUGAR#|Sugar|-|-|.2|4
Commodities|WHEAT#|Wheat|-|-|5.5|3
Indices|US30Cash#|US 30 Index Cash|-|DJI|47000|1
Indices|US500Cash#|US 50 Index Cash|-|SPX|6800|1
Indices|US100Cash#|US 100 Index Cash|-|NDX|27497.75|2
Indices|GER40Cash#|Germany 40 Index Cash|-|GDAXI|24000|1
Indices|UK100Cash#|UK 100 Index Cash|-|FTSE|9500|1
Indices|JP225Cash#|Japan 225 Index Cash|-|N225|61703|0
Indices|FRA40Cash#|France 40 Index Cash|-|FCHI|8000|1
Indices|EU50Cash#|Euro Stoxx 50 Index Cash|-|STOXX50E|5500|1
Indices|AUS200Cash#|Australia 200 Index Cash|-|AXJO|9000|1
Indices|HK50Cash#|Hong Kong 50 Index Cash|-|HSI|25000|0
Indices|IT40Cash#|Italy 40 Index Cash|-|FTSEMIB|40000|1
Indices|NETH25Cash#|Netherlands 25 Index Cash|-|AEX|950|2
Indices|SPAIN35Cash#|Spain 35 Index Cash|-|IBEX|14000|1
Indices|SWI20Cash#|Switzerland 20 Index Cash|-|SMI|13000|1
Indices futures|US30#|US 30 Index Futures|-|DJI|47000|1
Indices futures|US500#|US 50 Index Futures|-|SPX|6800|1
Indices futures|US100#|US 100 Index Futures|-|NDX|27497.75|2
Indices futures|GER40#|Germany 40 Index Futures|-|GDAXI|24000|1
Indices futures|UK100#|UK 100 Index Futures|-|FTSE|9500|1
Indices futures|JP225#|Japan 225 Index Futures|-|N225|61703|0
Indices futures|FRA40#|France 40 Index Futures|-|FCHI|8000|1
Indices futures|EU50#|Euro Stoxx 50 Index Futures|-|STOXX50E|5500|1
Indices futures|SWI20#|Switzerland 20 Index Futures|-|SMI|13000|1
Indices futures|USDX#|US Dollar Index Futures|-|DXY|100|3
Crypto|BTCUSD#|Bitcoin vs US Dollar|s:BTCUSDT|BTC/USD|56928.3|2
Crypto|ETHUSD#|Ethereum vs US Dollar|s:ETHUSDT|ETH/USD|1600|2
Crypto|LTCUSD#|Litecoin vs US Dollar|s:LTCUSDT|LTC/USD|70|2
Crypto|XRPUSD#|Ripple vs US Dollar|s:XRPUSDT|XRP/USD|.5|4
Crypto|SOLUSD#|Solana vs US Dollar|s:SOLUSDT|SOL/USD|68|3
Crypto|BNBUSD#|BNB vs US Dollar|s:BNBUSDT|BNB/USD|550|2
Crypto|DOGEUSD#|Dogecoin vs US Dollar|s:DOGEUSDT|DOGE/USD|.1|5
Crypto|ADAUSD#|Cardano vs US Dollar|s:ADAUSDT|ADA/USD|.35|4`;

const parsedInstruments: Instrument[] = [];

FOREX_LIST.split(',').forEach((item, index) => {
  const [pair, baseStr] = item.split(' ');
  const base = Number(baseStr);
  const group =
    index < 7 ? 'Forex majors' : index < 28 ? 'Forex minors' : 'Forex exotics';
  const baseCurrency = pair.slice(0, 3);
  const quoteCurrency = pair.slice(3);

  parsedInstruments.push({
    g: group,
    s: `${pair}#`,
    d: `${CURRENCY_NAMES[baseCurrency]} vs ${CURRENCY_NAMES[quoteCurrency]}`,
    bin: '',
    fut: false,
    td: `${baseCurrency}/${quoteCurrency}`,
    base,
    dp: pair.includes('JPY') || base >= 100 ? 3 : base >= 10 ? 4 : 5,
  });
});

OTHER_INSTRUMENTS.split('\n').forEach((line) => {
  const [g, s, d, b, td, baseStr, dpStr] = line.split('|');
  parsedInstruments.push({
    g,
    s,
    d,
    bin: b.startsWith('-') ? '' : b.slice(2),
    fut: b.startsWith('f:'),
    td,
    base: Number(baseStr),
    dp: Number(dpStr),
  });
});

export const INSTRUMENTS: Instrument[] = parsedInstruments;

export const GROUPS: string[] = Array.from(
  new Set(INSTRUMENTS.map((instrument) => instrument.g))
);

export const TIMEFRAMES: TimeframeConfig[] = [
  { k: '1m', td: '1min', min: 1 },
  { k: '5m', td: '5min', min: 5 },
  { k: '15m', td: '15min', min: 15 },
  { k: '30m', td: '30min', min: 30 },
  { k: '1h', td: '1h', min: 60 },
  { k: '4h', td: '4h', min: 240 },
  { k: '1d', td: '1day', min: 1440 },
];

export const DEFAULT_FAVORITES = ['GOLD.i#', 'EURUSD#', 'BTCUSD#'];

export function getTimeframe(key: string): TimeframeConfig {
  return TIMEFRAMES.find((tf) => tf.k === key) || TIMEFRAMES[2];
}

export function isValidTimeframe(key: string): key is TimeframeKey {
  return TIMEFRAMES.some((tf) => tf.k === key);
}

export function formatPrice(value: number | null | undefined, dp: number): string {
  if (value == null || Number.isNaN(value)) {
    return '—';
  }
  return Number(value).toFixed(dp);
}

export const storage = {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota or sandbox restriction errors
    }
  },
};
