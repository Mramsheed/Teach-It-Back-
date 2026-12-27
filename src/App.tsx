import { useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  AppView,
  ChatMessage,
  CoachNote,
  LessonConfig,
  SessionRecord,
  StudyKit,
  TeachingReport,
  TutorTurnResponse,
} from './types';
import { DEFAULT_LESSON } from './data/sampleLessons';
import { Header } from './components/Header';
import { LessonSetupView } from './components/LessonSetupView';
import { TeachingStage } from './components/TeachingStage';
import { ReportView } from './components/ReportView';
import { ProgressView } from './components/ProgressView';
import { ChatView } from './components/ChatView';
import { AuthModal } from './components/AuthModal';
import { StudyKitModal } from './components/StudyKitModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { auth, testConnection } from './lib/firebase';
import { subscribeFriendRequests } from './lib/socialChat';
import { translateText } from './lib/translate';
import { apiUrl, readApiJson } from './lib/api';
import {
  deleteCloudLesson,
  deleteCloudSession,
  ensureDefaultSubscription,
  ensureUserProfile,
  fetchCloudLessons,
  fetchCloudSessions,
  saveCloudLesson,
  saveCloudSession,
  updateDailyGoal,
} from './lib/cloudSync';

const STORAGE_HISTORY_KEY = 'teach_it_back_history_v1';
const STORAGE_LESSON_KEY = 'teach_it_back_lesson_v1';
const STORAGE_LIBRARY_KEY = 'teach_it_back_library_v1';
const STORAGE_GOAL_KEY = 'teach_it_back_goal_v1';

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isValidLessonConfig(val: unknown): val is LessonConfig {
  if (!val || typeof val !== 'object') return false;
  const item = val as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.topic === 'string' &&
    typeof item.lessonText === 'string' &&
    item.lessonText.trim().length > 0
  );
}

function isValidSessionRecord(val: unknown): val is SessionRecord {
  if (!val || typeof val !== 'object') return false;
  const item = val as Record<string, unknown>;
  const report = item.report as Record<string, unknown> | undefined;
  return (
    typeof item.id === 'string' &&
    typeof item.createdAt === 'string' &&
    isValidLessonConfig(item.lesson) &&
    Boolean(report && typeof report === 'object' && typeof report.score === 'number')
  );
}

function normalizeSessionRecord(rec: SessionRecord): SessionRecord {
  return {
    ...rec,
    messages: Array.isArray(rec.messages) ? rec.messages : [],
    coveredPoints: Array.isArray(rec.coveredPoints) ? rec.coveredPoints : [],
    pendingPoints: Array.isArray(rec.pendingPoints) ? rec.pendingPoints : [],
    report: {
      score: Math.max(0, Math.min(10, Math.round(Number(rec.report.score) || 0))),
      summary: String(rec.report.summary ?? ''),
      explainedWell: Array.isArray(rec.report.explainedWell) ? rec.report.explainedWell : [],
      wrongOrMissing: Array.isArray(rec.report.wrongOrMissing) ? rec.report.wrongOrMissing : [],
      toRevise: Array.isArray(rec.report.toRevise) ? rec.report.toRevise : [],
      outsideLessonNotes: Array.isArray(rec.report.outsideLessonNotes)
        ? rec.report.outsideLessonNotes
        : [],
    },
  };
}

function loadHistory(): SessionRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(isValidSessionRecord).map(normalizeSessionRecord)
      : [];
  } catch {
    return [];
  }
}

function loadSavedLesson(): LessonConfig {
  try {
    const raw = localStorage.getItem(STORAGE_LESSON_KEY);
    if (!raw) return DEFAULT_LESSON;
    const parsed = JSON.parse(raw) as LessonConfig;
    if (parsed && typeof parsed.lessonText === 'string' && parsed.lessonText.trim()) {
      return parsed;
    }
    return DEFAULT_LESSON;
  } catch {
    return DEFAULT_LESSON;
  }
}

function loadLibrary(): LessonConfig[] {
  try {
    const raw = localStorage.getItem(STORAGE_LIBRARY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isValidLessonConfig) : [];
  } catch {
    return [];
  }
}

function loadDailyGoal(): number {
  try {
    const raw = Number(localStorage.getItem(STORAGE_GOAL_KEY));
    return raw >= 1 && raw <= 20 ? Math.round(raw) : 2;
  } catch {
    return 2;
  }
}

function mergeSessions(local: SessionRecord[], cloud: SessionRecord[]): SessionRecord[] {
  const map = new Map<string, SessionRecord>();
  cloud.forEach((rec) => map.set(rec.id, { ...rec, syncedToCloud: true }));
  local.forEach((rec) => {
    const existing = map.get(rec.id);
    if (!existing) {
      map.set(rec.id, rec);
    } else {
      map.set(rec.id, {
        ...existing,
        messages: rec.messages.length > 0 ? rec.messages : existing.messages,
        syncedToCloud: true,
      });
    }
  });
  return Array.from(map.values())
    .sort((a, b) => {
      const tb = new Date(b.createdAt).getTime();
      const ta = new Date(a.createdAt).getTime();
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    })
    .slice(0, 80);
}

function mergeLessons(local: LessonConfig[], cloud: LessonConfig[]): LessonConfig[] {
  const map = new Map<string, LessonConfig>();
  cloud.forEach((l) => map.set(l.id, { ...l, isSaved: true, syncedToCloud: true }));
  local.forEach((l) => {
    if (!map.has(l.id)) map.set(l.id, { ...l, isSaved: true });
  });
  return Array.from(map.values()).slice(0, 40);
}

async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read audio file.'));
    reader.readAsDataURL(file);
  });
}

function AppContent() {
  const [view, setView] = useState<AppView>('setup');
  const [lesson, setLesson] = useState<LessonConfig>(() => loadSavedLesson());
  const [savedLessons, setSavedLessons] = useState<LessonConfig[]>(() => loadLibrary());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [questionNumber, setQuestionNumber] = useState(0);
  const [attemptOnCurrentQuestion, setAttemptOnCurrentQuestion] = useState(0);
  const [coveredPoints, setCoveredPoints] = useState<string[]>([]);
  const [pendingPoints, setPendingPoints] = useState<string[]>([]);
  const [report, setReport] = useState<TeachingReport | null>(null);
  const [activeReportMeta, setActiveReportMeta] = useState<{
    durationSeconds?: number;
    coveredCount?: number;
    syncedToCloud?: boolean;
  }>({});
  const [history, setHistory] = useState<SessionRecord[]>(() => loadHistory());
  const [dailyGoal, setDailyGoal] = useState<number>(() => loadDailyGoal());

  // Auth & Cloud Sync state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedLabel, setLastSyncedLabel] = useState<string | null>(null);
  const [pendingRequestsCount, setPendingRequestsCount] = useState(0);

  // Study session timer
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const elapsedSecondsRef = useRef(0);
  elapsedSecondsRef.current = elapsedSeconds;
  const sessionStartMsRef = useRef<number | null>(null);

  const [isStarting, setIsStarting] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [isGeneratingLesson, setIsGeneratingLesson] = useState(false);
  const [isExtractingPhoto, setIsExtractingPhoto] = useState(false);
  const [isTranslatingLesson, setIsTranslatingLesson] = useState(false);
  const [studyKitOpen, setStudyKitOpen] = useState(false);
  const [studyKit, setStudyKit] = useState<StudyKit | null>(null);
  const [isLoadingStudyKit, setIsLoadingStudyKit] = useState(false);
  const [studyKitError, setStudyKitError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  const historyRef = useRef(history);
  const savedLessonsRef = useRef(savedLessons);
  historyRef.current = history;
  savedLessonsRef.current = savedLessons;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Validate Firestore connectivity once at startup
  useEffect(() => {
    testConnection();
  }, []);

  // Persist local storage automatically
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LESSON_KEY, JSON.stringify(lesson));
    } catch {
      // Ignore storage quota errors
    }
  }, [lesson]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LIBRARY_KEY, JSON.stringify(savedLessons));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedLessons]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_GOAL_KEY, String(dailyGoal));
    } catch {
      // Ignore storage quota errors
    }
  }, [dailyGoal]);

  // Live session timer while actively teaching
  useEffect(() => {
    if (view !== 'session' || messages.length === 0 || report !== null) return;
    if (!sessionStartMsRef.current) {
      sessionStartMsRef.current = Date.now() - elapsedSecondsRef.current * 1000;
    }
    const id = window.setInterval(() => {
      if (sessionStartMsRef.current) {
        setElapsedSeconds(
          Math.max(0, Math.floor((Date.now() - sessionStartMsRef.current) / 1000))
        );
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [view, messages.length, report]);

  const syncWithCloud = useCallback(
    async (targetUser: User, quiet = false) => {
      setIsSyncing(true);
      try {
        const profile = await ensureUserProfile(targetUser);
        setDailyGoal(profile.dailyGoal);

        // Silently ensure hidden subscription record exists in Firestore
        try {
          await ensureDefaultSubscription(targetUser.uid);
        } catch (subErr) {
          console.warn('Subscription initialization skipped:', subErr);
        }

        const [cloudSessions, cloudLessons] = await Promise.all([
          fetchCloudSessions(targetUser.uid),
          fetchCloudLessons(targetUser.uid),
        ]);

        // Upload any local-only sessions created before sign-in
        const cloudSessionIds = new Set(cloudSessions.map((s) => s.id));
        const localOnlySessions = historyRef.current.filter(
          (s) => !cloudSessionIds.has(s.id) && !s.syncedToCloud
        );
        const uploadedSessionIds = new Set<string>();
        for (const rec of localOnlySessions.slice(0, 20)) {
          try {
            await saveCloudSession(targetUser.uid, rec);
            uploadedSessionIds.add(rec.id);
          } catch (err) {
            console.warn('Skipped session upload during sync:', rec.id, err);
          }
        }

        // Upload any local-only saved lessons
        const cloudLessonIds = new Set(cloudLessons.map((l) => l.id));
        const localOnlyLessons = savedLessonsRef.current.filter(
          (l) => !cloudLessonIds.has(l.id) && !l.syncedToCloud
        );
        const uploadedLessonIds = new Set<string>();
        for (const l of localOnlyLessons.slice(0, 20)) {
          try {
            await saveCloudLesson(targetUser.uid, l);
            uploadedLessonIds.add(l.id);
          } catch (err) {
            console.warn('Skipped lesson upload during sync:', l.id, err);
          }
        }

        setHistory((prev) =>
          mergeSessions(
            prev.map((p) =>
              uploadedSessionIds.has(p.id)
                ? { ...p, syncedToCloud: true }
                : p
            ),
            cloudSessions
          )
        );
        setSavedLessons((prev) =>
          mergeLessons(
            prev.map((p) =>
              uploadedLessonIds.has(p.id)
                ? { ...p, syncedToCloud: true }
                : p
            ),
            cloudLessons
          )
        );

        const timeLabel = new Date().toLocaleTimeString(undefined, {
          hour: 'numeric',
          minute: '2-digit',
        });
        setLastSyncedLabel(timeLabel);
        if (!quiet) showToast('Progress synced with your cloud account.');
      } catch (err) {
        if (!quiet) {
          setError('Could not sync with cloud right now. Your local progress is safe.');
        }
        console.error('Cloud sync warning:', err);
      } finally {
        setIsSyncing(false);
      }
    },
    [showToast]
  );

  // Auth Readiness Gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        syncWithCloud(firebaseUser, true);
      } else {
        setPendingRequestsCount(0);
      }
    });
    return unsubscribe;
  }, [syncWithCloud]);

  // Keep incoming friend request badge updated across tabs
  useEffect(() => {
    if (!authReady || !user) return;
    const unsub = subscribeFriendRequests(
      user.uid,
      (list) => {
        const count = list.filter((r) => r.status === 'pending' && r.toUid === user.uid).length;
        setPendingRequestsCount(count);
      },
      () => {
        // Non-fatal badge listener
      }
    );
    return () => unsub();
  }, [authReady, user]);

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setPlayingMessageId(null);
    setLoadingAudioId(null);
  }, []);

  useEffect(() => {
    return () => stopAudio();
  }, [stopAudio]);

  const handleUpdateDailyGoal = useCallback(
    async (goal: number) => {
      const clamped = Math.max(1, Math.min(20, Math.round(goal)));
      setDailyGoal(clamped);
      if (authReady && user) {
        try {
          await updateDailyGoal(user.uid, clamped);
        } catch (err) {
          console.error('Failed to update daily goal in cloud:', err);
        }
      }
    },
    [authReady, user]
  );

  const handleSaveLessonToLibrary = useCallback(async () => {
    if (!lesson.topic.trim() || !lesson.lessonText.trim()) return;
    const savedId =
      lesson.id && !lesson.id.includes('custom') && lesson.isSaved
        ? lesson.id
        : `lesson-${makeId()}`;
    const entry: LessonConfig = {
      ...lesson,
      id: savedId,
      isSaved: true,
      syncedToCloud: false,
    };

    setLesson(entry);
    setSavedLessons((prev) => {
      const without = prev.filter((item) => item.id !== entry.id);
      return [entry, ...without].slice(0, 40);
    });
    showToast(`Saved "${entry.topic}" to your lesson library.`);

    if (authReady && user) {
      try {
        await ensureUserProfile(user, dailyGoal);
        await saveCloudLesson(user.uid, entry);
        setSavedLessons((prev) =>
          prev.map((item) =>
            item.id === entry.id ? { ...item, syncedToCloud: true } : item
          )
        );
      } catch (err) {
        console.error('Cloud lesson save failed:', err);
      }
    }
  }, [authReady, dailyGoal, lesson, showToast, user]);

  const handleDeleteSavedLesson = useCallback(
    async (id: string) => {
      setSavedLessons((prev) => prev.filter((item) => item.id !== id));
      if (authReady && user) {
        try {
          await deleteCloudLesson(user.uid, id);
        } catch (err) {
          console.error('Cloud lesson delete failed:', err);
        }
      }
    },
    [authReady, user]
  );

  const generateReport = useCallback(
    async (
      targetLesson: LessonConfig,
      conversation: ChatMessage[],
      completedQ: number,
      covered: string[],
      pending: string[]
    ) => {
      setIsGeneratingReport(true);
      setError(null);
      try {
        const res = await fetch(apiUrl('/api/teach/report'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            lesson: targetLesson,
            history: conversation.map((m) => ({
              role: m.role,
              text: m.text,
              kind: m.kind,
            })),
          }),
        });
        const data = await readApiJson<TeachingReport & { error?: string }>(
          res,
          'Could not generate your report.'
        );
        if (!res.ok) {
          throw new Error(data.error || 'Could not generate your report.');
        }

        const duration = sessionStartMsRef.current
          ? Math.max(1, Math.floor((Date.now() - sessionStartMsRef.current) / 1000))
          : elapsedSeconds;

        const record: SessionRecord = {
          id: makeId(),
          createdAt: new Date().toISOString(),
          lesson: { ...targetLesson },
          messages: conversation,
          report: data,
          questionsCompleted: completedQ,
          durationSeconds: duration,
          coveredPoints: covered,
          pendingPoints: pending,
          syncedToCloud: false,
        };

        setReport(data);
        setActiveReportMeta({
          durationSeconds: duration,
          coveredCount: covered.length,
          syncedToCloud: false,
        });
        setHistory((prev) => [record, ...prev].slice(0, 80));
        setView('report');

        if (authReady && user) {
          try {
            await ensureUserProfile(user, dailyGoal);
            await saveCloudSession(user.uid, record);
            setHistory((prev) =>
              prev.map((item) =>
                item.id === record.id ? { ...item, syncedToCloud: true } : item
              )
            );
            setActiveReportMeta((prev) => ({ ...prev, syncedToCloud: true }));
          } catch (err) {
            console.error('Could not save session to cloud:', err);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to generate report.');
      } finally {
        setIsGeneratingReport(false);
      }
    },
    [authReady, dailyGoal, elapsedSeconds, user]
  );

  const startSession = useCallback(
    async (overrideLesson?: LessonConfig) => {
      const targetLesson = overrideLesson ?? lesson;
      if (overrideLesson) {
        setLesson(overrideLesson);
      }
      stopAudio();
      setIsStarting(true);
      setError(null);
      setReport(null);
      setActiveReportMeta({});
      setMessages([]);
      setQuestionNumber(0);
      setAttemptOnCurrentQuestion(0);
      setCoveredPoints([]);
      setPendingPoints([]);
      setElapsedSeconds(0);
      sessionStartMsRef.current = Date.now();

      try {
        const res = await fetch(apiUrl('/api/teach/turn'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'start',
            lesson: targetLesson,
            history: [],
            questionNumber: 0,
            attemptOnCurrentQuestion: 0,
          }),
        });
        const data = await readApiJson<TutorTurnResponse & { error?: string }>(
          res,
          'Could not start teaching session.'
        );
        if (!res.ok) {
          throw new Error(data.error || 'Could not start teaching session.');
        }

        const openingMsg: ChatMessage = {
          id: makeId(),
          role: 'student',
          text: data.reply,
          kind: 'opening',
          questionNumber: 0,
          timestamp: new Date().toISOString(),
        };
        setMessages([openingMsg]);
        setQuestionNumber(0);
        setAttemptOnCurrentQuestion(0);
        setCoveredPoints(data.coveredPoints || []);
        setPendingPoints(data.pendingPoints || []);
        setView('session');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to start session.');
      } finally {
        setIsStarting(false);
      }
    },
    [lesson, stopAudio]
  );

  const sendTurn = useCallback(
    async (mode: 'reply' | 'hint_request', text: string) => {
      setError(null);
      stopAudio();

      let nextHistory = messages;
      if (mode === 'reply') {
        const teacherMsg: ChatMessage = {
          id: makeId(),
          role: 'teacher',
          text,
          kind: 'teacher_reply',
          questionNumber,
          timestamp: new Date().toISOString(),
        };
        nextHistory = [...messages, teacherMsg];
        setMessages(nextHistory);
      }

      if (mode === 'reply' && text.trim().toLowerCase() === 'report') {
        await generateReport(
          lesson,
          nextHistory,
          questionNumber,
          coveredPoints,
          pendingPoints
        );
        return;
      }

      setIsThinking(true);
      try {
        const res = await fetch(apiUrl('/api/teach/turn'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode,
            lesson,
            history: nextHistory.map((m) => ({
              role: m.role,
              text: m.text,
              kind: m.kind,
            })),
            teacherMessage: text,
            questionNumber,
            attemptOnCurrentQuestion,
            coveredPoints,
            pendingPoints,
          }),
        });
        const data = await readApiJson<TutorTurnResponse & { error?: string }>(
          res,
          'Could not reach Maya. Please try again.'
        );
        if (!res.ok) {
          throw new Error(data.error || 'Could not reach Maya. Please try again.');
        }

        const studentMsg: ChatMessage = {
          id: makeId(),
          role: 'student',
          text: data.reply,
          kind: data.kind,
          questionNumber: data.questionNumber,
          notInLesson: data.notInLesson,
          notInLessonNote: data.notInLessonNote,
          timestamp: new Date().toISOString(),
        };

        const updatedHistory = [...nextHistory, studentMsg];
        const nextCovered =
          Array.isArray(data.coveredPoints) && data.coveredPoints.length > 0
            ? data.coveredPoints
            : coveredPoints;
        const nextPending = Array.isArray(data.pendingPoints)
          ? data.pendingPoints
          : pendingPoints;

        setMessages(updatedHistory);
        setQuestionNumber(data.questionNumber);
        setAttemptOnCurrentQuestion(data.attemptOnCurrentQuestion);
        setCoveredPoints(nextCovered);
        setPendingPoints(nextPending);

        if (data.shouldGenerateReport) {
          setIsThinking(false);
          await generateReport(
            lesson,
            updatedHistory,
            data.questionNumber,
            nextCovered,
            nextPending
          );
          return;
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Something went wrong.');
      } finally {
        setIsThinking(false);
      }
    },
    [
      attemptOnCurrentQuestion,
      coveredPoints,
      generateReport,
      lesson,
      messages,
      pendingPoints,
      questionNumber,
      stopAudio,
    ]
  );

  const handlePlayMessage = useCallback(
    async (msg: ChatMessage) => {
      stopAudio();
      setLoadingAudioId(msg.id);
      setError(null);
      try {
        const res = await fetch(apiUrl('/api/tts'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: msg.text,
            language: lesson.language,
          }),
        });
        const data = await readApiJson<{
          audioBase64?: string;
          mimeType?: string;
          error?: string;
        }>(res, 'Could not generate speech audio.');
        if (!res.ok || !data.audioBase64) {
          throw new Error(data.error || 'Could not generate speech audio.');
        }

        const binary = atob(data.audioBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;

        const audio = new Audio(url);
        audioRef.current = audio;
        setLoadingAudioId(null);
        setPlayingMessageId(msg.id);

        audio.onended = () => stopAudio();
        audio.onerror = () => stopAudio();
        await audio.play();
      } catch (err) {
        stopAudio();
        setError(err instanceof Error ? err.message : 'Could not play voice audio.');
      }
    },
    [lesson.language, stopAudio]
  );

  const handleTranscribeFile = useCallback(
    async (file: File): Promise<string> => {
      const audioBase64 = await fileToBase64(file);
      const mimeType = file.type || 'audio/mp3';
      const res = await fetch(apiUrl('/api/transcribe-audio'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          language: lesson.language,
        }),
      });
      const data = await readApiJson<{ transcript?: string; error?: string }>(
        res,
        'Audio transcription failed.'
      );
      if (!res.ok) {
        throw new Error(data.error || 'Audio transcription failed.');
      }
      return data.transcript || '';
    },
    [lesson.language]
  );

  const handleGenerateLesson = useCallback(async () => {
    if (!lesson.topic.trim()) {
      setError('Enter a topic name first so AI can write the lesson.');
      return;
    }
    setError(null);
    setIsGeneratingLesson(true);
    try {
      const res = await fetch(apiUrl('/api/ai/generate-lesson'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentClass: lesson.studentClass,
          subject: lesson.subject,
          topic: lesson.topic,
          language: lesson.language,
        }),
      });
      const data = await readApiJson<{ lessonText?: string; error?: string }>(
        res,
        'Could not generate lesson text.'
      );
      if (!res.ok || !data.lessonText) {
        throw new Error(data.error || 'Could not generate lesson text.');
      }
      setLesson((prev) => ({ ...prev, id: 'custom', lessonText: data.lessonText || '' }));
      setStudyKit(null);
      showToast(`AI wrote a lesson for "${lesson.topic}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate lesson.');
    } finally {
      setIsGeneratingLesson(false);
    }
  }, [lesson.language, lesson.studentClass, lesson.subject, lesson.topic, showToast]);

  const handleExtractLessonPhoto = useCallback(
    async (file: File) => {
      setError(null);
      setIsExtractingPhoto(true);
      try {
        const imageBase64 = await fileToBase64(file);
        const res = await fetch(apiUrl('/api/ai/extract-lesson'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64,
            mimeType: file.type || 'image/jpeg',
            language: lesson.language,
          }),
        });
        const data = await readApiJson<{
          topic?: string;
          subject?: string;
          lessonText?: string;
          error?: string;
        }>(res, 'Could not read text from that image.');
        if (!res.ok || !data.lessonText) {
          throw new Error(data.error || 'Could not read text from that image.');
        }
        setLesson((prev) => ({
          ...prev,
          id: 'custom',
          topic: data.topic?.trim() || prev.topic,
          subject: data.subject?.trim() || prev.subject,
          lessonText: data.lessonText || prev.lessonText,
        }));
        setStudyKit(null);
        showToast('Lesson text extracted from your photo.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to scan textbook photo.');
      } finally {
        setIsExtractingPhoto(false);
      }
    },
    [lesson.language, showToast]
  );

  const handleTranslateLesson = useCallback(async () => {
    const target = lesson.language.trim();
    if (!lesson.lessonText.trim() || !target) return;
    setError(null);
    setIsTranslatingLesson(true);
    try {
      const result = await translateText(lesson.lessonText, target, 'auto');
      setLesson((prev) => ({
        ...prev,
        id: 'custom',
        lessonText: result.translatedText,
      }));
      setStudyKit(null);
      showToast(`Lesson translated into ${target}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to translate lesson text.');
    } finally {
      setIsTranslatingLesson(false);
    }
  }, [lesson.language, lesson.lessonText, showToast]);

  const handleGenerateStudyKit = useCallback(
    async (force = false) => {
      if (!lesson.lessonText.trim()) return;
      setStudyKitOpen(true);
      if (studyKit && !force) return;
      setStudyKitError(null);
      setIsLoadingStudyKit(true);
      try {
        const res = await fetch(apiUrl('/api/ai/study-kit'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lesson }),
        });
        const data = await readApiJson<StudyKit & { error?: string }>(
          res,
          'Could not build study kit.'
        );
        if (!res.ok) {
          throw new Error(data.error || 'Could not build study kit.');
        }
        setStudyKit(data);
      } catch (err) {
        setStudyKitError(err instanceof Error ? err.message : 'Failed to build study kit.');
      } finally {
        setIsLoadingStudyKit(false);
      }
    },
    [lesson, studyKit]
  );

  const handleExplainWeakSpot = useCallback(
    async (point: string): Promise<CoachNote> => {
      const res = await fetch(apiUrl('/api/ai/coach'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'weak_spot',
          lesson,
          point,
        }),
      });
      const data = await readApiJson<CoachNote & { error?: string }>(
        res,
        'Could not explain that concept.'
      );
      if (!res.ok) {
        throw new Error(data.error || 'Could not explain that concept.');
      }
      return data;
    },
    [lesson]
  );

  const handleBuildStudyPlan = useCallback(
    async (historySummary: string): Promise<CoachNote> => {
      const res = await fetch(apiUrl('/api/ai/coach'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'study_plan',
          historySummary,
        }),
      });
      const data = await readApiJson<CoachNote & { error?: string }>(
        res,
        'Could not build study plan.'
      );
      if (!res.ok) {
        throw new Error(data.error || 'Could not build study plan.');
      }
      return data;
    },
    []
  );

  const handleNewSession = () => {
    stopAudio();
    setError(null);
    if (view === 'setup') {
      if (!lesson.topic.trim() || lesson.lessonText.trim().length < 30) {
        setError('Add a topic and at least a short lesson passage before starting.');
        return;
      }
      startSession();
    } else {
      setView('setup');
    }
  };

  const handleOpenHistoryReport = (record: SessionRecord) => {
    stopAudio();
    setError(null);
    setStudyKit(null);
    setLesson(record.lesson);
    const msgs = Array.isArray(record.messages) ? record.messages : [];
    setMessages(msgs);
    setReport(record.report);
    setQuestionNumber(record.questionsCompleted);
    setCoveredPoints(record.coveredPoints || []);
    setPendingPoints(record.pendingPoints || []);
    setActiveReportMeta({
      durationSeconds: record.durationSeconds,
      coveredCount: record.coveredPoints?.length,
      syncedToCloud: record.syncedToCloud,
    });
    setView('report');
  };

  const handleDeleteRecord = useCallback(
    async (id: string) => {
      setHistory((prev) => prev.filter((item) => item.id !== id));
      if (authReady && user) {
        try {
          await deleteCloudSession(user.uid, id);
        } catch (err) {
          console.error('Could not delete cloud session:', err);
        }
      }
    },
    [authReady, user]
  );

  const handleClearAllLocal = () => {
    setHistory([]);
    showToast('Local session history cleared.');
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      dailyGoal,
      savedLessons,
      history,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `teach-it-back-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup file downloaded.');
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        history?: unknown[];
        savedLessons?: unknown[];
        dailyGoal?: number;
      };
      let importedCount = 0;
      if (Array.isArray(parsed.history)) {
        const validHistory = parsed.history
          .filter(isValidSessionRecord)
          .map(normalizeSessionRecord);
        importedCount += validHistory.length;
        setHistory((prev) => mergeSessions(validHistory, prev));
      }
      if (Array.isArray(parsed.savedLessons)) {
        const validLessons = parsed.savedLessons.filter(isValidLessonConfig);
        importedCount += validLessons.length;
        setSavedLessons((prev) => mergeLessons(validLessons, prev));
      }
      if (typeof parsed.dailyGoal === 'number' && Number.isFinite(parsed.dailyGoal)) {
        handleUpdateDailyGoal(parsed.dailyGoal);
      }
      if (importedCount === 0) {
        setError('No valid sessions or lessons were found in that backup file.');
        return;
      }
      showToast('Backup imported successfully.');
    } catch {
      setError('Could not read that backup file. Please choose a valid JSON export.');
    }
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen text-[#10241c]">
      <Header
        view={view}
        hasSession={messages.length > 0}
        hasReport={report !== null}
        user={user}
        historyCount={history.length}
        pendingRequestsCount={pendingRequestsCount}
        onNavigate={(next) => {
          stopAudio();
          setError(null);
          setView(next);
        }}
        onOpenAuth={() => setAuthModalOpen(true)}
        onNewSession={handleNewSession}
      />

      {view === 'setup' && (
        <LessonSetupView
          lesson={lesson}
          savedLessons={savedLessons}
          isStarting={isStarting}
          isGeneratingLesson={isGeneratingLesson}
          isExtractingPhoto={isExtractingPhoto}
          isTranslatingLesson={isTranslatingLesson}
          error={error}
          onChangeLesson={(next) => {
            setLesson(next);
            if (next.lessonText !== lesson.lessonText) {
              setStudyKit(null);
            }
          }}
          onSaveLesson={handleSaveLessonToLibrary}
          onDeleteSavedLesson={handleDeleteSavedLesson}
          onGenerateLesson={handleGenerateLesson}
          onExtractLessonPhoto={handleExtractLessonPhoto}
          onTranslateLesson={handleTranslateLesson}
          onOpenStudyKit={() => handleGenerateStudyKit(false)}
          onStart={() => startSession()}
        />
      )}

      {view === 'session' && (
        <TeachingStage
          lesson={lesson}
          messages={messages}
          questionNumber={questionNumber}
          attemptOnCurrentQuestion={attemptOnCurrentQuestion}
          coveredPoints={coveredPoints}
          pendingPoints={pendingPoints}
          isThinking={isThinking}
          isGeneratingReport={isGeneratingReport}
          hasReport={report !== null}
          error={error}
          playingMessageId={playingMessageId}
          loadingAudioId={loadingAudioId}
          elapsedSeconds={elapsedSeconds}
          onSendMessage={(text) => sendTurn('reply', text)}
          onRequestHint={() =>
            sendTurn('hint_request', "I'm stuck, can I have a small hint?")
          }
          onRequestReport={() =>
            generateReport(lesson, messages, questionNumber, coveredPoints, pendingPoints)
          }
          onPlayMessage={handlePlayMessage}
          onStopAudio={stopAudio}
          onViewReport={() => setView('report')}
          onTranscribeFile={handleTranscribeFile}
        />
      )}

      {view === 'chat' && (
        <ChatView
          user={user}
          currentLesson={lesson}
          onOpenAuth={() => setAuthModalOpen(true)}
          onPendingCountChange={setPendingRequestsCount}
        />
      )}

      {view === 'report' && report && (
        <ReportView
          lesson={lesson}
          report={report}
          questionsCompleted={questionNumber}
          durationSeconds={activeReportMeta.durationSeconds}
          coveredCount={activeReportMeta.coveredCount}
          syncedToCloud={activeReportMeta.syncedToCloud}
          hasDialogue={messages.length > 0}
          onPracticeAgain={() => startSession()}
          onEditLesson={() => {
            stopAudio();
            setView('setup');
          }}
          onBackToSession={() => setView('session')}
          onOpenStudyKit={() => handleGenerateStudyKit(false)}
          onExplainWeakSpot={handleExplainWeakSpot}
        />
      )}

      {view === 'history' && (
        <ProgressView
          records={history}
          user={user}
          dailyGoal={dailyGoal}
          isSyncing={isSyncing}
          onOpenReport={handleOpenHistoryReport}
          onRetryLesson={(rec) => startSession(rec.lesson)}
          onDelete={handleDeleteRecord}
          onClearAll={handleClearAllLocal}
          onStartNew={() => setView('setup')}
          onOpenAuth={() => setAuthModalOpen(true)}
          onSyncNow={() => user && syncWithCloud(user)}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          onBuildStudyPlan={handleBuildStudyPlan}
        />
      )}

      <AuthModal
        isOpen={authModalOpen}
        user={user}
        dailyGoal={dailyGoal}
        isSyncing={isSyncing}
        lastSyncedLabel={lastSyncedLabel}
        onClose={() => setAuthModalOpen(false)}
        onUpdateDailyGoal={handleUpdateDailyGoal}
        onSyncNow={() => user && syncWithCloud(user)}
        onExportBackup={handleExportBackup}
      />

      <StudyKitModal
        isOpen={studyKitOpen}
        lesson={lesson}
        kit={studyKit}
        isLoading={isLoadingStudyKit}
        error={studyKitError}
        onClose={() => setStudyKitOpen(false)}
        onRegenerate={() => handleGenerateStudyKit(true)}
      />

      <OfflineIndicator />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-[#10241c] px-4 py-2.5 text-xs font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
