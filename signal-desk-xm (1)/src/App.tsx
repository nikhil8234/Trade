import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiKeyModal } from './components/ApiKeyModal';
import { ChartPanel, type ChartPanelHandle } from './components/ChartPanel';
import { Header } from './components/Header';
import { SignalSidebar } from './components/SignalSidebar';
import { WatchlistPanel } from './components/WatchlistPanel';
import {
  DEFAULT_FAVORITES,
  INSTRUMENTS,
  TIMEFRAMES,
  isValidTimeframe,
  storage,
} from './data/instruments';
import {
  cancelBackgroundQueue,
  clearNonBinanceCache,
  getCacheId,
  getCachedAnalysis,
  getCachedDataset,
  loadInstrumentData,
  reanalyzeAll,
  subscribeLiveFeed,
} from './services/marketData';
import type { ChartVisibility, TimeframeKey } from './types/market';

const normalizeSearch = (str: string) =>
  str.toLowerCase().replace(/[^a-z0-9]/g, '');

function loadInitialFavorites(): string[] {
  try {
    const raw = storage.get('fav');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore invalid JSON
  }
  return DEFAULT_FAVORITES;
}

function loadInitialVisibility(): ChartVisibility {
  const defaults: ChartVisibility = {
    e9: true,
    e21: true,
    e50: true,
    ar: true,
    lv: true,
    sr: false,
  };
  try {
    const raw = storage.get('show');
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return {
        e9: Boolean(parsed.e9 ?? true),
        e21: Boolean(parsed.e21 ?? true),
        e50: Boolean(parsed.e50 ?? true),
        ar: Boolean(parsed.ar ?? true),
        lv: Boolean(parsed.lv ?? true),
        sr: Boolean(parsed.sr ?? false),
      };
    }
  } catch {
    // Ignore invalid JSON
  }
  return defaults;
}

export default function App() {
  const [selectedSymbol, setSelectedSymbol] = useState<string>(
    () => storage.get('sel') || 'GOLD.i#'
  );
  const [activeTf, setActiveTf] = useState<TimeframeKey>(() => {
    const saved = storage.get('tf') || '15m';
    return isValidTimeframe(saved) ? saved : '15m';
  });
  const [tab, setTab] = useState<'all' | 'fav'>(() =>
    storage.get('tab') === 'fav' ? 'fav' : 'all'
  );
  const [groupFilter, setGroupFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [favorites, setFavorites] = useState<string[]>(loadInitialFavorites);
  const [threshold, setThreshold] = useState<number>(
    () => Number(storage.get('thr')) || 35
  );
  const [apiKey, setApiKey] = useState<string>(() => storage.get('td_key') || '');
  const [visibility, setVisibility] = useState<ChartVisibility>(
    loadInitialVisibility
  );
  const [isApiModalOpen, setIsApiModalOpen] = useState(false);

  const [refreshToken, setRefreshToken] = useState(0);
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [priceDirection, setPriceDirection] = useState<'up' | 'dn' | null>(null);
  const [livePrices, setLivePrices] = useState<
    Record<string, { price: number; prev: number }>
  >({});

  const chartPanelRef = useRef<ChartPanelHandle | null>(null);

  const activeInstrument = useMemo(
    () => INSTRUMENTS.find((a) => a.s === selectedSymbol) || INSTRUMENTS[0],
    [selectedSymbol]
  );

  // Debounce search query for background scanning
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 600);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const [wakeSeq, setWakeSeq] = useState(0);
  const lastActiveAtRef = useRef<number>(Date.now());

  const pendingPricesRef = useRef<Record<string, { price: number; prev: number }>>({});
  const batchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastUiTickRef = useRef<number>(0);

  const bumpRefresh = useCallback(() => {
    setRefreshToken((t) => t + 1);
  }, []);

  const scheduleBatchFlush = useCallback(() => {
    if (batchTimerRef.current) return;
    batchTimerRef.current = setTimeout(() => {
      batchTimerRef.current = null;
      const queued = pendingPricesRef.current;
      if (Object.keys(queued).length > 0) {
        pendingPricesRef.current = {};
        setLivePrices((prevMap) => ({ ...prevMap, ...queued }));
      }
      setRefreshToken((t) => t + 1);
    }, 120);
  }, []);

  useEffect(() => {
    return () => {
      if (batchTimerRef.current) clearTimeout(batchTimerRef.current);
    };
  }, []);

  // Refetch fresh signals automatically when returning to the tab, focusing window, or reconnecting
  useEffect(() => {
    const triggerWakeRefetch = (minIdleMs: number) => {
      const now = Date.now();
      if (now - lastActiveAtRef.current >= minIdleMs) {
        lastActiveAtRef.current = now;
        setWakeSeq((s) => s + 1);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerWakeRefetch(5000);
      } else {
        lastActiveAtRef.current = Date.now();
      }
    };

    const onFocus = () => {
      triggerWakeRefetch(10000);
    };

    const onOnline = () => {
      lastActiveAtRef.current = Date.now();
      setWakeSeq((s) => s + 1);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  // Load active instrument + timeframe immediately (forced fresh on open/wake) and attach live feed
  useEffect(() => {
    let cancelled = false;
    let cleanupLive: (() => void) | null = null;

    const cached = getCachedAnalysis(activeInstrument.s, activeTf);
    setLivePrice(cached ? cached.last : null);
    setPriceDirection(null);

    const activeId = getCacheId(activeInstrument.s, activeTf);

    loadInstrumentData(activeInstrument, activeTf, apiKey, threshold, true, true)
      .then((dataset) => {
        if (cancelled) return;
        const analysis = getCachedAnalysis(activeInstrument.s, activeTf);
        if (analysis) {
          setLivePrice(analysis.last);
          setLivePrices((prev) => ({
            ...prev,
            [activeInstrument.s]: { price: analysis.last, prev: analysis.prev },
          }));
        } else if (dataset.bars.length > 0) {
          const last = dataset.bars[dataset.bars.length - 1].close;
          const first = dataset.bars[0].close;
          setLivePrice(last);
          setLivePrices((prev) => ({
            ...prev,
            [activeInstrument.s]: { price: last, prev: first },
          }));
        }
        bumpRefresh();

        cleanupLive = subscribeLiveFeed(
          activeInstrument,
          activeTf,
          apiKey,
          threshold,
          ({ id, bar, newBar, prevClose }) => {
            if (cancelled || id !== activeId) return;

            if (newBar) {
              chartPanelRef.current?.updateLiveBar(bar, true);
              setLivePrice(bar.close);
              setPriceDirection(
                bar.close > prevClose
                  ? 'up'
                  : bar.close < prevClose
                  ? 'dn'
                  : null
              );
              bumpRefresh();

              // Keep Signal Map timeframes synced immediately when a candle closes
              TIMEFRAMES.forEach((tf) => {
                if (tf.k !== activeTf) {
                  loadInstrumentData(
                    activeInstrument,
                    tf.k,
                    apiKey,
                    threshold,
                    false,
                    Boolean(activeInstrument.bin)
                  )
                    .then(() => scheduleBatchFlush())
                    .catch(() => {});
                }
              });
              return;
            }

            // Always push tick immediately to Lightweight Charts at native frame speed
            chartPanelRef.current?.updateLiveBar(bar, false);

            // Throttle React state updates to avoid re-rendering 104 watchlist rows per tick
            const now = Date.now();
            if (now - lastUiTickRef.current < 150) return;
            lastUiTickRef.current = now;

            setLivePrice(bar.close);
            setPriceDirection((prevDir) =>
              bar.close > prevClose
                ? 'up'
                : bar.close < prevClose
                ? 'dn'
                : prevDir
            );
            setLivePrices((prevMap) => {
              const existing = prevMap[activeInstrument.s];
              const cachedAnalysis = getCachedAnalysis(
                activeInstrument.s,
                activeTf
              );
              const basePrev =
                existing?.prev ?? cachedAnalysis?.prev ?? bar.open;
              return {
                ...prevMap,
                [activeInstrument.s]: { price: bar.close, prev: basePrev },
              };
            });
          }
        );
      })
      .catch(() => {
        // Handled cleanly inside marketData service
      });

    return () => {
      cancelled = true;
      if (cleanupLive) cleanupLive();
    };
  }, [
    activeInstrument,
    activeTf,
    apiKey,
    threshold,
    wakeSeq,
    bumpRefresh,
    scheduleBatchFlush,
  ]);

  // Continuous background signal scanner (on open, tab wake, every 20s fast pass, and every 60s full pass)
  useEffect(() => {
    const runScan = (fastOnly: boolean) => {
      if (document.hidden) return;

      // 1. Refresh all 7 Signal Map timeframes for active instrument
      TIMEFRAMES.forEach((tf) => {
        if (tf.k !== activeTf) {
          if (fastOnly && !activeInstrument.bin && apiKey && activeInstrument.td !== '-') {
            return;
          }
          loadInstrumentData(
            activeInstrument,
            tf.k,
            apiKey,
            threshold,
            false,
            !fastOnly || Boolean(activeInstrument.bin)
          )
            .then(() => {
              scheduleBatchFlush();
            })
            .catch(() => {});
        }
      });

      // 2. Refresh visible watchlist instruments (favorites prioritized)
      const q = normalizeSearch(debouncedSearch);
      const visibleSymbols = INSTRUMENTS.filter(
        (item) =>
          (tab === 'all' || favorites.includes(item.s)) &&
          (!groupFilter || item.g === groupFilter) &&
          (!q || normalizeSearch(item.s + item.d).includes(q))
      ).map((item) => item.s);

      const orderedSymbols = [
        ...favorites.filter((s) => visibleSymbols.includes(s)),
        ...visibleSymbols.filter((s) => !favorites.includes(s)),
      ];

      orderedSymbols.forEach((sym) => {
        if (sym === activeInstrument.s) return;
        const inst = INSTRUMENTS.find((a) => a.s === sym);
        if (!inst) return;
        // Fast 20s pass refreshes instant Binance & demo instruments without crowding Twelve Data queue
        if (fastOnly && !inst.bin && apiKey && inst.td !== '-') return;

        loadInstrumentData(
          inst,
          activeTf,
          apiKey,
          threshold,
          false,
          !fastOnly && Boolean(inst.bin)
        )
          .then((ds) => {
            const last = ds.bars[ds.bars.length - 1]?.close;
            const prev = ds.bars[0]?.close;
            if (last != null && prev != null) {
              pendingPricesRef.current[inst.s] = { price: last, prev };
            }
            scheduleBatchFlush();
          })
          .catch(() => {});
      });
    };

    cancelBackgroundQueue();
    runScan(false);

    const fastInterval = setInterval(() => runScan(true), 20000);
    const fullInterval = setInterval(() => runScan(false), 60000);

    return () => {
      clearInterval(fastInterval);
      clearInterval(fullInterval);
      cancelBackgroundQueue();
    };
  }, [
    activeInstrument,
    activeTf,
    apiKey,
    threshold,
    tab,
    groupFilter,
    debouncedSearch,
    favorites,
    wakeSeq,
    scheduleBatchFlush,
  ]);

  const handleSelectSymbol = useCallback((symbol: string) => {
    setSelectedSymbol(symbol);
    storage.set('sel', symbol);
  }, []);

  const handleSelectTf = useCallback((tf: TimeframeKey) => {
    setActiveTf(tf);
    storage.set('tf', tf);
  }, []);

  const handleChangeTab = useCallback((nextTab: 'all' | 'fav') => {
    setTab(nextTab);
    setGroupFilter('');
    storage.set('tab', nextTab);
  }, []);

  const handleToggleFavorite = useCallback((symbol: string) => {
    setFavorites((prev) => {
      const next = prev.includes(symbol)
        ? prev.filter((item) => item !== symbol)
        : [...prev, symbol];
      storage.set('fav', JSON.stringify(next));
      return next;
    });
  }, []);

  const handleChangeThreshold = useCallback(
    (nextThreshold: number) => {
      setThreshold(nextThreshold);
      storage.set('thr', String(nextThreshold));
      reanalyzeAll(nextThreshold);
      bumpRefresh();
    },
    [bumpRefresh]
  );

  const handleToggleVisibility = useCallback((key: keyof ChartVisibility) => {
    setVisibility((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      storage.set(
        'show',
        JSON.stringify({
          e9: next.e9 ? 1 : 0,
          e21: next.e21 ? 1 : 0,
          e50: next.e50 ? 1 : 0,
          ar: next.ar ? 1 : 0,
          lv: next.lv ? 1 : 0,
          sr: next.sr ? 1 : 0,
        })
      );
      return next;
    });
  }, []);

  const handleSaveApiKey = useCallback(
    (nextKey: string) => {
      setApiKey(nextKey);
      storage.set('td_key', nextKey);
      setIsApiModalOpen(false);
      clearNonBinanceCache(INSTRUMENTS);
      bumpRefresh();
    },
    [bumpRefresh]
  );

  const activeDataset = getCachedDataset(activeInstrument.s, activeTf);
  const activeAnalysis = getCachedAnalysis(activeInstrument.s, activeTf);

  return (
    <div className="min-h-screen xl:h-screen xl:overflow-hidden bg-[#0a0e15] text-[#e7ecf3] flex flex-col">
      <Header
        activeTf={activeTf}
        onSelectTf={handleSelectTf}
        feedSource={activeDataset?.src === 'live' ? 'live' : 'demo'}
        threshold={threshold}
        onChangeThreshold={handleChangeThreshold}
        hasApiKey={Boolean(apiKey)}
        onOpenApiKeyModal={() => setIsApiModalOpen(true)}
      />

      <main className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] lg:grid-rows-[clamp(520px,calc(100vh-76px),780px)_auto] xl:grid-cols-[390px_minmax(0,1fr)_324px] xl:grid-rows-[minmax(0,1fr)] gap-3 p-3">
        <WatchlistPanel
          selectedSymbol={activeInstrument.s}
          activeTf={activeTf}
          tab={tab}
          groupFilter={groupFilter}
          searchQuery={searchQuery}
          favorites={favorites}
          refreshToken={refreshToken}
          livePrices={livePrices}
          onSelectSymbol={handleSelectSymbol}
          onChangeTab={handleChangeTab}
          onChangeGroup={setGroupFilter}
          onChangeSearch={setSearchQuery}
          onToggleFavorite={handleToggleFavorite}
        />

        <ChartPanel
          ref={chartPanelRef}
          instrument={activeInstrument}
          activeTf={activeTf}
          dataset={activeDataset}
          analysis={activeAnalysis}
          livePrice={livePrice}
          priceDirection={priceDirection}
          visibility={visibility}
          onToggleVisibility={handleToggleVisibility}
          onSelectTf={handleSelectTf}
        />

        <div className="lg:col-span-2 xl:col-span-1 min-h-0 xl:h-full xl:overflow-y-auto">
          <SignalSidebar
            instrument={activeInstrument}
            activeTf={activeTf}
            dataset={activeDataset}
            analysis={activeAnalysis}
            threshold={threshold}
            refreshToken={refreshToken}
            onSelectTf={handleSelectTf}
          />
        </div>
      </main>

      <ApiKeyModal
        isOpen={isApiModalOpen}
        currentKey={apiKey}
        onClose={() => setIsApiModalOpen(false)}
        onSave={handleSaveApiKey}
      />
    </div>
  );
}
