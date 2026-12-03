import { Eye, EyeOff, Maximize2 } from 'lucide-react';
import {
  ColorType,
  LineStyle,
  createChart,
  type CandlestickData,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type LineData,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  IST_OFFSET_SEC,
  TIMEFRAMES,
  formatPrice,
  getTimeframe,
} from '../data/instruments';
import type {
  Bar,
  CandleDataset,
  ChartVisibility,
  Instrument,
  SignalAnalysis,
  TimeframeKey,
} from '../types/market';

export interface ChartPanelHandle {
  updateLiveBar: (bar: Bar, isNewBar: boolean) => void;
}

interface ChartPanelProps {
  instrument: Instrument;
  activeTf: TimeframeKey;
  dataset: CandleDataset | undefined;
  analysis: SignalAnalysis | null | undefined;
  livePrice: number | null;
  priceDirection: 'up' | 'dn' | null;
  visibility: ChartVisibility;
  onToggleVisibility: (key: keyof ChartVisibility) => void;
  onSelectTf: (tf: TimeframeKey) => void;
}

const LEGEND_ITEMS: Array<{
  key: keyof ChartVisibility;
  label: string;
  color: string;
}> = [
  { key: 'e9', label: 'EMA 9', color: '#22d3ee' },
  { key: 'e21', label: 'EMA 21', color: '#a78bfa' },
  { key: 'e50', label: 'EMA 50', color: '#64748b' },
  { key: 'ar', label: 'Signal arrows', color: '#16c784' },
  { key: 'lv', label: 'TP / SL boxes', color: '#ea3943' },
];

const DEFAULT_MARGIN = 0.12;

export const ChartPanel = forwardRef<ChartPanelHandle, ChartPanelProps>(
  function ChartPanel(
    {
      instrument,
      activeTf,
      dataset,
      analysis,
      livePrice,
      priceDirection,
      visibility,
      onToggleVisibility,
      onSelectTf,
    },
    ref
  ) {
    const chartContainerRef = useRef<HTMLDivElement | null>(null);
    const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

    const chartApiRef = useRef<IChartApi | null>(null);
    const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
    const ema9SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
    const ema21SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
    const ema50SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
    const priceLinesRef = useRef<IPriceLine[]>([]);
    const srPriceLinesRef = useRef<IPriceLine[]>([]);
    const lastDatasetKeyRef = useRef<string>('');
    const barsCountRef = useRef<number>(300);

    const analysisRef = useRef<SignalAnalysis | null | undefined>(analysis);
    const instrumentRef = useRef<Instrument>(instrument);
    const visibilityRef = useRef<ChartVisibility>(visibility);

    analysisRef.current = analysis;
    instrumentRef.current = instrument;
    visibilityRef.current = visibility;
    barsCountRef.current = dataset?.bars.length ?? 300;

    // Smooth wheel zoom / pan / Y-scale animation refs
    const animFrameRef = useRef<number>(0);
    const overlayRafRef = useRef<number>(0);
    const xTargetRef = useRef<{ from: number; to: number } | null>(null);
    const xCurrentRef = useRef<{ from: number; to: number } | null>(null);
    const yMarginCurrentRef = useRef<number>(DEFAULT_MARGIN);
    const yMarginTargetRef = useRef<number>(DEFAULT_MARGIN);

    const [countdown, setCountdown] = useState('');

    useEffect(() => {
      const updateCountdown = () => {
        const stepSec = getTimeframe(activeTf).min * 60;
        const now = Date.now() / 1000;
        const remaining = Math.max(
          0,
          Math.ceil(Math.floor(now / stepSec) * stepSec + stepSec - now)
        );
        const h = Math.floor(remaining / 3600);
        const m = Math.floor((remaining % 3600) / 60);
        const s = remaining % 60;
        const pad = (x: number) => String(x).padStart(2, '0');
        setCountdown(
          `closes in ${h ? `${h}:` : ''}${pad(m)}:${pad(s)}`
        );
      };
      updateCountdown();
      const timer = setInterval(updateCountdown, 1000);
      return () => clearInterval(timer);
    }, [activeTf]);

    const drawOverlayNow = useCallback(() => {
      try {
        const canvas = overlayCanvasRef.current;
        const el = chartContainerRef.current;
        const chart = chartApiRef.current;
        const series = candleSeriesRef.current;
        if (!canvas || !el || !chart || !series) return;

        const dpr = window.devicePixelRatio || 1;
        const width = Math.max(0, el.clientWidth - chart.priceScale('right').width());
        const height = Math.max(0, el.clientHeight - chart.timeScale().height());

        if (
          canvas.width !== Math.round(width * dpr) ||
          canvas.height !== Math.round(height * dpr)
        ) {
          canvas.width = Math.round(width * dpr);
          canvas.height = Math.round(height * dpr);
          canvas.style.width = `${width}px`;
          canvas.style.height = `${height}px`;
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        const currentAnalysis = analysisRef.current;
        const currentInst = instrumentRef.current;
        const currentVis = visibilityRef.current;

        if (!currentAnalysis || !currentVis.lv || currentAnalysis.sl == null) {
          return;
        }

        const rawYE = series.priceToCoordinate(currentAnalysis.entry);
        const rawYS = series.priceToCoordinate(currentAnalysis.sl);
        const rawY1 =
          currentAnalysis.tp1 != null
            ? series.priceToCoordinate(currentAnalysis.tp1)
            : null;
        const rawY2 =
          currentAnalysis.tp2 != null
            ? series.priceToCoordinate(currentAnalysis.tp2)
            : null;

        if (rawYE == null || rawYS == null || rawY1 == null || rawY2 == null) {
          return;
        }

        const yE: number = rawYE;
        const yS: number = rawYS;
        const y1: number = rawY1;
        const y2: number = rawY2;

        const rawX0 = chart
          .timeScale()
          .timeToCoordinate(
            (currentAnalysis.sigTime + IST_OFFSET_SEC) as UTCTimestamp
          );
        let x0: number = rawX0 == null || rawX0 < 0 ? 0 : rawX0;
        if (x0 > width - 230) x0 = Math.max(0, width - 230);
        const boxWidth = width - x0;

        const drawBox = (
          p: number,
          q: number,
          fill: string,
          stroke: string
        ) => {
          ctx.fillStyle = fill;
          ctx.fillRect(x0, Math.min(p, q), boxWidth, Math.abs(q - p));
          ctx.strokeStyle = stroke;
          ctx.strokeRect(
            x0 + 0.5,
            Math.min(p, q) + 0.5,
            boxWidth - 1,
            Math.abs(q - p) - 1
          );
        };

        drawBox(yE, y2, 'rgba(22, 199, 132, 0.2)', 'rgba(22, 199, 132, 0.75)');
        drawBox(yE, yS, 'rgba(234, 57, 67, 0.22)', 'rgba(234, 57, 67, 0.75)');

        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(22, 199, 132, 0.95)';
        ctx.beginPath();
        ctx.moveTo(x0, y1 + 0.5);
        ctx.lineTo(width, y1 + 0.5);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.strokeStyle = '#e7ecf3';
        ctx.beginPath();
        ctx.moveTo(x0, yE + 0.5);
        ctx.lineTo(width, yE + 0.5);
        ctx.stroke();

        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.textBaseline = 'middle';

        const drawTag = (
          yy: number,
          text: string,
          bg: string,
          fg: string
        ) => {
          const tw = ctx.measureText(text).width + 14;
          ctx.fillStyle = bg;
          ctx.fillRect(x0 + 8, yy - 10, tw, 20);
          ctx.fillStyle = fg;
          ctx.fillText(text, x0 + 15, yy);
        };

        const pctStr = (price: number) => {
          const v = ((price - currentAnalysis.entry) / currentAnalysis.entry) * 100;
          return `${v > 0 ? '+' : ''}${v.toFixed(2)}%`;
        };

        const dirSign = yE > y2 ? 1 : -1;
        const dp = currentInst.dp;

        if (currentAnalysis.tp2 != null) {
          drawTag(
            y2 + dirSign * 12,
            `TP2 ${formatPrice(currentAnalysis.tp2, dp)}  ${pctStr(
              currentAnalysis.tp2
            )}`,
            '#16c784',
            '#04140d'
          );
        }
        if (currentAnalysis.tp1 != null && Math.abs(y1 - yE) > 24) {
          drawTag(
            y1,
            `TP1 ${formatPrice(currentAnalysis.tp1, dp)}`,
            '#16c784',
            '#04140d'
          );
        }
        drawTag(
          yE,
          `${currentAnalysis.signal} @ ${formatPrice(
            currentAnalysis.entry,
            dp
          )}  R:R 1:2`,
          '#e7ecf3',
          '#0a0e15'
        );
        drawTag(
          yS - dirSign * 12,
          `SL ${formatPrice(currentAnalysis.sl, dp)}  ${pctStr(
            currentAnalysis.sl
          )}`,
          '#ea3943',
          '#ffffff'
        );
      } catch {
        // Ignore transient coordinate computation errors before data binds
      }
    }, []);

    const scheduleOverlayDraw = useCallback(() => {
      if (overlayRafRef.current) return;
      overlayRafRef.current = requestAnimationFrame(() => {
        overlayRafRef.current = 0;
        drawOverlayNow();
      });
    }, [drawOverlayNow]);

    useImperativeHandle(
      ref,
      () => ({
        updateLiveBar(bar: Bar) {
          if (!candleSeriesRef.current) return;
          candleSeriesRef.current.update({
            time: (bar.time + IST_OFFSET_SEC) as UTCTimestamp,
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
          });
          scheduleOverlayDraw();
        },
      }),
      [scheduleOverlayDraw]
    );

    const stopZoomAnimation = useCallback(() => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = 0;
      }
      xTargetRef.current = null;
      xCurrentRef.current = null;
    }, []);

    const handleResetView = useCallback(() => {
      const chart = chartApiRef.current;
      if (!chart) return;
      stopZoomAnimation();
      yMarginCurrentRef.current = DEFAULT_MARGIN;
      yMarginTargetRef.current = DEFAULT_MARGIN;
      chart.priceScale('right').applyOptions({
        autoScale: true,
        scaleMargins: { top: DEFAULT_MARGIN, bottom: DEFAULT_MARGIN },
      });
      const len = barsCountRef.current;
      chart.timeScale().setVisibleLogicalRange({
        from: len - 120,
        to: len + 28,
      });
      scheduleOverlayDraw();
    }, [scheduleOverlayDraw, stopZoomAnimation]);

    // Initialize Lightweight Charts once with smooth kinetic scroll & wheel easing
    useEffect(() => {
      const container = chartContainerRef.current;
      if (!container) return;

      const chart = createChart(container, {
        autoSize: true,
        layout: {
          background: { type: ColorType.Solid, color: 'transparent' },
          textColor: '#7f8a9b',
          fontFamily: 'JetBrains Mono',
        },
        grid: {
          vertLines: { color: '#18202c' },
          horzLines: { color: '#18202c' },
        },
        rightPriceScale: {
          borderColor: '#1f2835',
          autoScale: true,
          scaleMargins: { top: DEFAULT_MARGIN, bottom: DEFAULT_MARGIN },
        },
        timeScale: {
          borderColor: '#1f2835',
          timeVisible: true,
          rightOffset: 28,
          barSpacing: 8,
          minBarSpacing: 1.5,
          rightBarStaysOnScroll: true,
        },
        kineticScroll: {
          touch: true,
          mouse: true,
        },
        handleScroll: {
          mouseWheel: false, // Handled smoothly by eased capture-phase wheel controller
          pressedMouseMove: true,
          horzTouchDrag: true,
          vertTouchDrag: true,
        },
        handleScale: {
          mouseWheel: false, // Handled smoothly by eased capture-phase wheel controller
          pinch: true,
          axisPressedMouseMove: {
            time: true,
            price: true,
          },
          axisDoubleClickReset: {
            time: true,
            price: true,
          },
        },
        watermark: {
          visible: true,
          text: '',
          color: 'rgba(255, 255, 255, 0.045)',
          fontSize: 44,
        },
      });

      const candleSeries = chart.addCandlestickSeries({
        upColor: '#16c784',
        downColor: '#ea3943',
        borderVisible: false,
        wickUpColor: '#16c784',
        wickDownColor: '#ea3943',
      });

      const createEmaLine = (color: string, lineWidth: 1 | 2) =>
        chart.addLineSeries({
          color,
          lineWidth,
          priceLineVisible: false,
          lastValueVisible: false,
        });

      const l9 = createEmaLine('#22d3ee', 2);
      const l21 = createEmaLine('#a78bfa', 2);
      const l50 = createEmaLine('#64748b', 1);

      chartApiRef.current = chart;
      candleSeriesRef.current = candleSeries;
      ema9SeriesRef.current = l9;
      ema21SeriesRef.current = l21;
      ema50SeriesRef.current = l50;

      const timeScale = chart.timeScale();
      timeScale.subscribeVisibleLogicalRangeChange(scheduleOverlayDraw);
      timeScale.subscribeSizeChange(scheduleOverlayDraw);

      // Smoothly redraw overlay during Y-axis drag or chart pan
      let pointerDown = false;
      const onPointerDown = () => {
        pointerDown = true;
        stopZoomAnimation();
      };
      const onPointerUp = () => {
        pointerDown = false;
      };
      const onPointerMove = () => {
        if (pointerDown) {
          scheduleOverlayDraw();
        }
      };

      const startEaseLoop = () => {
        if (animFrameRef.current) return;

        const step = () => {
          let active = false;

          if (xTargetRef.current && xCurrentRef.current) {
            const cur = xCurrentRef.current;
            const tgt = xTargetRef.current;
            const dFrom = tgt.from - cur.from;
            const dTo = tgt.to - cur.to;

            if (Math.abs(dFrom) > 0.015 || Math.abs(dTo) > 0.015) {
              cur.from += dFrom * 0.28;
              cur.to += dTo * 0.28;
              timeScale.setVisibleLogicalRange({
                from: cur.from,
                to: cur.to,
              });
              active = true;
            } else {
              timeScale.setVisibleLogicalRange({
                from: tgt.from,
                to: tgt.to,
              });
              xCurrentRef.current = null;
              xTargetRef.current = null;
            }
          }

          const dMargin = yMarginTargetRef.current - yMarginCurrentRef.current;
          if (Math.abs(dMargin) > 0.0005) {
            yMarginCurrentRef.current += dMargin * 0.26;
            chart.priceScale('right').applyOptions({
              autoScale: true,
              scaleMargins: {
                top: yMarginCurrentRef.current,
                bottom: yMarginCurrentRef.current,
              },
            });
            active = true;
          } else if (yMarginCurrentRef.current !== yMarginTargetRef.current) {
            yMarginCurrentRef.current = yMarginTargetRef.current;
            chart.priceScale('right').applyOptions({
              autoScale: true,
              scaleMargins: {
                top: yMarginTargetRef.current,
                bottom: yMarginTargetRef.current,
              },
            });
          }

          drawOverlayNow();

          if (active) {
            animFrameRef.current = requestAnimationFrame(step);
          } else {
            animFrameRef.current = 0;
          }
        };

        animFrameRef.current = requestAnimationFrame(step);
      };

      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        e.stopPropagation();

        const rect = container.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const priceScaleWidth = chart.priceScale('right').width();
        const plotWidth = Math.max(1, rect.width - priceScaleWidth);

        const normDelta = (val: number) => {
          if (e.deltaMode === 1) return val * 16;
          if (e.deltaMode === 2) return val * 360;
          return val;
        };

        const dy = Math.max(-220, Math.min(220, normDelta(e.deltaY)));
        const dx = Math.max(-220, Math.min(220, normDelta(e.deltaX)));

        const isOverPriceScale = offsetX >= plotWidth;
        const isYScaleGesture = isOverPriceScale || e.altKey;

        if (isYScaleGesture) {
          // Smooth Y-axis vertical zoom (adjusts scaleMargins symmetrically)
          const nextMargin =
            yMarginTargetRef.current + dy * 0.00065;
          yMarginTargetRef.current = Math.max(0.015, Math.min(0.44, nextMargin));
          startEaseLoop();
          return;
        }

        const currentRange =
          xCurrentRef.current || timeScale.getVisibleLogicalRange();
        if (!currentRange) return;

        if (!xCurrentRef.current) {
          xCurrentRef.current = {
            from: currentRange.from,
            to: currentRange.to,
          };
        }
        if (!xTargetRef.current) {
          xTargetRef.current = {
            from: currentRange.from,
            to: currentRange.to,
          };
        }

        const tgt = xTargetRef.current;
        const span = Math.max(8, tgt.to - tgt.from);
        const maxBars = barsCountRef.current;

        // Horizontal pan via trackpad deltaX or Shift+wheel
        if (Math.abs(dx) > Math.abs(dy) || e.shiftKey) {
          const panDelta = e.shiftKey && Math.abs(dy) > Math.abs(dx) ? dy : dx;
          const barsShift = (panDelta / plotWidth) * span * 0.85;
          const minFrom = -Math.max(20, span * 0.5);
          const maxTo = maxBars + Math.max(36, span * 0.65);

          let nextFrom = tgt.from + barsShift;
          let nextTo = tgt.to + barsShift;
          if (nextFrom < minFrom) {
            nextTo += minFrom - nextFrom;
            nextFrom = minFrom;
          }
          if (nextTo > maxTo) {
            nextFrom -= nextTo - maxTo;
            nextTo = maxTo;
          }
          tgt.from = nextFrom;
          tgt.to = nextTo;
          startEaseLoop();
          return;
        }

        // Cursor-anchored smooth zoom in/out
        const pivotRatio = Math.max(0.05, Math.min(0.95, offsetX / plotWidth));
        const pivot = tgt.from + span * pivotRatio;
        const sensitivity = e.ctrlKey ? 0.0085 : 0.0024;
        const factor = Math.exp(dy * sensitivity);
        const maxSpan = Math.max(180, maxBars + 70);
        const newSpan = Math.max(10, Math.min(maxSpan, span * factor));

        tgt.from = pivot - newSpan * pivotRatio;
        tgt.to = pivot + newSpan * (1 - pivotRatio);
        startEaseLoop();
      };

      container.addEventListener('wheel', onWheel, {
        capture: true,
        passive: false,
      });
      container.addEventListener('pointerdown', onPointerDown, { passive: true });
      window.addEventListener('pointerup', onPointerUp, { passive: true });
      window.addEventListener('pointermove', onPointerMove, { passive: true });

      return () => {
        stopZoomAnimation();
        if (overlayRafRef.current) {
          cancelAnimationFrame(overlayRafRef.current);
          overlayRafRef.current = 0;
        }
        container.removeEventListener('wheel', onWheel, { capture: true });
        container.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointermove', onPointerMove);
        timeScale.unsubscribeVisibleLogicalRangeChange(scheduleOverlayDraw);
        timeScale.unsubscribeSizeChange(scheduleOverlayDraw);
        chart.remove();
        chartApiRef.current = null;
        candleSeriesRef.current = null;
        ema9SeriesRef.current = null;
        ema21SeriesRef.current = null;
        ema50SeriesRef.current = null;
        priceLinesRef.current = [];
        srPriceLinesRef.current = [];
      };
    }, [drawOverlayNow, scheduleOverlayDraw, stopZoomAnimation]);

    // Bind candle & EMA series data whenever instrument, timeframe, or dataset updates
    useEffect(() => {
      const chart = chartApiRef.current;
      const candleSeries = candleSeriesRef.current;
      const l9 = ema9SeriesRef.current;
      const l21 = ema21SeriesRef.current;
      const l50 = ema50SeriesRef.current;
      if (!chart || !candleSeries || !l9 || !l21 || !l50) return;

      chart.applyOptions({
        watermark: { text: `${instrument.s} · ${activeTf}` },
      });

      if (!dataset || !analysis) return;

      const key = `${instrument.s}|${activeTf}`;
      if (lastDatasetKeyRef.current !== key) {
        stopZoomAnimation();
        yMarginCurrentRef.current = DEFAULT_MARGIN;
        yMarginTargetRef.current = DEFAULT_MARGIN;
        chart.priceScale('right').applyOptions({
          autoScale: true,
          scaleMargins: { top: DEFAULT_MARGIN, bottom: DEFAULT_MARGIN },
        });
        candleSeries.applyOptions({
          priceFormat: {
            type: 'price',
            precision: instrument.dp,
            minMove: 1 / 10 ** instrument.dp,
          },
        });
      }

      const candleData: CandlestickData<Time>[] = dataset.bars.map((bar) => ({
        time: (bar.time + IST_OFFSET_SEC) as UTCTimestamp,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      }));
      candleSeries.setData(candleData);

      const toLineSeries = (arr: number[]): LineData<Time>[] =>
        dataset.bars
          .map((bar, idx) => ({
            time: (bar.time + IST_OFFSET_SEC) as UTCTimestamp,
            value: arr[idx],
          }))
          .slice(20);

      l9.setData(toLineSeries(analysis.e9));
      l21.setData(toLineSeries(analysis.e21));
      l50.setData(toLineSeries(analysis.e50));

      if (lastDatasetKeyRef.current !== key) {
        chart.timeScale().setVisibleLogicalRange({
          from: dataset.bars.length - 120,
          to: dataset.bars.length + 28,
        });
        lastDatasetKeyRef.current = key;
      }

      scheduleOverlayDraw();
    }, [instrument, activeTf, dataset, analysis, scheduleOverlayDraw, stopZoomAnimation]);

    // Sync visibility toggles, signal markers, and TP/SL axis price lines
    useEffect(() => {
      const candleSeries = candleSeriesRef.current;
      const l9 = ema9SeriesRef.current;
      const l21 = ema21SeriesRef.current;
      const l50 = ema50SeriesRef.current;
      if (!candleSeries || !l9 || !l21 || !l50) return;

      l9.applyOptions({ visible: visibility.e9 });
      l21.applyOptions({ visible: visibility.e21 });
      l50.applyOptions({ visible: visibility.e50 });

      const markers: SeriesMarker<Time>[] =
        analysis && visibility.ar
          ? analysis.markers.map(({ px: _px, ...m }) => ({
              ...m,
              time: m.time as UTCTimestamp,
            }))
          : [];
      candleSeries.setMarkers(markers);

      priceLinesRef.current.forEach((line) => candleSeries.removePriceLine(line));
      priceLinesRef.current = [];

      if (analysis && visibility.lv && analysis.sl != null) {
        const levels: Array<[number, string]> = [];
        if (analysis.tp2 != null) levels.push([analysis.tp2, '#16c784']);
        if (analysis.tp1 != null) levels.push([analysis.tp1, '#16c784']);
        levels.push([analysis.entry, '#94a3b8']);
        levels.push([analysis.sl, '#ea3943']);

        levels.forEach(([price, color]) => {
          priceLinesRef.current.push(
            candleSeries.createPriceLine({
              price,
              color,
              lineVisible: false,
              axisLabelVisible: true,
              title: '',
            })
          );
        });
      }

      srPriceLinesRef.current.forEach((line) => candleSeries.removePriceLine(line));
      srPriceLinesRef.current = [];

      if (analysis && visibility.sr) {
        analysis.srLevels.forEach((level) => {
          const isResistance = level.type === 'resistance';
          const color = isResistance
            ? level.label === 'R1'
              ? '#fb923c'
              : '#f97316'
            : level.label === 'S1'
            ? '#38bdf8'
            : '#0ea5e9';
          srPriceLinesRef.current.push(
            candleSeries.createPriceLine({
              price: level.price,
              color,
              lineWidth: level.label === 'R1' || level.label === 'S1' ? 2 : 1,
              lineStyle: LineStyle.Dashed,
              lineVisible: true,
              axisLabelVisible: true,
              title: `${level.label} (${activeTf})`,
            })
          );
        });
      }

      scheduleOverlayDraw();
    }, [analysis, visibility, activeTf, scheduleOverlayDraw]);

    const displayPrice = livePrice ?? analysis?.last ?? null;
    const rangePct =
      displayPrice != null && analysis && analysis.prev !== 0
        ? ((displayPrice - analysis.prev) / analysis.prev) * 100
        : null;

    let feedSubtitle = `${instrument.d} · loading…`;
    if (dataset) {
      const sourceText =
        dataset.src === 'live'
          ? dataset.via === 'bn'
            ? instrument.fut
              ? 'Live · Binance futures'
              : 'Live · Binance'
            : 'Live · Twelve Data'
          : instrument.td === '-' && !instrument.bin
          ? 'DEMO data · no free live feed for this one'
          : 'DEMO data · add API key';
      feedSubtitle = `${instrument.d} · ${sourceText}${
        dataset.err ? ` · ${dataset.err}` : ''
      }`;
    }

    return (
      <section className="bg-[#10161f] border border-[#1f2835] rounded-[14px] flex flex-col overflow-hidden h-[520px] lg:h-full min-h-0">
        <div className="flex flex-wrap items-end gap-4 px-4 pt-3.5 pb-2">
          <div>
            <h1 className="text-[22px] font-bold leading-tight text-[#e7ecf3]">
              {instrument.s}
            </h1>
            <p className="text-xs text-[#7f8a9b] mt-0.5">{feedSubtitle}</p>
          </div>

          <div>
            <div
              className={`text-[22px] font-semibold leading-tight font-mono-tabular ${
                priceDirection === 'up'
                  ? 'text-[#16c784]'
                  : priceDirection === 'dn'
                  ? 'text-[#ea3943]'
                  : 'text-[#e7ecf3]'
              }`}
            >
              {formatPrice(displayPrice, instrument.dp)}
            </div>
            <div
              className={`text-xs mt-0.5 font-mono-tabular ${
                rangePct == null
                  ? 'text-[#7f8a9b]'
                  : rangePct >= 0
                  ? 'text-[#16c784]'
                  : 'text-[#ea3943]'
              }`}
            >
              {rangePct == null
                ? '\u00A0'
                : `${rangePct >= 0 ? '+' : ''}${rangePct.toFixed(
                    2
                  )}% over chart range`}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
            {LEGEND_ITEMS.map((item) => {
              const isOn = visibility[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onToggleVisibility(item.key)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] text-xs border border-[#1f2835] bg-[#141b26] transition-opacity whitespace-nowrap cursor-pointer hover:border-[#2b3646] ${
                    isOn
                      ? 'opacity-100 text-[#e7ecf3]'
                      : 'opacity-45 line-through text-[#7f8a9b]'
                  }`}
                >
                  <span
                    className="w-3 h-[3px] rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  {isOn ? (
                    <Eye className="w-3 h-3 text-[#9aa5b5]" aria-hidden="true" />
                  ) : (
                    <EyeOff className="w-3 h-3 text-[#7f8a9b]" aria-hidden="true" />
                  )}
                  <span>{item.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => onToggleVisibility('sr')}
              aria-pressed={visibility.sr}
              title={
                visibility.sr
                  ? `Hide ${activeTf} Support & Resistance lines`
                  : `Show ${activeTf} Support & Resistance lines`
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] text-xs border transition-colors whitespace-nowrap cursor-pointer ${
                visibility.sr
                  ? 'border-[#38bdf8]/60 bg-[#38bdf8]/12 text-[#e7ecf3] hover:border-[#38bdf8]'
                  : 'border-[#1f2835] bg-[#141b26] text-[#9aa5b5] hover:text-[#e7ecf3] hover:border-[#2b3646]'
              }`}
            >
              <span
                className="flex items-center gap-0.5 shrink-0"
                aria-hidden="true"
              >
                <span className="w-2 h-[3px] rounded-full bg-[#fb923c]" />
                <span className="w-2 h-[3px] rounded-full bg-[#38bdf8]" />
              </span>
              {visibility.sr ? (
                <Eye className="w-3 h-3 text-[#38bdf8]" aria-hidden="true" />
              ) : (
                <EyeOff className="w-3 h-3 text-[#7f8a9b]" aria-hidden="true" />
              )}
              <span>Support &amp; Resistance</span>
            </button>
          </div>
        </div>

        <div className="relative flex-1 min-h-0 mx-2">
          <div ref={chartContainerRef} className="absolute inset-0" />
          <canvas
            ref={overlayCanvasRef}
            className="absolute left-0 top-0 pointer-events-none z-[2]"
          />

          <div className="absolute top-2 left-2 z-[3] flex flex-wrap items-center gap-0.5 bg-[#10161f]/90 border border-[#1f2835] rounded-[9px] p-1 backdrop-blur-xs">
            {TIMEFRAMES.map((tf) => {
              const active = tf.k === activeTf;
              return (
                <button
                  key={tf.k}
                  type="button"
                  onClick={() => onSelectTf(tf.k)}
                  className={`px-2 py-1 rounded-[6px] text-xs transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#22d3ee] text-[#04202a] font-bold'
                      : 'text-[#7f8a9b] hover:text-[#e7ecf3]'
                  }`}
                >
                  {tf.k}
                </button>
              );
            })}
            <span className="text-[11px] text-[#7f8a9b] font-mono-tabular px-2 whitespace-nowrap">
              {countdown}
            </span>
            <button
              type="button"
              onClick={handleResetView}
              title="Reset chart zoom & auto-fit Y-axis (Tip: scroll on Y-axis or Alt+scroll to scale vertically)"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] text-[11px] text-[#9aa5b5] hover:text-[#e7ecf3] hover:bg-[#1a2332] transition-colors whitespace-nowrap cursor-pointer border-l border-[#1f2835] ml-0.5 pl-2"
            >
              <Maximize2 className="w-3 h-3" aria-hidden="true" />
              <span>Fit</span>
            </button>
          </div>
        </div>

        <div className="border-t border-[#1f2835] px-3.5 py-2 flex items-center gap-2 overflow-x-auto text-xs shrink-0">
          <span className="flex-none text-[#7f8a9b] font-medium pr-1">
            Recent signals
          </span>
          {analysis && analysis.markers.length > 0 ? (
            analysis.markers
              .slice(-8)
              .reverse()
              .map((marker, idx) => (
                <span
                  key={`${marker.time}-${idx}`}
                  className="flex-none bg-[#141b26] border border-[#1f2835] rounded-md px-2 py-1 whitespace-nowrap font-mono-tabular text-[11px] text-[#cbd5e1]"
                >
                  <strong
                    className={
                      marker.text === 'BUY'
                        ? 'text-[#16c784]'
                        : 'text-[#ea3943]'
                    }
                  >
                    {marker.text}
                  </strong>{' '}
                  {new Date(
                    (marker.time - IST_OFFSET_SEC) * 1000
                  ).toLocaleString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  @ {formatPrice(marker.px, instrument.dp)}
                </span>
              ))
          ) : (
            <span className="text-[#7f8a9b] text-xs">
              No recent EMA crossover signals on loaded range
            </span>
          )}
        </div>
      </section>
    );
  }
);
