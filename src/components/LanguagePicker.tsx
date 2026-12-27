import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Search, X } from 'lucide-react';
import { WORLD_LANGUAGES, findLanguageMeta } from '../data/languages';

interface LanguagePickerProps {
  id?: string;
  value: string;
  onChange: (language: string) => void;
  placeholder?: string;
  compact?: boolean;
  align?: 'left' | 'right';
  ariaLabel?: string;
}

const REGION_ORDER = [
  'Popular',
  'South Asian',
  'East & SE Asian',
  'European',
  'Middle East & Africa',
  'Americas & Other',
] as const;

export function LanguagePicker({
  id,
  value,
  onChange,
  placeholder = 'Select language',
  compact = false,
  align = 'left',
  ariaLabel = 'Choose language',
}: LanguagePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mobileSheetRef = useRef<HTMLDivElement | null>(null);
  const desktopSearchRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchRef = useRef<HTMLInputElement | null>(null);

  const selectedMeta = useMemo(() => findLanguageMeta(value), [value]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
    const timer = window.setTimeout(() => {
      if (isMobile) {
        mobileSearchRef.current?.focus();
      } else {
        desktopSearchRef.current?.focus();
      }
    }, 30);

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      if (mobileSheetRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const trimmedQuery = query.trim();

  const filtered = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return WORLD_LANGUAGES;
    return WORLD_LANGUAGES.filter(
      (lang) =>
        lang.name.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.bcp47.toLowerCase().includes(q) ||
        lang.region.toLowerCase().includes(q) ||
        lang.aliases?.some((a) => a.toLowerCase().includes(q))
    );
  }, [trimmedQuery]);

  const grouped = useMemo(() => {
    return REGION_ORDER.map((region) => ({
      region,
      items: filtered.filter((l) => l.region === region),
    })).filter((g) => g.items.length > 0);
  }, [filtered]);

  const hasExactMatch = useMemo(() => {
    if (!trimmedQuery) return true;
    const q = trimmedQuery.toLowerCase();
    return WORLD_LANGUAGES.some(
      (l) => l.name.toLowerCase() === q || l.nativeName.toLowerCase() === q
    );
  }, [trimmedQuery]);

  const handleSelect = (nextValue: string) => {
    onChange(nextValue.trim().slice(0, 40));
    setOpen(false);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && trimmedQuery) {
      e.preventDefault();
      if (filtered.length > 0 && hasExactMatch) {
        handleSelect(filtered[0].name);
      } else if (filtered.length === 1) {
        handleSelect(filtered[0].name);
      } else {
        handleSelect(trimmedQuery);
      }
    }
  };

  const listContent = (
    <>
      {trimmedQuery && !hasExactMatch && (
        <button
          type="button"
          role="option"
          aria-selected={false}
          onClick={() => handleSelect(trimmedQuery)}
          className="mb-1 flex w-full items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-left text-xs font-medium text-emerald-900 hover:bg-emerald-100 cursor-pointer"
        >
          <span className="truncate">Use custom: “{trimmedQuery}”</span>
          <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
            Add
          </span>
        </button>
      )}

      {grouped.length === 0 ? (
        <p className="px-3 py-6 text-center text-xs text-slate-500">
          Press Enter or click above to use “{trimmedQuery}”.
        </p>
      ) : (
        grouped.map((group) => (
          <div key={group.region} className="mb-2 last:mb-0">
            <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {group.region}
            </p>
            {group.items.map((lang) => {
              const isSelected = value.trim().toLowerCase() === lang.name.toLowerCase();
              return (
                <button
                  key={lang.name}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelect(lang.name)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2.5 sm:py-2 text-left text-sm sm:text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-50 text-emerald-950 font-medium'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="truncate">{lang.name}</span>
                    {lang.nativeName !== lang.name && (
                      <span className="truncate text-xs sm:text-[11px] text-slate-500">
                        {lang.nativeName}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span className="font-mono text-[10px] text-slate-400">
                      {lang.bcp47}
                    </span>
                    {isSelected && <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />}
                  </span>
                </button>
              );
            })}
          </div>
        ))
      )}
    </>
  );

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer whitespace-nowrap'
            : 'mt-1.5 flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 cursor-pointer'
        }
      >
        <span className="flex min-w-0 items-center gap-2">
          <Globe className={compact ? 'h-3.5 w-3.5 text-emerald-700 shrink-0' : 'h-4 w-4 text-emerald-700 shrink-0'} aria-hidden="true" />
          <span className="truncate">
            {value ? (
              compact ? (
                value
              ) : (
                <>
                  <span>{value}</span>
                  {selectedMeta && selectedMeta.nativeName !== selectedMeta.name && (
                    <span className="ml-1.5 text-xs text-slate-500">
                      {selectedMeta.nativeName}
                    </span>
                  )}
                </>
              )
            ) : (
              <span className="text-slate-400">{placeholder}</span>
            )}
          </span>
        </span>
        <ChevronDown
          className={`${compact ? 'h-3 w-3' : 'h-4 w-4'} shrink-0 text-slate-400 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <>
          {/* Mobile: full-width bottom sheet so nothing ever clips off-screen */}
          <div
            className="fixed inset-0 z-50 flex items-end bg-slate-950/50 backdrop-blur-[1px] sm:hidden"
            onClick={() => setOpen(false)}
          >
            <div
              ref={mobileSheetRef}
              role="dialog"
              aria-modal="true"
              aria-label={ariaLabel}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-[#d5dfd9] bg-white shadow-2xl pb-[env(safe-area-inset-bottom)]"
            >
              <div className="flex items-center justify-between border-b border-[#eef2ef] px-4 py-3">
                <span className="font-display text-sm font-semibold text-[#10241c]">
                  Choose language
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close language picker"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="border-b border-[#eef2ef] p-3">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    ref={mobileSearchRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    placeholder="Search or type any language…"
                    className="w-full rounded-lg border border-[#d5dfd9] bg-[#f7faf8] py-2 pl-9 pr-3 text-sm text-[#10241c] focus:border-emerald-700 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
              <div
                role="listbox"
                aria-label="Languages"
                className="flex-1 overflow-y-auto overscroll-contain p-2"
              >
                {listContent}
              </div>
            </div>
          </div>

          {/* Desktop: anchored popover clamped safely within viewport */}
          <div
            role="listbox"
            aria-label="Languages"
            className={`hidden sm:block absolute z-40 mt-1.5 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[#d5dfd9] bg-white shadow-xl ${
              align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            <div className="border-b border-[#eef2ef] p-2.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  ref={desktopSearchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search or type any language…"
                  className="w-full rounded-lg border border-[#d5dfd9] bg-[#f7faf8] py-1.5 pl-8 pr-3 text-xs text-[#10241c] focus:border-emerald-700 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
            <div className="max-h-72 overflow-y-auto p-1.5">
              {listContent}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
