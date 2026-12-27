import { ChangeEvent, PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Copy,
  Crop,
  Loader2,
  Plus,
  Replace,
  RotateCw,
  ScanText,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiUrl, readApiJson } from '../lib/api';
import { getTextDir } from '../data/languages';
import { ConnectServerNotice } from './ConnectServerNotice';

interface CropRect {
  x: number; // 0..1 relative to displayed image
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

type DragMode =
  | 'move'
  | 'nw'
  | 'ne'
  | 'sw'
  | 'se'
  | 'n'
  | 's'
  | 'e'
  | 'w'
  | null;

interface DragState {
  mode: DragMode;
  startX: number;
  startY: number;
  startCrop: CropRect;
  boxWidth: number;
  boxHeight: number;
}

interface ExtractedResult {
  topic: string;
  subject: string;
  lessonText: string;
}

interface PhotoScanModalProps {
  isOpen: boolean;
  initialFile: File | null;
  language: string;
  existingLessonText: string;
  onClose: () => void;
  onApplyText: (payload: {
    mode: 'replace' | 'append';
    text: string;
    topic?: string;
    subject?: string;
  }) => void;
}

const MIN_CROP_SIZE = 0.08;
const FULL_CROP: CropRect = { x: 0.05, y: 0.05, w: 0.9, h: 0.9 };

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load the selected photo.'));
    img.src = src;
  });
}

async function rotateImageDataUrl(src: string, degrees: number): Promise<string> {
  const img = await loadImageElement(src);
  const rad = (degrees * Math.PI) / 180;
  const swap = degrees % 180 !== 0;
  const canvas = document.createElement('canvas');
  canvas.width = swap ? img.naturalHeight : img.naturalWidth;
  canvas.height = swap ? img.naturalWidth : img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(rad);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return canvas.toDataURL('image/jpeg', 0.92);
}

async function cropImageToJpegBase64(
  src: string,
  crop: CropRect,
  maxDimension = 2000
): Promise<{ base64: string; mimeType: string }> {
  const img = await loadImageElement(src);
  const sx = Math.round(crop.x * img.naturalWidth);
  const sy = Math.round(crop.y * img.naturalHeight);
  const sw = Math.max(1, Math.round(crop.w * img.naturalWidth));
  const sh = Math.max(1, Math.round(crop.h * img.naturalHeight));

  const scale = Math.min(1, maxDimension / Math.max(sw, sh));
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, dw, dh);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
  const commaIdx = dataUrl.indexOf(',');
  return {
    base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
    mimeType: 'image/jpeg',
  };
}

export function PhotoScanModal({
  isOpen,
  initialFile,
  language,
  existingLessonText,
  onClose,
  onApplyText,
}: PhotoScanModalProps) {
  const [step, setStep] = useState<'crop' | 'review'>('crop');
  const [reviewTab, setReviewTab] = useState<'words' | 'edit'>('words');
  const [imageSrc, setImageSrc] = useState<string>('');
  const [imageDims, setImageDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [crop, setCrop] = useState<CropRect>(FULL_CROP);
  const [isRotating, setIsRotating] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<ExtractedResult>({
    topic: '',
    subject: '',
    lessonText: '',
  });
  const [selectedWordIndices, setSelectedWordIndices] = useState<number[]>([]);
  const [copiedState, setCopiedState] = useState<'selected' | 'all' | null>(null);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadFile = (file: File) => {
    setError(null);
    setPasteNotice(null);
    setExtracted({ topic: '', subject: '', lessonText: '' });
    setSelectedWordIndices([]);
    setStep('crop');
    setCrop(FULL_CROP);

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      try {
        const img = await loadImageElement(dataUrl);
        setImageDims({ w: img.naturalWidth, h: img.naturalHeight });
        setImageSrc(dataUrl);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load image.');
      }
    };
    reader.onerror = () => setError('Could not read the selected photo.');
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (!isOpen) return;
    if (initialFile) {
      loadFile(initialFile);
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isScanning) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialFile]);

  const wordTokens = useMemo(() => {
    const raw = extracted.lessonText.trim();
    if (!raw) return [];
    return raw.split(/\s+/).filter(Boolean);
  }, [extracted.lessonText]);

  const selectedWordSet = useMemo(
    () => new Set(selectedWordIndices),
    [selectedWordIndices]
  );

  const selectedWordsText = useMemo(() => {
    return [...selectedWordIndices]
      .sort((a, b) => a - b)
      .map((idx) => wordTokens[idx])
      .filter(Boolean)
      .join(' ');
  }, [selectedWordIndices, wordTokens]);

  const cropPixelDims = useMemo(() => {
    if (!imageDims.w || !imageDims.h) return null;
    return {
      w: Math.max(1, Math.round(crop.w * imageDims.w)),
      h: Math.max(1, Math.round(crop.h * imageDims.h)),
    };
  }, [crop, imageDims]);

  if (!isOpen) return null;

  const beginDrag = (mode: DragMode) => (e: ReactPointerEvent<HTMLElement>) => {
    if (!stageRef.current || !mode) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = stageRef.current.getBoundingClientRect();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
      boxWidth: Math.max(1, rect.width),
      boxHeight: Math.max(1, rect.height),
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || !d.mode) return;
    e.preventDefault();
    const dx = (e.clientX - d.startX) / d.boxWidth;
    const dy = (e.clientY - d.startY) / d.boxHeight;
    const sc = d.startCrop;

    if (d.mode === 'move') {
      setCrop({
        x: clamp(sc.x + dx, 0, 1 - sc.w),
        y: clamp(sc.y + dy, 0, 1 - sc.h),
        w: sc.w,
        h: sc.h,
      });
      return;
    }

    let left = sc.x;
    let right = sc.x + sc.w;
    let top = sc.y;
    let bottom = sc.y + sc.h;

    if (d.mode.includes('w')) left = clamp(sc.x + dx, 0, right - MIN_CROP_SIZE);
    if (d.mode.includes('e')) right = clamp(sc.x + sc.w + dx, left + MIN_CROP_SIZE, 1);
    if (d.mode.includes('n')) top = clamp(sc.y + dy, 0, bottom - MIN_CROP_SIZE);
    if (d.mode.includes('s')) bottom = clamp(sc.y + sc.h + dy, top + MIN_CROP_SIZE, 1);

    setCrop({
      x: left,
      y: top,
      w: right - left,
      h: bottom - top,
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleRotate = async () => {
    if (!imageSrc || isRotating) return;
    setIsRotating(true);
    setError(null);
    try {
      const rotated = await rotateImageDataUrl(imageSrc, 90);
      const img = await loadImageElement(rotated);
      setImageSrc(rotated);
      setImageDims({ w: img.naturalWidth, h: img.naturalHeight });
      setCrop(FULL_CROP);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rotate photo.');
    } finally {
      setIsRotating(false);
    }
  };

  const handlePickReplacement = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) loadFile(file);
  };

  const handleRunScan = async (useFull = false) => {
    if (!imageSrc || isScanning) return;
    setIsScanning(true);
    setError(null);
    try {
      const targetCrop: CropRect = useFull ? { x: 0, y: 0, w: 1, h: 1 } : crop;
      const { base64, mimeType } = await cropImageToJpegBase64(imageSrc, targetCrop);
      const res = await fetch(apiUrl('/api/ai/extract-lesson'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          language,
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
      setExtracted({
        topic: String(data.topic || '').trim(),
        subject: String(data.subject || '').trim(),
        lessonText: String(data.lessonText || '').trim(),
      });
      setSelectedWordIndices([]);
      setReviewTab('words');
      setStep('review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to scan textbook photo.');
    } finally {
      setIsScanning(false);
    }
  };

  const toggleWord = (idx: number) => {
    setSelectedWordIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const selectAllWords = () => {
    setSelectedWordIndices(wordTokens.map((_, i) => i));
  };

  const clearSelectedWords = () => {
    setSelectedWordIndices([]);
  };

  const handleCopy = async (kind: 'selected' | 'all') => {
    const textToCopy = kind === 'selected' ? selectedWordsText : extracted.lessonText.trim();
    if (!textToCopy) return;
    setPasteNotice(null);
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedState(kind);
      window.setTimeout(() => setCopiedState(null), 1800);
    } catch {
      setPasteNotice('Clipboard access was blocked. Switch to Edit text to copy manually.');
    }
  };

  const handlePasteFromClipboard = async () => {
    setPasteNotice(null);
    try {
      const clipText = await navigator.clipboard.readText();
      if (!clipText.trim()) {
        setPasteNotice('Clipboard is empty.');
        return;
      }
      setExtracted((prev) => ({
        ...prev,
        lessonText: prev.lessonText.trim()
          ? `${prev.lessonText.trim()}\n\n${clipText.trim()}`
          : clipText.trim(),
      }));
      setReviewTab('edit');
      setPasteNotice('Pasted from clipboard.');
    } catch {
      setPasteNotice('Tap inside the text box and use Paste (Ctrl+V / long press).');
    }
  };

  const applyAndClose = (mode: 'replace' | 'append', text: string) => {
    const clean = text.trim();
    if (!clean) return;
    onApplyText({
      mode,
      text: clean,
      topic: extracted.topic || undefined,
      subject: extracted.subject || undefined,
    });
    onClose();
  };

  const textDir = getTextDir(extracted.lessonText, language);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2 sm:p-4 backdrop-blur-[1px]"
      onClick={() => !isScanning && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Scan textbook photo"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#d5dfd9] bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#eef2ef] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
              Scan Mode
            </p>
            <h2 className="font-display text-lg font-bold text-[#10241c] truncate">
              {step === 'crop' ? 'Crop textbook photo' : 'Select, copy & paste words'}
            </h2>
          </div>
          <button
            type="button"
            disabled={isScanning}
            onClick={onClose}
            aria-label="Close scan mode"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {step === 'crop' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  Drag the box or corners to crop the exact paragraph you want to scan.
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isRotating || isScanning || !imageSrc}
                    onClick={handleRotate}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Rotate</span>
                  </button>
                  <button
                    type="button"
                    disabled={isScanning || !imageSrc}
                    onClick={() => setCrop({ x: 0, y: 0, w: 1, h: 1 })}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Full</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePickReplacement}
                    className="hidden"
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Change photo</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-center rounded-xl bg-slate-900 p-2 sm:p-4 overflow-hidden">
                {imageSrc ? (
                  <div
                    ref={stageRef}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="relative inline-block max-h-[52dvh] select-none touch-none overflow-hidden"
                  >
                    <img
                      src={imageSrc}
                      alt="Uploaded textbook preview"
                      draggable={false}
                      className="block max-h-[52dvh] w-auto max-w-full object-contain pointer-events-none"
                    />

                    {/* Dimmed backdrop outside crop box via box-shadow */}
                    <div
                      onPointerDown={beginDrag('move')}
                      style={{
                        left: `${crop.x * 100}%`,
                        top: `${crop.y * 100}%`,
                        width: `${crop.w * 100}%`,
                        height: `${crop.h * 100}%`,
                        boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.56)',
                      }}
                      className="absolute cursor-move border-2 border-emerald-400"
                    >
                      {/* Rule-of-thirds guides */}
                      <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                        <div className="border-r border-b border-white/25" />
                        <div className="border-r border-b border-white/25" />
                        <div className="border-b border-white/25" />
                        <div className="border-r border-b border-white/25" />
                        <div className="border-r border-b border-white/25" />
                        <div className="border-b border-white/25" />
                        <div className="border-r border-white/25" />
                        <div className="border-r border-white/25" />
                        <div />
                      </div>

                      {/* Corner drag handles */}
                      <span
                        onPointerDown={beginDrag('nw')}
                        className="absolute -left-2 -top-2 h-5 w-5 cursor-nwse-resize rounded-sm border-2 border-white bg-emerald-500 shadow"
                      />
                      <span
                        onPointerDown={beginDrag('ne')}
                        className="absolute -right-2 -top-2 h-5 w-5 cursor-nesw-resize rounded-sm border-2 border-white bg-emerald-500 shadow"
                      />
                      <span
                        onPointerDown={beginDrag('sw')}
                        className="absolute -left-2 -bottom-2 h-5 w-5 cursor-nesw-resize rounded-sm border-2 border-white bg-emerald-500 shadow"
                      />
                      <span
                        onPointerDown={beginDrag('se')}
                        className="absolute -right-2 -bottom-2 h-5 w-5 cursor-nwse-resize rounded-sm border-2 border-white bg-emerald-500 shadow"
                      />

                      {/* Mid-edge drag handles */}
                      <span
                        onPointerDown={beginDrag('n')}
                        className="absolute -top-1.5 left-1/2 h-3 w-7 -translate-x-1/2 cursor-ns-resize rounded-full bg-white shadow"
                      />
                      <span
                        onPointerDown={beginDrag('s')}
                        className="absolute -bottom-1.5 left-1/2 h-3 w-7 -translate-x-1/2 cursor-ns-resize rounded-full bg-white shadow"
                      />
                      <span
                        onPointerDown={beginDrag('w')}
                        className="absolute -left-1.5 top-1/2 h-7 w-3 -translate-y-1/2 cursor-ew-resize rounded-full bg-white shadow"
                      />
                      <span
                        onPointerDown={beginDrag('e')}
                        className="absolute -right-1.5 top-1/2 h-7 w-3 -translate-y-1/2 cursor-ew-resize rounded-full bg-white shadow"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex h-48 w-full items-center justify-center text-sm text-slate-300">
                    Loading photo…
                  </div>
                )}
              </div>

              {cropPixelDims && (
                <p className="text-right font-mono text-[11px] text-slate-500 tabular-nums">
                  Selected area: {cropPixelDims.w} × {cropPixelDims.h} px
                </p>
              )}

              {error && <ConnectServerNotice message={error} onSaved={() => handleRunScan(false)} />}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="tablist"
                  aria-label="Scanned text view"
                  className="inline-flex rounded-lg bg-slate-100 p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reviewTab === 'words'}
                    onClick={() => setReviewTab('words')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                      reviewTab === 'words'
                        ? 'bg-white text-emerald-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Select words
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reviewTab === 'edit'}
                    onClick={() => setReviewTab('edit')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                      reviewTab === 'edit'
                        ? 'bg-white text-emerald-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Edit &amp; paste
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setStep('crop')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer"
                >
                  <Crop className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Re-crop photo</span>
                </button>
              </div>

              {(extracted.subject || extracted.topic) && (
                <p className="text-xs text-slate-500">
                  Detected:{' '}
                  <span className="font-medium text-slate-800">
                    {[extracted.subject, extracted.topic].filter(Boolean).join(' · ')}
                  </span>
                </p>
              )}

              {reviewTab === 'words' ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-slate-600 tabular-nums">
                      {selectedWordIndices.length} of {wordTokens.length} words selected
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={selectAllWords}
                        className="rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1 font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer"
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        disabled={selectedWordIndices.length === 0}
                        onClick={clearSelectedWords}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Clear</span>
                      </button>
                      <button
                        type="button"
                        disabled={selectedWordIndices.length === 0}
                        onClick={() => handleCopy('selected')}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-700/40 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer disabled:opacity-40"
                      >
                        {copiedState === 'selected' ? (
                          <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>{copiedState === 'selected' ? 'Copied' : 'Copy selected'}</span>
                      </button>
                    </div>
                  </div>

                  <div
                    dir={textDir}
                    className="flex max-h-64 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-[#d5dfd9] bg-slate-50/70 p-3"
                  >
                    {wordTokens.length === 0 ? (
                      <p className="text-xs text-slate-500">No words extracted.</p>
                    ) : (
                      wordTokens.map((word, idx) => {
                        const isSelected = selectedWordSet.has(idx);
                        return (
                          <button
                            key={`${idx}-${word}`}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => toggleWord(idx)}
                            className={`rounded-md border px-2 py-1 text-xs leading-tight transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-emerald-700 bg-emerald-700 text-white font-medium shadow-xs'
                                : 'border-slate-200 bg-white text-slate-800 hover:border-emerald-500/60 hover:bg-emerald-50'
                            }`}
                          >
                            {word}
                          </button>
                        );
                      })
                    )}
                  </div>

                  {selectedWordsText && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs text-emerald-950">
                      <p className="font-semibold text-emerald-900">Selected preview:</p>
                      <p dir={textDir} className="mt-1 leading-relaxed break-words">
                        {selectedWordsText}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => handleCopy('all')}
                      disabled={!extracted.lessonText.trim()}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer disabled:opacity-40"
                    >
                      {copiedState === 'all' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedState === 'all' ? 'Copied all' : 'Copy all'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePasteFromClipboard}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer"
                    >
                      <ClipboardPaste className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      <span>Paste from clipboard</span>
                    </button>
                  </div>

                  <textarea
                    dir={textDir}
                    value={extracted.lessonText}
                    onChange={(e) => {
                      setExtracted((prev) => ({ ...prev, lessonText: e.target.value }));
                      setSelectedWordIndices([]);
                    }}
                    rows={8}
                    placeholder="Highlight words to copy, edit text, or paste here…"
                    className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm leading-relaxed text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
              )}

              {pasteNotice && (
                <p className="text-xs text-amber-800">{pasteNotice}</p>
              )}
              {error && <ConnectServerNotice message={error} onSaved={() => handleRunScan(false)} />}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#eef2ef] bg-slate-50 px-4 py-3 sm:px-6 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {step === 'crop' ? (
            <>
              <button
                type="button"
                disabled={isScanning || !imageSrc}
                onClick={() => handleRunScan(true)}
                className="rounded-lg border border-[#d5dfd9] bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                Use full photo
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isScanning}
                  onClick={onClose}
                  className="rounded-lg border border-[#d5dfd9] bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isScanning || !imageSrc}
                  onClick={() => handleRunScan(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                >
                  {isScanning ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Scanning…</span>
                    </>
                  ) : (
                    <>
                      <ScanText className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Scan cropped area</span>
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  applyAndClose(
                    'append',
                    reviewTab === 'words' && selectedWordsText
                      ? selectedWordsText
                      : extracted.lessonText
                  )
                }
                disabled={
                  reviewTab === 'words' && selectedWordsText
                    ? !selectedWordsText.trim()
                    : !extracted.lessonText.trim()
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-3 py-2 text-xs font-medium text-[#10241c] hover:bg-slate-100 cursor-pointer disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {reviewTab === 'words' && selectedWordsText
                    ? 'Append selected'
                    : existingLessonText.trim()
                      ? 'Append to lesson'
                      : 'Add to lesson'}
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  applyAndClose(
                    'replace',
                    reviewTab === 'words' && selectedWordsText
                      ? selectedWordsText
                      : extracted.lessonText
                  )
                }
                disabled={
                  reviewTab === 'words' && selectedWordsText
                    ? !selectedWordsText.trim()
                    : !extracted.lessonText.trim()
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-40"
              >
                <Replace className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {reviewTab === 'words' && selectedWordsText
                    ? 'Use selected words'
                    : 'Use full scanned text'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
