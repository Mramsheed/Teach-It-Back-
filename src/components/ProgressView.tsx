import { ChangeEvent, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowRight,
  Cloud,
  Download,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CoachNote, SessionRecord } from '../types';

interface ProgressViewProps {
  records: SessionRecord[];
  user: User | null;
  dailyGoal: number;
  isSyncing: boolean;
  onOpenReport: (record: SessionRecord) => void;
  onRetryLesson: (record: SessionRecord) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onStartNew: () => void;
  onOpenAuth: () => void;
  onSyncNow: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onBuildStudyPlan: (summary: string) => Promise<CoachNote>;
}

type SortKey = 'newest' | 'highest' | 'lowest';

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function formatFullDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatDuration(seconds?: number): string {
  if (!seconds || seconds < 1) return '—';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${s}s`;
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(date.getDate()).padStart(2, '0')}`;
}

function computeStreak(records: SessionRecord[]): number {
  if (records.length === 0) return 0;
  const activeDays = new Set<string>();
  records.forEach((r) => {
    const d = new Date(r.createdAt);
    if (!Number.isNaN(d.getTime())) {
      activeDays.add(dayKey(d));
    }
  });
  const today = new Date();
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!activeDays.has(dayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  let streak = 0;
  while (activeDays.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function ProgressView({
  records,
  user,
  dailyGoal,
  isSyncing,
  onOpenReport,
  onRetryLesson,
  onDelete,
  onClearAll,
  onStartNew,
  onOpenAuth,
  onSyncNow,
  onExportBackup,
  onImportBackup,
  onBuildStudyPlan,
}: ProgressViewProps) {
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [activeTab, setActiveTab] = useState<'sessions' | 'topics' | 'revise'>('sessions');
  const [coachPlan, setCoachPlan] = useState<CoachNote | null>(null);
  const [isLoadingPlan, setIsLoadingPlan] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stats = useMemo(() => {
    const total = records.length;
    const avgScore =
      total > 0
        ? records.reduce((sum, r) => sum + r.report.score, 0) / total
        : 0;
    const conceptsSet = new Set<string>();
    records.forEach((r) => {
      (r.coveredPoints || []).forEach((pt) => conceptsSet.add(pt.trim().toLowerCase()));
      (r.report.explainedWell || []).forEach((item) =>
        conceptsSet.add(item.point.trim().toLowerCase())
      );
    });
    const todayStr = dayKey(new Date());
    const todayCount = records.filter((r) => {
      const d = new Date(r.createdAt);
      return !Number.isNaN(d.getTime()) && dayKey(d) === todayStr;
    }).length;

    return {
      total,
      avgScore: Number(avgScore.toFixed(1)),
      conceptsMastered: conceptsSet.size,
      streak: computeStreak(records),
      todayCount,
    };
  }, [records]);

  const subjects = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      const s = r.lesson.subject?.trim();
      if (s) set.add(s);
    });
    return ['all', ...Array.from(set)];
  }, [records]);

  const trendData = useMemo(() => {
    return [...records]
      .slice(0, 12)
      .reverse()
      .map((r, idx) => ({
        name: `${idx + 1}. ${formatShortDate(r.createdAt)}`,
        topic: r.lesson.topic,
        score: r.report.score,
      }));
  }, [records]);

  const subjectData = useMemo(() => {
    const map = new Map<string, { sum: number; count: number }>();
    records.forEach((r) => {
      const subj = r.lesson.subject?.trim() || 'General';
      const entry = map.get(subj) || { sum: 0, count: 0 };
      entry.sum += r.report.score;
      entry.count += 1;
      map.set(subj, entry);
    });
    return Array.from(map.entries())
      .map(([subject, { sum, count }]) => ({
        subject: subject.length > 14 ? `${subject.slice(0, 13)}…` : subject,
        avg: Number((sum / count).toFixed(1)),
        sessions: count,
      }))
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 6);
  }, [records]);

  const heatmapDays = useMemo(() => {
    const counts = new Map<string, number>();
    records.forEach((r) => {
      const d = new Date(r.createdAt);
      if (!Number.isNaN(d.getTime())) {
        const k = dayKey(d);
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    });
    const days: Array<{ key: string; label: string; count: number }> = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const k = dayKey(d);
      days.push({
        key: k,
        label: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
        count: counts.get(k) || 0,
      });
    }
    return days;
  }, [records]);

  const topicSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        topic: string;
        subject: string;
        studentClass: string;
        attempts: number;
        bestScore: number;
        latestScore: number;
        latestMs: number;
        latestRecord: SessionRecord;
        coveredSet: Set<string>;
      }
    >();
    records.forEach((r) => {
      const key = `${r.lesson.topic.trim().toLowerCase()}|${(r.lesson.subject || '').trim().toLowerCase()}`;
      const recMs = new Date(r.createdAt).getTime() || 0;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          topic: r.lesson.topic,
          subject: r.lesson.subject || 'General',
          studentClass: r.lesson.studentClass || '—',
          attempts: 1,
          bestScore: r.report.score,
          latestScore: r.report.score,
          latestMs: recMs,
          latestRecord: r,
          coveredSet: new Set(r.coveredPoints || []),
        });
      } else {
        existing.attempts += 1;
        existing.bestScore = Math.max(existing.bestScore, r.report.score);
        if (recMs >= existing.latestMs) {
          existing.latestMs = recMs;
          existing.latestScore = r.report.score;
          existing.latestRecord = r;
        }
        (r.coveredPoints || []).forEach((pt) => existing.coveredSet.add(pt));
      }
    });
    return Array.from(map.values()).sort((a, b) => a.bestScore - b.bestScore);
  }, [records]);

  const reviseQueue = useMemo(() => {
    const items: Array<{
      id: string;
      point: string;
      issue: string;
      detail: string;
      topic: string;
      record: SessionRecord;
    }> = [];
    records.forEach((r) => {
      (r.report.wrongOrMissing || []).forEach((wm, idx) => {
        if (items.length < 18) {
          items.push({
            id: `${r.id}-${idx}`,
            point: wm.point,
            issue: wm.issue,
            detail: wm.detail,
            topic: r.lesson.topic,
            record: r,
          });
        }
      });
    });
    return items;
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = records.filter((r) => {
      if (subjectFilter !== 'all' && (r.lesson.subject || '') !== subjectFilter) {
        return false;
      }
      if (!q) return true;
      const inTopic = r.lesson.topic.toLowerCase().includes(q);
      const inSubject = (r.lesson.subject || '').toLowerCase().includes(q);
      const inCovered = (r.coveredPoints || []).some((pt) =>
        pt.toLowerCase().includes(q)
      );
      return inTopic || inSubject || inCovered;
    });

    if (sortBy === 'highest') {
      return [...list].sort((a, b) => b.report.score - a.report.score);
    }
    if (sortBy === 'lowest') {
      return [...list].sort((a, b) => a.report.score - b.report.score);
    }
    return [...list].sort((a, b) => {
      const tb = new Date(b.createdAt).getTime();
      const ta = new Date(a.createdAt).getTime();
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });
  }, [records, search, subjectFilter, sortBy]);

  const handleImportChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onImportBackup(file);
  };

  const goalPercent = Math.min(100, Math.round((stats.todayCount / Math.max(1, dailyGoal)) * 100));

  return (
    <main className="mx-auto max-w-6xl px-3.5 py-5 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-emerald-800">
            Progress ledger · {user ? 'Synced to cloud & local storage' : 'Saved locally in this browser'}
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#10241c]">
            Your learning progress
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user ? (
            <button
              type="button"
              disabled={isSyncing}
              onClick={onSyncNow}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-3 py-2 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{isSyncing ? 'Syncing…' : 'Sync cloud'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-3 py-2 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Cloud className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              <span>Connect cloud sync</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExportBackup}
            disabled={records.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-3 py-2 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer whitespace-nowrap disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportChange}
            className="hidden"
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-3 py-2 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import</span>
          </button>
        </div>
      </div>

      {/* 4-column KPI strip */}
      <section className="mt-7 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[#d5dfd9] bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Sessions completed</p>
          <p className="mt-2 font-mono text-3xl font-medium text-[#10241c] tabular-nums">
            {stats.total}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.todayCount}/{dailyGoal} today
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#e6ece8]">
            <div
              className="h-full rounded-full bg-emerald-700 transition-all duration-300"
              style={{ width: `${goalPercent}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-[#d5dfd9] bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Average score</p>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="font-mono text-3xl font-medium text-emerald-700 tabular-nums">
              {stats.total > 0 ? stats.avgScore.toFixed(1) : '—'}
            </span>
            {stats.total > 0 && (
              <span className="font-mono text-sm text-slate-400 tabular-nums">/10</span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Across all saved reports
          </p>
        </div>

        <div className="rounded-xl border border-[#d5dfd9] bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Concepts mastered</p>
          <p className="mt-2 font-mono text-3xl font-medium text-[#10241c] tabular-nums">
            {stats.conceptsMastered}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Unique ideas explained well
          </p>
        </div>

        <div className="rounded-xl border border-[#d5dfd9] bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Study streak</p>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono text-3xl font-medium text-[#10241c] tabular-nums">
              {stats.streak}
            </span>
            <span className="text-sm text-slate-500">
              {stats.streak === 1 ? 'day' : 'days'}
            </span>
          </div>
          <div className="mt-2.5 flex items-center gap-1" aria-label="Last 14 days activity">
            {heatmapDays.map((day) => (
              <span
                key={day.key}
                title={`${day.label}: ${day.count} ${day.count === 1 ? 'session' : 'sessions'}`}
                className={`h-2.5 flex-1 rounded-[2px] ${
                  day.count === 0
                    ? 'bg-[#e6ece8]'
                    : day.count === 1
                      ? 'bg-emerald-400'
                      : 'bg-emerald-700'
                }`}
              />
            ))}
          </div>
        </div>
      </section>

      {records.length === 0 ? (
        <section className="mt-6 rounded-xl border border-[#d5dfd9] bg-white px-6 py-16 text-center">
          <h2 className="font-display text-xl font-semibold text-[#10241c]">
            Start your first lesson to build your progress graph
          </h2>
          <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
            Every time you finish 5 questions or type “report,” your score, covered concepts, and revision tips are saved automatically.
          </p>
          <button
            type="button"
            onClick={onStartNew}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
          >
            <span>Teach a topic now</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </section>
      ) : (
        <>
          {/* Charts row */}
          <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-xl border border-[#d5dfd9] bg-white p-5 lg:col-span-7">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-[#10241c]">
                  Score trend
                </h2>
                <span className="text-xs text-slate-500">Last {trendData.length} sessions</span>
              </div>
              <div className="mt-4 h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData} margin={{ top: 8, right: 12, left: -24, bottom: 0 }}>
                    <defs>
                      <linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#047857" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#047857" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5ece8" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 10]}
                      ticks={[0, 2, 4, 6, 8, 10]}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: '#ffffff',
                        border: '1px solid #d5dfd9',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                      formatter={(value) => [`${value}/10`, 'Score']}
                    />
                    <Area
                      type="monotone"
                      dataKey="score"
                      stroke="#047857"
                      strokeWidth={2.2}
                      fill="url(#scoreFill)"
                      dot={{ r: 3.5, fill: '#047857', strokeWidth: 0 }}
                      activeDot={{ r: 5, fill: '#047857' }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-[#d5dfd9] bg-white p-5 lg:col-span-5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-[#10241c]">
                  By subject
                </h2>
                <span className="text-xs text-slate-500">Average out of 10</span>
              </div>
              <div className="mt-4 h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={subjectData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5ece8" horizontal={false} />
                    <XAxis
                      type="number"
                      domain={[0, 10]}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="subject"
                      width={90}
                      tick={{ fontSize: 12, fill: '#10241c' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: '#ffffff',
                        border: '1px solid #d5dfd9',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                      formatter={(value) => [`${value}/10`, 'Avg score']}
                    />
                    <Bar dataKey="avg" fill="#10241c" radius={[0, 6, 6, 0]} barSize={20} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* AI Study Coach panel */}
          <section className="mt-6 rounded-xl border border-[#d5dfd9] bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-emerald-800">AI Study Coach</p>
                <h2 className="mt-0.5 font-display text-lg font-semibold text-[#10241c]">
                  {coachPlan ? coachPlan.title : 'Get a personalized study plan'}
                </h2>
              </div>
              <button
                type="button"
                disabled={isLoadingPlan}
                onClick={async () => {
                  setPlanError(null);
                  setIsLoadingPlan(true);
                  try {
                    const summary = [
                      `Total sessions: ${stats.total}, Average score: ${stats.avgScore}/10, Current streak: ${stats.streak} days, Concepts mastered: ${stats.conceptsMastered}.`,
                      `Subjects: ${subjectData.map((s) => `${s.subject} avg ${s.avg}/10 (${s.sessions} sessions)`).join('; ')}.`,
                      `Recent sessions: ${records.slice(0, 6).map((r) => `${r.lesson.topic} (${r.report.score}/10)`).join(', ')}.`,
                      `Missed points: ${reviseQueue.slice(0, 6).map((q) => `${q.topic} - ${q.point}`).join('; ') || 'None recorded'}.`,
                    ].join('\n');
                    const note = await onBuildStudyPlan(summary);
                    setCoachPlan(note);
                  } catch (err) {
                    setPlanError(err instanceof Error ? err.message : 'Could not create study plan.');
                  } finally {
                    setIsLoadingPlan(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#10241c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#19382c] cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {isLoadingPlan ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{coachPlan ? 'Refresh plan' : 'Build my study plan'}</span>
              </button>
            </div>

            {planError && (
              <p role="alert" className="mt-3 text-xs text-red-700">
                {planError}
              </p>
            )}

            {coachPlan ? (
              <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[#e5ece8] pt-4 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <p className="text-sm leading-relaxed text-slate-700">
                    {coachPlan.explanation}
                  </p>
                  {coachPlan.analogy && (
                    <p className="mt-2.5 text-xs text-emerald-900">
                      <span className="font-semibold">Tip:</span> {coachPlan.analogy}
                    </p>
                  )}
                </div>
                <ol className="lg:col-span-7 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(Array.isArray(coachPlan.steps) ? coachPlan.steps : []).slice(0, 3).map((step, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg border border-[#e5ece8] bg-[#f7faf8] p-3 text-xs leading-relaxed text-slate-700"
                    >
                      <span className="font-mono text-emerald-800 block mb-1">
                        0{idx + 1}
                      </span>
                      {step}
                    </li>
                  ))}
                </ol>
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-600">
                Analyze your scores, weakest subjects, and missed concepts to turn your history into a clear 3-step plan for your next session.
              </p>
            )}
          </section>

          {/* Detailed Notebook Section */}
          <section className="mt-6 rounded-xl border border-[#d5dfd9] bg-white overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-[#e5ece8] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div
                className="flex items-center gap-1 rounded-lg bg-[#eef2ef] p-1"
                role="tablist"
                aria-label="Progress views"
              >
                {([
                  ['sessions', `Sessions (${records.length})`],
                  ['topics', `Topics (${topicSummaries.length})`],
                  ['revise', `Revise (${reviseQueue.length})`],
                ] as Array<[typeof activeTab, string]>).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === id}
                    onClick={() => setActiveTab(id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      activeTab === id
                        ? 'bg-white text-[#10241c] shadow-xs'
                        : 'text-slate-600 hover:text-[#10241c]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {activeTab === 'sessions' && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search topic or concept"
                      className="w-48 rounded-lg border border-[#d5dfd9] bg-white py-1.5 pl-8 pr-3 text-xs text-[#10241c] focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                  </div>

                  <select
                    aria-label="Filter by subject"
                    value={subjectFilter}
                    onChange={(e) => setSubjectFilter(e.target.value)}
                    className="rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs text-[#10241c] focus:border-emerald-700 focus:outline-none"
                  >
                    {subjects.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj === 'all' ? 'All subjects' : subj}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Sort sessions"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortKey)}
                    className="rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs text-[#10241c] focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="newest">Newest first</option>
                    <option value="highest">Highest score</option>
                    <option value="lowest">Lowest score</option>
                  </select>
                </div>
              )}
            </div>

            {activeTab === 'sessions' && (
              <div className="divide-y divide-[#eef2ef]">
                {filteredRecords.length === 0 ? (
                  <p className="px-6 py-10 text-center text-sm text-slate-500">
                    No matching sessions found. Try clearing your filter.
                  </p>
                ) : (
                  filteredRecords.map((record) => {
                    const isConfirming = confirmDeleteId === record.id;
                    return (
                      <article
                        key={record.id}
                        className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <h3 className="font-display text-base font-semibold text-[#10241c] truncate">
                              {record.lesson.topic}
                            </h3>
                            <span className="text-xs text-slate-500">
                              Class {record.lesson.studentClass || '—'} ·{' '}
                              {record.lesson.subject || 'General'} ·{' '}
                              {formatFullDate(record.createdAt)} ·{' '}
                              {formatDuration(record.durationSeconds)}
                              {record.syncedToCloud ? ' · Synced' : ' · Local'}
                            </span>
                          </div>
                          {record.coveredPoints && record.coveredPoints.length > 0 && (
                            <p className="mt-1 text-xs text-emerald-800 truncate max-w-xl">
                              Covered: {record.coveredPoints.join(', ')}
                            </p>
                          )}
                          <p className="mt-1 text-sm text-slate-600 line-clamp-1 max-w-xl">
                            {record.report.summary}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-4 sm:justify-end shrink-0">
                          <div className="text-left sm:text-right">
                            <p className="font-mono text-xl font-medium text-emerald-700 tabular-nums">
                              {record.report.score}
                              <span className="text-xs text-slate-400">/10</span>
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {record.questionsCompleted}/5 questions
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenReport(record)}
                              className="rounded-lg border border-[#d5dfd9] bg-white px-3 py-1.5 text-xs font-medium text-[#10241c] hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                            >
                              Report
                            </button>
                            <button
                              type="button"
                              onClick={() => onRetryLesson(record)}
                              className="rounded-lg bg-[#10241c] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1b3a2e] whitespace-nowrap cursor-pointer"
                            >
                              Retry
                            </button>
                            {isConfirming ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDelete(record.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="rounded-md bg-red-600 px-2 py-1 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-md px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(record.id)}
                                aria-label={`Delete ${record.lesson.topic} session`}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            )}

            {activeTab === 'topics' && (
              <div className="divide-y divide-[#eef2ef]">
                {topicSummaries.map((item) => (
                  <article
                    key={`${item.topic}-${item.subject}`}
                    className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                  >
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-semibold text-[#10241c]">
                        {item.topic}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Class {item.studentClass} · {item.subject} · {item.attempts}{' '}
                        {item.attempts === 1 ? 'attempt' : 'attempts'} · Best{' '}
                        <span className="font-mono text-emerald-800 tabular-nums">
                          {item.bestScore}/10
                        </span>
                      </p>
                      {item.coveredSet.size > 0 && (
                        <p className="mt-1 text-xs text-slate-600 max-w-xl">
                          Concepts covered: {Array.from(item.coveredSet).join(', ')}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onRetryLesson(item.latestRecord)}
                      className="rounded-lg border border-[#d5dfd9] bg-white px-3.5 py-2 text-xs font-medium text-[#10241c] hover:bg-slate-50 whitespace-nowrap self-start sm:self-center cursor-pointer"
                    >
                      Practice again
                    </button>
                  </article>
                ))}
              </div>
            )}

            {activeTab === 'revise' && (
              <div className="divide-y divide-[#eef2ef]">
                {reviseQueue.length === 0 ? (
                  <p className="px-6 py-10 text-center text-sm text-emerald-800">
                    Nothing flagged to revise right now. Great teaching!
                  </p>
                ) : (
                  reviseQueue.map((item) => (
                    <article
                      key={item.id}
                      className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-6"
                    >
                      <div className="max-w-2xl">
                        <p className="text-xs font-medium text-amber-800 capitalize">
                          {item.topic} · {item.issue}
                        </p>
                        <h3 className="mt-0.5 text-sm font-semibold text-[#10241c]">
                          {item.point}
                        </h3>
                        <p className="mt-1 text-sm text-slate-600">{item.detail}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRetryLesson(item.record)}
                        className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap self-start cursor-pointer"
                      >
                        Retry topic
                      </button>
                    </article>
                  ))
                )}
              </div>
            )}

            {/* Footer cleanup control */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e5ece8] bg-[#f7faf8] px-5 py-3 text-xs text-slate-500">
              <span>
                {user
                  ? 'Changes stay backed up in both local storage and your cloud account.'
                  : 'All history is stored in your browser local storage.'}
              </span>
              {confirmClearAll ? (
                <div className="flex items-center gap-2">
                  <span className="text-red-800 font-medium">Clear local history?</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClearAll(false);
                    }}
                    className="rounded bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="font-medium text-slate-600 hover:text-red-700 cursor-pointer"
                >
                  Clear local history
                </button>
              )}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
