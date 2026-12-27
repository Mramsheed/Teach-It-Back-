const STORAGE_SERVER_URL_KEY = 'teach_it_back_server_url_v1';

export const MISSING_SERVER_URL_ERROR =
  'Connect your published server URL to use AI, translation, and voice features in this app.';

export function normalizeServerUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function isNativeCapacitorOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as Window & { Capacitor?: { isNativePlatform?: () => boolean } };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  const { protocol, hostname } = window.location;
  if (protocol === 'capacitor:') return true;
  return (protocol === 'https:' || protocol === 'http:') && hostname === 'localhost' && !window.location.port;
}

export function getApiBaseUrl(): string {
  const envBase = normalizeServerUrl(import.meta.env.VITE_API_BASE_URL || '');
  if (envBase) return envBase;
  if (isNativeCapacitorOrigin()) {
    try {
      return normalizeServerUrl(localStorage.getItem(STORAGE_SERVER_URL_KEY) || '');
    } catch {
      return '';
    }
  }
  return '';
}

export function setSavedServerUrl(url: string): string {
  const normalized = normalizeServerUrl(url);
  try {
    if (normalized) {
      localStorage.setItem(STORAGE_SERVER_URL_KEY, normalized);
    } else {
      localStorage.removeItem(STORAGE_SERVER_URL_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalized}` : normalized;
}

export function liveTranscribeWsUrl(language: string): string {
  const query = `language=${encodeURIComponent(language || 'English')}`;
  const base = getApiBaseUrl();
  if (base) {
    const parsed = new URL(base);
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
    if (isNativeCapacitorOrigin() && !getApiBaseUrl()) {
      throw new Error(MISSING_SERVER_URL_ERROR);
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
