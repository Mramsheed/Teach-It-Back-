import { ChangeEvent, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  Camera,
  Languages,
  Layers,
  Loader2,
  Trash2,
  Wand2,
} from 'lucide-react';
import { LessonConfig } from '../types';
import {
  PHOTOSYNTHESIS_HERO_URL,
  SAMPLE_LESSONS,
  STUDENT_AVATAR_URL,
} from '../data/sampleLessons';
import { getTextDir } from '../data/languages';
import { LanguagePicker } from './LanguagePicker';

interface LessonSetupViewProps {
  lesson: LessonConfig;
  savedLessons: LessonConfig[];
  isStarting: boolean;
  isGeneratingLesson: boolean;
  isExtractingPhoto: boolean;
  isTranslatingLesson: boolean;
  error: string | null;
  onChangeLesson: (next: LessonConfig) => void;
  onSaveLesson: () => void;
  onDeleteSavedLesson: (id: string) => void;
  onGenerateLesson: () => void;
  onExtractLessonPhoto: (file: File) => void;
  onTranslateLesson: () => void;
  onOpenStudyKit: () => void;
  onStart: () => void;
}

export function LessonSetupView({
  lesson,
  savedLessons,
  isStarting,
  isGeneratingLesson,
  isExtractingPhoto,
  isTranslatingLesson,
  error,
  onChangeLesson,
  onSaveLesson,
  onDeleteSavedLesson,
  onGenerateLesson,
  onExtractLessonPhoto,
  onTranslateLesson,
  onOpenStudyKit,
  onStart,
}: LessonSetupViewProps) {
  const [heroBroken, setHeroBroken] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const handlePhotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onExtractLessonPhoto(file);
  };

  const canStart = lesson.topic.trim().length > 0 && lesson.lessonText.trim().length >= 30;

  return (
    <main className="mx-auto max-w-6xl px-3.5 py-5 sm:px-6 sm:py-8 lg:px-8 lg:py-12">
      <div className="grid grid-cols-1 gap-7 sm:gap-10 lg:grid-cols-12 lg:items-stretch">
        {/* Left editorial column */}
        <section className="flex flex-col justify-between lg:col-span-5">
          <div>
            <p className="text-sm font-medium text-emerald-800">
              Study helper · You play the teacher
            </p>
            <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-slate-900 sm:text-[2.75rem] sm:leading-[1.12]">
              Teach it simply until you truly know it.
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 max-w-md">
              Paste your textbook lesson on the right. Maya, a curious younger
              student, will ask you to explain the topic in your own words, then
              check your understanding with five gentle questions—using only your
              lesson text.
            </p>

            <div className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {!heroBroken ? (
                <img
                  src={PHOTOSYNTHESIS_HERO_URL}
                  alt="Botanical leaf catching sunlight with water droplets and oxygen bubbles"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroBroken(true)}
                  className="aspect-[16/9] w-full object-cover"
                />
              ) : (
                <div className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-emerald-50 to-sky-50 text-emerald-800">
                  <BookOpen className="h-8 w-8" />
                  <span className="text-sm font-medium">{lesson.topic || 'Your Lesson'}</span>
                </div>
              )}
            </div>

            <div className="mt-7 divide-y divide-slate-200 border-y border-slate-200">
              <div className="py-3.5">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  01. Explain in your own words
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  Type or speak aloud using live microphone transcription.
                </p>
              </div>
              <div className="py-3.5">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  02. Answer five curious questions
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  Maya gives a small hint when you get stuck and explains simply after two tries.
                </p>
              </div>
              <div className="py-3.5">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  03. Review your lesson-checked report
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  See strengths, gaps, revision tips, and a score out of 10 after 5 questions or when you type “report”.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 flex items-center gap-3.5">
            {!avatarBroken ? (
              <img
                src={STUDENT_AVATAR_URL}
                alt="Maya, your curious younger student"
                referrerPolicy="no-referrer"
                onError={() => setAvatarBroken(true)}
                className="h-12 w-12 rounded-full border border-slate-200 object-cover shrink-0"
              />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-emerald-50 font-display font-semibold text-emerald-800">
                M
              </div>
            )}
            <p className="text-sm text-slate-600">
              <span className="font-semibold text-slate-900">Maya is ready.</span>{' '}
              Everything is checked strictly against your pasted lesson text.
            </p>
          </div>
        </section>

        {/* Right setup form column */}
        <section className="flex flex-col rounded-xl border border-[#d5dfd9] bg-white p-4 sm:p-8 lg:col-span-7 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold text-[#10241c]">
              Set up your lesson
            </h2>
            <span className="text-xs text-slate-500">
              Load a sample or paste your own text
            </span>
          </div>

          <div
            className="mt-4 flex flex-wrap gap-1.5 rounded-lg bg-slate-100 p-1"
            role="tablist"
            aria-label="Sample lessons"
          >
            {SAMPLE_LESSONS.map((sample) => {
              const active = lesson.id === sample.id;
              return (
                <button
                  key={sample.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onChangeLesson({ ...sample })}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {sample.topic}
                </button>
              );
            })}
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="studentClass"
                className="block text-sm font-medium text-slate-800"
              >
                Class
              </label>
              <input
                id="studentClass"
                type="text"
                value={lesson.studentClass}
                onChange={(e) =>
                  onChangeLesson({
                    ...lesson,
                    id: 'custom',
                    studentClass: e.target.value,
                  })
                }
                placeholder="e.g. 8"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>

            <div>
              <label
                htmlFor="subject"
                className="block text-sm font-medium text-slate-800"
              >
                Subject
              </label>
              <input
                id="subject"
                type="text"
                value={lesson.subject}
                onChange={(e) =>
                  onChangeLesson({
                    ...lesson,
                    id: 'custom',
                    subject: e.target.value,
                  })
                }
                placeholder="e.g. Science"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>

            <div>
              <label
                htmlFor="topic"
                className="block text-sm font-medium text-slate-800"
              >
                Topic
              </label>
              <input
                id="topic"
                type="text"
                value={lesson.topic}
                onChange={(e) =>
                  onChangeLesson({
                    ...lesson,
                    id: 'custom',
                    topic: e.target.value,
                  })
                }
                placeholder="e.g. Photosynthesis"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-colors focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>

            <div>
              <label
                htmlFor="language"
                className="block text-sm font-medium text-slate-800"
              >
                Language
              </label>
              <LanguagePicker
                id="language"
                value={lesson.language}
                onChange={(nextLang) =>
                  onChangeLesson({
                    ...lesson,
                    id: 'custom',
                    language: nextLang,
                  })
                }
                placeholder="Any language or dialect"
                ariaLabel="Session language"
              />
            </div>
          </div>

          <div className="mt-5 flex flex-1 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <label
                  htmlFor="lessonText"
                  className="block text-sm font-medium text-[#10241c]"
                >
                  Lesson text
                </label>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {lesson.lessonText.trim().split(/\s+/).filter(Boolean).length} words
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!lesson.topic.trim() || isGeneratingLesson || isExtractingPhoto || isTranslatingLesson}
                  onClick={onGenerateLesson}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#10241c] whitespace-nowrap transition-colors hover:bg-emerald-50 hover:border-emerald-700/50 cursor-pointer disabled:opacity-50"
                >
                  {isGeneratingLesson ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  )}
                  <span>{isGeneratingLesson ? 'Writing…' : 'Write with AI'}</span>
                </button>

                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="hidden"
                  aria-hidden="true"
                />
                <button
                  type="button"
                  disabled={isGeneratingLesson || isExtractingPhoto || isTranslatingLesson}
                  onClick={() => photoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#10241c] whitespace-nowrap transition-colors hover:bg-emerald-50 hover:border-emerald-700/50 cursor-pointer disabled:opacity-50"
                >
                  {isExtractingPhoto ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Camera className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  )}
                  <span>{isExtractingPhoto ? 'Scanning…' : 'Scan photo'}</span>
                </button>

                <button
                  type="button"
                  disabled={!lesson.lessonText.trim() || !lesson.language.trim() || isGeneratingLesson || isExtractingPhoto || isTranslatingLesson}
                  onClick={onTranslateLesson}
                  title={`Translate lesson text into ${lesson.language || 'selected language'}`}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#10241c] transition-colors hover:bg-emerald-50 hover:border-emerald-700/50 cursor-pointer disabled:opacity-50"
                >
                  {isTranslatingLesson ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Languages className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                  )}
                  <span className="truncate">{isTranslatingLesson ? 'Translating…' : `Translate to ${lesson.language || 'language'}`}</span>
                </button>

                <button
                  type="button"
                  disabled={!canStart || isGeneratingLesson || isExtractingPhoto || isTranslatingLesson}
                  onClick={onOpenStudyKit}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#10241c] whitespace-nowrap transition-colors hover:bg-emerald-50 hover:border-emerald-700/50 cursor-pointer disabled:opacity-50"
                >
                  <Layers className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Study kit</span>
                </button>
              </div>
            </div>
            <textarea
              id="lessonText"
              dir={getTextDir(lesson.lessonText, lesson.language)}
              value={lesson.lessonText}
              onChange={(e) =>
                onChangeLesson({
                  ...lesson,
                  id: 'custom',
                  lessonText: e.target.value,
                })
              }
              rows={9}
              placeholder="Paste the textbook lesson here in any language..."
              className="mt-1.5 flex-1 min-h-[210px] w-full resize-y rounded-lg border border-slate-300 bg-slate-50/60 px-3.5 py-3 text-sm leading-relaxed text-slate-900 transition-colors focus:border-emerald-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
            <p className="mt-2 text-xs text-slate-500">
              Maya only checks answers against this passage. Anything not written here will be flagged as outside the lesson.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          {savedLessons.length > 0 && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <p className="text-xs font-medium text-slate-600">
                Your saved lessons ({savedLessons.length})
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {savedLessons.map((saved) => (
                  <div
                    key={saved.id}
                    className={`inline-flex items-center rounded-lg border text-xs transition-colors ${
                      lesson.id === saved.id
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                        : 'border-[#d5dfd9] bg-white text-slate-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onChangeLesson({ ...saved })}
                      className="px-2.5 py-1.5 font-medium whitespace-nowrap cursor-pointer"
                    >
                      {saved.topic}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedLesson(saved.id)}
                      aria-label={`Remove saved lesson ${saved.topic}`}
                      className="border-l border-[#d5dfd9] px-2 py-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <span className="text-xs text-slate-500">
              Class {lesson.studentClass || '—'} · {lesson.subject || '—'} ·{' '}
              {lesson.language || 'English'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!canStart}
                onClick={onSaveLesson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-3.5 py-2.5 text-xs font-medium text-[#10241c] whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save to library</span>
              </button>
              <button
                type="button"
                disabled={!canStart || isStarting}
                onClick={onStart}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
              >
                <span>{isStarting ? 'Starting session…' : 'Start teaching'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
