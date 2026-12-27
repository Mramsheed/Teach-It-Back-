import { PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ClipboardPaste,
  Eye,
  EyeOff,
  Minus,
  Plus,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';

const STORAGE_STICKY_KEY_LEGACY = 'teach_it_back_sticky_notes_v1';
const STORAGE_STICKY_KEY = 'teach_it_back_sticky_notes_v2';
const MAX_STICKY_NOTES = 5;
const NOTE_WIDTH = 244;
const NOTE_MIN_HEIGHT = 172;
const CHIP_HEIGHT = 38;

interface StickyNoteItem {
  id: string;
  text: string;
  x: number;
  y: number;
  colorIndex: number;
  minimized: boolean;
  zIndex: number;
}

const STICKY_COLORS = [
  {
    name: 'Butter',
    paper: '#fff3b0',
    fold: '#e5d47a',
    rule: 'rgba(120, 92, 16, 0.11)',
    dot: 'bg-[#eab308]',
    border: 'rgba(180, 152, 42, 0.35)',
  },
  {
    name: 'Sage',
    paper: '#d8f5e2',
    fold: '#a8dab9',
    rule: 'rgba(20, 96, 56, 0.11)',
    dot: 'bg-[#10b981]',
    border: 'rgba(42, 148, 92, 0.32)',
  },
  {
    name: 'Mist',
    paper: '#d8ecff',
    fold: '#a7cef2',
    rule: 'rgba(22, 76, 128, 0.11)',
    dot: 'bg-[#0ea5e9]',
    border: 'rgba(46, 122, 194, 0.32)',
  },
  {
    name: 'Peach',
    paper: '#ffe2d1',
    fold: '#edc0a4',
    rule: 'rgba(140, 62, 24, 0.11)',
    dot: 'bg-[#f97316]',
    border: 'rgba(196, 108, 60, 0.32)',
  },
  {
    name: 'Lilac',
    paper: '#eae0ff',
    fold: '#cbbaf0',
    rule: 'rgba(78, 42, 138, 0.11)',
    dot: 'bg-[#8b5cf6]',
    border: 'rgba(120, 82, 192, 0.32)',
  },
] as const;

const NOTE_TILTS = [-1.4, 1.1, -0.8, 1.5, -1.0] as const;

function clampCoords(x: number, y: number, minimized: boolean) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 760;
  const maxX = Math.max(8, vw - Math.min(NOTE_WIDTH, vw - 16) - 8);
  const maxY = Math.max(18, vh - (minimized ? CHIP_HEIGHT : NOTE_MIN_HEIGHT) - 8);
  return {
    x: Math.max(8, Math.min(maxX, x)),
    y: Math.max(18, Math.min(maxY, y)),
  };
}

function sanitizeNotes(list: unknown): StickyNoteItem[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (item): item is StickyNoteItem =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.text === 'string' &&
        typeof item.x === 'number' &&
        typeof item.y === 'number'
    )
    .slice(0, MAX_STICKY_NOTES)
    .map((item, idx) => {
      const minimized = Boolean(item.minimized);
      const clamped = clampCoords(item.x, item.y, minimized);
      return {
        id: item.id,
        text: item.text,
        x: clamped.x,
        y: clamped.y,
        colorIndex: Number.isFinite(item.colorIndex)
          ? Math.abs(Math.floor(item.colorIndex)) % STICKY_COLORS.length
          : idx % STICKY_COLORS.length,
        minimized,
        zIndex: Number.isFinite(item.zIndex) ? item.zIndex : idx + 1,
      };
    });
}

function loadStickyNotesMap(initialLessonKey: string): Record<string, StickyNoteItem[]> {
  try {
    const rawV2 = localStorage.getItem(STORAGE_STICKY_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const result: Record<string, StickyNoteItem[]> = {};
        for (const [k, v] of Object.entries(parsed)) {
          result[k] = sanitizeNotes(v);
        }
        return result;
      }
    }
    const rawLegacy = localStorage.getItem(STORAGE_STICKY_KEY_LEGACY);
    if (rawLegacy) {
      const migrated = sanitizeNotes(JSON.parse(rawLegacy));
      if (migrated.length > 0) {
        return { [initialLessonKey]: migrated };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return {};
}

interface StickyNotesLayerProps {
  lessonKey: string;
  onNotify?: (message: string) => void;
}

export function StickyNotesLayer({ lessonKey, onNotify }: StickyNotesLayerProps) {
  const [notesByLesson, setNotesByLesson] = useState<Record<string, StickyNoteItem[]>>(() =>
    loadStickyNotesMap(lessonKey)
  );
  const notes = notesByLesson[lessonKey] ?? [];
  const setNotes = useCallback(
    (updater: (prev: StickyNoteItem[]) => StickyNoteItem[]) => {
      setNotesByLesson((map) => ({
        ...map,
        [lessonKey]: updater(map[lessonKey] ?? []),
      }));
    },
    [lessonKey]
  );

  const [menuOpen, setMenuOpen] = useState(false);
  const [notesVisible, setNotesVisible] = useState(true);
  const [focusNoteId, setFocusNoteId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const zCounterRef = useRef(
    Object.values(notesByLesson)
      .flat()
      .reduce((max, n) => Math.max(max, n.zIndex), 10)
  );
  const dragStateRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    minimized: boolean;
  } | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_STICKY_KEY, JSON.stringify(notesByLesson));
    } catch {
      // Ignore storage quota errors
    }
  }, [notesByLesson]);

  useEffect(() => {
    dragStateRef.current = null;
    setDraggingId(null);
    setFocusNoteId(null);
    setMenuOpen(false);
  }, [lessonKey]);

  useEffect(() => {
    const onResize = () => {
      setNotes((prev) =>
        prev.map((note) => {
          const clamped = clampCoords(note.x, note.y, note.minimized);
          if (clamped.x === note.x && clamped.y === note.y) return note;
          return { ...note, x: clamped.x, y: clamped.y };
        })
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [setNotes]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocPointerDown = (e: PointerEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDocPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onDocPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const bringToFront = useCallback(
    (id: string) => {
      zCounterRef.current += 1;
      const nextZ = zCounterRef.current;
      setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, zIndex: nextZ } : n)));
    },
    [setNotes]
  );

  const handleAddNote = () => {
    if (notes.length >= MAX_STICKY_NOTES) {
      onNotify?.(`Maximum ${MAX_STICKY_NOTES} sticky notes reached.`);
      return;
    }
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 760;
    const offset = notes.length * 20;
    const baseX = Math.max(12, Math.round((vw - Math.min(NOTE_WIDTH, vw - 16)) / 2 - 16 + offset));
    const baseY = Math.max(88, Math.round(vh * 0.24 + offset));
    const clamped = clampCoords(baseX, baseY, false);

    zCounterRef.current += 1;
    const newNote: StickyNoteItem = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: '',
      x: clamped.x,
      y: clamped.y,
      colorIndex: notes.length % STICKY_COLORS.length,
      minimized: false,
      zIndex: zCounterRef.current,
    };

    setNotesVisible(true);
    setNotes((prev) => [...prev, newNote]);
    setFocusNoteId(newNote.id);
    setMenuOpen(false);
  };

  const handleDeleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
  };

  const handleChangeText = (id: string, text: string) => {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, text } : n)));
  };

  const handleCycleColor = (id: string) => {
    setNotes((prev) =>
      prev.map((n) =>
        n.id === id ? { ...n, colorIndex: (n.colorIndex + 1) % STICKY_COLORS.length } : n
      )
    );
  };

  const handleToggleMinimize = (id: string) => {
    setNotes((prev) =>
      prev.map((n) => {
        if (n.id !== id) return n;
        const nextMinimized = !n.minimized;
        const clamped = clampCoords(n.x, n.y, nextMinimized);
        return { ...n, minimized: nextMinimized, x: clamped.x, y: clamped.y };
      })
    );
  };

  const handlePasteFromClipboard = async (id: string) => {
    try {
      if (!navigator.clipboard?.readText) {
        onNotify?.('Press and hold inside the note to paste.');
        return;
      }
      const clip = await navigator.clipboard.readText();
      if (!clip) {
        onNotify?.('Clipboard is empty.');
        return;
      }
      setNotes((prev) =>
        prev.map((n) =>
          n.id === id
            ? { ...n, text: n.text ? `${n.text}${n.text.endsWith('\n') ? '' : '\n'}${clip}` : clip }
            : n
        )
      );
      onNotify?.('Pasted into note.');
    } catch {
      onNotify?.('Press and hold inside the note to paste.');
    }
  };

  const handleDragStart = (e: ReactPointerEvent<HTMLDivElement>, note: StickyNoteItem) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    bringToFront(note.id);
    setDraggingId(note.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      id: note.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: note.x,
      origY: note.y,
      minimized: note.minimized,
    };
  };

  const handleDragMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const clamped = clampCoords(drag.origX + dx, drag.origY + dy, drag.minimized);
    setNotes((prev) =>
      prev.map((n) => (n.id === drag.id ? { ...n, x: clamped.x, y: clamped.y } : n))
    );
  };

  const handleDragEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture already released
      }
      dragStateRef.current = null;
      setDraggingId(null);
    }
  };

  const noteWidthPx =
    typeof window !== 'undefined' ? Math.min(NOTE_WIDTH, window.innerWidth - 16) : NOTE_WIDTH;
  const atLimit = notes.length >= MAX_STICKY_NOTES;

  return (
    <div className="no-print">
      {/* Floating draggable sticky notes (isolated stacking context above page, below modals/drawers) */}
      <div className="fixed inset-0 z-30 pointer-events-none">
        <AnimatePresence>
          {notesVisible &&
            notes.map((note, idx) => {
              const palette = STICKY_COLORS[note.colorIndex] ?? STICKY_COLORS[0];
              const isDragging = draggingId === note.id;
              const tiltDeg = note.minimized || isDragging ? 0 : NOTE_TILTS[idx % NOTE_TILTS.length];
              return (
                <motion.div
                  key={note.id}
                  initial={{ opacity: 0, scale: 0.85, rotate: tiltDeg * 2 }}
                  animate={{
                    opacity: 1,
                    scale: isDragging ? 1.03 : 1,
                    rotate: tiltDeg,
                  }}
                  exit={{ opacity: 0, scale: 0.78 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  onPointerDown={() => bringToFront(note.id)}
                  style={{
                    left: note.x,
                    top: note.y,
                    width: noteWidthPx,
                    zIndex: note.zIndex,
                    backgroundColor: palette.paper,
                    borderColor: palette.border,
                    boxShadow: isDragging
                      ? '0 22px 38px -10px rgba(0,0,0,0.38), 0 8px 16px -6px rgba(0,0,0,0.22)'
                      : '0 14px 28px -8px rgba(0,0,0,0.32), 0 4px 10px -4px rgba(0,0,0,0.18)',
                  }}
                  className={`pointer-events-auto fixed border ${
                    note.minimized ? 'rounded-md' : 'rounded-tl-sm rounded-tr-sm rounded-bl-sm rounded-br-[18px]'
                  }`}
                  role="region"
                  aria-label="Sticky note"
                >
                  {/* Translucent scotch tape strip */}
                  {!note.minimized && (
                    <span
                      aria-hidden="true"
                      style={{
                        backgroundColor: 'rgba(255, 255, 255, 0.42)',
                        boxShadow: '0 1px 2px rgba(0,0,0,0.10)',
                        backdropFilter: 'blur(1px)',
                      }}
                      className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 h-5 w-16 -rotate-2 rounded-[1px] border border-white/50"
                    />
                  )}

                  {/* Minimal drag strip header */}
                  <div
                    onPointerDown={(e) => handleDragStart(e, note)}
                    onPointerMove={handleDragMove}
                    onPointerUp={handleDragEnd}
                    onPointerCancel={handleDragEnd}
                    className="flex items-center justify-between gap-1 px-2.5 pt-2.5 pb-1 cursor-grab active:cursor-grabbing touch-none select-none"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => handleCycleColor(note.id)}
                        aria-label={`Change note color (${palette.name})`}
                        title="Change color"
                        className={`h-3 w-3 rounded-full ring-1 ring-black/20 shrink-0 cursor-pointer transition-transform hover:scale-125 ${palette.dot}`}
                      />
                      {note.minimized && (
                        <span className="text-[11px] font-medium text-[#1f2933]! truncate">
                          {note.text.trim() || 'Empty note'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {!note.minimized && (
                        <button
                          type="button"
                          onClick={() => handlePasteFromClipboard(note.id)}
                          aria-label="Paste from clipboard"
                          title="Paste"
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#1f2933]/70! hover:bg-black/10 hover:text-[#1f2933]! cursor-pointer"
                        >
                          <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleMinimize(note.id)}
                        aria-label={note.minimized ? 'Expand note' : 'Minimize note'}
                        title={note.minimized ? 'Expand' : 'Minimize'}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#1f2933]/70! hover:bg-black/10 hover:text-[#1f2933]! cursor-pointer"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(note.id)}
                        aria-label="Delete note"
                        title="Delete"
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#1f2933]/70! hover:bg-red-600/15 hover:text-red-800! cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Ruled paper writing area */}
                  {!note.minimized && (
                    <div className="relative px-3 pb-4 pt-1">
                      <textarea
                        value={note.text}
                        autoFocus={focusNoteId === note.id}
                        onFocus={() => {
                          if (focusNoteId === note.id) setFocusNoteId(null);
                        }}
                        onChange={(e) => handleChangeText(note.id, e.target.value)}
                        placeholder="Write or paste..."
                        rows={5}
                        style={{
                          backgroundImage: `repeating-linear-gradient(to bottom, transparent, transparent 21px, ${palette.rule} 21px, ${palette.rule} 22px)`,
                          backgroundAttachment: 'local',
                          lineHeight: '22px',
                        }}
                        className="block w-full min-h-[118px] resize-y border-0! bg-transparent! p-0 text-[13px] font-medium text-[#1f2933]! placeholder:text-[#1f2933]/45! focus:bg-transparent! focus:outline-none"
                      />

                      {/* Folded peeled bottom-right corner */}
                      <span
                        aria-hidden="true"
                        style={{
                          borderTopColor: palette.fold,
                          borderRightColor: 'transparent',
                          boxShadow: '-2px -2px 4px rgba(0,0,0,0.08)',
                        }}
                        className="pointer-events-none absolute right-0 bottom-0 h-0 w-0 border-t-[18px] border-r-[18px] rounded-tl-[2px]"
                      />
                    </div>
                  )}
                </motion.div>
              );
            })}
        </AnimatePresence>
      </div>

      {/* Corner floating Plus button with icon-only speed-dial */}
      <div
        ref={menuContainerRef}
        className="fixed right-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-40 flex flex-col items-center gap-2.5"
      >
        <AnimatePresence>
          {menuOpen && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.88 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.88 }}
              transition={{ duration: 0.14, ease: 'easeOut' }}
              role="menu"
              aria-label="Quick tools"
              className="flex flex-col items-center gap-2"
            >
              {notes.length > 0 && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setNotesVisible((v) => !v);
                    setMenuOpen(false);
                  }}
                  aria-label={notesVisible ? 'Hide all notes' : 'Show all notes'}
                  title={notesVisible ? 'Hide all' : 'Show all'}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#d5dfd9] bg-white text-[#10241c] shadow-lg transition-transform hover:scale-105 active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                >
                  {notesVisible ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                disabled={atLimit}
                onClick={handleAddNote}
                aria-label={
                  atLimit
                    ? `Maximum ${MAX_STICKY_NOTES} notes reached`
                    : 'Add note'
                }
                title={atLimit ? 'Max 5' : 'New note'}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#e0cb4b] bg-[#fff3b0] text-[#1f2933]! shadow-lg transition-transform hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
              >
                <StickyNote className="h-5 w-5" aria-hidden="true" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-label={menuOpen ? 'Close quick tools' : 'Open quick tools'}
          title={menuOpen ? 'Close' : 'Add'}
          className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-700 text-white shadow-lg transition-transform hover:scale-105 hover:bg-emerald-800 active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
        >
          {menuOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Plus className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}
