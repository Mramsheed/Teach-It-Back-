const rawBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export const API_BASE_URL = rawBase;

export function isNativeCapacitorOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as Window & { Capacitor?: { isNativePlatform?: () => boolean } };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  const { protocol, hostname } = window.location;
  if (protocol === 'capacitor:') return true;
  return (protocol === 'https:' || protocol === 'http:') && hostname === 'localhost' && !window.location.port;
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

export function liveTranscribeWsUrl(language: string): string {
  const query = `language=${encodeURIComponent(language || 'English')}`;
  if (API_BASE_URL) {
    const parsed = new URL(API_BASE_URL);
    const protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${parsed.host}/live-transcribe?${query}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/live-transcribe?${query}`;
}

export async function readApiJson<T>(
  res: Response,
  fallbackError = 'Request failed. Please try again.'
): Promise<T> {
  const text = await res.text();
  const trimmed = text.trim();
  const looksLikeHtml =
    trimmed.toLowerCase().startsWith('<!doctype') ||
    trimmed.toLowerCase().startsWith('<html') ||
    (res.headers.get('content-type') || '').includes('text/html');

  if (looksLikeHtml) {
    if (isNativeCapacitorOrigin() && !API_BASE_URL) {
      throw new Error(
        'This Android app needs a published server URL for AI, translation, and voice features. Publish the app, add CAPACITOR_SERVER_URL in GitHub repo variables, and rebuild the APK.'
      );
    }
    throw new Error(`The server returned an unexpected response (HTTP ${res.status}). Please try again.`);
  }

  if (!trimmed) {
    if (!res.ok) throw new Error(fallbackError);
    return {} as T;
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new Error(fallbackError);
  }
}
