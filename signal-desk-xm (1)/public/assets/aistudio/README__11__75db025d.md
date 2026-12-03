# Signal Desk XM

Signal Desk XM is a single-file web app (`xm-signal-desk.html`) for XM traders. It lists XM instruments under XM's own symbol names (GOLD.i#, EURUSD#, US100Cash# and so on), shows a live candlestick chart for the one you pick, and gives a **BUY / SELL / WAIT** signal on the timeframe you choose. Every signal comes with entry, stop loss and take-profit levels, drawn on the chart as filled green and red boxes.

> Signals come from standard technical indicators. They are not financial advice. Always confirm a signal on your XM platform, use a stop loss and size every position for your risk.

---

## 1. Quick start

1. Download `xm-signal-desk.html`.
2. Double-click it. It opens in Chrome or any modern browser.
3. Crypto, gold and silver show live prices straight away, with no setup.
4. For live Forex, Oil and Indices, click **API key** (top right) and paste a free Twelve Data key (section 5).

There is nothing to install: no server, no build step, no account.

---

## 2. Screen layout

| Area | What it shows |
|---|---|
| **Top bar** | Logo, timeframe buttons (1m to 1d), LIVE / DEMO status, IST clock, API key button |
| **Left: Markets** | All / Favorites tabs, search box, group buttons, and a table of Instrument, Price, Change and Signal |
| **Centre: Chart** | Live candles, EMA 9 / 21 / 50, BUY/SELL arrows, filled TP/SL boxes, a timeframe bar with a countdown to the candle close, and show/hide buttons |
| **Bottom strip** | The most recent BUY/SELL signals with their time and price |
| **Right: Signal card** | Large BUY (green), SELL (red) or WAIT (amber) card with a confidence % meter |
| **Right: Levels** | Entry, Stop loss, TP1 (1:1), TP2 (1:2) |
| **Right: Signal map** | The selected instrument's signal on all 7 timeframes. Click a cell to switch to that timeframe |
| **Right: Why this signal** | What each indicator voted, with its value |

On tablets the right panel moves below the chart. On phones everything stacks into one column.

---

## 3. Features

### Markets list
- **All tab** lists 104 instruments (section 8), each with its XM symbol name and a short description under it, like XM's Markets screen.
- **Favorites tab:** tap ☆ on any instrument to add it (it turns into a gold ★). Tap it again to remove it. Favorites are saved in your browser. The first time you open the app, it starts with GOLD.i#, EURUSD# and BTCUSD#.
- **Search** matches names and descriptions, for example `eurusd`, `gold`, `oil`, `bitcoin` or `us100`.
- **Group buttons:** Forex majors, Forex minors, Forex exotics, Metals, Energies, Commodities, Indices, Indices futures, Crypto.
- Every row shows the price, the % change over the loaded chart range (the last 300 candles, so it changes with the timeframe) and the signal tag for the current timeframe.

### Timeframes
1m, 5m, 15m, 30m, 1h, 4h, 1d. You can switch in the top bar, in the bar inside the chart, or in the Signal map. The countdown in the chart shows when the current candle closes.

### Live candles
| Source | Used for | How it updates |
|---|---|---|
| Binance spot | Crypto | WebSocket stream, every tick |
| Binance gold and silver futures (XAUUSDT, XAGUSDT) | GOLD.i#, SILVER.i# | WebSocket stream, every tick. Falls back to Twelve Data if Binance Futures can't be reached |
| Twelve Data | Forex, oil, indices | Price checked every 15 s (paused while the browser tab is hidden) |
| Demo | Anything without a live source | Simulated ticks every second |

The signal is worked out again every time a candle closes. The list refreshes in the background every 2 minutes.

### Chart tools
- **Show / hide buttons** (👁) for EMA 9, EMA 21, EMA 50, Signal arrows and TP / SL boxes. Your choices are remembered.
- **Filled TP/SL boxes:** a green box from entry to TP2 with a dashed TP1 line, and a red box from entry to SL. Labels show each price, its % distance, and R:R 1:2.
- The price axis shows labels for TP2, TP1, Entry and SL.
- The instrument and timeframe show faintly in the background of the chart.

---

## 4. How signals are calculated

Indicators are calculated on the **last closed candle**, so a signal does not flicker while a candle is still forming.

| Indicator | BUY vote | SELL vote | Weight |
|---|---|---|---|
| EMA 9 / EMA 21 | 9 above 21 | 9 below 21 | 2.0 |
| Price vs EMA 50 | above | below | 1.5 |
| MACD (12, 26, 9) histogram | > 0 (full vote if rising, half if not) | < 0 (full vote if falling, half if not) | 1.5 |
| RSI 14 | < 30 (full), 50–70 (half) | > 70 (full), 30–50 (half) | 1.5 |
| Stochastic (14, 3, 3) | %K above %D and %K < 80 | %K below %D and %K > 20 | 1.0 |
| Bollinger (20, 2) | close below lower band | close above upper band | 1.0 |
| ADX 14 | — | — | filter only |

**Score:** the weighted votes are scaled to a range of −100 to +100. If ADX is below 20 (a ranging market), the score is multiplied by 0.7.

| Score | Signal |
|---|---|
| ≥ +35 | **BUY** (strength ≥ 60 = STRONG BUY) |
| ≤ −35 | **SELL** (strength ≥ 60 = STRONG SELL) |
| between | **WAIT** (no trade) |

**Trade levels** (ATR 14 based):

| Level | BUY | SELL |
|---|---|---|
| Entry | latest price | latest price |
| Stop loss | entry − 1.5 × ATR | entry + 1.5 × ATR |
| TP1 (1:1) | entry + 1.5 × ATR | entry − 1.5 × ATR |
| TP2 (1:2) | entry + 3 × ATR | entry − 3 × ATR |

**Chart arrows** mark EMA 9/21 crossovers: a BUY arrow when EMA 9 crosses above EMA 21 with RSI > 45, and a SELL arrow when it crosses below with RSI < 55.

**Signal map tip:** setups are strongest when several timeframes agree, for example 15m, 1h and 4h all showing BUY.

---

## 5. Why an API key is needed

| Market | Source | Key needed? |
|---|---|---|
| Crypto | Binance public API | No. It's free and open to any web page |
| Gold, Silver | Binance gold and silver perpetual futures | No. Falls back to Twelve Data or demo if Binance Futures can't be reached |
| Forex, Oil, Indices | Twelve Data | Yes, a free key |

XM's own MT4/MT5 prices are only sent to the trading app, not to websites. There is no free, open forex or index feed that a browser page can read directly. Twelve Data's free Basic plan is the simplest option. Because the feed is not XM's, prices can differ slightly from your XM screen, and daily and 4h candles open at different times from XM's.

**To get a key**
1. Sign up at https://twelvedata.com/pricing (Basic plan, free).
2. Copy the API key from your dashboard.
3. In Signal Desk, click **API key**, paste the key and click **Save**.

The key is stored only in your own browser (localStorage).

**Free plan limits**
- 8 requests per minute and 800 requests per day.
- Signal Desk spaces its requests about 8 seconds apart in a queue. The open chart goes first, then the Signal map, then your favorites, then the rest of the list.
- The All list therefore fills in at about 8 instruments a minute.
- Indices and oil may not be on the free plan. If Twelve Data refuses one, that instrument shows DEMO data with the reason next to its description.

**Without a key**, forex, oil and index instruments show **DEMO** data. The data is simulated: it looks like a live market but the prices are not real. Copper, London gas oil and the soft commodities have no free live feed at all, so they always show DEMO.

---

## 6. Where to run it

| Where | Live data? | Notes |
|---|---|---|
| Downloaded file opened in Chrome | ✅ Yes | Recommended |
| Any normal web host (Netlify, GitHub Pages, Vercel) | ✅ Yes | Upload the file as `index.html` for a public link |
| Claude artifact preview link | ❌ Demo only | Hosted previews can't connect to outside price feeds |

---

## 7. Saved settings (browser localStorage)

| Key | Stores |
|---|---|
| `td_key` | Twelve Data API key |
| `sel` | Last selected instrument |
| `tf` | Last timeframe |
| `tab` | All or Favorites |
| `fav` | Favorite instruments |
| `show` | Show/hide choices for chart items |

To reset everything, clear the site data in your browser.

---

## 8. Instrument list (104)

Names follow XM's MT5 format with the `#` suffix. **Only the 8 names you shared from your own XM Markets screen are confirmed exact** (GOLD.i#, SILVER.i#, BTCUSD#, JP225Cash#, USDJPY#, US100Cash#, EURUSD#, OILCash#). The rest follow XM's naming pattern and its published instrument list, so a few may differ on your account.

**Forex majors (7):** EURUSD#, GBPUSD#, USDJPY#, USDCHF#, USDCAD#, AUDUSD#, NZDUSD#

**Forex minors (21):** EURGBP#, EURJPY#, EURCHF#, EURAUD#, EURCAD#, EURNZD#, GBPJPY#, GBPCHF#, GBPAUD#, GBPCAD#, GBPNZD#, AUDJPY#, AUDCHF#, AUDCAD#, AUDNZD#, NZDJPY#, NZDCHF#, NZDCAD#, CADJPY#, CADCHF#, CHFJPY#

**Forex exotics (27):** USDTRY#, USDZAR#, USDMXN#, USDSGD#, USDHKD#, USDNOK#, USDSEK#, USDDKK#, USDPLN#, USDHUF#, USDCNH#, EURTRY#, EURNOK#, EURSEK#, EURPLN#, EURHUF#, EURDKK#, EURSGD#, GBPSEK#, GBPNOK#, GBPSGD#, CHFSGD#, EURHKD#, EURZAR#, GBPDKK#, NZDSGD#, SGDJPY#

**Metals (5):** GOLD.i#, SILVER.i#, XPTUSD# (Platinum), XPDUSD# (Palladium), COPPER#

**Energies (5):** OILCash# (WTI), BRENTCash#, NGASCash#, GASOILCash# (London Gas Oil), OILMn# (WTI Mini)

**Commodities (7):** COCOA#, COFFEE#, CORN#, COTTON#, SOYBEAN#, SUGAR#, WHEAT#

**Indices, cash (14):** US30Cash#, US500Cash#, US100Cash#, GER40Cash#, UK100Cash#, JP225Cash#, FRA40Cash#, EU50Cash#, AUS200Cash#, HK50Cash#, IT40Cash#, NETH25Cash#, SPAIN35Cash#, SWI20Cash#

**Indices, futures (10):** US30#, US500#, US100#, GER40#, UK100#, JP225#, FRA40#, EU50#, SWI20#, USDX#

**Crypto (8):** BTCUSD#, ETHUSD#, LTCUSD#, XRPUSD#, SOLUSD#, BNBUSD#, DOGEUSD#, ADAUSD#

XM's single-company stock CFDs (1,000+) are not included, because there is no free price feed for them.

---

## 9. Customising (for developers)

All the code is inside `xm-signal-desk.html`:

| To change | Edit |
|---|---|
| Add or remove forex pairs | the `FXL` string: `PAIR basePrice,...` |
| Add or remove anything else | the `OT` list, one line each: `Group\|XM name\|Description\|f:/s:/-\|Twelve Data symbol or -\|demo base price\|decimals`. In the 4th field, `f:` is a Binance futures symbol, `s:` a Binance spot symbol and `-` none. A `-` in the 5th field means no Twelve Data feed |
| Default favorites | the `fav` default array |
| Timeframes | the `TF` array |
| Signal thresholds | `sc>=35` / `sc<=-35` in `analyze()` |
| Indicator weights | the last argument of each `add(...)` call in `analyze()` |
| SL / TP distances | the `1.5*at` and `3*at` ATR multipliers in `analyze()` |
| Colours | the CSS variables `--buy`, `--sell`, `--wait`, `--acc` |
| Live refresh speed | `setInterval(f,15000)` in `live()` |

**Libraries:** TradingView Lightweight Charts 4.1.3 (from jsDelivr), plus the Ubuntu and JetBrains Mono fonts (from Google Fonts).

---

## 10. Troubleshooting

| Problem | Fix |
|---|---|
| Status says **DEMO** | Add a Twelve Data key, or pick a crypto, gold or silver instrument |
| Error text next to an instrument, e.g. "run out of API credits" | The free limit was reached. Wait a minute (or until the next day for the daily limit) |
| An instrument stays on `…` | It's still in the request queue. Favorites load first |
| Only a few instruments show | Check that the **All** tab and **All groups** are selected |
| Crypto, gold or silver not live | Binance may be blocked on your network. Try another network or a VPN |
| Chart is blank | Check your internet connection. The chart library loads from cdn.jsdelivr.net |
