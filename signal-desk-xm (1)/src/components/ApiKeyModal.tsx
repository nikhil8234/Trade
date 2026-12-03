import { useEffect, useState } from 'react';

interface ApiKeyModalProps {
  isOpen: boolean;
  currentKey: string;
  onClose: () => void;
  onSave: (newKey: string) => void;
}

export function ApiKeyModal({
  isOpen,
  currentKey,
  onClose,
  onSave,
}: ApiKeyModalProps) {
  const [draftKey, setDraftKey] = useState(currentKey);

  useEffect(() => {
    if (isOpen) {
      setDraftKey(currentKey);
    }
  }, [isOpen, currentKey]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 grid place-items-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[440px] bg-[#10161f] border border-[#1f2835] rounded-[14px] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          id="api-modal-title"
          className="text-xs font-medium tracking-wider text-[#7f8a9b] uppercase"
        >
          Forex, Gold, Indices, Oil
        </h2>
        <p className="text-[13px] text-[#9aa5b5] mt-2.5 leading-relaxed">
          Crypto and gold/silver come live from Binance with no key. Other pairs
          need a free Twelve Data key (twelvedata.com, Basic plan: 8 calls a
          minute). Without it they show{' '}
          <strong className="text-[#e7ecf3]">demo</strong> prices. XM&apos;s own
          MT4/MT5 feed is not public, so prices can differ slightly from XM.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave(draftKey.trim());
          }}
          className="mt-3.5"
        >
          <label htmlFor="td-api-key-input" className="sr-only">
            Twelve Data API key
          </label>
          <input
            id="td-api-key-input"
            type="text"
            value={draftKey}
            onChange={(e) => setDraftKey(e.target.value)}
            placeholder="Twelve Data API key"
            autoComplete="off"
            autoFocus
            className="w-full bg-[#0a0e15] text-[#e7ecf3] placeholder:text-[#5c6778] border border-[#1f2835] focus:border-[#22d3ee]/60 focus:outline-none rounded-lg px-3 py-2 text-sm font-mono-tabular"
          />

          <div className="flex items-center justify-end gap-2 mt-4">
            {currentKey && (
              <button
                type="button"
                onClick={() => onSave('')}
                className="mr-auto px-3 py-1.5 rounded-lg text-xs text-[#ea3943] border border-[#1f2835] hover:bg-[#141b26] cursor-pointer"
              >
                Remove key
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#141b26] border border-[#1f2835] text-[#e7ecf3] hover:border-[#2b3646] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#22d3ee] text-[#04202a] hover:opacity-90 cursor-pointer"
            >
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
