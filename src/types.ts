export type AppView = 'setup' | 'session' | 'chat' | 'report' | 'history';
export type StudyMode = 'ai_teacher' | 'teach_back';
export type QuizDifficulty = 'easy' | 'standard' | 'exam';

export interface LessonConfig {
  id: string;
  studentClass: string;
  subject: string;
  topic: string;
  language: string;
  lessonText: string;
  studyMode?: StudyMode;
  isSaved?: boolean;
  isFavorite?: boolean;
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

export interface Flashcard {
  front: string;
  back: string;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface StudyKit {
  summary: string[];
  memoryHook: string;
  flashcards: Flashcard[];
  quiz: QuizQuestion[];
}

export interface CoachNote {
  title: string;
  explanation: string;
  analogy: string;
  steps: string[];
}

export interface DirectoryEntry {
  uid: string;
  displayName: string;
  friendCode: string;
  studyTag: string;
}

export type FriendRequestStatus = 'pending' | 'accepted' | 'declined';

export interface FriendRequest {
  id: string;
  fromUid: string;
  toUid: string;
  fromName: string;
  toName: string;
  fromCode: string;
  toCode: string;
  participants: string[];
  status: FriendRequestStatus;
}

export interface ChatRoom {
  id: string;
  type: 'dm' | 'group';
  name: string;
  subject: string;
  description: string;
  memberIds: string[];
  memberNames: Record<string, string>;
  createdBy: string;
  lastMessageText: string;
  lastMessageBy: string;
  lastMessageAtIso: string;
}

export interface StudyChatMessage {
  id: string;
  roomId: string;
  senderUid: string;
  senderName: string;
  text: string;
  topicTag: string;
  createdAtIso: string;
}

