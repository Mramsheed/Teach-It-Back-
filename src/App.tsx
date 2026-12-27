import { useCallback, useEffect, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  AppView,
  ChatMessage,
  LessonConfig,
  SessionRecord,
  TeachingReport,
  TutorTurnResponse,
} from './types';
import { DEFAULT_LESSON } from './data/sampleLessons';
import { Header } from './components/Header';
import { LessonSetupView } from './components/LessonSetupView';
import { TeachingStage } from './components/TeachingStage';
import { ReportView } from './components/ReportView';
import { ProgressView } from './components/ProgressView';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { auth, testConnection } from './lib/firebase';
import {
  deleteCloudLesson,
  deleteCloudSession,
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

function loadHistory(): SessionRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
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
    return Array.isArray(parsed) ? parsed : [];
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
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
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

  // Study session timer
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const sessionStartMsRef = useRef<number | null>(null);

  const [isStarting, setIsStarting] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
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
      sessionStartMsRef.current = Date.now() - elapsedSeconds * 1000;
    }
    const id = window.setInterval(() => {
      if (sessionStartMsRef.current) {
        setElapsedSeconds(
          Math.max(0, Math.floor((Date.now() - sessionStartMsRef.current) / 1000))
        );
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [view, messages.length, report, elapsedSeconds]);

  const syncWithCloud = useCallback(
    async (targetUser: User, quiet = false) => {
      setIsSyncing(true);
      try {
        const profile = await ensureUserProfile(targetUser);
        setDailyGoal(profile.dailyGoal);

        const [cloudSessions, cloudLessons] = await Promise.all([
          fetchCloudSessions(targetUser.uid),
          fetchCloudLessons(targetUser.uid),
        ]);

        // Upload any local-only sessions created before sign-in
        const cloudSessionIds = new Set(cloudSessions.map((s) => s.id));
        const localOnlySessions = historyRef.current.filter(
          (s) => !cloudSessionIds.has(s.id) && !s.syncedToCloud
        );
        for (const rec of localOnlySessions.slice(0, 20)) {
          await saveCloudSession(targetUser.uid, rec);
        }

        // Upload any local-only saved lessons
        const cloudLessonIds = new Set(cloudLessons.map((l) => l.id));
        const localOnlyLessons = savedLessonsRef.current.filter(
          (l) => !cloudLessonIds.has(l.id) && !l.syncedToCloud
        );
        for (const l of localOnlyLessons.slice(0, 20)) {
          await saveCloudLesson(targetUser.uid, l);
        }

        setHistory((prev) =>
          mergeSessions(
            prev.map((p) =>
              localOnlySessions.some((lo) => lo.id === p.id)
                ? { ...p, syncedToCloud: true }
                : p
            ),
            cloudSessions
          )
        );
        setSavedLessons((prev) =>
          mergeLessons(
            prev.map((p) =>
              localOnlyLessons.some((lo) => lo.id === p.id)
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
      }
    });
    return unsubscribe;
  }, [syncWithCloud]);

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
        const res = await fetch('/api/teach/report', {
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
        const data = (await res.json()) as TeachingReport & { error?: string };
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
        const res = await fetch('/api/teach/turn', {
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
        const data = (await res.json()) as TutorTurnResponse & { error?: string };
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
        const res = await fetch('/api/teach/turn', {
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
        const data = (await res.json()) as TutorTurnResponse & { error?: string };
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
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: msg.text,
            language: lesson.language,
          }),
        });
        const data = (await res.json()) as {
          audioBase64?: string;
          mimeType?: string;
          error?: string;
        };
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
      const res = await fetch('/api/transcribe-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          language: lesson.language,
        }),
      });
      const data = (await res.json()) as { transcript?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Audio transcription failed.');
      }
      return data.transcript || '';
    },
    [lesson.language]
  );

  const handleNewSession = () => {
    stopAudio();
    setError(null);
    if (view === 'setup') {
      startSession();
    } else {
      setView('setup');
    }
  };

  const handleOpenHistoryReport = (record: SessionRecord) => {
    stopAudio();
    setLesson(record.lesson);
    setMessages(record.messages);
    setReport(record.report);
    setQuestionNumber(record.questionsCompleted);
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
        history?: SessionRecord[];
        savedLessons?: LessonConfig[];
        dailyGoal?: number;
      };
      if (Array.isArray(parsed.history)) {
        setHistory((prev) => mergeSessions(parsed.history || [], prev));
      }
      if (Array.isArray(parsed.savedLessons)) {
        setSavedLessons((prev) => mergeLessons(parsed.savedLessons || [], prev));
      }
      if (typeof parsed.dailyGoal === 'number') {
        handleUpdateDailyGoal(parsed.dailyGoal);
      }
      showToast('Backup imported successfully.');
    } catch {
      setError('Could not read that backup file. Please choose a valid JSON export.');
    }
  };

  return (
    <div className="min-h-screen text-[#10241c]">
      <Header
        view={view}
        hasSession={messages.length > 0}
        hasReport={report !== null}
        user={user}
        historyCount={history.length}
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
          error={error}
          onChangeLesson={setLesson}
          onSaveLesson={handleSaveLessonToLibrary}
          onDeleteSavedLesson={handleDeleteSavedLesson}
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

      {view === 'report' && report && (
        <ReportView
          lesson={lesson}
          report={report}
          questionsCompleted={questionNumber}
          durationSeconds={activeReportMeta.durationSeconds}
          coveredCount={activeReportMeta.coveredCount}
          syncedToCloud={activeReportMeta.syncedToCloud}
          onPracticeAgain={() => startSession()}
          onEditLesson={() => {
            stopAudio();
            setView('setup');
          }}
          onBackToSession={() => setView('session')}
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
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
