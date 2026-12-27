import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { LessonConfig, QuizDifficulty, QuizQuestion } from '../types';
import { getTextDir } from '../data/languages';

interface QuizChallengeCardProps {
  lesson: LessonConfig;
  quiz: QuizQuestion[] | null;
  difficulty: QuizDifficulty;
  isLoading: boolean;
  error: string | null;
  onChangeDifficulty: (difficulty: QuizDifficulty) => void;
  onGenerateQuiz: (force?: boolean, difficulty?: QuizDifficulty) => Promise<void>;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;
const DIFFICULTIES: Array<{ id: QuizDifficulty; label: string }> = [
  { id: 'easy', label: 'Easy' },
  { id: 'standard', label: 'Standard' },
  { id: 'exam', label: 'Exam' },
];

export function QuizChallengeCard({
  lesson,
  quiz,
  difficulty,
  isLoading,
  error,
  onChangeDifficulty,
  onGenerateQuiz,
}: QuizChallengeCardProps) {
  const [started, setStarted] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [finished, setFinished] = useState(false);

  // Reset quiz progress whenever a new set of quiz questions arrives
  useEffect(() => {
    setCurrentIdx(0);
    setAnswers({});
    setFinished(false);
  }, [quiz]);

  // Reset intro state when switching to a different lesson report
  useEffect(() => {
    setStarted(false);
    setCurrentIdx(0);
    setAnswers({});
    setFinished(false);
  }, [lesson.id, lesson.topic]);

  const questions = quiz ?? [];
  const total = questions.length;
  const activeQuestion = questions[Math.min(currentIdx, Math.max(0, total - 1))];
  const pickedOption = answers[currentIdx];
  const isAnswered = typeof pickedOption === 'number';
  const score = questions.reduce(
    (sum, q, idx) => sum + (answers[idx] === q.correctIndex ? 1 : 0),
    0
  );
  const percent = total > 0 ? Math.round((score / total) * 100) : 0;

  const handleStart = async () => {
    setStarted(true);
    if (!questions.length) {
      await onGenerateQuiz(false, difficulty);
    }
  };

  const handleSelectDifficulty = async (nextDiff: QuizDifficulty) => {
    if (nextDiff === difficulty) return;
    onChangeDifficulty(nextDiff);
    if (started) {
      setCurrentIdx(0);
      setAnswers({});
      setFinished(false);
      await onGenerateQuiz(true, nextDiff);
    }
  };

  const handleRetry = () => {
    setCurrentIdx(0);
    setAnswers({});
    setFinished(false);
    setStarted(true);
  };

  const handleNewQuestions = async (overrideDiff?: QuizDifficulty) => {
    const target = overrideDiff ?? difficulty;
    if (overrideDiff) onChangeDifficulty(overrideDiff);
    setCurrentIdx(0);
    setAnswers({});
    setFinished(false);
    setStarted(true);
    await onGenerateQuiz(true, target);
  };

  const handlePick = (optIdx: number) => {
    if (isAnswered) return;
    setAnswers((prev) => ({ ...prev, [currentIdx]: optIdx }));
  };

  const handleNext = () => {
    if (currentIdx >= total - 1) {
      setFinished(true);
    } else {
      setCurrentIdx((prev) => prev + 1);
    }
  };

  const verdict =
    percent >= 80
      ? 'Strong retention'
      : percent >= 50
        ? 'Solid recall'
        : 'Worth another quick pass';

  const progressPct =
    total > 0 ? Math.round(((finished ? total : currentIdx + (isAnswered ? 1 : 0)) / total) * 100) : 0;

  return (
    <section
      aria-labelledby="quiz-challenge-heading"
      className="no-print p-4 sm:p-8"
    >
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <h2
                id="quiz-challenge-heading"
                className="font-display text-lg font-semibold text-slate-900"
              >
                Quick quiz challenge
              </h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Test what you retained with quick multiple-choice questions strictly from this lesson.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Quiz difficulty"
              className="inline-flex items-center rounded-lg border border-emerald-200 bg-white p-0.5"
            >
              {DIFFICULTIES.map((d) => {
                const active = difficulty === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    disabled={isLoading}
                    aria-pressed={active}
                    onClick={() => handleSelectDifficulty(d.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                      active
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>

            {started && total > 0 && !isLoading && (
              <span className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-mono font-medium text-emerald-800 tabular-nums">
                Score {score}/{total}
              </span>
            )}
          </div>
        </div>

        {/* Loading state */}
        {isLoading ? (
          <div className="mt-5 flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-white py-10 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-700" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-900">
              Preparing your quiz challenge…
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Writing questions strictly from your lesson text.
            </p>
          </div>
        ) : error && started ? (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-800">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => onGenerateQuiz(true, difficulty)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Try again</span>
            </button>
          </div>
        ) : !started ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3.5">
            <p className="text-xs text-slate-600">
              {total > 0
                ? `${total} questions ready for ${lesson.topic || 'this lesson'}.`
                : 'Generate 4 quick multiple-choice questions to check your memory.'}
            </p>
            <button
              type="button"
              onClick={handleStart}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
            >
              <span>{total > 0 ? 'Start challenge' : 'Take quick quiz'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : total === 0 ? (
          <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4 text-center">
            <p className="text-xs text-slate-600">No quiz questions were returned yet.</p>
            <button
              type="button"
              onClick={() => onGenerateQuiz(true, difficulty)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <span>Generate quiz</span>
            </button>
          </div>
        ) : finished ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="mt-5 rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="flex flex-col items-center text-center sm:flex-row sm:items-center sm:justify-between sm:text-left gap-4">
              <div className="flex flex-col items-center sm:flex-row sm:items-center gap-3">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 shrink-0">
                  <Award className="h-6 w-6" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs font-medium text-emerald-800">{verdict}</p>
                  <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                    {score} / {total}{' '}
                    <span className="text-base font-medium text-slate-500">({percent}%)</span>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={handleRetry}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry quiz</span>
                </button>
                {percent >= 80 && difficulty !== 'exam' && (
                  <button
                    type="button"
                    onClick={() =>
                      handleNewQuestions(difficulty === 'easy' ? 'standard' : 'exam')
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {difficulty === 'easy' ? 'Try Standard' : 'Level up to Exam'}
                    </span>
                  </button>
                )}
                {percent < 50 && difficulty !== 'easy' && (
                  <button
                    type="button"
                    onClick={() => handleNewQuestions('easy')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer whitespace-nowrap"
                  >
                    <span>Switch to Easy</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleNewQuestions()}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    (percent >= 80 && difficulty !== 'exam') || (percent < 50 && difficulty !== 'easy')
                      ? 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                      : 'bg-emerald-700 text-white hover:bg-emerald-800'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>New questions</span>
                </button>
              </div>
            </div>

            <div className="mt-5 divide-y divide-slate-100 border-t border-slate-100 pt-3">
              {questions.map((q, idx) => {
                const ok = answers[idx] === q.correctIndex;
                return (
                  <div key={idx} className="flex items-start gap-2.5 py-2.5 text-xs">
                    {ok ? (
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                        aria-hidden="true"
                      />
                    ) : (
                      <XCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0">
                      <p
                        dir={getTextDir(q.question, lesson.language)}
                        className="font-medium text-slate-900"
                      >
                        {idx + 1}. {q.question}
                      </p>
                      <p className="mt-0.5 text-slate-600">
                        <span className="font-semibold text-slate-800">Answer:</span>{' '}
                        {q.options[q.correctIndex]}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        ) : activeQuestion ? (
          <div className="mt-4">
            {/* Progress bar */}
            <div className="mb-3 flex items-center justify-between text-[11px] font-medium text-slate-600">
              <span className="tabular-nums">
                Question {currentIdx + 1} of {total}
              </span>
              <span className="font-mono tabular-nums">{progressPct}%</span>
            </div>
            <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-white">
              <div
                className="h-full rounded-full bg-emerald-700 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={currentIdx}
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.16 }}
                className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
              >
                <p
                  dir={getTextDir(activeQuestion.question, lesson.language)}
                  className="text-sm sm:text-base font-semibold leading-snug text-slate-900"
                >
                  {activeQuestion.question}
                </p>

                <div className="mt-3.5 space-y-2">
                  {activeQuestion.options.map((opt, optIdx) => {
                    const isPicked = pickedOption === optIdx;
                    const isCorrect = optIdx === activeQuestion.correctIndex;
                    let optionClass =
                      'border-slate-200 bg-slate-50/60 text-slate-800 hover:border-emerald-700 hover:bg-emerald-50/60';
                    if (isAnswered) {
                      if (isCorrect) {
                        optionClass =
                          'border-emerald-700 bg-emerald-50 text-emerald-950 font-medium';
                      } else if (isPicked && !isCorrect) {
                        optionClass = 'border-red-300 bg-red-50 text-red-900';
                      } else {
                        optionClass = 'border-slate-200 bg-white text-slate-500';
                      }
                    }

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        disabled={isAnswered}
                        onClick={() => handlePick(optIdx)}
                        className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors cursor-pointer disabled:cursor-default ${optionClass}`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-current/25 text-[11px] font-bold">
                            {OPTION_LETTERS[optIdx] ?? optIdx + 1}
                          </span>
                          <span dir={getTextDir(opt, lesson.language)} className="leading-snug">
                            {opt}
                          </span>
                        </div>
                        {isAnswered && isCorrect && (
                          <CheckCircle2
                            className="h-4 w-4 shrink-0 text-emerald-700"
                            aria-hidden="true"
                          />
                        )}
                        {isAnswered && isPicked && !isCorrect && (
                          <XCircle
                            className="h-4 w-4 shrink-0 text-red-600"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {isAnswered && (
                  <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-3.5 sm:flex-row sm:items-end sm:justify-between">
                    <p
                      dir={getTextDir(activeQuestion.explanation, lesson.language)}
                      className="text-xs leading-relaxed text-slate-600"
                    >
                      <span className="font-semibold text-slate-900">Why: </span>
                      {activeQuestion.explanation}
                    </p>
                    <button
                      type="button"
                      onClick={handleNext}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <span>{currentIdx >= total - 1 ? 'See results' : 'Next question'}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        ) : null}
      </div>
    </section>
  );
}
