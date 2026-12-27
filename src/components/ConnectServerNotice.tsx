import { FormEvent, useState } from 'react';
import { Link2 } from 'lucide-react';
import { getApiBaseUrl, isNativeCapacitorOrigin, setSavedServerUrl } from '../lib/api';

interface ConnectServerNoticeProps {
  message: string;
  onSaved?: () => void;
}

export function ConnectServerNotice({ message, onSaved }: ConnectServerNoticeProps) {
  const canConfigure = isNativeCapacitorOrigin() && !getApiBaseUrl();
  const [urlInput, setUrlInput] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setValidationError('Paste your published https:// app URL first.');
      return;
    }
    try {
      const normalized = setSavedServerUrl(trimmed);
      new URL(normalized);
      setValidationError(null);
      onSaved?.();
    } catch {
      setValidationError('Please enter a valid https:// URL.');
    }
  };

  return (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-3"
    >
      <p>{message}</p>
      {canConfigure && (
        <form onSubmit={handleSave} className="space-y-2 border-t border-red-200 pt-3">
          <label
            htmlFor="apk-server-url-input"
            className="flex items-center gap-1.5 text-xs font-medium text-[#10241c]"
          >
            <Link2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>Paste your published app URL once (no rebuild needed)</span>
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="apk-server-url-input"
              type="url"
              inputMode="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://your-published-app.run.app"
              className="flex-1 min-w-0 rounded-lg border border-[#d5dfd9] bg-white px-3 py-2 text-xs text-[#10241c] focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
            <button
              type="submit"
              className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-emerald-800 cursor-pointer"
            >
              Save &amp; retry
            </button>
          </div>
          {validationError && (
            <p className="text-xs text-red-700">{validationError}</p>
          )}
        </form>
      )}
    </div>
  );
}
