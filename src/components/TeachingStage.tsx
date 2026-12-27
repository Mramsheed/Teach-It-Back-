import { ChangeEvent, FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  FileAudio,
  FileText,
  HelpCircle,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  Send,
  Square,
  Volume2,
} from 'lucide-react';
import { ChatMessage, LessonConfig } from '../types';
import { STUDENT_AVATAR_URL } from '../data/sampleLessons';
import { useLiveTranscription } from '../hooks/useLiveTranscription';

interface TeachingStageProps {
  lesson: LessonConfig;
  messages: ChatMessage[];
  questionNumber: number;
  attemptOnCurrentQuestion: number;
  coveredPoints: string[];
  pendingPoints: string[];
  isThinking: boolean;
  isGeneratingReport: boolean;
  hasReport: boolean;
  error: string | null;
  playingMessageId: string | null;
  loadingAudioId: string | null;
  elapsedSeconds: number;
  onSendMessage: (text: string) => void;
  onRequestHint: () => void;
  onRequestReport: () => void;
  onPlayMessage: (message: ChatMessage) => void;
  onStopAudio: () => void;
  onViewReport: () => void;
  onTranscribeFile: (file: File) => Promise<string>;
}

export function TeachingStage({
  lesson,
  messages,
  questionNumber,
  attemptOnCurrentQuestion,
  coveredPoints,
  pendingPoints,
  isThinking,
  isGeneratingReport,
  hasReport,
  error,
  playingMessageId,
  loadingAudioId,
  elapsedSeconds,
  onSendMessage,
  onRequestHint,
  onRequestReport,
  onPlayMessage,
  onStopAudio,
  onViewReport,
  onTranscribeFile,
}: TeachingStageProps) {
  const [draft, setDraft] = useState('');
  const [panelTab, setPanelTab] = useState<'progress' | 'lesson'>('progress');
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const {
    isListening,
    isConnecting,
    interimText,
    audioLevel,
    start: startMic,
    stop: stopMic,
  } = useLiveTranscription({
    language: lesson.language,
    onFinalTranscript: (transcript) => {
      setDraft((prev) => {
        const sep = prev && !/\s$/.test(prev) ? ' ' : '';
        return `${prev}${sep}${transcript}`;
      });
    },
    onError: (msg) => setMicError(msg),
  });

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isThinking, isGeneratingReport]);

  const busy = isThinking || isGeneratingReport || isUploadingAudio;

  const handleSubmit = (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (isListening || isConnecting) stopMic();
    const cleaned = draft.trim();
    if (!cleaned || busy) return;
    setDraft('');
    setMicError(null);
    onSendMessage(cleaned);
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleToggleMic = () => {
    setMicError(null);
    if (isListening || isConnecting) {
      stopMic();
    } else {
      startMic();
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMicError(null);
    setIsUploadingAudio(true);
    try {
      const transcript = await onTranscribeFile(file);
      if (transcript) {
        setDraft((prev) => {
          const sep = prev && !/\s$/.test(prev) ? ' ' : '';
          return `${prev}${sep}${transcript}`;
        });
        textareaRef.current?.focus();
      }
    } catch (err) {
      setMicError(
        err instanceof Error ? err.message : 'Could not transcribe the audio file.'
      );
    } finally {
      setIsUploadingAudio(false);
    }
  };

  const totalConcepts = coveredPoints.length + pendingPoints.length;
  const conceptPercent =
    totalConcepts > 0 ? Math.round((coveredPoints.length / totalConcepts) * 100) : 0;

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Main Dialogue & Voice Composer */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-8 min-h-[calc(100vh-8rem)]">
          {/* Session context strip (zero pills, inline typographic metadata) */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 sm:px-6">
            <div className="min-w-0">
              <h1 className="font-display text-lg font-semibold text-slate-900 truncate">
                {lesson.topic}
              </h1>
              <p className="text-xs text-slate-500 truncate">
                Class {lesson.studentClass || '—'} · {lesson.subject || '—'} ·{' '}
                {lesson.language || 'English'}
              </p>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                {String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:
                {String(elapsedSeconds % 60).padStart(2, '0')}
              </span>
              <span className="font-mono text-xs font-medium text-slate-700 tabular-nums whitespace-nowrap">
                {questionNumber === 0
                  ? 'Opening'
                  : `Question ${questionNumber} of 5`}
              </span>
              {hasReport && (
                <button
                  type="button"
                  onClick={onViewReport}
                  className="text-xs font-semibold text-emerald-700 underline underline-offset-4 hover:text-emerald-900 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open report
                </button>
              )}
            </div>
          </div>

          {/* Messages area */}
          <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-6 space-y-6">
            {messages.map((msg) => {
              const isStudent = msg.role === 'student';
              const isPlaying = playingMessageId === msg.id;
              const isLoadingAudio = loadingAudioId === msg.id;

              return (
                <article
                  key={msg.id}
                  className={`animate-message-enter flex gap-3.5 ${
                    isStudent ? 'items-start' : 'flex-row-reverse items-start'
                  }`}
                >
                  {isStudent ? (
                    !avatarBroken ? (
                      <img
                        src={STUDENT_AVATAR_URL}
                        alt="Maya"
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarBroken(true)}
                        className="h-9 w-9 rounded-full border border-slate-200 object-cover shrink-0 mt-0.5"
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-emerald-50 font-display text-sm font-semibold text-emerald-800 mt-0.5">
                        M
                      </div>
                    )
                  ) : (
                    <div
                      aria-hidden="true"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white mt-0.5"
                    >
                      You
                    </div>
                  )}

                  <div
                    className={`max-w-[82%] min-w-0 ${
                      isStudent ? '' : 'flex flex-col items-end'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-1 text-xs text-slate-500">
                      <span className="font-medium text-slate-800">
                        {isStudent ? 'Maya' : 'Teacher'}
                      </span>
                      {isStudent && msg.kind === 'hint' && (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                          <span aria-hidden="true">·</span>
                          <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                          Hint
                        </span>
                      )}
                      {isStudent && msg.kind === 'simple_explanation' && (
                        <span className="inline-flex items-center gap-1 font-medium text-sky-800">
                          <span aria-hidden="true">·</span>
                          Explained simply
                        </span>
                      )}
                      {isStudent &&
                        msg.kind === 'question' &&
                        typeof msg.questionNumber === 'number' &&
                        msg.questionNumber > 0 && (
                          <span className="font-mono tabular-nums">
                            · Q{msg.questionNumber}/5
                          </span>
                        )}
                      {isStudent && msg.kind === 'opening' && (
                        <span>· Ready to learn</span>
                      )}
                    </div>

                    <div
                      className={`rounded-xl px-4 py-3 text-[15px] leading-relaxed ${
                        isStudent
                          ? 'bg-slate-50 text-slate-900 border border-slate-200'
                          : 'bg-emerald-700 text-white'
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                    </div>

                    {isStudent && msg.notInLesson && (
                      <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
                        <AlertTriangle
                          className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-700"
                          aria-hidden="true"
                        />
                        <span>
                          <span className="font-semibold">Not in lesson text:</span>{' '}
                          {msg.notInLessonNote ||
                            'This detail is outside the provided textbook passage.'}
                        </span>
                      </div>
                    )}

                    {isStudent && (
                      <button
                        type="button"
                        onClick={() => (isPlaying ? onStopAudio() : onPlayMessage(msg))}
                        disabled={isLoadingAudio}
                        className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 cursor-pointer disabled:opacity-50"
                      >
                        {isLoadingAudio ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : isPlaying ? (
                          <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {isLoadingAudio
                            ? 'Loading voice…'
                            : isPlaying
                              ? 'Stop audio'
                              : 'Listen'}
                        </span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}

            {(isThinking || isGeneratingReport) && (
              <div className="flex items-start gap-3.5">
                {!avatarBroken ? (
                  <img
                    src={STUDENT_AVATAR_URL}
                    alt="Maya"
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-full border border-slate-200 object-cover shrink-0"
                  />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-emerald-50 font-display text-sm font-semibold text-emerald-800">
                    M
                  </div>
                )}
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-700" aria-hidden="true" />
                  <span>
                    {isGeneratingReport
                      ? 'Preparing your teaching report…'
                      : 'Maya is thinking…'}
                  </span>
                </div>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Error alerts */}
          {(error || micError) && (
            <div
              role="alert"
              className="mx-5 mb-2 sm:mx-6 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
            >
              {micError || error}
            </div>
          )}

          {/* Teacher Composer */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-slate-200 bg-slate-50/60 px-5 py-4 sm:px-6 rounded-b-xl"
          >
            {/* Live transcription status row when mic is active */}
            {(isConnecting || isListening || isUploadingAudio) && (
              <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-900">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isListening && (
                    <div className="flex items-end gap-0.5 h-3.5 shrink-0" aria-hidden="true">
                      {[0.55, 1, 0.75, 0.9].map((factor, idx) => (
                        <span
                          key={idx}
                          className="w-0.5 rounded-full bg-emerald-700 transition-transform duration-75 origin-bottom"
                          style={{
                            height: '14px',
                            transform: `scaleY(${Math.max(0.2, Math.min(1, audioLevel * factor + 0.15))})`,
                          }}
                        />
                      ))}
                    </div>
                  )}
                  <span className="font-medium shrink-0">
                    {isUploadingAudio
                      ? 'Transcribing audio file…'
                      : isConnecting
                        ? 'Connecting microphone…'
                        : 'Listening'}
                  </span>
                  {interimText && (
                    <span className="truncate text-emerald-800/80 italic">
                      {interimText}
                    </span>
                  )}
                </div>
                {isListening && (
                  <button
                    type="button"
                    onClick={stopMic}
                    className="font-semibold text-emerald-900 underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Stop
                  </button>
                )}
              </div>
            )}

            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={busy}
              rows={3}
              placeholder={
                questionNumber === 0
                  ? `Explain ${lesson.topic} in your own words, or tap Speak…`
                  : 'Type your answer, speak aloud, or type "report" to finish…'
              }
              aria-label="Your explanation"
              className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 transition-colors focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:opacity-60"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleMic}
                  disabled={busy && !isListening}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${
                    isListening || isConnecting
                      ? 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {isListening ? (
                    <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{isListening ? 'Stop mic' : 'Speak'}</span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleFileChange}
                  className="hidden"
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busy || isListening}
                  title="Upload an audio clip to transcribe"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                >
                  <FileAudio className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Audio file</span>
                </button>

                {questionNumber > 0 && (
                  <button
                    type="button"
                    onClick={onRequestHint}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-amber-50 hover:border-amber-300 hover:text-amber-900 cursor-pointer disabled:opacity-50"
                  >
                    <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>I'm stuck</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onRequestReport}
                  disabled={busy || messages.filter((m) => m.role === 'teacher').length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Report</span>
                </button>
              </div>

              <button
                type="submit"
                disabled={!draft.trim() || busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-800 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
              >
                <span>Send</span>
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </form>
        </section>

        {/* Right: Reference Panel (Progress / Lesson Text) */}
        <aside className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 lg:sticky lg:top-24">
          <div
            className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
            role="tablist"
            aria-label="Reference panel"
          >
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === 'progress'}
              onClick={() => setPanelTab('progress')}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                panelTab === 'progress'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Session progress
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === 'lesson'}
              onClick={() => setPanelTab('lesson')}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                panelTab === 'lesson'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Lesson text
            </button>
          </div>

          {panelTab === 'progress' ? (
            <div className="mt-5 space-y-6">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span className="font-medium text-slate-900">5-question check</span>
                  <span className="font-mono tabular-nums">{questionNumber}/5</span>
                </div>
                <div className="mt-2.5 grid grid-cols-5 gap-1.5" aria-label={`Question ${questionNumber} of 5`}>
                  {[1, 2, 3, 4, 5].map((num) => {
                    const completed = num < questionNumber || hasReport;
                    const active = num === questionNumber && !hasReport;
                    return (
                      <div
                        key={num}
                        className={`flex h-9 items-center justify-center rounded-md border font-mono text-xs tabular-nums transition-colors ${
                          completed
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : active
                              ? 'border-emerald-700 bg-emerald-50 text-emerald-900 font-medium'
                              : 'border-slate-200 bg-slate-50 text-slate-500'
                        }`}
                      >
                        {completed ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : num}
                      </div>
                    );
                  })}
                </div>
                {questionNumber > 0 && attemptOnCurrentQuestion === 1 && !hasReport && (
                  <p className="mt-2 text-xs text-amber-800">
                    Try 1 used · One more try before Maya explains simply.
                  </p>
                )}
              </div>

              <div className="border-t border-slate-100 pt-5">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span className="font-medium text-slate-900">Lesson concepts</span>
                  <span className="font-mono tabular-nums">{conceptPercent}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-700 transition-all duration-300"
                    style={{ width: `${conceptPercent}%` }}
                  />
                </div>

                {totalConcepts === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">
                    Key concepts from your lesson will appear once the session starts.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100 text-sm">
                    {coveredPoints.map((pt) => (
                      <li key={`covered-${pt}`} className="flex items-start gap-2.5 py-2">
                        <Check
                          className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700"
                          aria-hidden="true"
                        />
                        <span className="text-slate-900">{pt}</span>
                      </li>
                    ))}
                    {pendingPoints.map((pt) => (
                      <li key={`pending-${pt}`} className="flex items-start gap-2.5 py-2">
                        <span
                          aria-hidden="true"
                          className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300 ml-1.5 mr-1"
                        />
                        <span className="text-slate-500">{pt}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-500">
                Tip: Type <span className="font-mono text-slate-800">report</span> anytime to finish early and view your score out of 10.
              </div>
            </div>
          ) : (
            <div className="mt-4 max-h-[62vh] overflow-y-auto pr-1">
              <p className="text-xs text-slate-500 mb-3">
                Maya checks your explanations strictly against this text:
              </p>
              <div className="text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
                {lesson.lessonText}
              </div>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
