import { useMemo, useState } from 'react';
import { BookOpen, Check, ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import {
  SUBJECT_CATALOG,
  SUBJECT_CATEGORIES,
  SubjectCategory,
  SubjectEntry,
} from '../data/subjectsCatalog';
import { findSampleLessonByTopic } from '../data/sampleLessons';
import { LessonConfig } from '../types';

interface SubjectTopicBrowserProps {
  activeSubject: string;
  activeTopic: string;
  onSelectTopic: (selection: {
    subject: string;
    topic: string;
    studentClass: string;
    sampleLesson?: LessonConfig;
  }) => void;
}

export function SubjectTopicBrowser({
  activeSubject,
  activeTopic,
  onSelectTopic,
}: SubjectTopicBrowserProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [category, setCategory] = useState<SubjectCategory>('All');
  const [query, setQuery] = useState('');
  const [expandedSubjectId, setExpandedSubjectId] = useState<string | null>(() => {
    const match = SUBJECT_CATALOG.find(
      (s) => s.name.toLowerCase() === activeSubject.trim().toLowerCase()
    );
    return match ? match.id : SUBJECT_CATALOG[0].id;
  });

  const totalTopics = useMemo(
    () => SUBJECT_CATALOG.reduce((sum, s) => sum + s.topics.length, 0),
    []
  );

  const filteredSubjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SUBJECT_CATALOG.map((subject) => {
      if (category !== 'All' && subject.category !== category) return null;
      if (!q) return subject;
      const subjectMatch =
        subject.name.toLowerCase().includes(q) ||
        subject.category.toLowerCase().includes(q);
      const matchingTopics = subject.topics.filter((t) =>
        t.toLowerCase().includes(q)
      );
      if (subjectMatch) return subject;
      if (matchingTopics.length > 0) {
        return { ...subject, topics: matchingTopics } as SubjectEntry;
      }
      return null;
    }).filter((s): s is SubjectEntry => s !== null);
  }, [category, query]);

  const activeEntry = useMemo(() => {
    if (query.trim()) return null;
    return (
      filteredSubjects.find((s) => s.id === expandedSubjectId) ||
      filteredSubjects[0] ||
      null
    );
  }, [expandedSubjectId, filteredSubjects, query]);

  const renderTopicButton = (subject: SubjectEntry, topic: string) => {
    const sample = findSampleLessonByTopic(topic, subject.name);
    const isActive =
      activeTopic.trim().toLowerCase() === topic.toLowerCase() &&
      activeSubject.trim().toLowerCase() === subject.name.toLowerCase();

    return (
      <button
        key={`${subject.id}:${topic}`}
        type="button"
        onClick={() => {
          onSelectTopic({
            subject: subject.name,
            topic,
            studentClass: subject.defaultClass,
            sampleLesson: sample,
          });
          setIsOpen(false);
        }}
        className={`group flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer min-w-0 ${
          isActive
            ? 'border-emerald-700 bg-emerald-50 text-emerald-950 font-semibold'
            : 'border-[#e5ece8] bg-white text-[#10241c] hover:border-emerald-700/50 hover:bg-emerald-50/50'
        }`}
      >
        <span className="truncate">{topic}</span>
        <span className="flex items-center gap-1 shrink-0">
          {sample && (
            <span
              title="Ready-to-teach lesson included"
              className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-900"
            >
              Ready
            </span>
          )}
          {isActive && <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />}
        </span>
      </button>
    );
  };

  return (
    <div className="mt-3 rounded-xl border border-[#d5dfd9] bg-[#f7faf8] overflow-hidden">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-100/70 cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <BookOpen className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span className="text-xs sm:text-sm font-medium text-[#10241c] truncate">
            All {SUBJECT_CATALOG.length} subjects &amp; {totalTopics} topics
          </span>
        </span>
        {isOpen ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        )}
      </button>

      {isOpen && (
        <div className="border-t border-[#e5ece8] p-3 sm:p-4 space-y-3">
          {/* Search */}
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search subjects or topics (e.g. DNA, Algebra, SQL, History)…"
              aria-label="Search subjects or topics"
              className="w-full rounded-lg border border-[#d5dfd9] bg-white py-2 pl-8 pr-8 text-xs text-[#10241c] focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#10241c] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Category filter row */}
          <div
            className="flex gap-1.5 overflow-x-auto pb-1"
            role="tablist"
            aria-label="Subject categories"
          >
            {SUBJECT_CATEGORIES.map((cat) => {
              const selected = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setCategory(cat)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-emerald-700 text-white'
                      : 'bg-white border border-[#d5dfd9] text-slate-600 hover:text-[#10241c]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {filteredSubjects.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">
              No subjects or topics match “{query}”. You can still type any custom subject and topic below.
            </p>
          ) : query.trim() ? (
            /* Flat grouped search results */
            <div className="max-h-72 overflow-y-auto space-y-3 pr-0.5">
              {filteredSubjects.map((subject) => (
                <div key={subject.id}>
                  <p className="mb-1.5 text-[11px] font-semibold text-slate-500">
                    {subject.name}{' '}
                    <span className="font-normal">· {subject.category}</span>
                  </p>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {subject.topics.map((topic) => renderTopicButton(subject, topic))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* Subject strip + topics grid */
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {filteredSubjects.map((subject) => {
                  const selected = activeEntry?.id === subject.id;
                  return (
                    <button
                      key={subject.id}
                      type="button"
                      onClick={() => setExpandedSubjectId(subject.id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                          : 'border-[#d5dfd9] bg-white text-slate-700 hover:border-emerald-700/40 hover:text-[#10241c]'
                      }`}
                    >
                      {subject.name}{' '}
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                        {subject.topics.length}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeEntry && (
                <div className="border-t border-[#e5ece8] pt-3">
                  <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#10241c]">
                      {activeEntry.name} topics
                    </span>
                    <span className="text-[11px] text-slate-500">
                      “Ready” loads a built-in lesson instantly
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {activeEntry.topics.map((topic) =>
                      renderTopicButton(activeEntry, topic)
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
