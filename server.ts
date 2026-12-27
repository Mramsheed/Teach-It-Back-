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
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return {
      status: 429,
      message: 'Rate limit or quota reached. Please wait a moment and try again.',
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
  const map: Record<string, string> = {
    english: 'en-US',
    spanish: 'es-ES',
    french: 'fr-FR',
    german: 'de-DE',
    hindi: 'hi-IN',
    arabic: 'ar-EG',
    malayalam: 'ml-IN',
    tamil: 'ta-IN',
    telugu: 'te-IN',
    kannada: 'kn-IN',
    bengali: 'bn-IN',
    marathi: 'mr-IN',
    portuguese: 'pt-BR',
    italian: 'it-IT',
    japanese: 'ja-JP',
    korean: 'ko-KR',
    chinese: 'zh-CN',
    mandarin: 'zh-CN',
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

function buildSystemInstruction(lesson: LessonConfig, currentQuestion: number, attemptCount: number): string {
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

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/teach/turn', async (req, res) => {
    try {
      const {
        mode,
        lesson,
        history = [],
        teacherMessage = '',
        questionNumber = 0,
        attemptOnCurrentQuestion = 0,
        coveredPoints = [],
        pendingPoints = [],
      } = req.body as {
        mode: 'start' | 'reply' | 'hint_request';
        lesson: LessonConfig;
        history: ChatTurn[];
        teacherMessage?: string;
        questionNumber: number;
        attemptOnCurrentQuestion: number;
        coveredPoints?: string[];
        pendingPoints?: string[];
      };

      if (!lesson?.lessonText?.trim()) {
        res.status(400).json({ error: 'Lesson text is required to start teaching.' });
        return;
      }

      const trimmedMsg = teacherMessage.trim();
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

      const transcript = history
        .map((m) => `${m.role === 'teacher' ? 'Teacher' : 'Maya (student)'}: ${m.text}`)
        .join('\n');

      const prompt =
        mode === 'start'
          ? `Start the study session now. Follow Rule 1: greet your teacher kindly as Maya, mention that you're ready to learn about "${lesson.topic}", and ask them to explain it in their own words. List 4 to 6 key concepts from the LESSON TEXT in pendingPoints.`
          : mode === 'hint_request'
            ? `Conversation so far:\n${transcript}\n\nPreviously covered: ${JSON.stringify(coveredPoints)}\nStill pending: ${JSON.stringify(pendingPoints)}\n\nThe teacher clicked "I'm stuck" and wants help on question ${questionNumber}. Current failed/stuck attempts on this question: ${attemptOnCurrentQuestion}. Follow Rule 3 carefully!`
            : `Conversation so far:\n${transcript}\n\nPreviously covered: ${JSON.stringify(coveredPoints)}\nStill pending: ${JSON.stringify(pendingPoints)}\n\nTeacher's latest message:\n"""\n${trimmedMsg}\n"""\n\nRespond as Maya following ALL 6 rules strictly. Remember: only use facts in the LESSON TEXT! If this answers question 5 (or finishes the 2nd try on question 5), set shouldGenerateReport=true and kind="report_ready".`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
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

      // Normalize bounds
      parsed.questionNumber = Math.max(0, Math.min(5, Number(parsed.questionNumber) || 0));
      parsed.attemptOnCurrentQuestion = Math.max(
        0,
        Math.min(2, Number(parsed.attemptOnCurrentQuestion) || 0)
      );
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
      const { lesson, history = [] } = req.body as {
        lesson: LessonConfig;
        history: ChatTurn[];
      };

      if (!lesson?.lessonText?.trim()) {
        res.status(400).json({ error: 'Lesson text is required to generate a report.' });
        return;
      }

      const transcript = history
        .map((m) => `${m.role === 'teacher' ? 'Teacher' : 'Maya (student)'}: ${m.text}`)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `LESSON TEXT (the ONLY source of truth):\n"""\n${lesson.lessonText}\n"""\n\nTEACHING CONVERSATION:\n${transcript || '(No teaching messages yet.)'}\n\nGenerate the final Teach It Back report evaluating ONLY the teacher's accuracy and completeness against the LESSON TEXT above. Write everything in ${lesson.language || 'English'}. Be warm, honest, specific, and encouraging. Score fairly out of 10 (integer from 0 to 10; if very little was explained, give a low fair score). For wrongOrMissing items, include a short verbatim quote from the LESSON TEXT in lessonQuote whenever relevant.`,
        system_instruction: `You are evaluating a "Teach It Back" study session for Class ${lesson.studentClass} ${lesson.subject} (${lesson.topic}). Grade strictly against the provided LESSON TEXT—never penalize for omitting facts outside the lesson text, and note any outside-lesson facts the teacher brought up in outsideLessonNotes.`,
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
      res.json(report);
    } catch (err) {
      const details = getApiErrorDetails(err);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post('/api/transcribe-audio', async (req, res) => {
    try {
      const { audioBase64, mimeType, language = 'English' } = req.body as {
        audioBase64: string;
        mimeType: string;
        language?: string;
      };

      if (!audioBase64 || !mimeType) {
        res.status(400).json({ error: 'Audio data and MIME type are required.' });
        return;
      }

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
            text: `Transcribe this spoken explanation accurately in ${language}. Return only the plain transcript text without timestamps or commentary.`,
          },
        ],
        store: false,
      });

      res.json({ transcript: (interaction.output_text || '').trim() });
    } catch (err) {
      const details = getApiErrorDetails(err);
      res.status(details.status).json({ error: details.message });
    }
  });

  app.post('/api/tts', async (req, res) => {
    try {
      const { text, language = 'English' } = req.body as {
        text: string;
        language?: string;
      };

      if (!text?.trim()) {
        res.status(400).json({ error: 'Text is required for speech synthesis.' });
        return;
      }

      const langCodes = buildLanguageCode(language);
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
          speech_config: [
            {
              language: langCodes[0] || 'en-US',
              voice: 'Kore',
            },
          ],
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

    try {
      liveSession = await liveAi.live.connect({
        model: 'gemini-3.5-transcribe-live',
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes,
          },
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
      safeSend({ ready: true });
    } catch (err) {
      const details = getApiErrorDetails(err);
      safeSend({ error: details.message });
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession || sessionClosed) return;
      try {
        const msg = JSON.parse(raw.toString()) as { audio?: string; type?: string };
        if (msg.type === 'stop') {
          sessionClosed = true;
          liveSession.close();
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

    clientWs.on('close', () => {
      sessionClosed = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
    });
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
      server: { middlewareMode: true },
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
