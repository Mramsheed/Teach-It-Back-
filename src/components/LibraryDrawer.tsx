import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Menu,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { LessonConfig } from '../types';

type DrawerPage = 'menu' | 'library' | 'favourites';

export function formatLessonLabel(lesson: Pick<LessonConfig, 'subject' | 'topic'>): string {
  const subject = lesson.subject?.trim() ?? '';
  const topic = lesson.topic?.trim() || 'Untitled Lesson';
  return subject ? `${subject} - ${topic}` : topic;
}

interface LibraryDrawerProps {
  isOpen: boolean;
  savedLessons: LessonConfig[];
  activeLessonId: string;
  onClose: () => void;
  onSelectLesson: (lesson: LessonConfig) => void;
  onToggleFavorite: (id: string) => void;
  onDeleteLesson: (id: string) => void;
  onGoToSetup: () => void;
}

export function LibraryDrawer({
  isOpen,
  savedLessons,
  activeLessonId,
  onClose,
  onSelectLesson,
  onToggleFavorite,
  onDeleteLesson,
  onGoToSetup,
}: LibraryDrawerProps) {
  const [page, setPage] = useState<DrawerPage>('menu');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (page !== 'menu') {
          setPage('menu');
          setQuery('');
        } else {
          onClose();
        }
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose, page]);

  useEffect(() => {
    if (!isOpen) {
      setPage('menu');
      setQuery('');
    }
  }, [isOpen]);

  const navigateTo = (next: DrawerPage) => {
    setQuery('');
    setPage(next);
  };

  const allFavorites = useMemo(
    () => savedLessons.filter((item) => Boolean(item.isFavorite)),
    [savedLessons]
  );

  const activeSourceList = page === 'favourites' ? allFavorites : savedLessons;

  const filteredLessons = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return activeSourceList;
    return activeSourceList.filter((item) => {
      const label = formatLessonLabel(item).toLowerCase();
      return (
        label.includes(q) ||
        (item.studentClass || '').toLowerCase().includes(q) ||
        (item.language || '').toLowerCase().includes(q)
      );
    });
  }, [activeSourceList, query]);

  const renderLessonRow = (item: LessonConfig) => {
    const label = formatLessonLabel(item);
    const isActive = item.id === activeLessonId;
    const isFav = Boolean(item.isFavorite);
    const meta = [item.studentClass ? `Class ${item.studentClass}` : '', item.language || 'English']
      .filter(Boolean)
      .join(' · ');

    return (
      <div
        key={item.id}
        className={`group flex items-center gap-1.5 rounded-xl border transition-colors ${
          isActive
            ? 'border-emerald-700 bg-emerald-50 dark:border-emerald-500/70'
            : 'border-[#d5dfd9] bg-white hover:border-emerald-300 hover:bg-slate-50/70'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectLesson(item)}
          className="flex-1 min-w-0 px-3 py-2.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-emerald-700 rounded-l-xl"
        >
          <p
            className={`text-sm font-medium leading-snug truncate ${
              isActive ? 'text-emerald-950' : 'text-[#10241c]'
            }`}
          >
            {label}
          </p>
          {meta && <p className="mt-0.5 text-[11px] text-slate-500 truncate">{meta}</p>}
        </button>

        <div className="flex items-center pr-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onToggleFavorite(item.id)}
            aria-label={
              isFav
                ? `Remove ${label} from favourites`
                : `Add ${label} to favourites`
            }
            aria-pressed={isFav}
            title={isFav ? 'Remove from favourites' : 'Add to favourites'}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 ${
              isFav
                ? 'text-amber-500 hover:bg-amber-50'
                : 'text-slate-400 hover:bg-amber-50 hover:text-amber-500'
            }`}
          >
            <Star
              className={`h-4 w-4 ${isFav ? 'fill-amber-400 text-amber-500' : ''}`}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            onClick={() => onDeleteLesson(item.id)}
            aria-label={`Delete ${label} from library`}
            title="Delete from library"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  };

  const headerTitle =
    page === 'library' ? 'Library' : page === 'favourites' ? 'Favourites' : 'Menu';

  const headerSubtitle =
    page === 'library'
      ? `${savedLessons.length} saved lesson${savedLessons.length === 1 ? '' : 's'}`
      : page === 'favourites'
        ? `${allFavorites.length} favourite${allFavorites.length === 1 ? '' : 's'}`
        : 'Library & favourites';

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="library-drawer-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#0a1611]/45 backdrop-blur-[2px]"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="relative z-10 flex h-full w-full max-w-sm flex-col border-l border-[#d5dfd9] bg-white shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-[#e7ece9] px-4 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3.5">
              <div className="flex items-center gap-2.5 min-w-0">
                {page !== 'menu' ? (
                  <button
                    type="button"
                    onClick={() => navigateTo('menu')}
                    aria-label="Back to menu"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#d5dfd9] bg-white text-[#10241c] shrink-0 transition-colors hover:bg-slate-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : (
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 shrink-0">
                    <Menu className="h-4 w-4" aria-hidden="true" />
                  </span>
                )}

                <div className="min-w-0">
                  <h2
                    id="library-drawer-title"
                    className="font-display text-base font-bold text-[#10241c] leading-tight truncate"
                  >
                    {headerTitle}
                  </h2>
                  <p className="text-[11px] text-slate-500">{headerSubtitle}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close menu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#d5dfd9] bg-white text-slate-600 shrink-0 transition-colors hover:bg-slate-50 hover:text-[#10241c] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Animated page container */}
            <div className="relative flex-1 overflow-y-auto overflow-x-hidden">
              <AnimatePresence mode="wait" initial={false}>
                {page === 'menu' ? (
                  <motion.nav
                    key="page-menu"
                    aria-label="Library menu"
                    initial={{ opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -16 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                    className="p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => navigateTo('library')}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#d5dfd9] bg-white px-3.5 py-3.5 text-left transition-colors hover:border-emerald-300 hover:bg-slate-50/70 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 shrink-0">
                          <BookOpen className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#10241c] truncate">
                            Library
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {savedLessons.length} saved lesson
                            {savedLessons.length === 1 ? '' : 's'}
                          </p>
                        </div>
                      </div>
                      <ChevronRight
                        className="h-4 w-4 text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => navigateTo('favourites')}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#d5dfd9] bg-white px-3.5 py-3.5 text-left transition-colors hover:border-amber-300 hover:bg-slate-50/70 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-500 shrink-0">
                          <Star
                            className="h-4 w-4 fill-amber-400 text-amber-500"
                            aria-hidden="true"
                          />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#10241c] truncate">
                            Favourites
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {allFavorites.length} starred lesson
                            {allFavorites.length === 1 ? '' : 's'}
                          </p>
                        </div>
                      </div>
                      <ChevronRight
                        className="h-4 w-4 text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                    </button>
                  </motion.nav>
                ) : (
                  <motion.div
                    key={`page-${page}`}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 20 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                    className="flex flex-col min-h-full"
                  >
                    {activeSourceList.length > 4 && (
                      <div className="border-b border-[#eef2ef] px-4 py-2.5">
                        <div className="relative">
                          <Search
                            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                          />
                          <input
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={
                              page === 'favourites'
                                ? 'Search favourites…'
                                : 'Search subject or topic…'
                            }
                            aria-label={
                              page === 'favourites'
                                ? 'Search favourite lessons'
                                : 'Search saved lessons'
                            }
                            className="w-full rounded-lg border border-[#d5dfd9] bg-slate-50 pl-8 pr-3 py-2 text-xs text-[#10241c] placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none"
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex-1 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
                      {activeSourceList.length === 0 ? (
                        page === 'library' ? (
                          <div className="rounded-xl border border-dashed border-[#d5dfd9] bg-slate-50/60 px-4 py-8 text-center">
                            <BookOpen
                              className="mx-auto h-7 w-7 text-slate-400"
                              aria-hidden="true"
                            />
                            <p className="mt-3 text-sm font-semibold text-[#10241c]">
                              Your library is empty
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-slate-500">
                              Tap <span className="font-medium text-slate-700">Save to library</span>{' '}
                              on the Lesson page to save topics like{' '}
                              <span className="font-medium text-slate-700">
                                Biology - Photosynthesis
                              </span>
                              .
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                onGoToSetup();
                                onClose();
                              }}
                              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 cursor-pointer"
                            >
                              Go to Lesson
                            </button>
                          </div>
                        ) : (
                          <div className="rounded-xl border border-dashed border-[#d5dfd9] bg-slate-50/60 px-4 py-8 text-center">
                            <Star
                              className="mx-auto h-7 w-7 text-amber-400"
                              aria-hidden="true"
                            />
                            <p className="mt-3 text-sm font-semibold text-[#10241c]">
                              No favourites yet
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-slate-500">
                              Open <span className="font-medium text-slate-700">Library</span> and
                              tap the star on any lesson to add it here.
                            </p>
                            <button
                              type="button"
                              onClick={() => navigateTo('library')}
                              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-3.5 py-2 text-xs font-semibold text-[#10241c] transition-colors hover:bg-slate-50 cursor-pointer"
                            >
                              Browse Library
                            </button>
                          </div>
                        )
                      ) : filteredLessons.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[#d5dfd9] bg-slate-50/60 px-4 py-6 text-center">
                          <p className="text-xs text-slate-600">
                            No lessons match &ldquo;{query.trim()}&rdquo;.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2">{filteredLessons.map(renderLessonRow)}</div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
