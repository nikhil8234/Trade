import { Search, Star, X } from 'lucide-react';
import { useMemo } from 'react';
import { GROUPS, INSTRUMENTS, formatPrice } from '../data/instruments';
import { getCachedAnalysis } from '../services/marketData';
import type { Instrument, TimeframeKey } from '../types/market';

interface WatchlistPanelProps {
  selectedSymbol: string;
  activeTf: TimeframeKey;
  tab: 'all' | 'fav';
  groupFilter: string;
  searchQuery: string;
  favorites: string[];
  refreshToken: number;
  livePrices: Record<string, { price: number; prev: number }>;
  onSelectSymbol: (symbol: string) => void;
  onChangeTab: (tab: 'all' | 'fav') => void;
  onChangeGroup: (group: string) => void;
  onChangeSearch: (query: string) => void;
  onToggleFavorite: (symbol: string) => void;
}

const normalizeSearch = (str: string) =>
  str.toLowerCase().replace(/[^a-z0-9]/g, '');

export function WatchlistPanel({
  selectedSymbol,
  activeTf,
  tab,
  groupFilter,
  searchQuery,
  favorites,
  refreshToken,
  livePrices,
  onSelectSymbol,
  onChangeTab,
  onChangeGroup,
  onChangeSearch,
  onToggleFavorite,
}: WatchlistPanelProps) {
  const filteredInstruments = useMemo(() => {
    const q = normalizeSearch(searchQuery);
    return INSTRUMENTS.filter(
      (item) =>
        (tab === 'all' || favorites.includes(item.s)) &&
        (!groupFilter || item.g === groupFilter) &&
        (!q || normalizeSearch(item.s + item.d).includes(q))
    );
  }, [tab, favorites, groupFilter, searchQuery]);

  const rowsWithGroups = useMemo(() => {
    const items: Array<
      | { type: 'group'; label: string }
      | { type: 'row'; instrument: Instrument }
    > = [];
    let currentGroup = '';
    for (const inst of filteredInstruments) {
      if (inst.g !== currentGroup) {
        items.push({ type: 'group', label: inst.g });
        currentGroup = inst.g;
      }
      items.push({ type: 'row', instrument: inst });
    }
    return items;
  }, [filteredInstruments]);

  // Reference refreshToken so cached signal badges and prices re-read cleanly on background scan ticks
  void refreshToken;

  return (
    <aside className="bg-[#10161f] border border-[#1f2835] rounded-[14px] flex flex-col overflow-hidden h-[420px] lg:h-full min-h-0">
      <div className="px-3.5 pt-3 pb-1 flex items-center justify-between">
        <h2 className="text-xs font-medium tracking-wider text-[#7f8a9b] uppercase">
          Markets
        </h2>
        <span className="text-[11px] font-mono-tabular text-[#7f8a9b]">
          {filteredInstruments.length} shown
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1 mx-3 my-2 bg-[#0a0e15] border border-[#1f2835] rounded-[9px] p-1">
        <button
          type="button"
          onClick={() => onChangeTab('all')}
          className={`py-1.5 px-2 text-xs font-medium rounded-[6px] transition-colors whitespace-nowrap cursor-pointer ${
            tab === 'all'
              ? 'bg-[#141b26] text-[#e7ecf3] shadow-[inset_0_0_0_1px_#2b3646]'
              : 'text-[#7f8a9b] hover:text-[#e7ecf3]'
          }`}
        >
          All ({INSTRUMENTS.length})
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('fav')}
          className={`py-1.5 px-2 text-xs font-medium rounded-[6px] transition-colors whitespace-nowrap cursor-pointer ${
            tab === 'fav'
              ? 'bg-[#141b26] text-[#e7ecf3] shadow-[inset_0_0_0_1px_#2b3646]'
              : 'text-[#7f8a9b] hover:text-[#e7ecf3]'
          }`}
        >
          ★ Favorites ({favorites.length})
        </button>
      </div>

      <div className="relative mx-3 mb-2">
        <Search
          className="w-3.5 h-3.5 text-[#7f8a9b] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onChangeSearch(e.target.value)}
          placeholder="Search e.g. GOLD, EURUSD, US100"
          autoComplete="off"
          className="w-full bg-[#0a0e15] text-[#e7ecf3] placeholder:text-[#5c6778] border border-[#1f2835] focus:border-[#22d3ee]/60 focus:outline-none rounded-lg pl-8 pr-8 py-1.5 text-[13px]"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onChangeSearch('')}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-[#7f8a9b] hover:text-[#e7ecf3] p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-1 overflow-x-auto px-3 pb-2 shrink-0">
        {['', ...GROUPS].map((g) => {
          const active = g === groupFilter;
          return (
            <button
              key={g || 'all-groups'}
              type="button"
              onClick={() => onChangeGroup(g)}
              className={`flex-none px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-[#22d3ee] text-[#22d3ee] bg-[#22d3ee]/10'
                  : 'border-[#1f2835] text-[#7f8a9b] hover:text-[#e7ecf3] hover:border-[#2b3646]'
              }`}
            >
              {g || 'All groups'}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-[26px_minmax(0,1fr)_84px_62px_54px] gap-1.5 items-center px-3 py-1.5 text-[11px] text-[#7f8a9b] border-y border-[#1f2835] shrink-0">
        <span />
        <span>Instrument</span>
        <span className="text-right">Price</span>
        <span className="text-right">Change</span>
        <span className="text-center">Signal</span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        {rowsWithGroups.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-[#7f8a9b]">
            {tab === 'fav' && favorites.length === 0
              ? 'No favorites yet. Tap ☆ on any instrument in All.'
              : 'No instruments match your filter.'}
          </div>
        ) : (
          rowsWithGroups.map((entry) => {
            if (entry.type === 'group') {
              return (
                <div
                  key={`grp-${entry.label}`}
                  className="px-3 pt-2.5 pb-1 text-[11px] font-medium text-[#22d3ee]"
                >
                  {entry.label}
                </div>
              );
            }

            const inst = entry.instrument;
            const isSelected = inst.s === selectedSymbol;
            const isFavorite = favorites.includes(inst.s);
            const analysis = getCachedAnalysis(inst.s, activeTf);
            const live = livePrices[inst.s];

            const lastPrice = live ? live.price : analysis?.last;
            const prevPrice = live ? live.prev : analysis?.prev;
            const pctChange =
              lastPrice != null && prevPrice != null && prevPrice !== 0
                ? ((lastPrice - prevPrice) / prevPrice) * 100
                : null;

            const signal = analysis?.signal;

            return (
              <div
                key={inst.s}
                onClick={() => onSelectSymbol(inst.s)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectSymbol(inst.s);
                  }
                }}
                className={`grid grid-cols-[26px_minmax(0,1fr)_84px_62px_54px] gap-1.5 items-center px-3 py-1.5 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[#172130] ring-1 ring-inset ring-[#22d3ee]/40'
                    : 'hover:bg-[#141b26]'
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(inst.s);
                  }}
                  title={isFavorite ? 'Remove favorite' : 'Add to favorites'}
                  aria-label={
                    isFavorite
                      ? `Remove ${inst.s} from favorites`
                      : `Add ${inst.s} to favorites`
                  }
                  className="flex items-center justify-center w-6 h-7 cursor-pointer"
                >
                  <Star
                    className={`w-3.5 h-3.5 ${
                      isFavorite
                        ? 'fill-[#f5c518] text-[#f5c518]'
                        : 'text-[#3a4657] hover:text-[#7f8a9b]'
                    }`}
                  />
                </button>

                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-[#e7ecf3] truncate">
                    {inst.s}
                  </div>
                  <div className="text-[11px] text-[#7f8a9b] truncate">
                    {inst.d}
                  </div>
                </div>

                <span className="text-right text-xs font-mono-tabular text-[#e7ecf3]">
                  {formatPrice(lastPrice, inst.dp)}
                </span>

                <span
                  className={`text-right text-xs font-mono-tabular ${
                    pctChange == null
                      ? 'text-[#7f8a9b]'
                      : pctChange >= 0
                      ? 'text-[#16c784]'
                      : 'text-[#ea3943]'
                  }`}
                >
                  {pctChange == null
                    ? ''
                    : `${pctChange >= 0 ? '+' : ''}${pctChange.toFixed(2)}%`}
                </span>

                <span
                  className={`text-center text-[10px] font-bold rounded py-0.5 ${
                    signal === 'BUY'
                      ? 'bg-[#16c784] text-[#04140d]'
                      : signal === 'SELL'
                      ? 'bg-[#ea3943] text-white'
                      : 'bg-[#253041] text-[#7f8a9b]'
                  }`}
                >
                  {signal ?? '…'}
                </span>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
