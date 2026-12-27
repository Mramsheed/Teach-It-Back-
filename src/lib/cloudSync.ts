import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  LessonConfig,
  SessionRecord,
  TeachingReport,
} from '../types';
import { OperationType, db, handleFirestoreError } from './firebase';

function safeId(input: string): string {
  const cleaned = input.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `id-${Date.now()}`;
}

function clampStr(value: string | undefined | null, maxLen: number): string {
  return String(value ?? '').slice(0, maxLen);
}

function clampInt(value: number | undefined | null, min: number, max: number): number {
  const num = Math.round(Number(value) || 0);
  return Math.max(min, Math.min(max, num));
}

export interface UserProfileData {
  uid: string;
  displayName: string;
  email: string;
  provider: string;
  dailyGoal: number;
}

function getProviderLabel(user: User): string {
  if (user.isAnonymous) return 'guest';
  const pid = user.providerData?.[0]?.providerId || 'cloud';
  return clampStr(pid, 40) || 'cloud';
}

export async function ensureUserProfile(
  user: User,
  preferredDailyGoal?: number
): Promise<UserProfileData> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const profileData = {
        uid: user.uid,
        displayName: clampStr(user.displayName || (user.isAnonymous ? 'Guest Learner' : 'Learner'), 100),
        email: clampStr(user.email || '', 180),
        provider: getProviderLabel(user),
        dailyGoal: clampInt(preferredDailyGoal ?? 2, 1, 20),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, profileData);
      return {
        uid: profileData.uid,
        displayName: profileData.displayName,
        email: profileData.email,
        provider: profileData.provider,
        dailyGoal: profileData.dailyGoal,
      };
    }

    const existing = snap.data();
    const goal =
      typeof preferredDailyGoal === 'number'
        ? clampInt(preferredDailyGoal, 1, 20)
        : clampInt(existing.dailyGoal ?? 2, 1, 20);

    const updates = {
      displayName: clampStr(user.displayName || existing.displayName || 'Learner', 100),
      email: clampStr(user.email || existing.email || '', 180),
      provider: getProviderLabel(user),
      dailyGoal: goal,
      updatedAt: serverTimestamp(),
    };

    if (
      typeof preferredDailyGoal === 'number' &&
      goal !== existing.dailyGoal
    ) {
      await updateDoc(ref, updates);
    }

    return {
      uid: user.uid,
      displayName: updates.displayName,
      email: updates.email,
      provider: updates.provider,
      dailyGoal: updates.dailyGoal,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateDailyGoal(userId: string, dailyGoal: number): Promise<void> {
  const path = `users/${userId}`;
  const ref = doc(db, 'users', userId);
  try {
    await updateDoc(ref, {
      dailyGoal: clampInt(dailyGoal, 1, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchCloudSessions(userId: string): Promise<SessionRecord[]> {
  const path = `users/${userId}/sessions`;
  try {
    const q = query(
      collection(db, 'users', userId, 'sessions'),
      where('userId', '==', userId),
      limit(60)
    );
    const snap = await getDocs(q);
    const records: SessionRecord[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const report: TeachingReport = {
        score: clampInt(data.score, 0, 10),
        summary: clampStr(data.reportSummary, 1500),
        explainedWell: Array.isArray(data.explainedWell) ? data.explainedWell : [],
        wrongOrMissing: Array.isArray(data.wrongOrMissing) ? data.wrongOrMissing : [],
        toRevise: Array.isArray(data.toRevise) ? data.toRevise : [],
        outsideLessonNotes: Array.isArray(data.outsideLessonNotes) ? data.outsideLessonNotes : [],
      };
      records.push({
        id: String(data.id || docSnap.id),
        createdAt: String(data.createdAtIso || new Date().toISOString()),
        lesson: {
          id: `cloud-${docSnap.id}`,
          topic: String(data.topic || 'Untitled Topic'),
          subject: String(data.subject || ''),
          studentClass: String(data.studentClass || ''),
          language: String(data.language || 'English'),
          lessonText: String(data.lessonText || ''),
        },
        messages: [],
        report,
        questionsCompleted: clampInt(data.questionsCompleted, 0, 5),
        durationSeconds: clampInt(data.durationSeconds, 0, 86400),
        coveredPoints: Array.isArray(data.coveredPoints) ? data.coveredPoints : [],
        pendingPoints: Array.isArray(data.pendingPoints) ? data.pendingPoints : [],
        syncedToCloud: true,
      });
    });
    return records.sort((a, b) => {
      const tb = new Date(b.createdAt).getTime();
      const ta = new Date(a.createdAt).getTime();
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudSession(
  userId: string,
  record: SessionRecord
): Promise<void> {
  const sessionId = safeId(record.id);
  const path = `users/${userId}/sessions/${sessionId}`;
  const ref = doc(db, 'users', userId, 'sessions', sessionId);
  try {
    const covered = (record.coveredPoints || [])
      .slice(0, 20)
      .map((s) => clampStr(s, 200))
      .filter(Boolean);
    const pending = (record.pendingPoints || [])
      .slice(0, 20)
      .map((s) => clampStr(s, 200))
      .filter(Boolean);

    const payload = {
      id: sessionId,
      userId,
      topic: clampStr(record.lesson.topic || 'Study Topic', 140) || 'Study Topic',
      subject: clampStr(record.lesson.subject, 80),
      studentClass: clampStr(record.lesson.studentClass, 30),
      language: clampStr(record.lesson.language || 'English', 40) || 'English',
      lessonText: clampStr(record.lesson.lessonText || 'Lesson text', 12000) || 'Lesson text',
      score: clampInt(record.report.score, 0, 10),
      questionsCompleted: clampInt(record.questionsCompleted, 0, 5),
      durationSeconds: clampInt(record.durationSeconds ?? 0, 0, 86400),
      coveredPoints: covered,
      pendingPoints: pending,
      reportSummary: clampStr(record.report.summary, 1500),
      explainedWell: (record.report.explainedWell || []).slice(0, 15).map((item) => ({
        point: clampStr(item.point, 200),
        evidence: clampStr(item.evidence, 500),
      })),
      wrongOrMissing: (record.report.wrongOrMissing || []).slice(0, 15).map((item) => ({
        point: clampStr(item.point, 200),
        issue:
          item.issue === 'incorrect' || item.issue === 'partial' ? item.issue : 'missing',
        detail: clampStr(item.detail, 500),
        lessonQuote: clampStr(item.lessonQuote, 400),
      })),
      toRevise: (record.report.toRevise || []).slice(0, 15).map((item) => ({
        topic: clampStr(item.topic, 200),
        tip: clampStr(item.tip, 500),
      })),
      outsideLessonNotes: (record.report.outsideLessonNotes || [])
        .slice(0, 10)
        .map((n) => clampStr(n, 300)),
      createdAtIso: clampStr(record.createdAt || new Date().toISOString(), 40),
      createdAt: serverTimestamp(),
    };

    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudSession(
  userId: string,
  sessionId: string
): Promise<void> {
  const sid = safeId(sessionId);
  const path = `users/${userId}/sessions/${sid}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'sessions', sid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudLessons(userId: string): Promise<LessonConfig[]> {
  const path = `users/${userId}/lessons`;
  try {
    const q = query(
      collection(db, 'users', userId, 'lessons'),
      where('userId', '==', userId),
      limit(40)
    );
    const snap = await getDocs(q);
    const lessons: LessonConfig[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      lessons.push({
        id: String(data.id || docSnap.id),
        topic: String(data.topic || 'Untitled Lesson'),
        subject: String(data.subject || ''),
        studentClass: String(data.studentClass || ''),
        language: String(data.language || 'English'),
        lessonText: String(data.lessonText || ''),
        isFavorite: Boolean(data.isFavorite),
        isSaved: true,
        syncedToCloud: true,
      });
    });
    return lessons;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudLesson(
  userId: string,
  lesson: LessonConfig
): Promise<void> {
  const lessonId = safeId(lesson.id);
  const path = `users/${userId}/lessons/${lessonId}`;
  const ref = doc(db, 'users', userId, 'lessons', lessonId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        topic: clampStr(lesson.topic || 'Untitled Lesson', 140) || 'Untitled Lesson',
        subject: clampStr(lesson.subject, 80),
        studentClass: clampStr(lesson.studentClass, 30),
        language: clampStr(lesson.language || 'English', 40) || 'English',
        lessonText: clampStr(lesson.lessonText || 'Lesson text', 12000) || 'Lesson text',
        isFavorite: Boolean(lesson.isFavorite),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: lessonId,
        userId,
        topic: clampStr(lesson.topic || 'Untitled Lesson', 140) || 'Untitled Lesson',
        subject: clampStr(lesson.subject, 80),
        studentClass: clampStr(lesson.studentClass, 30),
        language: clampStr(lesson.language || 'English', 40) || 'English',
        lessonText: clampStr(lesson.lessonText || 'Lesson text', 12000) || 'Lesson text',
        isFavorite: Boolean(lesson.isFavorite),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudLesson(
  userId: string,
  lessonId: string
): Promise<void> {
  const lid = safeId(lessonId);
  const path = `users/${userId}/lessons/${lid}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'lessons', lid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export type SubscriptionPlan = 'free' | 'pro' | 'team';
export type SubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled';
export type BillingProvider = 'none' | 'stripe' | 'manual';

export interface SubscriptionRecord {
  id: 'current';
  userId: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  billingProvider: BillingProvider;
  customerId: string;
  externalSubId: string;
  renewsAtIso: string;
}

export async function fetchSubscription(
  userId: string
): Promise<SubscriptionRecord | null> {
  const path = `users/${userId}/subscription/current`;
  const ref = doc(db, 'users', userId, 'subscription', 'current');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    const plan: SubscriptionPlan =
      data.plan === 'pro' || data.plan === 'team' ? data.plan : 'free';
    const status: SubscriptionStatus =
      data.status === 'trialing' ||
      data.status === 'past_due' ||
      data.status === 'canceled'
        ? data.status
        : 'active';
    const billingProvider: BillingProvider =
      data.billingProvider === 'stripe' || data.billingProvider === 'manual'
        ? data.billingProvider
        : 'none';
    return {
      id: 'current',
      userId: String(data.userId || userId),
      plan,
      status,
      billingProvider,
      customerId: clampStr(data.customerId, 128),
      externalSubId: clampStr(data.externalSubId, 128),
      renewsAtIso: clampStr(data.renewsAtIso, 40),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function ensureDefaultSubscription(userId: string): Promise<void> {
  const path = `users/${userId}/subscription/current`;
  const ref = doc(db, 'users', userId, 'subscription', 'current');
  let exists = false;
  try {
    const snap = await getDoc(ref);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
  if (exists) return;
  try {
    await setDoc(ref, {
      id: 'current',
      userId,
      plan: 'free',
      status: 'active',
      billingProvider: 'none',
      customerId: '',
      externalSubId: '',
      renewsAtIso: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
