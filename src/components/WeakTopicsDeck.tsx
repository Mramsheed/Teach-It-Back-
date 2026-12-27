import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  ChevronRight,
  List,
  Layers,
  RotateCcw,
} from 'lucide-react';
import { SessionRecord } from '../types';

const STORAGE_REVIEWED_KEY = 'teach_it_back_reviewed_weak_v1';

export interface WeakTopicCard {
  id: string;
  point: string;
  issue: 'missing' | 'incorrect' | 'partial';
  detail: string;
  lessonQuote: string;
  tip: string;
  subject: string;
  topic: string;
  record: SessionRecord;
}

function loadReviewedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_REVIEWED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

export function buildWeakTopicCards(records: SessionRecord[]): WeakTopicCard[] {
  const seen = new Set<string>();
  const cards: WeakTopicCard[] = [];

  for (const r of records) {
    const subject = r.lesson.subject?.trim() || 'General';
    const topic = r.lesson.topic?.trim() || 'Lesson';
    const reviseTips = r.report.toRevise || [];

    for (const wm of r.report.wrongOrMissing || []) {
      const pointClean = (wm.point || '').trim();
      if (!pointClean) continue;
      const dedupeKey = `${subject.toLowerCase()}|${topic.toLowerCase()}|${pointClean.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const matchedTip =
        reviseTips.find((rt) =>
          rt.topic.toLowerCase().includes(pointClean.toLowerCase().slice(0, 12))
        )?.tip || '';

      cards.push({
        id: dedupeKey,
        point: pointClean,
        issue: wm.issue,
        detail: wm.detail || '',
        lessonQuote: wm.lessonQuote || '',
        tip: matchedTip,
        subject,
        topic,
        record: r,
      });
      if (cards.length >= 30) return cards;
    }
  }
  return cards;
}

interface WeakTopicsDeckProps {
  records: SessionRecord[];
  onRetryLesson: (record: SessionRecord) => void;
  onActiveCountChange?: (count: number) => void;
}

export function WeakTopicsDeck({
  records,
  onRetryLesson,
  onActiveCountChange,
}: WeakTopicsDeckProps) {
  const [reviewedIds, setReviewedIds] = useState<Set<string>>(() => loadReviewedIds());
  const [mode, setMode] = useState<'deck' | 'list'>('deck');
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const allCards = useMemo(() => buildWeakTopicCards(records), [records]);
  const activeCards = useMemo(
    () => allCards.filter((c) => !reviewedIds.has(c.id)),
    [allCards, reviewedIds]
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_REVIEWED_KEY, JSON.stringify(Array.from(reviewedIds)));
    } catch {
      // Ignore storage errors
    }
  }, [reviewedIds]);

  useEffect(() => {
    onActiveCountChange?.(activeCards.length);
  }, [activeCards.length, onActiveCountChange]);

  useEffect(() => {
    if (cardIdx >= activeCards.length) {
      setCardIdx(0);
      setFlipped(false);
    }
  }, [activeCards.length, cardIdx]);

  const currentCard = activeCards[cardIdx];
  const reviewedCount = allCards.length - activeCards.length;

  const handleMarkGotIt = (id: string) => {
    setFlipped(false);
    setReviewedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const handleSkip = () => {
    setFlipped(false);
    setCardIdx((prev) => (activeCards.length > 0 ? (prev + 1) % activeCards.length : 0));
  };

  const handleResetReviewed = () => {
    setFlipped(false);
    setCardIdx(0);
    setReviewedIds(new Set());
  };

  if (allCards.length === 0) {
    return (
      <div className="px-6 py-12 text-center">
        <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-700" aria-hidden="true" />
        <p className="mt-2.5 text-sm font-semibold text-[#10241c]">
          No weak topics flagged yet
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Missed or partial ideas from future sessions will appear here as a quick review deck.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#eef2ef]">
        <div className="text-xs text-slate-600 tabular-nums">
          <span className="font-semibold text-[#10241c]">{activeCards.length}</span> to review
          {reviewedCount > 0 && (
            <span className="text-slate-400"> · {reviewedCount} mastered</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {reviewedCount > 0 && (
            <button
              type="button"
              onClick={handleResetReviewed}
              className="inline-flex items-center gap-1 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-[#10241c] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset deck</span>
            </button>
          )}
          <div className="inline-flex items-center rounded-lg bg-[#eef2ef] p-0.5">
            <button
              type="button"
              onClick={() => setMode('deck')}
              aria-pressed={mode === 'deck'}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                mode === 'deck' ? 'bg-white text-[#10241c] shadow-xs' : 'text-slate-600'
              }`}
            >
              <Layers className="h-3 w-3" aria-hidden="true" />
              <span>Deck</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('list')}
              aria-pressed={mode === 'list'}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                mode === 'list' ? 'bg-white text-[#10241c] shadow-xs' : 'text-slate-600'
              }`}
            >
              <List className="h-3 w-3" aria-hidden="true" />
              <span>List</span>
            </button>
          </div>
        </div>
      </div>

      {activeCards.length === 0 ? (
        <div className="py-12 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-700" aria-hidden="true" />
          <p className="mt-3 font-display text-base font-semibold text-[#10241c]">
            All caught up!
          </p>
          <p className="mt-1 text-xs text-slate-500">
            You marked all {allCards.length} weak topic{allCards.length === 1 ? '' : 's'} as reviewed.
          </p>
          <button
            type="button"
            onClick={handleResetReviewed}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-3.5 py-2 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Review again</span>
          </button>
        </div>
      ) : mode === 'deck' && currentCard ? (
        <div className="mt-5 max-w-xl mx-auto">
          <div className="mb-2.5 flex items-center justify-between text-[11px] text-slate-500">
            <span className="truncate font-medium text-emerald-800">
              {currentCard.subject} - {currentCard.topic}
            </span>
            <span className="font-mono tabular-nums shrink-0 ml-2">
              {cardIdx + 1} / {activeCards.length}
            </span>
          </div>

          <AnimatePresence mode="wait">
            <motion.button
              key={`${currentCard.id}-${flipped ? 'back' : 'front'}`}
              type="button"
              onClick={() => setFlipped((f) => !f)}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.15 }}
              className={`flex min-h-[195px] w-full flex-col justify-between rounded-2xl border p-5 sm:p-6 text-left transition-colors cursor-pointer ${
                flipped
                  ? 'border-emerald-700 bg-emerald-50/70'
                  : 'border-[#d5dfd9] bg-[#f7faf8] hover:border-emerald-400'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
                  {flipped ? 'Lesson explanation' : currentCard.issue}
                </span>
                <span className="text-[11px] text-slate-500">
                  {flipped ? 'Tap for prompt' : 'Tap to reveal'}
                </span>
              </div>

              {flipped ? (
                <div className="my-3 space-y-2.5">
                  <p className="text-sm leading-relaxed text-[#10241c]">
                    {currentCard.detail}
                  </p>
                  {currentCard.lessonQuote && (
                    <p className="rounded-lg border border-emerald-200 bg-white/80 px-3 py-2 text-xs leading-relaxed text-slate-700">
                      <span className="font-semibold text-slate-900">From lesson: </span>
                      &ldquo;{currentCard.lessonQuote}&rdquo;
                    </p>
                  )}
                  {currentCard.tip && (
                    <p className="text-xs text-emerald-900">
                      <span className="font-semibold">Tip: </span>
                      {currentCard.tip}
                    </p>
                  )}
                </div>
              ) : (
                <div className="my-4">
                  <p className="font-display text-lg sm:text-xl font-semibold leading-snug text-[#10241c]">
                    {currentCard.point}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    Try recalling how your lesson explains this before flipping.
                  </p>
                </div>
              )}

              <div className="h-1 w-full rounded-full bg-black/5 overflow-hidden">
                <div
                  className="h-full bg-emerald-700 rounded-full transition-all"
                  style={{ width: `${Math.round(((cardIdx + 1) / activeCards.length) * 100)}%` }}
                />
              </div>
            </motion.button>
          </AnimatePresence>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onRetryLesson(currentCard.record)}
              className="rounded-lg border border-[#d5dfd9] bg-white px-3 py-2 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Practice lesson
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSkip}
                className="inline-flex items-center gap-1 rounded-lg border border-[#d5dfd9] bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <span>Skip</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => handleMarkGotIt(currentCard.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Got it</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-2 divide-y divide-[#eef2ef]">
          {activeCards.map((item) => (
            <article
              key={item.id}
              className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="max-w-2xl">
                <p className="text-xs font-medium text-amber-800 capitalize">
                  {item.subject} - {item.topic} · {item.issue}
                </p>
                <h3 className="mt-0.5 text-sm font-semibold text-[#10241c]">
                  {item.point}
                </h3>
                <p className="mt-1 text-sm text-slate-600">{item.detail}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleMarkGotIt(item.id)}
                  className="rounded-lg border border-[#d5dfd9] bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 cursor-pointer whitespace-nowrap"
                >
                  Got it
                </button>
                <button
                  type="button"
                  onClick={() => onRetryLesson(item.record)}
                  className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
                >
                  Retry
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
