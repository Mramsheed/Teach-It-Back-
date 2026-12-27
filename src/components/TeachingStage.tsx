import { ChangeEvent, FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileAudio,
  FileText,
  HelpCircle,
  Languages,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  Send,
  Square,
  Volume2,
} from 'lucide-react';
import { ChatMessage, LessonConfig } from '../types';
import { getTextDir } from '../data/languages';
import { translateBatch, translateText } from '../lib/translate';
import { LanguagePicker } from './LanguagePicker';
import { ConnectServerNotice } from './ConnectServerNotice';
import { useLiveTranscription } from '../hooks/useLiveTranscription';
import {
  MayaReactionAvatar,
  deriveMayaMood,
  getMayaMoodMeta,
} from './MayaReactionAvatar';

const ENCOURAGEMENT_EMOJIS = [
  { emoji: '👏', label: 'Great job' },
  { emoji: '🌟', label: 'Gold star' },
  { emoji: '💡', label: 'Good question' },
  { emoji: '🙌', label: 'High five' },
  { emoji: '❤️', label: 'Keep going' },
] as const;

interface FloatingBurst {
  id: number;
  messageId: string;
  emoji: string;
  driftX: number;
}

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
  onPlayMessage: (
    message: ChatMessage,
    override?: { text: string; language: string; playKey?: string }
  ) => void;
  onStopAudio: () => void;
  playbackRate: number;
  onChangePlaybackRate: (rate: number) => void;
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
  playbackRate,
  onChangePlaybackRate,
  onViewReport,
  onTranscribeFile,
}: TeachingStageProps) {
  const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;
  const isAiTeacher = lesson.studyMode !== 'teach_back';
  const [draft, setDraft] = useState('');
  const [panelTab, setPanelTab] = useState<'progress' | 'lesson' | 'transcript'>('progress');
  const [avatarBroken, setAvatarBroken] = useState(false);

  const latestMayaMessage = [...messages].reverse().find((m) => m.role === 'student');
  const liveMayaMood = deriveMayaMood(latestMayaMessage, isThinking || isGeneratingReport);
  const liveMayaMoodMeta = getMayaMoodMeta(liveMayaMood, isAiTeacher);
  const [micError, setMicError] = useState<string | null>(null);
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const [reactions, setReactions] = useState<Record<string, Record<string, number>>>({});
  const [floatingBursts, setFloatingBursts] = useState<FloatingBurst[]>([]);
  const [reactionStatus, setReactionStatus] = useState('');

  // Translation & Transcript state
  const [translateTarget, setTranslateTarget] = useState(() =>
    (lesson.language || 'English').trim().toLowerCase() === 'english' ? 'Spanish' : 'English'
  );
  const [msgTranslations, setMsgTranslations] = useState<
    Record<string, { lang: string; text: string; visible: boolean }>
  >({});
  const [translatingMsgId, setTranslatingMsgId] = useState<string | null>(null);
  const [translationError, setTranslationError] = useState<string | null>(null);
  const [lessonTranslation, setLessonTranslation] = useState<{
    lang: string;
    text: string;
    visible: boolean;
  } | null>(null);
  const [translatingLesson, setTranslatingLesson] = useState(false);
  const [translatingTranscript, setTranslatingTranscript] = useState(false);
  const [copiedTranscript, setCopiedTranscript] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const burstSeqRef = useRef(0);
  const burstTimersRef = useRef<number[]>([]);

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

  useEffect(() => {
    if (messages.length === 0) {
      setReactions({});
      setFloatingBursts([]);
      setReactionStatus('');
      setMsgTranslations({});
      setTranslationError(null);
    }
  }, [messages.length]);

  useEffect(() => {
    setLessonTranslation(null);
  }, [lesson.lessonText]);

  useEffect(() => {
    const timers = burstTimersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const handleTranslateMessage = async (msg: ChatMessage) => {
    setTranslationError(null);
    const existing = msgTranslations[msg.id];
    if (existing && existing.lang === translateTarget) {
      setMsgTranslations((prev) => ({
        ...prev,
        [msg.id]: { ...existing, visible: !existing.visible },
      }));
      return;
    }
    setTranslatingMsgId(msg.id);
    try {
      const result = await translateText(msg.text, translateTarget, 'auto');
      setMsgTranslations((prev) => ({
        ...prev,
        [msg.id]: {
          lang: translateTarget,
          text: result.translatedText,
          visible: true,
        },
      }));
    } catch (err) {
      setTranslationError(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setTranslatingMsgId(null);
    }
  };

  const handleTranslateLessonPanel = async () => {
    setTranslationError(null);
    if (lessonTranslation && lessonTranslation.lang === translateTarget) {
      setLessonTranslation({
        ...lessonTranslation,
        visible: !lessonTranslation.visible,
      });
      return;
    }
    setTranslatingLesson(true);
    try {
      const result = await translateText(lesson.lessonText, translateTarget, 'auto');
      setLessonTranslation({
        lang: translateTarget,
        text: result.translatedText,
        visible: true,
      });
    } catch (err) {
      setTranslationError(err instanceof Error ? err.message : 'Could not translate lesson text.');
    } finally {
      setTranslatingLesson(false);
    }
  };

  const handleTranslateAllTranscript = async () => {
    if (messages.length === 0) return;
    setTranslationError(null);
    setTranslatingTranscript(true);
    try {
      const result = await translateBatch(
        messages.map((m) => m.text),
        translateTarget,
        'auto'
      );
      setMsgTranslations((prev) => {
        const next = { ...prev };
        messages.forEach((m, idx) => {
          const translated = result.translations[idx];
          if (translated) {
            next[m.id] = { lang: translateTarget, text: translated, visible: true };
          }
        });
        return next;
      });
    } catch (err) {
      setTranslationError(err instanceof Error ? err.message : 'Could not translate transcript.');
    } finally {
      setTranslatingTranscript(false);
    }
  };

  const formatTranscriptTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  const buildPlainTranscript = () => {
    const header = [
      `Teach It Back Transcript — ${lesson.topic}`,
      `Class: ${lesson.studentClass || '—'} · Subject: ${lesson.subject || '—'} · Language: ${lesson.language || 'English'}`,
      `Exported: ${new Date().toLocaleString()}`,
      '',
    ];
    const body = messages.map((m) => {
      const speaker =
        m.role === 'student'
          ? isAiTeacher
            ? 'Maya (AI Teacher)'
            : 'Maya (Student)'
          : isAiTeacher
            ? 'You (Student)'
            : 'You (Teacher)';
      const time = formatTranscriptTime(m.timestamp);
      const tr = msgTranslations[m.id];
      const base = `[${time}] ${speaker}: ${m.text}`;
      return tr?.visible && tr.text ? `${base}\n    (${tr.lang}): ${tr.text}` : base;
    });
    return [...header, ...body].join('\n');
  };

  const handleCopyTranscript = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainTranscript());
      setCopiedTranscript(true);
      window.setTimeout(() => setCopiedTranscript(false), 2000);
    } catch {
      setCopiedTranscript(false);
    }
  };

  const handleDownloadTranscript = () => {
    const blob = new Blob([buildPlainTranscript()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = (lesson.topic || 'lesson').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
    a.href = url;
    a.download = `teach-it-back-transcript-${slug}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSendReaction = (messageId: string, emoji: string, label: string) => {
    setReactions((prev) => {
      const msgMap = prev[messageId] || {};
      return {
        ...prev,
        [messageId]: {
          ...msgMap,
          [emoji]: (msgMap[emoji] || 0) + 1,
        },
      };
    });

    const burstId = ++burstSeqRef.current;
    const driftX = (burstSeqRef.current % 2 === 0 ? 1 : -1) * (10 + (burstSeqRef.current % 3) * 8);
    setFloatingBursts((prev) => [...prev.slice(-14), { id: burstId, messageId, emoji, driftX }]);
    setReactionStatus(`Sent ${label} (${emoji}) encouragement to Maya`);

    const timer = window.setTimeout(() => {
      setFloatingBursts((prev) => prev.filter((b) => b.id !== burstId));
    }, 950);
    burstTimersRef.current.push(timer);
  };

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
    <main className="mx-auto max-w-6xl px-3.5 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Main Dialogue & Voice Composer */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-8 min-h-[540px] lg:h-[calc(100vh-7.5rem)]">
          {/* Session context strip (zero pills, inline typographic metadata) */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 sm:px-6">
            <div className="min-w-0">
              <h1 className="font-display text-lg font-semibold text-slate-900 truncate">
                {lesson.topic}
              </h1>
              <p className="text-xs text-slate-500 truncate">
                Class {lesson.studentClass || '—'} · {lesson.subject || '—'} ·{' '}
                {lesson.language || 'English'} ·{' '}
                {isAiTeacher ? 'Maya is your AI teacher' : 'You are teaching Maya'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="flex items-center gap-1.5">
                <span className="hidden sm:inline text-[11px] text-slate-400">Translate:</span>
                <LanguagePicker
                  value={translateTarget}
                  onChange={setTranslateTarget}
                  compact
                  align="right"
                  ariaLabel="Translation target language"
                />
              </div>
              <div
                role="group"
                aria-label="Voice playback speed"
                className="inline-flex items-center rounded-lg border border-[#d5dfd9] bg-slate-50 p-0.5"
              >
                {SPEED_OPTIONS.map((rate) => {
                  const active = playbackRate === rate;
                  return (
                    <button
                      key={rate}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangePlaybackRate(rate)}
                      className={`rounded-md px-1.5 py-1 font-mono text-[11px] tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-emerald-700 text-white font-medium shadow-xs'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                      }`}
                    >
                      {rate}×
                    </button>
                  );
                })}
              </div>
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
            {messages.length === 0 && !isThinking && (
              <p className="py-12 text-center text-sm text-slate-500">
                No conversation transcript is saved for this session yet. Type below to start teaching {lesson.topic}.
              </p>
            )}
            <AnimatePresence initial={false} mode="popLayout">
              {messages.map((msg) => {
                const isStudent = msg.role === 'student';
                const isPlaying = playingMessageId === msg.id;
                const isLoadingAudio = loadingAudioId === msg.id;

                return (
                  <motion.article
                    key={msg.id}
                    layout="position"
                    initial={{
                      opacity: 0,
                      y: 16,
                      x: isStudent ? -14 : 14,
                      scale: 0.94,
                    }}
                    animate={{
                      opacity: 1,
                      y: 0,
                      x: 0,
                      scale: 1,
                    }}
                    exit={{
                      opacity: 0,
                      scale: 0.96,
                      transition: { duration: 0.14 },
                    }}
                    transition={{
                      type: 'spring',
                      stiffness: isStudent ? 390 : 440,
                      damping: isStudent ? 26 : 30,
                      mass: isStudent ? 0.85 : 0.75,
                    }}
                    className={`group flex gap-3.5 will-change-transform ${
                      isStudent ? 'items-start' : 'flex-row-reverse items-start'
                    }`}
                  >
                    {isStudent ? (
                      <MayaReactionAvatar
                        mood={deriveMayaMood(msg, false)}
                        size="sm"
                        avatarBroken={avatarBroken}
                        onImageError={() => setAvatarBroken(true)}
                        className="mt-0.5"
                      />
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
                          {isStudent
                            ? isAiTeacher
                              ? 'Maya (AI Teacher)'
                              : 'Maya'
                            : isAiTeacher
                              ? 'You (Student)'
                              : 'Teacher'}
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
                          <span>{isAiTeacher ? '· Lesson overview' : '· Ready to learn'}</span>
                        )}
                      </div>

                      <div className={isStudent ? 'relative' : ''}>
                        <motion.div
                          initial={{ scale: 0.96 }}
                          animate={{ scale: 1 }}
                          transition={{
                            type: 'spring',
                            stiffness: 450,
                            damping: 26,
                            delay: isStudent ? 0.04 : 0,
                          }}
                          className={`rounded-xl px-4 py-3 text-[15px] leading-relaxed ${
                            isStudent
                              ? 'origin-top-left bg-slate-50 text-slate-900 border border-slate-200'
                              : 'origin-top-right bg-emerald-700 text-white'
                          }`}
                        >
                          <p
                            dir={getTextDir(msg.text, lesson.language)}
                            className="whitespace-pre-wrap"
                          >
                            {msg.text}
                          </p>
                          {msgTranslations[msg.id]?.visible && (() => {
                            const tr = msgTranslations[msg.id];
                            const trPlayKey = `${msg.id}::tr`;
                            const isTrLoading = loadingAudioId === trPlayKey;
                            const isTrPlaying = playingMessageId === trPlayKey;
                            return (
                              <div
                                dir={getTextDir(tr.text, tr.lang)}
                                className={`mt-2.5 border-t pt-2 text-sm leading-relaxed ${
                                  isStudent
                                    ? 'border-slate-200/90 text-slate-700'
                                    : 'border-white/25 text-emerald-50'
                                }`}
                              >
                                <div className="mb-1 flex items-center justify-between gap-2">
                                  <p className={`text-[10px] font-semibold uppercase tracking-wide ${isStudent ? 'text-emerald-800' : 'text-emerald-100'}`}>
                                    {tr.lang}
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      isTrPlaying
                                        ? onStopAudio()
                                        : onPlayMessage(msg, {
                                            text: tr.text,
                                            language: tr.lang,
                                            playKey: trPlayKey,
                                          })
                                    }
                                    disabled={isTrLoading}
                                    aria-label={
                                      isTrPlaying
                                        ? `Stop ${tr.lang} voice`
                                        : `Listen in ${tr.lang}`
                                    }
                                    className={`no-print inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 ${
                                      isStudent
                                        ? 'text-emerald-800 hover:bg-emerald-50'
                                        : 'text-emerald-50 hover:bg-white/15'
                                    }`}
                                  >
                                    {isTrLoading ? (
                                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                    ) : isTrPlaying ? (
                                      <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                    ) : (
                                      <Volume2 className="h-3 w-3" aria-hidden="true" />
                                    )}
                                    <span>
                                      {isTrLoading
                                        ? 'Loading…'
                                        : isTrPlaying
                                          ? `Stop · ${playbackRate}×`
                                          : 'Listen'}
                                    </span>
                                  </button>
                                </div>
                                <p className="whitespace-pre-wrap">{tr.text}</p>
                              </div>
                            );
                          })()}
                        </motion.div>

                        {isStudent && (
                          <>
                            {/* Floating encouragement burst emojis */}
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute -top-2 right-6 z-20"
                            >
                              <AnimatePresence>
                                {floatingBursts
                                  .filter((b) => b.messageId === msg.id)
                                  .map((burst) => (
                                    <motion.span
                                      key={burst.id}
                                      initial={{ opacity: 0, y: 8, x: 0, scale: 0.55 }}
                                      animate={{
                                        opacity: [0, 1, 1, 0],
                                        y: -58,
                                        x: burst.driftX,
                                        scale: [0.55, 1.35, 1.1, 0.9],
                                        rotate: [0, burst.driftX > 0 ? 12 : -12, 0],
                                      }}
                                      exit={{ opacity: 0 }}
                                      transition={{
                                        duration: 0.88,
                                        ease: [0.22, 1, 0.36, 1],
                                      }}
                                      className="absolute text-xl select-none"
                                    >
                                      {burst.emoji}
                                    </motion.span>
                                  ))}
                              </AnimatePresence>
                            </div>

                            {/* Floating quick emoji reaction buttons */}
                            <div
                              role="group"
                              aria-label="Send quick encouragement to Maya"
                              className="no-print mt-1.5 sm:mt-0 sm:absolute sm:-bottom-3.5 sm:right-2 inline-flex items-center gap-0.5 rounded-full border border-[#d5dfd9] bg-white/95 px-1.5 py-0.5 shadow-sm backdrop-blur-xs transition-opacity duration-150 sm:opacity-70 group-hover:opacity-100 group-focus-within:opacity-100 z-10"
                            >
                              {ENCOURAGEMENT_EMOJIS.map(({ emoji, label }) => (
                                <motion.button
                                  key={emoji}
                                  type="button"
                                  title={label}
                                  aria-label={`React with ${label}`}
                                  whileHover={{ scale: 1.24, y: -2 }}
                                  whileTap={{ scale: 0.86 }}
                                  transition={{
                                    type: 'spring',
                                    stiffness: 520,
                                    damping: 20,
                                  }}
                                  onClick={() => handleSendReaction(msg.id, emoji, label)}
                                  className="flex h-6 w-6 items-center justify-center rounded-full text-sm leading-none hover:bg-emerald-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-700"
                                >
                                  <span aria-hidden="true">{emoji}</span>
                                </motion.button>
                              ))}
                            </div>
                          </>
                        )}
                      </div>

                      {isStudent && msg.notInLesson && (
                        <motion.div
                          initial={{ opacity: 0, y: 8, scale: 0.97 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{
                            type: 'spring',
                            stiffness: 380,
                            damping: 28,
                            delay: 0.1,
                          }}
                          className="mt-5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900"
                        >
                          <AlertTriangle
                            className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-700"
                            aria-hidden="true"
                          />
                          <span>
                            <span className="font-semibold">Not in lesson text:</span>{' '}
                            {msg.notInLessonNote ||
                              'This detail is outside the provided textbook passage.'}
                          </span>
                        </motion.div>
                      )}

                      {isStudent ? (
                        <div className={`${msg.notInLesson ? 'mt-1.5' : 'mt-2.5 sm:mt-4'} flex flex-wrap items-center gap-3`}>
                          <button
                            type="button"
                            onClick={() => (isPlaying ? onStopAudio() : onPlayMessage(msg))}
                            disabled={isLoadingAudio}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 cursor-pointer disabled:opacity-50"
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
                                  ? `Stop · ${playbackRate}×`
                                  : 'Listen'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleTranslateMessage(msg)}
                            disabled={translatingMsgId === msg.id}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition-colors hover:text-emerald-800 cursor-pointer disabled:opacity-50"
                          >
                            {translatingMsgId === msg.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <Languages className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {msgTranslations[msg.id]?.lang === translateTarget &&
                              msgTranslations[msg.id]?.visible
                                ? 'Hide'
                                : translateTarget}
                            </span>
                          </button>

                          {Object.entries(reactions[msg.id] || {}).length > 0 && (
                            <div className="inline-flex flex-wrap items-center gap-1">
                              {Object.entries(reactions[msg.id] || {}).map(([emoji, count]) => {
                                const meta = ENCOURAGEMENT_EMOJIS.find((e) => e.emoji === emoji);
                                return (
                                  <motion.button
                                    key={`${emoji}-${count}`}
                                    type="button"
                                    initial={{ scale: 0.75 }}
                                    animate={{ scale: 1 }}
                                    whileTap={{ scale: 0.9 }}
                                    transition={{ type: 'spring', stiffness: 520, damping: 18 }}
                                    onClick={() =>
                                      handleSendReaction(msg.id, emoji, meta?.label || 'Encouragement')
                                    }
                                    aria-label={`${meta?.label || 'Encouragement'} (${count})`}
                                    className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/80 px-2 py-0.5 text-[11px] font-medium text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                                  >
                                    <span aria-hidden="true">{emoji}</span>
                                    <span className="font-mono tabular-nums">{count}</span>
                                  </motion.button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="mt-1 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleTranslateMessage(msg)}
                            disabled={translatingMsgId === msg.id}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 transition-colors hover:text-emerald-800 cursor-pointer disabled:opacity-50"
                          >
                            {translatingMsgId === msg.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <Languages className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>
                              {msgTranslations[msg.id]?.lang === translateTarget &&
                              msgTranslations[msg.id]?.visible
                                ? 'Hide translation'
                                : `Translate to ${translateTarget}`}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.article>
                );
              })}

              {(isThinking || isGeneratingReport) && (
                <motion.div
                  key="maya-thinking"
                  layout="position"
                  initial={{ opacity: 0, y: 12, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.95, transition: { duration: 0.14 } }}
                  transition={{ type: 'spring', stiffness: 400, damping: 28, mass: 0.8 }}
                  className="flex items-start gap-3.5"
                >
                  <MayaReactionAvatar
                    mood="thinking"
                    size="sm"
                    avatarBroken={avatarBroken}
                    onImageError={() => setAvatarBroken(true)}
                    interactive={false}
                  />
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 inline-flex items-center gap-2.5">
                    <span className="inline-flex items-center gap-1" aria-hidden="true">
                      {[0, 0.14, 0.28].map((delay, i) => (
                        <motion.span
                          key={i}
                          animate={{ y: [0, -4, 0] }}
                          transition={{
                            duration: 0.72,
                            repeat: Infinity,
                            ease: 'easeInOut',
                            delay,
                          }}
                          className="h-1.5 w-1.5 rounded-full bg-emerald-700"
                        />
                      ))}
                    </span>
                    <span>
                      {isGeneratingReport
                        ? 'Preparing your teaching report…'
                        : 'Maya is thinking…'}
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <span role="status" aria-live="polite" className="sr-only">
              {reactionStatus}
            </span>
            <div ref={scrollEndRef} />
          </div>

          {/* Error alerts */}
          {(error || micError || translationError) && (
            <div className="mx-4 mb-2 sm:mx-6">
              <ConnectServerNotice message={micError || translationError || error || ''} />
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
              dir={getTextDir(draft, lesson.language)}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={busy}
              rows={3}
              placeholder={
                isAiTeacher
                  ? questionNumber === 0
                    ? `Ask Maya a question about ${lesson.topic} or say "ready" for Question 1…`
                    : 'Type your answer, ask for clarity, speak aloud, or type "report"…'
                  : questionNumber === 0
                    ? `Explain ${lesson.topic} in ${lesson.language || 'your language'}, or tap Speak…`
                    : 'Type your answer, speak aloud, or type "report" to finish…'
              }
              aria-label={isAiTeacher ? 'Your question or answer' : 'Your explanation'}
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
                  onClick={() => {
                    if (isListening || isConnecting) stopMic();
                    onRequestReport();
                  }}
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
          {/* Live expressive companion reaction strip */}
          <div className="mb-4 flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2.5">
            <MayaReactionAvatar
              mood={liveMayaMood}
              size="lg"
              avatarBroken={avatarBroken}
              onImageError={() => setAvatarBroken(true)}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-sm font-semibold text-slate-900 truncate">
                  {isAiTeacher ? 'Maya · AI Teacher' : 'Maya · Student'}
                </p>
                <span className={`text-[11px] font-medium whitespace-nowrap ${liveMayaMoodMeta.captionClass}`}>
                  {liveMayaMoodMeta.label}
                </span>
              </div>
              <motion.p
                key={`${liveMayaMood}-${liveMayaMoodMeta.caption}`}
                initial={{ opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="mt-0.5 text-xs text-slate-600 truncate"
              >
                {liveMayaMoodMeta.caption}
              </motion.p>
            </div>
          </div>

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
              className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                panelTab === 'progress'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Progress
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === 'transcript'}
              onClick={() => setPanelTab('transcript')}
              className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                panelTab === 'transcript'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Transcript
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === 'lesson'}
              onClick={() => setPanelTab('lesson')}
              className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                panelTab === 'lesson'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Lesson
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
          ) : panelTab === 'transcript' ? (
            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <p className="text-xs text-slate-500">
                  {messages.length} {messages.length === 1 ? 'line' : 'lines'}
                  {isListening ? ' · Live' : ''}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={messages.length === 0 || translatingTranscript}
                    onClick={handleTranslateAllTranscript}
                    className="inline-flex items-center gap-1 rounded-md border border-[#d5dfd9] bg-white px-2 py-1 text-[11px] font-medium text-[#10241c] hover:bg-emerald-50 cursor-pointer disabled:opacity-50"
                  >
                    {translatingTranscript ? (
                      <Loader2 className="h-3 w-3 animate-spin text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Languages className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                    )}
                    <span>Translate all</span>
                  </button>
                  <button
                    type="button"
                    disabled={messages.length === 0}
                    onClick={handleCopyTranscript}
                    title="Copy transcript"
                    className="inline-flex items-center gap-1 rounded-md border border-[#d5dfd9] bg-white px-2 py-1 text-[11px] font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    {copiedTranscript ? (
                      <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{copiedTranscript ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={messages.length === 0}
                    onClick={handleDownloadTranscript}
                    title="Download transcript as .txt"
                    className="inline-flex items-center gap-1 rounded-md border border-[#d5dfd9] bg-white px-2 py-1 text-[11px] font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    <span>.txt</span>
                  </button>
                </div>
              </div>

              <div className="mt-3 max-h-[58vh] overflow-y-auto space-y-3 pr-1">
                {messages.length === 0 && !interimText ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    The full session transcript will build here automatically as you teach.
                  </p>
                ) : (
                  <>
                    {messages.map((m) => {
                      const tr = msgTranslations[m.id];
                      return (
                        <div key={`tr-${m.id}`} className="border-b border-slate-100 pb-2.5 last:border-b-0">
                          <div className="flex items-baseline justify-between gap-2 text-[11px]">
                            <span
                              className={`font-semibold ${
                                m.role === 'student' ? 'text-emerald-800' : 'text-slate-900'
                              }`}
                            >
                              {m.role === 'student' ? 'Maya' : 'You'}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                              {formatTranscriptTime(m.timestamp)}
                            </span>
                          </div>
                          <p
                            dir={getTextDir(m.text, lesson.language)}
                            className="mt-1 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap"
                          >
                            {m.text}
                          </p>
                          {tr?.visible && (
                            <p
                              dir={getTextDir(tr.text, tr.lang)}
                              className="mt-1 rounded bg-emerald-50/70 px-2 py-1 text-[11px] leading-relaxed text-emerald-950 whitespace-pre-wrap"
                            >
                              <span className="font-semibold">{tr.lang}:</span> {tr.text}
                            </p>
                          )}
                        </div>
                      );
                    })}
                    {interimText && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                          Live mic draft
                        </p>
                        <p
                          dir={getTextDir(interimText, lesson.language)}
                          className="mt-0.5 text-xs italic text-emerald-900"
                        >
                          {interimText}
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-4 max-h-[62vh] overflow-y-auto pr-1">
              <div className="flex items-center justify-between gap-2 mb-3">
                <p className="text-xs text-slate-500">
                  Checked strictly against this text:
                </p>
                <button
                  type="button"
                  disabled={translatingLesson}
                  onClick={handleTranslateLessonPanel}
                  className="inline-flex items-center gap-1 rounded-md border border-[#d5dfd9] bg-white px-2 py-1 text-[11px] font-medium text-[#10241c] hover:bg-emerald-50 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  {translatingLesson ? (
                    <Loader2 className="h-3 w-3 animate-spin text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Languages className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                  )}
                  <span>
                    {lessonTranslation?.lang === translateTarget && lessonTranslation.visible
                      ? 'Original'
                      : translateTarget}
                  </span>
                </button>
              </div>
              <div
                dir={getTextDir(
                  lessonTranslation?.visible && lessonTranslation.lang === translateTarget
                    ? lessonTranslation.text
                    : lesson.lessonText,
                  lessonTranslation?.visible && lessonTranslation.lang === translateTarget
                    ? lessonTranslation.lang
                    : lesson.language
                )}
                className="text-sm leading-relaxed text-slate-700 whitespace-pre-wrap"
              >
                {lessonTranslation?.visible && lessonTranslation.lang === translateTarget
                  ? lessonTranslation.text
                  : lesson.lessonText}
              </div>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
