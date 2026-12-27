import { apiUrl, readApiJson } from './api';

export interface TranslationResult {
  translatedText: string;
  detectedLanguage: string;
}

export interface BatchTranslationResult {
  translations: string[];
  detectedLanguage: string;
}

export async function translateText(
  text: string,
  targetLanguage: string,
  sourceLanguage = 'auto'
): Promise<TranslationResult> {
  const res = await fetch(apiUrl('/api/ai/translate'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, targetLanguage, sourceLanguage }),
  });
  const data = await readApiJson<Partial<TranslationResult> & { error?: string }>(
    res,
    'Could not translate this text.'
  );
  if (!res.ok || !data.translatedText) {
    throw new Error(data.error || 'Could not translate this text.');
  }
  return {
    translatedText: data.translatedText,
    detectedLanguage: data.detectedLanguage || '',
  };
}

export async function translateBatch(
  items: string[],
  targetLanguage: string,
  sourceLanguage = 'auto'
): Promise<BatchTranslationResult> {
  const res = await fetch(apiUrl('/api/ai/translate'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items, targetLanguage, sourceLanguage }),
  });
  const data = await readApiJson<Partial<BatchTranslationResult> & { error?: string }>(
    res,
    'Could not translate these items.'
  );
  if (!res.ok || !Array.isArray(data.translations)) {
    throw new Error(data.error || 'Could not translate these items.');
  }
  return {
    translations: data.translations,
    detectedLanguage: data.detectedLanguage || '',
  };
}
