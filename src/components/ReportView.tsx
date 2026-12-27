import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  FileDown,
  Languages,
  Layers,
  Lightbulb,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { CoachNote, LessonConfig, QuizDifficulty, QuizQuestion, TeachingReport } from '../types';
import { getTextDir } from '../data/languages';
import { translateBatch } from '../lib/translate';
import { LanguagePicker } from './LanguagePicker';
import { QuizChallengeCard } from './QuizChallengeCard';

interface ReportViewProps {
  lesson: LessonConfig;
  report: TeachingReport;
  questionsCompleted: number;
  durationSeconds?: number;
  coveredCount?: number;
  coveredPoints?: string[];
  pendingPoints?: string[];
  studyKitSummary?: string[];
  memoryHook?: string;
  quiz?: QuizQuestion[] | null;
  quizDifficulty: QuizDifficulty;
  isLoadingQuiz?: boolean;
  quizError?: string | null;
  syncedToCloud?: boolean;
  hasDialogue?: boolean;
  onPracticeAgain: () => void;
  onEditLesson: () => void;
  onBackToSession: () => void;
  onOpenStudyKit: () => void;
  onChangeQuizDifficulty: (difficulty: QuizDifficulty) => void;
  onGenerateQuiz: (force?: boolean, difficulty?: QuizDifficulty) => Promise<void>;
  onExplainWeakSpot: (point: string) => Promise<CoachNote>;
}

export function ReportView({
  lesson,
  report,
  questionsCompleted,
  durationSeconds,
  coveredCount,
  coveredPoints = [],
  pendingPoints = [],
  studyKitSummary = [],
  memoryHook = '',
  quiz = null,
  quizDifficulty,
  isLoadingQuiz = false,
  quizError = null,
  syncedToCloud,
  hasDialogue = true,
  onPracticeAgain,
  onEditLesson,
  onBackToSession,
  onOpenStudyKit,
  onChangeQuizDifficulty,
  onGenerateQuiz,
  onExplainWeakSpot,
}: ReportViewProps) {
  const isAiTeacher = lesson.studyMode !== 'teach_back';
  const [copied, setCopied] = useState(false);
  const [showLessonSummary, setShowLessonSummary] = useState(false);
  const [loadingPointIdx, setLoadingPointIdx] = useState<number | null>(null);
  const [coachNotes, setCoachNotes] = useState<Record<number, CoachNote>>({});
  const [coachError, setCoachError] = useState<string | null>(null);
  const [targetLang, setTargetLang] = useState(() =>
    (lesson.language || 'English').trim().toLowerCase() === 'english' ? 'Spanish' : 'English'
  );
  const [translatedReport, setTranslatedReport] = useState<{
    lang: string;
    data: TeachingReport;
  } | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);

  useEffect(() => {
    setCoachNotes({});
    setCoachError(null);
    setLoadingPointIdx(null);
    setTranslatedReport(null);
    setShowOriginal(false);
    setTranslateError(null);
  }, [report]);

  const activeReport =
    translatedReport && !showOriginal ? translatedReport.data : report;
  const activeLang =
    translatedReport && !showOriginal ? translatedReport.lang : lesson.language;

  const handleTranslateReport = async () => {
    setTranslateError(null);
    if (translatedReport && translatedReport.lang === targetLang) {
      setShowOriginal((prev) => !prev);
      return;
    }
    setIsTranslating(true);
    try {
      const flat: string[] = [report.summary];
      report.explainedWell.forEach((e) => {
        flat.push(e.point, e.evidence);
      });
      report.wrongOrMissing.forEach((w) => {
        flat.push(w.point, w.detail, w.lessonQuote);
      });
      report.toRevise.forEach((r) => {
        flat.push(r.topic, r.tip);
      });
      report.outsideLessonNotes.forEach((n) => flat.push(n));

      const result = await translateBatch(flat, targetLang, 'auto');
      let i = 0;
      const next = () => result.translations[i++] ?? flat[i - 1] ?? '';

      const translated: TeachingReport = {
        score: report.score,
        summary: next(),
        explainedWell: report.explainedWell.map(() => ({
          point: next(),
          evidence: next(),
        })),
        wrongOrMissing: report.wrongOrMissing.map((w) => ({
          point: next(),
          issue: w.issue,
          detail: next(),
          lessonQuote: next(),
        })),
        toRevise: report.toRevise.map(() => ({
          topic: next(),
          tip: next(),
        })),
        outsideLessonNotes: report.outsideLessonNotes.map(() => next()),
      };
      setTranslatedReport({ lang: targetLang, data: translated });
      setShowOriginal(false);
    } catch (err) {
      setTranslateError(err instanceof Error ? err.message : 'Could not translate report.');
    } finally {
      setIsTranslating(false);
    }
  };

  const handleExplain = async (idx: number, point: string) => {
    setCoachError(null);
    setLoadingPointIdx(idx);
    try {
      const note = await onExplainWeakSpot(point);
      setCoachNotes((prev) => ({ ...prev, [idx]: note }));
    } catch (err) {
      setCoachError(err instanceof Error ? err.message : 'Could not explain that point.');
    } finally {
      setLoadingPointIdx(null);
    }
  };

  const scorePercent = Math.max(0, Math.min(100, (report.score / 10) * 100));
  const scoreLabel =
    report.score >= 8
      ? 'Strong mastery'
      : report.score >= 5
        ? 'Solid foundation'
        : 'Needs another pass';

  const handleCopy = async () => {
    const lines = [
      `Teach It Back Report — ${lesson.topic} (Class ${lesson.studentClass} · ${lesson.subject})`,
      `Score: ${report.score}/10 (${scoreLabel})`,
      '',
      activeReport.summary,
      '',
      'What you explained well:',
      ...activeReport.explainedWell.map((item) => `- ${item.point}: ${item.evidence}`),
      '',
      'What was wrong or missing:',
      ...activeReport.wrongOrMissing.map(
        (item) =>
          `- [${item.issue}] ${item.point}: ${item.detail}${
            item.lessonQuote ? ` (Lesson: "${item.lessonQuote}")` : ''
          }`
      ),
      '',
      'What to revise:',
      ...activeReport.toRevise.map((item) => `- ${item.topic}: ${item.tip}`),
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const trimmedLesson = (lesson.lessonText || '').trim();
  const lessonWordCount = trimmedLesson ? trimmedLesson.split(/\s+/).filter(Boolean).length : 0;
  const readingMinutes = lessonWordCount / 200;
  const lessonReadingTime =
    lessonWordCount === 0
      ? '0 min read'
      : readingMinutes < 1
        ? '< 1 min read'
        : `${Math.ceil(readingMinutes)} min read`;

  const exportedDateLabel = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const handleExportPdf = () => {
    const previousTitle = document.title;
    const slug = (lesson.topic || 'lesson')
      .trim()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    document.title = `Teach-It-Back-${slug || 'Session'}-Report`;

    let restored = false;
    const restoreTitle = () => {
      if (restored) return;
      restored = true;
      document.title = previousTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };
    window.addEventListener('afterprint', restoreTitle);
    window.print();
    setTimeout(restoreTitle, 1500);
  };

  return (
    <main className="print-report-shell mx-auto max-w-4xl px-3.5 py-5 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      <div className="print-report-card rounded-xl border border-slate-200 bg-white overflow-hidden">
        {/* Print-only document masthead */}
        <div className="hidden print:flex items-baseline justify-between border-b-2 border-emerald-700 px-8 pt-6 pb-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-700">
              Teach It Back
            </p>
            <p className="text-xs text-slate-500">
              Teaching Session Report &amp; Lesson Summary
            </p>
          </div>
          <p className="text-xs text-slate-500">{exportedDateLabel}</p>
        </div>

        {/* Top Score Summary */}
        <section className="print-avoid-break flex flex-col gap-5 border-b border-slate-200 p-4 sm:flex-row sm:items-end sm:justify-between sm:p-8">
          <div className="max-w-xl">
            <p className="text-xs font-medium text-slate-500">
              Class {lesson.studentClass || '—'} · {lesson.subject || '—'} ·{' '}
              {lesson.topic} · {questionsCompleted} questions
              {typeof durationSeconds === 'number' && durationSeconds > 0
                ? ` · ${Math.floor(durationSeconds / 60)}m ${durationSeconds % 60}s`
                : ''}
              {typeof coveredCount === 'number' && coveredCount > 0
                ? ` · ${coveredCount} concepts covered`
                : ''}
              {syncedToCloud ? ' · Synced to cloud' : ' · Saved locally'}
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
              {isAiTeacher ? 'Learning report' : 'Teaching report'}
            </h1>
            <p
              dir={getTextDir(activeReport.summary, activeLang)}
              className="mt-3 text-base leading-relaxed text-slate-600"
            >
              {activeReport.summary}
            </p>
            <div className="no-print mt-4 flex flex-wrap items-center gap-2">
              <LanguagePicker
                value={targetLang}
                onChange={setTargetLang}
                compact
                ariaLabel="Report translation language"
              />
              <button
                type="button"
                disabled={isTranslating}
                onClick={handleTranslateReport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#10241c] hover:bg-emerald-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {isTranslating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" aria-hidden="true" />
                ) : (
                  <Languages className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                )}
                <span>
                  {isTranslating
                    ? 'Translating…'
                    : translatedReport && translatedReport.lang === targetLang && !showOriginal
                      ? 'Show original'
                      : `Translate to ${targetLang}`}
                </span>
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700/40 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
              >
                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export PDF</span>
              </button>
              {translateError && (
                <span role="alert" className="text-xs text-red-700">
                  {translateError}
                </span>
              )}
            </div>
          </div>

          <div className="shrink-0 sm:text-right">
            <p className="text-xs font-medium text-slate-500">Final score</p>
            <div className="mt-1 flex items-baseline gap-1 sm:justify-end">
              <span className="font-mono text-5xl font-medium tracking-tight text-emerald-700 tabular-nums">
                {report.score}
              </span>
              <span className="font-mono text-xl text-slate-400 tabular-nums">
                /10
              </span>
            </div>
            <p className="mt-1 text-xs font-medium text-slate-700">{scoreLabel}</p>
            <div className="mt-2.5 h-1.5 w-36 overflow-hidden rounded-full bg-slate-100 sm:ml-auto">
              <div
                className="h-full rounded-full bg-emerald-700"
                style={{ width: `${scorePercent}%` }}
              />
            </div>
          </div>
        </section>

        <div className="divide-y divide-slate-200">
          {/* What you explained well */}
          <section className="print-avoid-break p-4 sm:p-8">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-xl font-semibold text-slate-900">
                {isAiTeacher ? 'What you understood well' : 'What you explained well'}
              </h2>
            </div>
            {activeReport.explainedWell.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                Not enough explanation yet to list strong points. Try explaining the core ideas in your own words.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100" dir={getTextDir(activeReport.summary, activeLang)}>
                {activeReport.explainedWell.map((item, idx) => (
                  <li key={idx} className="py-3.5 first:pt-0 last:pb-0">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {item.point}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600">
                      {item.evidence}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* What was wrong or missing */}
          <section className="print-avoid-break p-4 sm:p-8">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-amber-700 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-xl font-semibold text-slate-900">
                What was wrong or missing
              </h2>
            </div>
            {coachError && (
              <p role="alert" className="mt-3 text-xs text-red-700">
                {coachError}
              </p>
            )}
            {activeReport.wrongOrMissing.length === 0 ? (
              <p className="mt-3 text-sm text-emerald-800">
                Nothing major was wrong or missing compared to your lesson text.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100" dir={getTextDir(activeReport.summary, activeLang)}>
                {activeReport.wrongOrMissing.map((item, idx) => {
                  const note = coachNotes[idx];
                  const isLoadingNote = loadingPointIdx === idx;
                  return (
                    <li key={idx} className="py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <h3 className="text-sm font-semibold text-slate-900">
                            {item.point}
                          </h3>
                          <span className="text-xs font-medium text-amber-800 capitalize">
                            · {item.issue}
                          </span>
                        </div>
                        {!note && (
                          <button
                            type="button"
                            disabled={isLoadingNote}
                            onClick={() => handleExplain(idx, item.point)}
                            className="no-print inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1 text-xs font-medium text-[#10241c] hover:bg-emerald-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            {isLoadingNote ? (
                              <Loader2 className="h-3 w-3 animate-spin text-emerald-700" aria-hidden="true" />
                            ) : (
                              <Lightbulb className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                            )}
                            <span>{isLoadingNote ? 'Explaining…' : 'Explain simply'}</span>
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-slate-600">
                        {item.detail}
                      </p>
                      {item.lessonQuote && (
                        <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs leading-relaxed text-slate-700">
                          <span className="font-semibold text-slate-900">
                            From your lesson:
                          </span>{' '}
                          “{item.lessonQuote}”
                        </p>
                      )}
                      {note && (
                        <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-sm">
                          <p className="font-display font-semibold text-[#10241c]">
                            {note.title}
                          </p>
                          <p className="mt-1 text-slate-700 leading-relaxed">
                            {note.explanation}
                          </p>
                          {note.analogy && (
                            <p className="mt-2 text-xs text-emerald-900">
                              <span className="font-semibold">Analogy:</span> {note.analogy}
                            </p>
                          )}
                          {Array.isArray(note.steps) && note.steps.length > 0 && (
                            <ul className="mt-2 space-y-1 text-xs text-slate-700 list-disc pl-4">
                              {note.steps.map((s, sIdx) => (
                                <li key={sIdx}>{s}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* What to revise */}
          <section className="print-avoid-break p-4 sm:p-8">
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-slate-700 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-xl font-semibold text-slate-900">
                What to revise
              </h2>
            </div>
            {activeReport.toRevise.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                Review the lesson once more to lock it in.
              </p>
            ) : (
              <div
                dir={getTextDir(activeReport.summary, activeLang)}
                className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2"
              >
                {activeReport.toRevise.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200 bg-slate-50/60 p-4"
                  >
                    <h3 className="text-sm font-semibold text-slate-900">
                      {item.topic}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                      {item.tip}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Outside lesson notes if any */}
          {activeReport.outsideLessonNotes.length > 0 && (
            <section className="print-avoid-break bg-slate-50/50 p-4 sm:p-8">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Mentioned outside lesson text
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                These details were not counted in your score because they are not in the pasted textbook passage:
              </p>
              <ul
                dir={getTextDir(activeReport.summary, activeLang)}
                className="mt-3 space-y-1.5 text-sm text-slate-700 list-disc pl-5"
              >
                {activeReport.outsideLessonNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </section>
          )}

          {/* Quick multiple-choice quiz challenge */}
          <QuizChallengeCard
            lesson={lesson}
            quiz={quiz}
            difficulty={quizDifficulty}
            isLoading={isLoadingQuiz}
            error={quizError}
            onChangeDifficulty={onChangeQuizDifficulty}
            onGenerateQuiz={onGenerateQuiz}
          />

          {/* Lesson summary (toggleable on screen, always included in PDF export) */}
          <section className="print-avoid-break p-4 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-emerald-700 shrink-0" aria-hidden="true" />
                <h2 className="font-display text-xl font-semibold text-slate-900">
                  Lesson summary
                </h2>
              </div>
              <button
                type="button"
                aria-expanded={showLessonSummary}
                onClick={() => setShowLessonSummary((prev) => !prev)}
                className="no-print inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:text-emerald-900 cursor-pointer whitespace-nowrap"
              >
                <span>{showLessonSummary ? 'Hide' : 'Preview (included in PDF)'}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${showLessonSummary ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>

            <div className={`${showLessonSummary ? 'block' : 'hidden'} print:block mt-4 space-y-4`}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                <span>
                  <span className="font-semibold text-slate-900">Topic:</span> {lesson.topic}
                </span>
                <span>
                  <span className="font-semibold text-slate-900">Class:</span> {lesson.studentClass || '—'}
                </span>
                <span>
                  <span className="font-semibold text-slate-900">Subject:</span> {lesson.subject || '—'}
                </span>
                <span>
                  <span className="font-semibold text-slate-900">Language:</span> {lesson.language || 'English'}
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                  <span>{lessonReadingTime} · {lessonWordCount} {lessonWordCount === 1 ? 'word' : 'words'}</span>
                </span>
              </div>

              {(coveredPoints.length > 0 || pendingPoints.length > 0) && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {coveredPoints.length > 0 && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3.5">
                      <p className="text-xs font-semibold text-emerald-900">Concepts covered</p>
                      <ul className="mt-2 list-disc pl-4 space-y-1 text-xs text-slate-700">
                        {coveredPoints.map((pt, idx) => (
                          <li key={idx}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {pendingPoints.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3.5">
                      <p className="text-xs font-semibold text-amber-900">Still to reinforce</p>
                      <ul className="mt-2 list-disc pl-4 space-y-1 text-xs text-slate-700">
                        {pendingPoints.map((pt, idx) => (
                          <li key={idx}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {studyKitSummary.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-white p-4">
                  <p className="text-xs font-semibold text-slate-900">Key takeaways</p>
                  <ul className="mt-2 list-disc pl-4 space-y-1.5 text-sm leading-relaxed text-slate-700">
                    {studyKitSummary.map((line, idx) => (
                      <li key={idx}>{line}</li>
                    ))}
                  </ul>
                  {memoryHook && (
                    <p className="mt-3 border-t border-slate-100 pt-2.5 text-xs text-emerald-900">
                      <span className="font-semibold">Memory hook:</span> {memoryHook}
                    </p>
                  )}
                </div>
              )}

              {trimmedLesson && (
                <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
                  <p className="text-xs font-semibold text-slate-900">Lesson passage</p>
                  <p
                    dir={getTextDir(trimmedLesson, lesson.language)}
                    className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700"
                  >
                    {trimmedLesson}
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Actions */}
        <footer className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4 sm:px-8">
          <div className="flex flex-wrap items-center gap-2.5">
            {hasDialogue && (
              <button
                type="button"
                onClick={onBackToSession}
                className="text-sm font-medium text-slate-700 hover:text-slate-900 underline underline-offset-4 cursor-pointer whitespace-nowrap mr-1"
              >
                Back to dialogue
              </button>
            )}
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy report</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenStudyKit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700/40 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Flashcards & quiz</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export PDF</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onEditLesson}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              Edit lesson
            </button>
            <button
              type="button"
              onClick={onPracticeAgain}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Practice again</span>
            </button>
          </div>
        </footer>
      </div>
    </main>
  );
}
