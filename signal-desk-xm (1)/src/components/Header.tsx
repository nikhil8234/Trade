import { KeyRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { TIMEFRAMES } from '../data/instruments';
import type { TimeframeKey } from '../types/market';

interface HeaderProps {
  activeTf: TimeframeKey;
  onSelectTf: (tf: TimeframeKey) => void;
  feedSource: 'live' | 'demo';
  threshold: number;
  onChangeThreshold: (value: number) => void;
  hasApiKey: boolean;
  onOpenApiKeyModal: () => void;
}

export function Header({
  activeTf,
  onSelectTf,
  feedSource,
  threshold,
  onChangeThreshold,
  hasApiKey,
  onOpenApiKeyModal,
}: HeaderProps) {
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  );

  useEffect(() => {
    const updateClock = () => {
      setClockText(
        new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-[#1f2835] bg-[#0a0e15]">
      <div className="flex items-baseline gap-2.5 shrink-0">
        <span className="text-base font-bold tracking-tight text-[#e7ecf3] whitespace-nowrap">
          Signal Desk
        </span>
        <span className="text-[11px] font-medium tracking-wider text-[#7f8a9b] uppercase whitespace-nowrap">
          XM Markets
        </span>
      </div>

      <nav
        aria-label="Timeframes"
        className="flex items-center gap-0.5 bg-[#10161f] border border-[#1f2835] rounded-[10px] p-0.5 order-3 md:order-2 w-full md:w-auto justify-center"
      >
        {TIMEFRAMES.map((item) => {
          const isActive = item.k === activeTf;
          return (
            <button
              key={item.k}
              type="button"
              onClick={() => onSelectTf(item.k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-[7px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#22d3ee] ${
                isActive
                  ? 'bg-[#1a2332] text-[#e7ecf3] shadow-[inset_0_0_0_1px_#2b3646]'
                  : 'text-[#7f8a9b] hover:text-[#e7ecf3]'
              }`}
            >
              {item.k}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-3 order-2 md:order-3 shrink-0">
        <div className="hidden sm:flex items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 font-semibold tracking-wide ${
              feedSource === 'live' ? 'text-[#16c784]' : 'text-[#7f8a9b]'
            }`}
          >
            {feedSource === 'live' && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-[#16c784]"
                aria-hidden="true"
              />
            )}
            {feedSource === 'live' ? 'LIVE' : 'DEMO'}
          </span>
          <span className="text-[#2b3646]" aria-hidden="true">
            ·
          </span>
          <span className="font-mono-tabular text-[#9aa5b5] whitespace-nowrap">
            {clockText} IST
          </span>
        </div>

        <label className="sr-only" htmlFor="signal-sensitivity">
          Signal sensitivity
        </label>
        <select
          id="signal-sensitivity"
          value={threshold}
          onChange={(e) => onChangeThreshold(Number(e.target.value))}
          title="How strongly the indicators must agree before a trade is suggested"
          className="bg-[#10161f] border border-[#1f2835] hover:border-[#2b3646] rounded-lg px-2.5 py-1.5 text-xs text-[#e7ecf3] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#22d3ee]"
        >
          <option value={35}>Strict (±35)</option>
          <option value={25}>Balanced (±25)</option>
          <option value={15}>Fast (±15)</option>
        </select>

        <button
          type="button"
          onClick={onOpenApiKeyModal}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#22d3ee] ${
            hasApiKey
              ? 'bg-[#10161f] border-[#22d3ee]/40 text-[#22d3ee] hover:bg-[#141b26]'
              : 'bg-[#10161f] border-[#1f2835] text-[#e7ecf3] hover:border-[#2b3646] hover:bg-[#141b26]'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{hasApiKey ? 'API key set' : 'API key'}</span>
        </button>
      </div>
    </header>
  );
}
