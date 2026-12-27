import { FormEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Cloud,
  Download,
  Loader2,
  LogOut,
  RefreshCw,
  UserRound,
  X,
} from 'lucide-react';
import {
  FIREBASE_PROJECT_ID,
  formatAuthError,
  resetUserPassword,
  signInAsGuest,
  signInWithApple,
  signInWithEmail,
  signInWithGitHub,
  signInWithGoogle,
  signInWithMicrosoft,
  signOutCloud,
  signUpWithEmail,
} from '../lib/firebase';

interface AuthModalProps {
  isOpen: boolean;
  user: User | null;
  dailyGoal: number;
  isSyncing: boolean;
  lastSyncedLabel: string | null;
  onClose: () => void;
  onUpdateDailyGoal: (goal: number) => void;
  onSyncNow: () => void;
  onExportBackup: () => void;
}

type EmailMode = 'signin' | 'signup' | 'reset';

export function AuthModal({
  isOpen,
  user,
  dailyGoal,
  isSyncing,
  lastSyncedLabel,
  onClose,
  onUpdateDailyGoal,
  onSyncNow,
  onExportBackup,
}: AuthModalProps) {
  const [emailMode, setEmailMode] = useState<EmailMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loadingProvider, setLoadingProvider] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setNotice(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const runAuthAction = async (
    label: string,
    fn: () => Promise<unknown>,
    closeOnSuccess = true
  ) => {
    setError(null);
    setNotice(null);
    setLoadingProvider(label);
    try {
      await fn();
      if (closeOnSuccess) {
        onClose();
      }
    } catch (err) {
      setError(formatAuthError(err, label));
    } finally {
      setLoadingProvider(null);
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }
    if (emailMode === 'reset') {
      setError(null);
      setNotice(null);
      setLoadingProvider('Email');
      try {
        await resetUserPassword(email);
        setNotice('Password reset email sent. Check your inbox.');
      } catch (err) {
        setError(formatAuthError(err, 'Email'));
      } finally {
        setLoadingProvider(null);
      }
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (emailMode === 'signup') {
      await runAuthAction('Email sign-up', () =>
        signUpWithEmail(email, password, displayName)
      );
    } else {
      await runAuthAction('Email sign-in', () => signInWithEmail(email, password));
    }
  };

  const busy = loadingProvider !== null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#10241c]/55 p-3 sm:p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative mx-auto w-full max-w-md max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh] overflow-y-auto rounded-2xl border border-[#d5dfd9] bg-white p-5 shadow-xl sm:p-7">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign-in dialog"
          className="absolute right-4 top-4 rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        {user ? (
          <div>
            <div className="flex items-center gap-3 pr-8">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#d5dfd9] bg-emerald-50 font-display text-base font-bold text-emerald-800">
                {(user.displayName || user.email || 'G').slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h2
                  id="auth-modal-title"
                  className="font-display text-xl font-bold text-[#10241c] truncate"
                >
                  {user.displayName || (user.isAnonymous ? 'Guest Learner' : 'Learner')}
                </h2>
                <p className="text-xs text-slate-500 truncate">
                  {user.isAnonymous
                    ? 'Guest cloud session · Progress backed up here'
                    : user.email || 'Signed in'}
                </p>
              </div>
            </div>

            <div className="mt-6 space-y-5 border-t border-slate-100 pt-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[#10241c]">Cloud sync</p>
                  <p className="text-xs text-slate-500">
                    {isSyncing
                      ? 'Syncing local sessions…'
                      : lastSyncedLabel
                        ? `Last synced ${lastSyncedLabel}`
                        : 'Saved locally & synced to cloud'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={onSyncNow}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-3 py-1.5 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Sync now</span>
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="daily-goal-select" className="font-medium text-[#10241c]">
                    Daily study goal
                  </label>
                  <span className="font-mono text-xs text-emerald-800 tabular-nums">
                    {dailyGoal} {dailyGoal === 1 ? 'session' : 'sessions'} / day
                  </span>
                </div>
                <input
                  id="daily-goal-select"
                  type="range"
                  min={1}
                  max={8}
                  value={dailyGoal}
                  onChange={(e) => onUpdateDailyGoal(Number(e.target.value))}
                  className="mt-2 w-full accent-emerald-700 cursor-pointer"
                />
              </div>

              <div className="flex flex-col gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={onExportBackup}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#d5dfd9] bg-slate-50 px-4 py-2.5 text-sm font-medium text-[#10241c] hover:bg-slate-100 cursor-pointer"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Export backup (.json)</span>
                </button>

                <button
                  type="button"
                  onClick={() => runAuthAction('Sign out', signOutCloud, true)}
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-center gap-2 text-emerald-800 text-xs font-medium">
              <Cloud className="h-4 w-4" aria-hidden="true" />
              <span>Optional cloud sync</span>
            </div>
            <h2
              id="auth-modal-title"
              className="mt-1.5 font-display text-2xl font-bold text-[#10241c]"
            >
              Sign in to sync progress
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Your sessions always save locally in this browser. Sign in to back up scores, streaks, and saved lessons across devices.
            </p>

            {/* Primary configured provider: Google */}
            <button
              type="button"
              disabled={busy}
              onClick={() => runAuthAction('Google', signInWithGoogle)}
              className="mt-5 flex w-full items-center justify-center gap-2.5 rounded-lg bg-[#10241c] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#19382c] cursor-pointer disabled:opacity-60"
            >
              {loadingProvider === 'Google' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
                  />
                </svg>
              )}
              <span>Continue with Google</span>
            </button>

            {/* Additional cloud providers */}
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => runAuthAction('GitHub', signInWithGitHub)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-2 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {loadingProvider === 'GitHub' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : null}
                <span>GitHub</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => runAuthAction('Microsoft', signInWithMicrosoft)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-2 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {loadingProvider === 'Microsoft' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : null}
                <span>Microsoft</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => runAuthAction('Apple', signInWithApple)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-2 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {loadingProvider === 'Apple' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : null}
                <span>Apple</span>
              </button>
            </div>

            <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
              <span className="h-px flex-1 bg-slate-200" aria-hidden="true" />
              <span>or use email</span>
              <span className="h-px flex-1 bg-slate-200" aria-hidden="true" />
            </div>

            {/* Email & Password tabs */}
            <div
              className="flex rounded-lg bg-slate-100 p-1"
              role="tablist"
              aria-label="Email authentication mode"
            >
              {([
                ['signin', 'Sign in'],
                ['signup', 'Create account'],
                ['reset', 'Reset'],
              ] as Array<[EmailMode, string]>).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={emailMode === id}
                  onClick={() => {
                    setEmailMode(id);
                    setError(null);
                    setNotice(null);
                  }}
                  className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    emailMode === id
                      ? 'bg-white text-[#10241c] shadow-xs'
                      : 'text-slate-600 hover:text-[#10241c]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <form onSubmit={handleEmailSubmit} className="mt-4 space-y-3">
              {emailMode === 'signup' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700">
                    Your name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Aisha"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#10241c] focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700">
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#10241c] focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              {emailMode !== 'reset' && (
                <div>
                  <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700">
                    Password
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#10241c] focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-800"
                >
                  {error}
                </div>
              )}
              {notice && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                  {notice}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-60"
              >
                {emailMode === 'signin'
                  ? 'Sign in with email'
                  : emailMode === 'signup'
                    ? 'Create account'
                    : 'Send reset link'}
              </button>
            </form>

            <button
              type="button"
              disabled={busy}
              onClick={() => runAuthAction('Guest sign-in', signInAsGuest)}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-slate-50 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
            >
              <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Continue as guest cloud session</span>
            </button>

            <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
              Google Sign-In works immediately. To enable GitHub, Microsoft, Apple, Email, or Guest sign-in, toggle them on in Firebase Console under project <span className="font-mono text-slate-700">{FIREBASE_PROJECT_ID}</span>.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
