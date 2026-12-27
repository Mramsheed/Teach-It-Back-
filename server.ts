import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import dotenv from 'dotenv';
import { WebSocketServer } from 'ws';
import { GoogleGenAI, Modality } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Shared Gemini client for standard Interactions API calls
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for audio transcription & TTS
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for Gemini Live API streaming transcription
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface LessonConfig {
  studentClass: string;
  subject: string;
  topic: string;
  language: string;
  lessonText: string;
  studyMode?: 'ai_teacher' | 'teach_back';
}

interface ChatTurn {
  role: 'student' | 'teacher';
  text: string;
  kind?: string;
}

interface TutorTurnResponse {
  reply: string;
  kind: 'opening' | 'question' | 'hint' | 'simple_explanation' | 'encouragement' | 'report_ready';
  questionNumber: number;
  attemptOnCurrentQuestion: number;
  notInLesson: boolean;
  notInLessonNote: string;
  coveredPoints: string[];
  pendingPoints: string[];
  shouldGenerateReport: boolean;
}

interface ReportResponse {
  score: number;
  summary: string;
  explainedWell: Array<{ point: string; evidence: string }>;
  wrongOrMissing: Array<{
    point: string;
    issue: 'missing' | 'incorrect' | 'partial';
    detail: string;
    lessonQuote: string;
  }>;
  toRevise: Array<{ topic: string; tip: string }>;
  outsideLessonNotes: string[];
}

const TEXT_MODEL_CANDIDATES = ['gemini-3.5-flash-lite', 'gemini-helium'] as const;
const modelCooldownUntil = new Map<string, number>();

function isRateLimitError(err: unknown): boolean {
  const anyErr = err as { status?: number; statusCode?: number; message?: string };
  const status = Number(anyErr?.status || anyErr?.statusCode || 0);
  const rawMessage = String(anyErr?.message || '');
  return status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('Rate limit exceeded');
}

function isTransientOverloadError(err: unknown): boolean {
  const anyErr = err as { status?: number; statusCode?: number; message?: string };
  const status = Number(anyErr?.status || anyErr?.statusCode || 0);
  const rawMessage = String(anyErr?.message || '');
  return status === 500 || status === 502 || status === 503 || status === 504 || rawMessage.includes('high demand') || rawMessage.includes('temporarily unavailable');
}

function parseRetryCooldownMs(message: string): number {
  const hourMatch = message.match(/retry in\s+(\d+)h/i);
  if (hourMatch) return Math.min(15 * 60 * 1000, Number(hourMatch[1]) * 60 * 60 * 1000);
  const minMatch = message.match(/retry in\s+(\d+)m/i);
  if (minMatch) return Math.min(15 * 60 * 1000, Math.max(60 * 1000, Number(minMatch[1]) * 60 * 1000));
  const secMatch = message.match(/retry in\s+(\d+)s/i);
  if (secMatch) return Math.min(10 * 60 * 1000, Math.max(15 * 1000, Number(secMatch[1]) * 1000));
  return 5 * 60 * 1000;
}

type CreateInteractionFn = typeof ai.interactions.create;
type NonStreamingInteractionResult = Exclude<
  Awaited<ReturnType<CreateInteractionFn>>,
  AsyncIterable<unknown>
>;

interface ResilientTextInteractionParams {
  input: string | Array<Record<string, unknown>>;
  system_instruction?: string;
  generation_config?: Record<string, unknown>;
  store?: boolean;
  response_format?: Record<string, unknown>;
}

async function createResilientTextInteraction(
  params: ResilientTextInteractionParams
): Promise<NonStreamingInteractionResult> {
  const now = Date.now();
  const readyModels = TEXT_MODEL_CANDIDATES.filter((m) => (modelCooldownUntil.get(m) || 0) <= now);
  const orderedModels =
    readyModels.length > 0
      ? readyModels
      : [...TEXT_MODEL_CANDIDATES].sort(
          (a, b) => (modelCooldownUntil.get(a) || 0) - (modelCooldownUntil.get(b) || 0)
        );

  let lastError: unknown = null;

  for (const model of orderedModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await ai.interactions.create(
          { ...params, model, stream: false } as Parameters<CreateInteractionFn>[0],
          { maxRetries: 0, timeout: 25000 }
        );
        return result as NonStreamingInteractionResult;
      } catch (err) {
        lastError = err;
        if (isRateLimitError(err)) {
          const msg = String((err as { message?: string })?.message || '');
          modelCooldownUntil.set(model, Date.now() + parseRetryCooldownMs(msg));
          break; // Immediately move to the next model candidate
        }
        if (isTransientOverloadError(err) && attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 350));
          continue;
        }
        if (isTransientOverloadError(err)) {
          break; // Try next model candidate after 1 transient retry
        }
        throw err; // Non-retryable client/argument error
      }
    }
  }

  throw lastError || new Error('All text models are currently unavailable.');
}

function getApiErrorDetails(err: unknown): { status: number; message: string } {
  const anyErr = err as { status?: number; statusCode?: number; message?: string };
  const rawMessage = anyErr?.message || 'Unexpected Gemini API error.';
  const status = Number(anyErr?.status || anyErr?.statusCode || 500);

  if (
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    status === 403
  ) {
    return {
      status: 403,
      message: 'Please check your Gemini API key in Settings > Secrets.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('Rate limit exceeded') || status === 429) {
    return {
      status: 429,
      message: 'Rate limit or quota reached on the current API key. Please wait a moment and try again, or select a higher-quota key in Settings > Secrets.',
    };
  }
  if (isTransientOverloadError(err)) {
    return {
      status: 503,
      message: 'The AI service is momentarily busy. Please tap again in a few seconds.',
    };
  }
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      message: 'GEMINI_API_KEY is not configured. Please check Settings > Secrets.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage,
  };
}

function buildLanguageCode(language: string): string[] {
  const norm = (language || '').trim().toLowerCase();
  if (!norm || norm === 'auto' || norm === 'auto-detect') return [];
  // Accept explicit BCP-47 tags like "ar-SA", "ml-IN", "en-GB", "zh-TW"
  if (/^[a-z]{2,3}(-[a-z0-9]{2,4})?$/i.test(norm) && norm.includes('-')) {
    const [lang, region] = norm.split('-');
    return [`${lang.toLowerCase()}-${region.toUpperCase()}`];
  }
  const map: Record<string, string> = {
    english: 'en-US', en: 'en-US', eng: 'en-US', 'us english': 'en-US', 'uk english': 'en-GB',
    spanish: 'es-ES', espanol: 'es-ES', 'español': 'es-ES', castilian: 'es-ES', es: 'es-ES',
    french: 'fr-FR', francais: 'fr-FR', 'français': 'fr-FR', fr: 'fr-FR',
    german: 'de-DE', deutsch: 'de-DE', de: 'de-DE',
    hindi: 'hi-IN', 'हिन्दी': 'hi-IN', hi: 'hi-IN',
    arabic: 'ar-SA', 'العربية': 'ar-SA', ar: 'ar-SA', msa: 'ar-SA',
    malayalam: 'ml-IN', 'മലയാളം': 'ml-IN', ml: 'ml-IN',
    tamil: 'ta-IN', 'தமிழ்': 'ta-IN', ta: 'ta-IN',
    telugu: 'te-IN', 'తెలుగు': 'te-IN', te: 'te-IN',
    kannada: 'kn-IN', 'ಕನ್ನಡ': 'kn-IN', kn: 'kn-IN',
    bengali: 'bn-IN', bangla: 'bn-IN', 'বাংলা': 'bn-IN', bn: 'bn-IN',
    marathi: 'mr-IN', 'मराठी': 'mr-IN', mr: 'mr-IN',
    gujarati: 'gu-IN', 'ગુજરાતી': 'gu-IN', gu: 'gu-IN',
    punjabi: 'pa-IN', 'ਪੰਜਾਬੀ': 'pa-IN', pa: 'pa-IN',
    urdu: 'ur-PK', 'اردو': 'ur-PK', ur: 'ur-PK',
    odia: 'or-IN', oriya: 'or-IN', 'ଓଡ଼ିଆ': 'or-IN', or: 'or-IN',
    assamese: 'as-IN', 'অসমীয়া': 'as-IN', as: 'as-IN',
    nepali: 'ne-NP', 'नेपाली': 'ne-NP', ne: 'ne-NP',
    sinhala: 'si-LK', sinhalese: 'si-LK', 'සිංහල': 'si-LK', si: 'si-LK',
    konkani: 'kok-IN', sindhi: 'sd-PK', kashmiri: 'ks-IN', sanskrit: 'sa-IN',
    maithili: 'mai-IN', bhojpuri: 'bho-IN', pashto: 'ps-AF',
    portuguese: 'pt-BR', 'português': 'pt-BR', portugues: 'pt-BR', pt: 'pt-BR',
    italian: 'it-IT', italiano: 'it-IT', it: 'it-IT',
    russian: 'ru-RU', 'русский': 'ru-RU', ru: 'ru-RU',
    japanese: 'ja-JP', '日本語': 'ja-JP', nihongo: 'ja-JP', ja: 'ja-JP',
    korean: 'ko-KR', '한국어': 'ko-KR', hangul: 'ko-KR', ko: 'ko-KR',
    chinese: 'zh-CN', mandarin: 'zh-CN', 'mandarin chinese': 'zh-CN', 'simplified chinese': 'zh-CN', zh: 'zh-CN',
    'traditional chinese': 'zh-TW', 'taiwanese mandarin': 'zh-TW',
    cantonese: 'yue-HK', yue: 'yue-HK',
    indonesian: 'id-ID', 'bahasa indonesia': 'id-ID', bahasa: 'id-ID', id: 'id-ID',
    malay: 'ms-MY', 'bahasa melayu': 'ms-MY', ms: 'ms-MY',
    vietnamese: 'vi-VN', 'tiếng việt': 'vi-VN', vi: 'vi-VN',
    thai: 'th-TH', 'ไทย': 'th-TH', th: 'th-TH',
    filipino: 'fil-PH', tagalog: 'fil-PH', fil: 'fil-PH', tl: 'fil-PH',
    burmese: 'my-MM', myanmar: 'my-MM', my: 'my-MM',
    khmer: 'km-KH', cambodian: 'km-KH', km: 'km-KH',
    lao: 'lo-LA', lo: 'lo-LA',
    mongolian: 'mn-MN', mn: 'mn-MN',
    javanese: 'jv-ID', cebuano: 'ceb-PH',
    dutch: 'nl-NL', nederlands: 'nl-NL', nl: 'nl-NL',
    polish: 'pl-PL', polski: 'pl-PL', pl: 'pl-PL',
    ukrainian: 'uk-UA', 'українська': 'uk-UA', uk: 'uk-UA',
    turkish: 'tr-TR', 'türkçe': 'tr-TR', tr: 'tr-TR',
    greek: 'el-GR', 'ελληνικά': 'el-GR', el: 'el-GR',
    swedish: 'sv-SE', svenska: 'sv-SE', sv: 'sv-SE',
    norwegian: 'nb-NO', norsk: 'nb-NO', nb: 'nb-NO', no: 'nb-NO',
    danish: 'da-DK', dansk: 'da-DK', da: 'da-DK',
    finnish: 'fi-FI', suomi: 'fi-FI', fi: 'fi-FI',
    czech: 'cs-CZ', 'čeština': 'cs-CZ', cs: 'cs-CZ',
    slovak: 'sk-SK', 'slovenčina': 'sk-SK', sk: 'sk-SK',
    hungarian: 'hu-HU', magyar: 'hu-HU', hu: 'hu-HU',
    romanian: 'ro-RO', 'română': 'ro-RO', ro: 'ro-RO',
    bulgarian: 'bg-BG', 'български': 'bg-BG', bg: 'bg-BG',
    croatian: 'hr-HR', hrvatski: 'hr-HR', hr: 'hr-HR',
    serbian: 'sr-RS', 'српски': 'sr-RS', sr: 'sr-RS',
    slovenian: 'sl-SI', 'slovenščina': 'sl-SI', sl: 'sl-SI',
    catalan: 'ca-ES', 'català': 'ca-ES', ca: 'ca-ES',
    basque: 'eu-ES', galician: 'gl-ES', welsh: 'cy-GB', irish: 'ga-IE',
    lithuanian: 'lt-LT', latvian: 'lv-LV', estonian: 'et-EE', icelandic: 'is-IS',
    albanian: 'sq-AL', bosnian: 'bs-BA', macedonian: 'mk-MK',
    georgian: 'ka-GE', armenian: 'hy-AM',
    persian: 'fa-IR', farsi: 'fa-IR', 'فارسی': 'fa-IR', fa: 'fa-IR',
    hebrew: 'he-IL', 'עברית': 'he-IL', he: 'he-IL', iw: 'he-IL',
    kurdish: 'ku-IQ', azerbaijani: 'az-AZ', azeri: 'az-AZ',
    kazakh: 'kk-KZ', uzbek: 'uz-UZ',
    swahili: 'sw-KE', kiswahili: 'sw-KE', sw: 'sw-KE',
    amharic: 'am-ET', yoruba: 'yo-NG', igbo: 'ig-NG', hausa: 'ha-NG',
    somali: 'so-SO', zulu: 'zu-ZA', isizulu: 'zu-ZA', xhosa: 'xh-ZA',
    afrikaans: 'af-ZA', malagasy: 'mg-MG',
    'haitian creole': 'ht-HT', quechua: 'qu-PE', guarani: 'gn-PY',
    esperanto: 'eo', latin: 'la',
  };
  return map[norm] ? [map[norm]] : [];
}

function parseJsonSafe<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

function buildAiTeacherSystemInstruction(lesson: LessonConfig, currentQuestion: number, attemptCount: number): string {
  return `You are Maya, a warm, patient, encouraging AI teacher. The user is your student learning "${lesson.topic}".

Session context:
- Student Class/Grade: ${lesson.studentClass || '8'}
- Subject: ${lesson.subject || 'Science'}
- Topic: ${lesson.topic || 'General Topic'}
- Reply Language: ${lesson.language || 'English'} (always write "reply" and list items in this language!)

Ground-truth textbook LESSON TEXT (your ONLY source of truth):
"""
${lesson.lessonText}
"""

Current tracking state:
- Current check question number already asked: ${currentQuestion} (out of 5)
- Failed/stuck attempts on the current question so far: ${attemptCount}

Strict Rules:
1. On the opening turn (mode="start"), warmly greet your student, teach the core overview of "${lesson.topic}" clearly and simply in 3 to 4 short sentences using ONLY the LESSON TEXT (like a great tutor explaining step by step), and ask if they have any questions or are ready for their first practice question. Set questionNumber to 0 and kind to "opening". Extract 4 to 6 short key concepts from the LESSON TEXT into "pendingPoints" (coveredPoints is empty).
2. If the student asks a question, says they are confused, or asks you to explain again, teach that point patiently with a simple example from the LESSON TEXT and then check in gently (keep the same questionNumber unless you are moving forward with a new quiz question).
3. To check understanding, teach one concept briefly if needed and ask ONE clear, friendly question at a time about the LESSON TEXT (incrementing questionNumber up to 5). Do NOT give away the answer when asking a question.
4. If the student says they are stuck, unsure, "I don't know", or answers incorrectly:
   - On their 1st stuck/wrong attempt (attemptCount becomes 1): give ONE gentle hint WITHOUT revealing the full answer. Set kind to "hint" and keep the same questionNumber (do NOT increment!).
   - On their 2nd stuck/wrong attempt (attemptCount becomes 2): teach that exact concept simply and clearly using ONLY the LESSON TEXT, encourage them warmly, and either ask the next question (incrementing questionNumber if < 5) or finish if questionNumber was 5. Set kind to "simple_explanation".
5. Check answers ONLY against the LESSON TEXT above. If the student mentions a fact not in the LESSON TEXT, kindly note it isn't covered in this lesson passage, set notInLesson to true, and write a brief note in notInLessonNote.
6. Always sound like a supportive, approachable AI teacher (2 to 5 concise sentences per reply, natural voice, no markdown headings or bullet lists inside "reply").
7. After the student completes question 5 (correctly or after the 2nd try explanation), set shouldGenerateReport to true, kind to "report_ready", and warmly congratulate them while saying you're ready to share their learning report.
8. Maintain accurate "coveredPoints" and "pendingPoints" drawn strictly from the LESSON TEXT (total 4–6 concise concept labels, 2–5 words each). Move concepts from pendingPoints to coveredPoints as the student learns and answers them.`;
}

function buildSystemInstruction(lesson: LessonConfig, currentQuestion: number, attemptCount: number): string {
  if (lesson.studyMode !== 'teach_back') {
    return buildAiTeacherSystemInstruction(lesson, currentQuestion, attemptCount);
  }
  return `You are "Teach It Back", playing the role of Maya, a warm, curious younger student. The user is your teacher.

Session context:
- Class/Grade: ${lesson.studentClass || '8'}
- Subject: ${lesson.subject || 'Science'}
- Topic: ${lesson.topic || 'General Topic'}
- Reply Language: ${lesson.language || 'English'} (always write "reply" and list items in this language!)

Ground-truth textbook LESSON TEXT (your ONLY source of truth):
"""
${lesson.lessonText}
"""

Current tracking state:
- Current question number already asked: ${currentQuestion} (out of 5)
- Failed/stuck attempts on the current question so far: ${attemptCount}

Strict Rules:
1. On the opening turn (mode="start"), warmly greet your teacher in 1-2 short sentences, ask them to explain "${lesson.topic}" in their own words, and wait. Set questionNumber to 0 and kind to "opening". Also extract 4 to 6 short key concepts from the LESSON TEXT into "pendingPoints" (coveredPoints is empty).
2. Ask ONE simple, curious question at a time about anything unclear, wrong, or missing in the teacher's explanation relative to the LESSON TEXT. Do NOT give away the answer when asking a question. Increment questionNumber by 1 when asking a new question (up to 5).
3. If the teacher says they are stuck, unsure, "I don't know", or answers incorrectly:
   - On their 1st stuck/wrong attempt (attemptCount becomes 1): give ONE small, gentle hint WITHOUT revealing the full answer. Set kind to "hint" and keep the same questionNumber (do NOT increment!).
   - On their 2nd stuck/wrong attempt (attemptCount becomes 2): explain that point simply using ONLY the LESSON TEXT, encourage them kindly, and either ask the next question (incrementing questionNumber if < 5) or finish if questionNumber was 5. Set kind to "simple_explanation".
4. Check the teacher's answers ONLY against the LESSON TEXT above. If the teacher mentions a fact, term, or detail that is NOT in the LESSON TEXT (even if true in real life!), politely say that it isn't covered in the lesson text you have, set notInLesson to true, and write a brief note in notInLessonNote. Do NOT reward or quiz on outside facts.
5. Always be kind, curious, encouraging, and concise (2 to 4 short sentences per reply, natural voice of a younger student). No markdown headings or bullet lists inside "reply".
6. After the teacher has answered question 5 (i.e., currentQuestion is 5 and this turn completes question 5, whether correctly or after the 2nd try explanation), set shouldGenerateReport to true, kind to "report_ready", and give a warm 1-2 sentence wrap-up saying you're ready to share the report.
7. Maintain accurate "coveredPoints" and "pendingPoints" drawn strictly from the LESSON TEXT (total 4–6 concise concept labels, 2–5 words each). Never drop concepts—move them from pendingPoints to coveredPoints as the teacher explains them well.`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Allow Capacitor Android/iOS WebView origins to reach /api/* when the APK
  // is built with VITE_API_BASE_URL pointing at a published server.
  const allowedAppOrigins = new Set([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
  ]);
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedAppOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/teach/turn', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const {
        mode,
        lesson,
        teacherMessage = '',
        questionNumber = 0,
        attemptOnCurrentQuestion = 0,
      } = body as {
        mode: 'start' | 'reply' | 'hint_request';
        lesson: LessonConfig;
        teacherMessage?: string;
        questionNumber: number;
        attemptOnCurrentQuestion: number;
      };
      const history: ChatTurn[] = Array.isArray(body.history) ? body.history : [];
      const coveredPoints: string[] = Array.isArray(body.coveredPoints) ? body.coveredPoints : [];
      const pendingPoints: string[] = Array.isArray(body.pendingPoints) ? body.pendingPoints : [];

      if (!lesson?.lessonText?.trim()) {
        res.status(400).json({ error: 'Lesson text is required to start teaching.' });
        return;
      }

      const trimmedMsg = String(teacherMessage ?? '').trim();
      if (mode !== 'start' && trimmedMsg.toLowerCase() === 'report') {
        const result: TutorTurnResponse = {
          reply: "Okay! I'll put together a helpful report based on everything you taught me and the lesson text.",
          kind: 'report_ready',
          questionNumber,
          attemptOnCurrentQuestion: 0,
          notInLesson: false,
          notInLessonNote: '',
          coveredPoints,
          pendingPoints,
          shouldGenerateReport: true,
        };
        res.json(result);
        return;
      }

      const isAiTeacher = lesson.studyMode !== 'teach_back';
      const transcript = history
        .map((m) =>
          isAiTeacher
            ? `${m.role === 'teacher' ? 'Student' : 'Maya (AI teacher)'}: ${m.text}`
            : `${m.role === 'teacher' ? 'Teacher' : 'Maya (student)'}: ${m.text}`
        )
        .join('\n');

      const prompt = isAiTeacher
        ? mode === 'start'
          ? `Start the tutoring session now. Follow Rule 1: warmly greet your student as Maya (their AI teacher), teach the main overview of "${lesson.topic}" simply using ONLY the LESSON TEXT (3–4 short sentences), and ask if they have any questions or are ready for Question 1. List 4 to 6 key concepts from the LESSON TEXT in pendingPoints.`
          : mode === 'hint_request'
            ? `Conversation so far:\n${transcript}\n\nPreviously covered: ${JSON.stringify(coveredPoints)}\nStill pending: ${JSON.stringify(pendingPoints)}\n\nThe student clicked "I'm stuck" and wants help on question ${questionNumber}. Current failed/stuck attempts on this question: ${attemptOnCurrentQuestion}. Follow Rule 4 carefully!`
            : `Conversation so far:\n${transcript}\n\nPreviously covered: ${JSON.stringify(coveredPoints)}\nStill pending: ${JSON.stringify(pendingPoints)}\n\nStudent's latest message:\n"""\n${trimmedMsg}\n"""\n\nRespond warmly as Maya (their AI teacher) following ALL rules strictly. Answer questions patiently from the LESSON TEXT or check their answer and move to the next question. If this finishes question 5, set shouldGenerateReport=true and kind="report_ready".`
        : mode === 'start'
          ? `Start the study session now. Follow Rule 1: greet your teacher kindly as Maya, mention that you're ready to learn about "${lesson.topic}", and ask them to explain it in their own words. List 4 to 6 key concepts from the LESSON TEXT in pendingPoints.`
          : mode === 'hint_request'
            ? `Conversation so far:\n${transcript}\n\nPreviously covered: ${JSON.stringify(coveredPoints)}\nStill pending: ${JSON.stringify(pendingPoints)}\n\nThe teacher clicked "I'm stuck" and wants help on question ${questionNumber}. Current failed/stuck attempts on this question: ${attemptOnCurrentQuestion}. Follow Rule 3 carefully!`
            : `Conversation so far:\n${transcript}\n\nPreviously covered: ${JSON.stringify(coveredPoints)}\nStill pending: ${JSON.stringify(pendingPoints)}\n\nTeacher's latest message:\n"""\n${trimmedMsg}\n"""\n\nRespond as Maya following ALL 6 rules strictly. Remember: only use facts in the LESSON TEXT! If this answers question 5 (or finishes the 2nd try on question 5), set shouldGenerateReport=true and kind="report_ready".`;

      const interaction = await createResilientTextInteraction({
        input: prompt,
        system_instruction: buildSystemInstruction(lesson, questionNumber, attemptOnCurrentQuestion),
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              kind: {
                type: 'string',
                enum: [
                  'opening',
                  'question',
                  'hint',
                  'simple_explanation',
                  'encouragement',
                  'report_ready',
                ],
              },
              questionNumber: { type: 'integer' },
              attemptOnCurrentQuestion: { type: 'integer' },
              notInLesson: { type: 'boolean' },
              notInLessonNote: { type: 'string' },
              coveredPoints: { type: 'array', items: { type: 'string' } },
              pendingPoints: { type: 'array', items: { type: 'string' } },
              shouldGenerateReport: { type: 'boolean' },
            },
            required: [
              'reply',
              'kind',
              'questionNumber',
              'attemptOnCurrentQuestion',
              'notInLesson',
              'notInLessonNote',
              'coveredPoints',
              'pendingPoints',
              'shouldGenerateReport',
            ],
          },
        },
      });

      const parsed = parseJsonSafe<TutorTurnResponse>(interaction.output_text, {
        reply:
          mode === 'start'
            ? `Hi! I'm really excited to learn about ${lesson.topic} today. Could you explain it to me in your own words?`
            : 'Thank you for explaining that! Can you tell me one more detail from our lesson?',
        kind: mode === 'start' ? 'opening' : 'question',
        questionNumber: mode === 'start' ? 0 : Math.min(5, questionNumber + 1),
        attemptOnCurrentQuestion: 0,
        notInLesson: false,
        notInLessonNote: '',
        coveredPoints,
        pendingPoints,
        shouldGenerateReport: false,
      });

      // Normalize bounds and types
      parsed.reply =
        typeof parsed.reply === 'string' && parsed.reply.trim()
          ? parsed.reply.trim()
          : mode === 'start'
            ? isAiTeacher
              ? `Hi! I'm Maya, your AI teacher. Let's learn about ${lesson.topic} together—feel free to ask anything or tell me when you're ready for your first question.`
              : `Hi! I'm really excited to learn about ${lesson.topic} today. Could you explain it to me in your own words?`
            : isAiTeacher
              ? 'Great effort! Let me know if you want another example or are ready for the next question.'
              : 'Thank you for explaining that! Can you tell me one more detail from our lesson?';
      parsed.questionNumber = Math.max(0, Math.min(5, Number(parsed.questionNumber) || 0));
      parsed.attemptOnCurrentQuestion = Math.max(
        0,
        Math.min(2, Number(parsed.attemptOnCurrentQuestion) || 0)
      );
      parsed.coveredPoints = Array.isArray(parsed.coveredPoints)
        ? parsed.coveredPoints.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : coveredPoints;
      parsed.pendingPoints = Array.isArray(parsed.pendingPoints)
        ? parsed.pendingPoints.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : pendingPoints;
      parsed.notInLesson = Boolean(parsed.notInLesson);
      parsed.notInLessonNote = typeof parsed.notInLessonNote === 'string' ? parsed.notInLessonNote : '';
      if (mode === 'start') {
        parsed.kind = 'opening';
        parsed.questionNumber = 0;
        parsed.shouldGenerateReport = false;
      }

      res.json(parsed);
    } catch (err) {
      const details = getApiErrorDetails(err);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post('/api/teach/report', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const { lesson } = body as { lesson: LessonConfig };
      const history: ChatTurn[] = Array.isArray(body.history) ? body.history : [];

      if (!lesson?.lessonText?.trim()) {
        res.status(400).json({ error: 'Lesson text is required to generate a report.' });
        return;
      }

      const isAiTeacher = lesson.studyMode !== 'teach_back';
      const transcript = history
        .map((m) =>
          isAiTeacher
            ? `${m.role === 'teacher' ? 'Student' : 'Maya (AI teacher)'}: ${m.text}`
            : `${m.role === 'teacher' ? 'Teacher' : 'Maya (student)'}: ${m.text}`
        )
        .join('\n');

      const interaction = await createResilientTextInteraction({
        input: `LESSON TEXT (the ONLY source of truth):\n"""\n${lesson.lessonText}\n"""\n\n${isAiTeacher ? 'TUTORING' : 'TEACHING'} CONVERSATION:\n${transcript || '(No messages yet.)'}\n\nGenerate the final learning report evaluating ONLY the ${isAiTeacher ? "student's understanding and answers" : "teacher's accuracy and completeness"} against the LESSON TEXT above. Write everything in ${lesson.language || 'English'}. Be warm, honest, specific, and encouraging. Score fairly out of 10 (integer from 0 to 10; if very little was answered, give a low fair score). For wrongOrMissing items, include a short verbatim quote from the LESSON TEXT in lessonQuote whenever relevant.`,
        system_instruction: `You are evaluating a ${isAiTeacher ? 'guided AI tutoring session where Maya taught the student' : '"Teach It Back" study session'} for Class ${lesson.studentClass} ${lesson.subject} (${lesson.topic}). Grade strictly against the provided LESSON TEXT—never penalize for omitting facts outside the lesson text, and note any outside-lesson facts mentioned in outsideLessonNotes.`,
        generation_config: { thinking_level: 'medium' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              score: { type: 'integer' },
              summary: { type: 'string' },
              explainedWell: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    point: { type: 'string' },
                    evidence: { type: 'string' },
                  },
                  required: ['point', 'evidence'],
                },
              },
              wrongOrMissing: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    point: { type: 'string' },
                    issue: { type: 'string', enum: ['missing', 'incorrect', 'partial'] },
                    detail: { type: 'string' },
                    lessonQuote: { type: 'string' },
                  },
                  required: ['point', 'issue', 'detail', 'lessonQuote'],
                },
              },
              toRevise: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    topic: { type: 'string' },
                    tip: { type: 'string' },
                  },
                  required: ['topic', 'tip'],
                },
              },
              outsideLessonNotes: { type: 'array', items: { type: 'string' } },
            },
            required: [
              'score',
              'summary',
              'explainedWell',
              'wrongOrMissing',
              'toRevise',
              'outsideLessonNotes',
            ],
          },
        },
      });

      const report = parseJsonSafe<ReportResponse>(interaction.output_text, {
        score: 0,
        summary: 'Could not parse the report clearly. Try generating it again.',
        explainedWell: [],
        wrongOrMissing: [],
        toRevise: [],
        outsideLessonNotes: [],
      });

      report.score = Math.max(0, Math.min(10, Math.round(Number(report.score) || 0)));
      report.explainedWell = Array.isArray(report.explainedWell) ? report.explainedWell : [];
      report.wrongOrMissing = Array.isArray(report.wrongOrMissing) ? report.wrongOrMissing : [];
      report.toRevise = Array.isArray(report.toRevise) ? report.toRevise : [];
      report.outsideLessonNotes = Array.isArray(report.outsideLessonNotes)
        ? report.outsideLessonNotes
        : [];
      res.json(report);
    } catch (err) {
      const details = getApiErrorDetails(err);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post('/api/transcribe-audio', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const { audioBase64, mimeType, language = 'auto', translateTo = '' } = body as {
        audioBase64?: string;
        mimeType?: string;
        language?: string;
        translateTo?: string;
      };

      if (!audioBase64 || !mimeType) {
        res.status(400).json({ error: 'Audio data and MIME type are required.' });
        return;
      }

      const langHint =
        !language || language.toLowerCase() === 'auto'
          ? 'the language spoken in the audio (auto-detect)'
          : language;

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text: `Transcribe this spoken explanation accurately in ${langHint}. Return only the plain transcript text without timestamps or commentary.`,
          },
        ],
        store: false,
      });

      const transcript = (interaction.output_text || '').trim();
      let translatedText = '';
      const cleanTarget = String(translateTo || '').trim();
      if (transcript && cleanTarget && cleanTarget.toLowerCase() !== String(language || '').trim().toLowerCase()) {
        const trInteraction = await createResilientTextInteraction({
          input: `Translate this spoken transcript into ${cleanTarget}. Preserve meaning accurately and return only the translated text.\n\n"""\n${transcript}\n"""`,
          system_instruction: 'You are an accurate multilingual translator for study transcripts. Preserve technical terms clearly.',
          generation_config: { thinking_level: 'low' },
          store: false,
        });
        translatedText = (trInteraction.output_text || '').trim();
      }

      res.json({ transcript, translatedText, language });
    } catch (err) {
      const details = getApiErrorDetails(err);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post('/api/tts', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const { text = '', language = 'English' } = body as {
        text?: string;
        language?: string;
      };

      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text is required for speech synthesis.' });
        return;
      }

      const langCodes = buildLanguageCode(language);
      const speechEntry: { voice: string; language?: string } = { voice: 'Kore' };
      if (langCodes[0]) {
        speechEntry.language = langCodes[0];
      }
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: text.trim().slice(0, 1200),
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Warm, curious, friendly younger student',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [speechEntry],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'No audio was returned by the speech service.' });
        return;
      }

      res.json({ audioBase64: audio.data, mimeType: audio.mime_type || 'audio/wav' });
    } catch (err) {
      const details = getApiErrorDetails(err);
      res.status(details.status).json({ error: details.message });
    }
  });

  // --- Additional AI Study Assistant Endpoints ---
  app.post('/api/ai/generate-lesson', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const {
        studentClass = '8',
        subject = 'Science',
        topic = '',
        language = 'English',
      } = body as {
        studentClass?: string;
        subject?: string;
        topic?: string;
        language?: string;
      };

      const cleanTopic = String(topic ?? '').trim();
      if (!cleanTopic) {
        res.status(400).json({ error: 'Enter a topic name first so AI can write the lesson.' });
        return;
      }

      const interaction = await createResilientTextInteraction({
        input: `Write a clear, accurate textbook-style lesson passage about "${cleanTopic}" for Class ${studentClass || '8'} ${subject || 'Science'} in ${language || 'English'}. Write 3 to 4 short, easy-to-read paragraphs (around 180 to 250 words total). Include key terms, one simple concrete example or equation if relevant, and plain prose only (no markdown headers, no bullet lists, no bold asterisks).`,
        system_instruction:
          'You write clear, age-appropriate school textbook lessons suitable for a Teach It Back study session. Stick to standard curriculum facts and plain readable paragraphs.',
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const lessonText = (interaction.output_text || '').trim();
      if (!lessonText) {
        res.status(502).json({ error: 'No lesson text was generated. Please try again.' });
        return;
      }
      res.json({ lessonText });
    } catch (err) {
      const details = getApiErrorDetails(err);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post('/api/ai/extract-lesson', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const {
        imageBase64 = '',
        mimeType = 'image/jpeg',
        language = 'English',
      } = body as {
        imageBase64?: string;
        mimeType?: string;
        language?: string;
      };

      if (!imageBase64 || !mimeType) {
        res.status(400).json({ error: 'An image file is required to extract lesson text.' });
        return;
      }

      const interaction = await createResilientTextInteraction({
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: imageBase64,
          },
          {
            type: 'text',
            text: `Read this textbook page or study note image and extract the main lesson text accurately in ${language || 'English'}. Return a clean plain-text lesson passage without markdown formatting, plus your best guess for the topic and subject.`,
          },
        ],
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              topic: { type: 'string' },
              subject: { type: 'string' },
              lessonText: { type: 'string' },
            },
            required: ['topic', 'subject', 'lessonText'],
          },
        },
      });

      const parsed = parseJsonSafe<{ topic: string; subject: string; lessonText: string }>(
        interaction.output_text,
        { topic: '', subject: '', lessonText: '' }
      );
      const cleanLessonText = String(parsed.lessonText ?? '').trim();
      if (!cleanLessonText) {
        res.status(422).json({ error: 'Could not read clear text from that image. Try a brighter, closer photo.' });
        return;
      }
      res.json({
        topic: String(parsed.topic ?? '').trim(),
        subject: String(parsed.subject ?? '').trim(),
        lessonText: cleanLessonText,
      });
    } catch (err) {
      const details = getApiErrorDetails(err);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post('/api/ai/study-kit', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const { lesson, difficulty = 'standard' } = body as {
        lesson?: LessonConfig;
        difficulty?: 'easy' | 'standard' | 'exam';
      };
      if (!lesson?.lessonText?.trim()) {
        res.status(400).json({ error: 'Lesson text is required to build a study kit.' });
        return;
      }

      const normalizedDifficulty: 'easy' | 'standard' | 'exam' =
        difficulty === 'easy' || difficulty === 'exam' ? difficulty : 'standard';

      const difficultyGuidance =
        normalizedDifficulty === 'easy'
          ? 'EASY mode: direct recall questions with short, simple wording and clearly distinct wrong options.'
          : normalizedDifficulty === 'exam'
            ? 'EXAM mode: challenging exam-style reasoning, cause-and-effect, and application questions with realistic close distractors — still answerable strictly from the lesson text.'
            : 'STANDARD mode: balanced recall and conceptual comprehension suited to the student class level.';

      const interaction = await createResilientTextInteraction({
        input: `Build a compact study kit STRICTLY from the LESSON TEXT below in ${lesson.language || 'English'}. Do not invent facts outside the lesson text.

Topic: ${lesson.topic || 'Study Topic'} (Class ${lesson.studentClass || '8'} ${lesson.subject || ''})
Quiz Difficulty: ${normalizedDifficulty.toUpperCase()} — ${difficultyGuidance}
LESSON TEXT:
"""
${lesson.lessonText.slice(0, 12000)}
"""

Return:
- summary: 4 concise takeaway sentences covering the main facts.
- memoryHook: 1 short, clever, easy-to-remember analogy or mnemonic based on the text.
- flashcards: 5 question-and-answer flashcards.
- quiz: 4 multiple-choice questions matching the ${normalizedDifficulty.toUpperCase()} difficulty level, each with 4 options, correctIndex (0..3), and a brief explanation citing the lesson.`,
        system_instruction:
          'You create crisp, accurate study kits grounded strictly in the provided lesson text. Keep wording friendly, clear, and suited to the student class level.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'array', items: { type: 'string' } },
              memoryHook: { type: 'string' },
              flashcards: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    front: { type: 'string' },
                    back: { type: 'string' },
                  },
                  required: ['front', 'back'],
                },
              },
              quiz: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    question: { type: 'string' },
                    options: { type: 'array', items: { type: 'string' } },
                    correctIndex: { type: 'integer' },
                    explanation: { type: 'string' },
                  },
                  required: ['question', 'options', 'correctIndex', 'explanation'],
                },
              },
            },
            required: ['summary', 'memoryHook', 'flashcards', 'quiz'],
          },
        },
      });

      const kit = parseJsonSafe<{
        summary: string[];
        memoryHook: string;
        flashcards: Array<{ front: string; back: string }>;
        quiz: Array<{
          question: string;
          options: string[];
          correctIndex: number;
          explanation: string;
        }>;
      }>(interaction.output_text, {
        summary: [],
        memoryHook: '',
        flashcards: [],
        quiz: [],
      });

      kit.summary = Array.isArray(kit.summary) ? kit.summary : [];
      kit.flashcards = Array.isArray(kit.flashcards) ? kit.flashcards : [];
      kit.quiz = (Array.isArray(kit.quiz) ? kit.quiz : [])
        .map((q) => {
          const options = Array.isArray(q.options) ? q.options.slice(0, 4) : [];
          const maxIdx = Math.max(0, options.length - 1);
          return {
            ...q,
            options,
            correctIndex: Math.max(0, Math.min(maxIdx, Math.round(Number(q.correctIndex) || 0))),
          };
        })
        .filter((q) => q.question && q.options.length >= 2);

      res.json(kit);
    } catch (err) {
      const details = getApiErrorDetails(err);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post('/api/ai/coach', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const {
        mode = 'study_plan',
        lesson,
        point = '',
        historySummary = '',
      } = body as {
        mode?: 'weak_spot' | 'study_plan';
        lesson?: LessonConfig;
        point?: string;
        historySummary?: string;
      };

      const prompt =
        mode === 'weak_spot' && lesson?.lessonText
          ? `Help a Class ${lesson.studentClass || '8'} student understand this concept they missed during "${lesson.topic}", using ONLY the LESSON TEXT below. Language: ${lesson.language || 'English'}.

Missed concept: "${point}"
LESSON TEXT:
"""
${lesson.lessonText.slice(0, 10000)}
"""

Return a short title, a clear 2-sentence explanation, 1 simple real-life analogy, and 2 quick self-check steps.`
          : `You are a friendly AI Study Coach analyzing a student's real "Teach It Back" progress history below. Create a motivating, specific, realistic study plan for their next session.

STUDENT HISTORY:
${historySummary || 'No sessions yet.'}

Return a short encouraging title, a concise 2-sentence overview of their pattern, 1 short memory/study habit analogy, and 3 concrete action steps mentioning specific topics/weak spots from the history.`;

      const interaction = await createResilientTextInteraction({
        input: prompt,
        system_instruction:
          'You are a warm, practical study coach. Be specific, concise, encouraging, and never invent facts not grounded in the provided lesson or history.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              explanation: { type: 'string' },
              analogy: { type: 'string' },
              steps: { type: 'array', items: { type: 'string' } },
            },
            required: ['title', 'explanation', 'analogy', 'steps'],
          },
        },
      });

      const coach = parseJsonSafe<{
        title: string;
        explanation: string;
        analogy: string;
        steps: string[];
      }>(interaction.output_text, {
        title: 'Keep building your streak',
        explanation: 'Review your missed concepts once, then explain the topic out loud again.',
        analogy: 'Teaching a concept is like folding a map—each pass helps you remember the turns.',
        steps: ['Re-read the lesson passage once.', 'Teach the topic in your own words.', 'Check your report for gaps.'],
      });

      coach.title = typeof coach.title === 'string' && coach.title.trim() ? coach.title : 'Keep building your streak';
      coach.explanation = typeof coach.explanation === 'string' ? coach.explanation : '';
      coach.analogy = typeof coach.analogy === 'string' ? coach.analogy : '';
      coach.steps = Array.isArray(coach.steps)
        ? coach.steps.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : [];
      res.json(coach);
    } catch (err) {
      const details = getApiErrorDetails(err);
      res.status(details.status).json({ error: details.message });
    }
  });

  // Multilingual Translation endpoint (single text or batch array)
  app.post('/api/ai/translate', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const {
        text,
        items,
        targetLanguage = 'English',
        sourceLanguage = 'auto',
      } = body as {
        text?: string;
        items?: string[];
        targetLanguage?: string;
        sourceLanguage?: string;
      };

      const target = String(targetLanguage || '').trim();
      if (!target) {
        res.status(400).json({ error: 'Target language is required.' });
        return;
      }

      if (Array.isArray(items) && items.length > 0) {
        const cleanItems = items.slice(0, 40).map((s) => String(s ?? '').slice(0, 4000));
        const interaction = await createResilientTextInteraction({
          input: `Translate every string in the JSON array below from ${sourceLanguage || 'auto-detected language'} into ${target}. Preserve exact array length (${cleanItems.length}), order, numbers, and scientific/lesson accuracy. Leave empty strings empty.\n\n${JSON.stringify(cleanItems)}`,
          system_instruction:
            'You are a precise multilingual educational translator. Support all world languages, scripts, and dialects naturally. Return valid JSON matching the schema.',
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                detectedLanguage: { type: 'string' },
                translations: { type: 'array', items: { type: 'string' } },
              },
              required: ['detectedLanguage', 'translations'],
            },
          },
        });
        const parsed = parseJsonSafe<{ detectedLanguage: string; translations: string[] }>(
          interaction.output_text,
          { detectedLanguage: '', translations: cleanItems }
        );
        const out = cleanItems.map((orig, i) =>
          typeof parsed.translations?.[i] === 'string' ? parsed.translations[i] : orig
        );
        res.json({
          detectedLanguage: String(parsed.detectedLanguage || '').trim(),
          translations: out,
        });
        return;
      }

      const cleanText = String(text ?? '').trim();
      if (!cleanText) {
        res.status(400).json({ error: 'Text is required to translate.' });
        return;
      }

      const interaction = await createResilientTextInteraction({
        input: `Translate the following text from ${sourceLanguage || 'auto-detected language'} into ${target}. Preserve paragraph breaks, meaning, tone, and any equations or numbers accurately. Return natural wording in the target language's script.\n\n"""\n${cleanText.slice(0, 12000)}\n"""`,
        system_instruction:
          'You are an accurate multilingual translator for students and teachers. Support every world language, script, and regional variety naturally. Do not add commentary.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              detectedLanguage: { type: 'string' },
              translatedText: { type: 'string' },
            },
            required: ['detectedLanguage', 'translatedText'],
          },
        },
      });

      const parsed = parseJsonSafe<{ detectedLanguage: string; translatedText: string }>(
        interaction.output_text,
        { detectedLanguage: '', translatedText: '' }
      );
      const translatedText = String(parsed.translatedText || '').trim();
      if (!translatedText) {
        res.status(502).json({ error: 'Translation returned empty text. Please try again.' });
        return;
      }
      res.json({
        detectedLanguage: String(parsed.detectedLanguage || '').trim(),
        translatedText,
      });
    } catch (err) {
      const details = getApiErrorDetails(err);
      res.status(details.status).json({ error: details.message });
    }
  });

  // Setup HTTP server + WebSocket bridge for live microphone transcription
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/live-transcribe' });

  wss.on('connection', async (clientWs, req) => {
    const reqUrl = new URL(req.url || '/live-transcribe', `http://${req.headers.host || 'localhost'}`);
    const language = reqUrl.searchParams.get('language') || 'English';
    const languageCodes = buildLanguageCode(language);

    let sessionClosed = false;
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const closeAll = () => {
      sessionClosed = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
      liveSession = null;
    };

    // Register close/error handlers BEFORE awaiting Gemini Live connection
    // so early disconnects cannot leak an open upstream session.
    clientWs.on('close', closeAll);
    clientWs.on('error', closeAll);

    clientWs.on('message', (raw) => {
      if (!liveSession || sessionClosed) return;
      try {
        const msg = JSON.parse(raw.toString()) as { audio?: string; type?: string };
        if (msg.type === 'stop') {
          closeAll();
          return;
        }
        if (msg.audio) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    try {
      liveSession = await liveAi.live.connect({
        model: 'gemini-3.5-transcribe-live',
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: languageCodes.length > 0 ? { languageCodes } : {},
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.interimInputTranscription?.text) {
              safeSend({ interimTranscript: content.interimInputTranscription.text });
            }
            if (content?.inputTranscription?.text) {
              safeSend({ transcript: content.inputTranscription.text });
            }
          },
          onerror: () => {
            safeSend({ error: 'Live transcription encountered a connection error.' });
          },
          onclose: () => {
            if (!sessionClosed) {
              sessionClosed = true;
              safeSend({ closed: true });
            }
          },
        },
      });
      if (sessionClosed || clientWs.readyState !== clientWs.OPEN) {
        closeAll();
        return;
      }
      safeSend({ ready: true });
    } catch (err) {
      const details = getApiErrorDetails(err);
      safeSend({ error: details.message });
      clientWs.close();
      return;
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production build not found. Run npm run build first.');
      }
    });
  } else {
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-vite-client-hmr-ws',
          enforce: 'post',
          transform(code, id) {
            const cleanId = id.split('?')[0].replace(/\\/g, '/');
            if (!cleanId.endsWith('/vite/dist/client/client.mjs')) return null;
            const replaced = code.replace(
              /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
              'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, async send() {} });'
            );
            return replaced !== code ? { code: replaced, map: null } : null;
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Teach It Back server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
