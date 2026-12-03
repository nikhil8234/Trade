import { TIMEFRAMES, formatPrice } from '../data/instruments';
import { getCachedAnalysis } from '../services/marketData';
import type {
  CandleDataset,
  Instrument,
  SignalAnalysis,
  TimeframeKey,
} from '../types/market';

interface SignalSidebarProps {
  instrument: Instrument;
  activeTf: TimeframeKey;
  dataset: CandleDataset | undefined;
  analysis: SignalAnalysis | null | undefined;
  threshold: number;
  refreshToken: number;
  onSelectTf: (tf: TimeframeKey) => void;
}

export function SignalSidebar({
  instrument,
  activeTf,
  dataset,
  analysis,
  threshold,
  refreshToken,
  onSelectTf,
}: SignalSidebarProps) {
  void refreshToken;

  const signal = analysis?.signal ?? 'WAIT';
  const strength = analysis?.strength ?? 0;

  const signalCardStyle =
    signal === 'BUY'
      ? 'bg-[#16c784] text-[#04140d]'
      : signal === 'SELL'
      ? 'bg-[#ea3943] text-white'
      : 'bg-[#f5a524] text-[#1d1404]';

  const headline = !analysis
    ? 'WAIT'
    : signal === 'WAIT'
    ? 'WAIT'
    : `${strength >= 60 ? 'STRONG ' : ''}${signal}`;

  const summary = !analysis
    ? 'Analysing…'
    : signal === 'WAIT'
    ? `${
        Math.abs(analysis.score) < 10
          ? 'No clear lean'
          : `Leaning ${analysis.score > 0 ? 'BUY' : 'SELL'}`
      } (score ${analysis.score > 0 ? '+' : ''}${
        analysis.score
      }). A trade needs ±${threshold}.`
    : `Confidence ${strength}% · ${
        analysis.ranging
          ? 'ranging market, trade smaller'
          : 'trend confirmed by ADX'
      }`;

  const updatedLabel = dataset
    ? `updated ${new Date(dataset.at).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      })}`
    : '';

  const tfAnalyses = TIMEFRAMES.map((tf) => ({
    tf: tf.k,
    analysis: getCachedAnalysis(instrument.s, tf.k),
  }));
  const loadedTfAnalyses = tfAnalyses.filter((x) => Boolean(x.analysis));
  const buyCount = loadedTfAnalyses.filter(
    (x) => x.analysis?.signal === 'BUY'
  ).length;
  const sellCount = loadedTfAnalyses.filter(
    (x) => x.analysis?.signal === 'SELL'
  ).length;

  return (
    <aside className="grid grid-cols-1 md:grid-cols-2 xl:flex xl:flex-col gap-3 xl:h-full xl:overflow-y-auto pr-0.5">
      <div className={`rounded-[14px] p-4 transition-colors ${signalCardStyle}`}>
        <div className="flex items-center justify-between text-xs opacity-80">
          <span className="font-medium">
            {instrument.s} · {activeTf}
          </span>
          <span className="font-mono-tabular">{updatedLabel}</span>
        </div>
        <div className="text-[40px] font-bold leading-[1.1] mt-1 tracking-tight">
          {headline}
        </div>
        <div className="text-[13px] mt-1 font-medium opacity-95">{summary}</div>
        <div className="h-2 bg-black/20 rounded-full mt-2.5 overflow-hidden">
          <div
            className="h-full bg-current opacity-75 transition-[width] duration-200"
            style={{ width: `${strength}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px bg-[#1f2835] border border-[#1f2835] rounded-[14px] overflow-hidden shrink-0">
        <div className="bg-[#10161f] px-3 py-2.5">
          <span className="block text-[11px] text-[#7f8a9b]">Entry</span>
          <strong className="text-sm font-semibold font-mono-tabular text-[#e7ecf3]">
            {formatPrice(analysis?.entry, instrument.dp)}
          </strong>
        </div>
        <div className="bg-[#10161f] px-3 py-2.5">
          <span className="block text-[11px] text-[#7f8a9b]">Stop loss</span>
          <strong className="text-sm font-semibold font-mono-tabular text-[#e7ecf3]">
            {formatPrice(analysis?.sl, instrument.dp)}
          </strong>
        </div>
        <div className="bg-[#10161f] px-3 py-2.5">
          <span className="block text-[11px] text-[#7f8a9b]">
            Take profit 1 (1:1)
          </span>
          <strong className="text-sm font-semibold font-mono-tabular text-[#e7ecf3]">
            {formatPrice(analysis?.tp1, instrument.dp)}
          </strong>
        </div>
        <div className="bg-[#10161f] px-3 py-2.5">
          <span className="block text-[11px] text-[#7f8a9b]">
            Take profit 2 (1:2)
          </span>
          <strong className="text-sm font-semibold font-mono-tabular text-[#e7ecf3]">
            {formatPrice(analysis?.tp2, instrument.dp)}
          </strong>
        </div>
      </div>

      <div className="bg-[#10161f] border border-[#1f2835] rounded-[14px] p-3.5 shrink-0">
        <h3 className="text-xs font-medium tracking-wider text-[#7f8a9b] uppercase">
          Signal Map · All Timeframes
        </h3>
        <div className="grid grid-cols-7 gap-1.5 mt-2.5 mb-2">
          {tfAnalyses.map(({ tf, analysis: tfAnalysis }) => {
            const isActive = tf === activeTf;
            const tfSig = tfAnalysis?.signal;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => onSelectTf(tf)}
                className={`rounded-lg py-2 px-0.5 text-center transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e7ecf3] ${
                  tfSig === 'BUY'
                    ? 'bg-[#16c784] text-[#04140d]'
                    : tfSig === 'SELL'
                    ? 'bg-[#ea3943] text-white'
                    : 'bg-[#253041] text-[#9aa5b5]'
                } ${isActive ? 'ring-2 ring-[#e7ecf3]' : 'hover:opacity-90'}`}
              >
                <span className="block text-xs font-bold leading-tight">
                  {tf}
                </span>
                <span className="block text-[10px] font-mono-tabular mt-0.5">
                  {tfAnalysis
                    ? tfAnalysis.signal === 'WAIT'
                      ? 'wait'
                      : `${tfAnalysis.strength}%`
                    : '…'}
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-[#7f8a9b] leading-relaxed">
          {loadedTfAnalyses.length > 0
            ? `${buyCount} of ${loadedTfAnalyses.length} timeframes say BUY, ${sellCount} say SELL. Setups are strongest when several agree.`
            : 'Scanning timeframes…'}
        </p>
      </div>

      <div className="bg-[#10161f] border border-[#1f2835] rounded-[14px] p-3.5 shrink-0">
        <h3 className="text-xs font-medium tracking-wider text-[#7f8a9b] uppercase mb-2">
          Why This Signal
        </h3>
        <div className="divide-y divide-[#1f2835]">
          {analysis ? (
            analysis.parts.map((part) => {
              const voteLabel =
                part.w === 0
                  ? '—'
                  : part.vote > 0
                  ? 'BUY'
                  : part.vote < 0
                  ? 'SELL'
                  : 'WAIT';
              return (
                <div
                  key={part.name}
                  className="grid grid-cols-[1fr_auto_52px] gap-2 items-center py-1.5 text-[13px]"
                >
                  <span className="text-[#e7ecf3] truncate">{part.name}</span>
                  <span className="text-xs text-[#7f8a9b] font-mono-tabular">
                    {part.v}
                  </span>
                  <span
                    className={`text-center text-[10px] font-bold rounded py-0.5 ${
                      voteLabel === 'BUY'
                        ? 'bg-[#16c784] text-[#04140d]'
                        : voteLabel === 'SELL'
                        ? 'bg-[#ea3943] text-white'
                        : 'bg-[#253041] text-[#7f8a9b]'
                    }`}
                  >
                    {voteLabel}
                  </span>
                </div>
              );
            })
          ) : (
            <div className="py-4 text-xs text-[#7f8a9b]">
              Calculating indicator breakdown…
            </div>
          )}
        </div>
        <p className="text-[11px] text-[#7f8a9b] mt-2.5 leading-relaxed">
          Indicator-based signals, not financial advice. Confirm in your XM
          platform and use a stop loss.
        </p>
      </div>
    </aside>
  );
}
