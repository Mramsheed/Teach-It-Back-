import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RotateCw,
  X,
  XCircle,
} from 'lucide-react';
import { LessonConfig, StudyKit } from '../types';

interface StudyKitModalProps {
  isOpen: boolean;
  lesson: LessonConfig;
  kit: StudyKit | null;
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
  onRegenerate: () => void;
}

type KitTab = 'flashcards' | 'quiz' | 'summary';

export function StudyKitModal({
  isOpen,
  lesson,
  kit,
  isLoading,
  error,
  onClose,
  onRegenerate,
}: StudyKitModalProps) {
  const [tab, setTab] = useState<KitTab>('flashcards');
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [answers, setAnswers] = useState<Record<number, number>>({});

  useEffect(() => {
    setCardIdx(0);
    setFlipped(false);
    setAnswers({});
  }, [kit]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const cards = kit?.flashcards || [];
  const activeCard = cards[Math.min(cardIdx, Math.max(0, cards.length - 1))];
  const quiz = kit?.quiz || [];
  const answeredCount = Object.keys(answers).length;
  const correctCount = quiz.reduce(
    (sum, q, idx) => sum + (answers[idx] === q.correctIndex ? 1 : 0),
    0
  );

  const handleRegenerate = () => {
    setCardIdx(0);
    setFlipped(false);
    setAnswers({});
    onRegenerate();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#10241c]/55 p-3 sm:p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="study-kit-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative mx-auto flex w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[88dvh] flex-col rounded-2xl border border-[#d5dfd9] bg-white shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#e5ece8] px-4 py-4 sm:px-6 sm:py-5">
          <div className="min-w-0">
            <p className="text-xs font-medium text-emerald-800">
              AI Study Kit · Grounded in your lesson text
            </p>
            <h2
              id="study-kit-title"
              className="mt-1 font-display text-2xl font-bold text-[#10241c] truncate"
            >
              {lesson.topic || 'Study Kit'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close study kit"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-[#10241c] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#e5ece8] px-4 py-3 sm:px-6 bg-[#f7faf8]">
          <div
            className="flex flex-1 sm:flex-initial items-center gap-1 rounded-lg bg-[#e6ece8] p-1 min-w-0"
            role="tablist"
            aria-label="Study kit modes"
          >
            {([
              ['flashcards', 'Flashcards'],
              ['quiz', 'Quick quiz'],
              ['summary', 'Summary'],
            ] as Array<[KitTab, string]>).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`flex-1 sm:flex-initial rounded-md px-2.5 sm:px-3 py-1.5 text-xs font-medium whitespace-nowrap text-center transition-colors cursor-pointer ${
                  tab === id
                    ? 'bg-white text-[#10241c] shadow-xs'
                    : 'text-slate-600 hover:text-[#10241c]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={isLoading}
            onClick={handleRegenerate}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 hover:text-emerald-950 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RotateCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Regenerate</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-6">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-emerald-700" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-[#10241c]">
                Building your flashcards, quiz, and summary…
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Checking strictly against your lesson text.
              </p>
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              {error}
            </div>
          ) : !kit ? (
            <p className="py-12 text-center text-sm text-slate-500">
              No study kit generated yet.
            </p>
          ) : tab === 'flashcards' ? (
            cards.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">No flashcards returned.</p>
            ) : (
              <div>
                <div className="flex items-center justify-between text-xs text-slate-500 mb-3">
                  <span>Tap the card to reveal the answer</span>
                  <span className="font-mono tabular-nums">
                    Card {cardIdx + 1} / {cards.length}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  className={`flex min-h-[210px] w-full flex-col items-center justify-center rounded-2xl border p-8 text-center transition-colors cursor-pointer ${
                    flipped
                      ? 'border-emerald-700 bg-emerald-50/70 text-[#10241c]'
                      : 'border-[#d5dfd9] bg-[#f7faf8] text-[#10241c] hover:border-emerald-700/60'
                  }`}
                >
                  <span className="text-[11px] font-medium text-emerald-800">
                    {flipped ? 'Answer' : 'Question'}
                  </span>
                  <p className="mt-3 font-display text-xl font-semibold leading-snug max-w-lg">
                    {flipped ? activeCard.back : activeCard.front}
                  </p>
                  <span className="mt-5 text-xs text-slate-500">
                    {flipped ? 'Click to see question' : 'Click to flip'}
                  </span>
                </button>

                <div className="mt-4 flex items-center justify-between">
                  <button
                    type="button"
                    disabled={cardIdx === 0}
                    onClick={() => {
                      setCardIdx((i) => Math.max(0, i - 1));
                      setFlipped(false);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#d5dfd9] bg-white px-3.5 py-2 text-xs font-medium text-[#10241c] hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Previous</span>
                  </button>

                  <button
                    type="button"
                    disabled={cardIdx >= cards.length - 1}
                    onClick={() => {
                      setCardIdx((i) => Math.min(cards.length - 1, i + 1));
                      setFlipped(false);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#10241c] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#19382c] disabled:opacity-40 cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )
          ) : tab === 'quiz' ? (
            <div className="space-y-6">
              {answeredCount > 0 && (
                <div className="flex items-center justify-between border-b border-[#e5ece8] pb-3 text-sm">
                  <span className="font-medium text-[#10241c]">
                    Score so far:{' '}
                    <span className="font-mono text-emerald-700 tabular-nums">
                      {correctCount}/{quiz.length}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setAnswers({})}
                    className="text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-[#10241c] cursor-pointer"
                  >
                    Reset quiz
                  </button>
                </div>
              )}

              {quiz.map((q, qIdx) => {
                const picked = answers[qIdx];
                const isAnswered = typeof picked === 'number';
                return (
                  <article key={qIdx} className="rounded-xl border border-[#d5dfd9] bg-white p-4">
                    <h3 className="text-sm font-semibold text-[#10241c]">
                      <span className="font-mono text-slate-400 mr-2 tabular-nums">
                        {qIdx + 1}.
                      </span>
                      {q.question}
                    </h3>
                    <div className="mt-3 space-y-2">
                      {q.options.map((opt, optIdx) => {
                        const isPicked = picked === optIdx;
                        const isCorrect = optIdx === q.correctIndex;
                        let style =
                          'border-[#d5dfd9] bg-[#f7faf8] text-[#10241c] hover:border-emerald-700';
                        if (isAnswered) {
                          if (isCorrect) {
                            style = 'border-emerald-700 bg-emerald-50 text-emerald-950 font-medium';
                          } else if (isPicked && !isCorrect) {
                            style = 'border-red-300 bg-red-50 text-red-900';
                          } else {
                            style = 'border-slate-200 bg-white text-slate-500';
                          }
                        }
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={isAnswered}
                            onClick={() =>
                              setAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
                            }
                            className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-left text-sm transition-colors cursor-pointer disabled:cursor-default ${style}`}
                          >
                            <span>{opt}</span>
                            {isAnswered && isCorrect && (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                            )}
                            {isAnswered && isPicked && !isCorrect && (
                              <XCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {isAnswered && (
                      <p className="mt-3 text-xs leading-relaxed text-slate-600">
                        <span className="font-semibold text-[#10241c]">Why: </span>
                        {q.explanation}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <h3 className="font-display text-base font-semibold text-[#10241c]">
                  Key takeaways
                </h3>
                <ul className="mt-3 divide-y divide-[#eef2ef]">
                  {kit.summary.map((line, idx) => (
                    <li key={idx} className="flex gap-3 py-3 text-sm leading-relaxed text-slate-700">
                      <span className="font-mono text-xs text-emerald-700 tabular-nums mt-0.5 shrink-0">
                        0{idx + 1}
                      </span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {kit.memoryHook && (
                <div className="rounded-xl border border-[#d5dfd9] bg-emerald-50/50 p-4">
                  <p className="text-xs font-medium text-emerald-900">
                    Memory hook
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#10241c]">
                    {kit.memoryHook}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
