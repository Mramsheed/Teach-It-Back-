export type AppView = 'setup' | 'session' | 'report' | 'history';

export interface LessonConfig {
  id: string;
  studentClass: string;
  subject: string;
  topic: string;
  language: string;
  lessonText: string;
  isSaved?: boolean;
  syncedToCloud?: boolean;
}

export type MessageKind =
  | 'opening'
  | 'question'
  | 'hint'
  | 'simple_explanation'
  | 'encouragement'
  | 'report_ready'
  | 'teacher_reply';

export interface ChatMessage {
  id: string;
  role: 'student' | 'teacher';
  text: string;
  kind: MessageKind;
  questionNumber?: number;
  notInLesson?: boolean;
  notInLessonNote?: string;
  timestamp: string;
}

export interface TutorTurnResponse {
  reply: string;
  kind: Exclude<MessageKind, 'teacher_reply'>;
  questionNumber: number;
  attemptOnCurrentQuestion: number;
  notInLesson: boolean;
  notInLessonNote: string;
  coveredPoints: string[];
  pendingPoints: string[];
  shouldGenerateReport: boolean;
}

export interface ExplainedWellItem {
  point: string;
  evidence: string;
}

export interface WrongOrMissingItem {
  point: string;
  issue: 'missing' | 'incorrect' | 'partial';
  detail: string;
  lessonQuote: string;
}

export interface ToReviseItem {
  topic: string;
  tip: string;
}

export interface TeachingReport {
  score: number;
  summary: string;
  explainedWell: ExplainedWellItem[];
  wrongOrMissing: WrongOrMissingItem[];
  toRevise: ToReviseItem[];
  outsideLessonNotes: string[];
}

export interface SessionRecord {
  id: string;
  createdAt: string;
  lesson: LessonConfig;
  messages: ChatMessage[];
  report: TeachingReport;
  questionsCompleted: number;
  durationSeconds?: number;
  coveredPoints?: string[];
  pendingPoints?: string[];
  syncedToCloud?: boolean;
}
