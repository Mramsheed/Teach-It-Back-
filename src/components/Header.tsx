import { User } from 'firebase/auth';
import { Cloud, Menu, Moon, Sun } from 'lucide-react';
import { AppView } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { useTheme } from '../hooks/useTheme';

interface HeaderProps {
  view: AppView;
  hasSession: boolean;
  hasReport: boolean;
  user: User | null;
  historyCount: number;
  pendingRequestsCount?: number;
  onNavigate: (view: AppView) => void;
  onOpenAuth: () => void;
  onOpenLibrary: () => void;
  onNewSession: () => void;
}

export function Header({
  view,
  hasSession,
  hasReport,
  user,
  historyCount,
  pendingRequestsCount = 0,
  onNavigate,
  onOpenAuth,
  onOpenLibrary,
  onNewSession,
}: HeaderProps) {
  const { isDark, toggleTheme } = useTheme();
  const navItems: Array<{ id: AppView; label: string; disabled?: boolean }> = [
    { id: 'session', label: 'Session', disabled: !hasSession },
    { id: 'setup', label: 'Lesson' },
    {
      id: 'chat',
      label: pendingRequestsCount > 0 ? `Chat (${pendingRequestsCount})` : 'Chat',
    },
    {
      id: 'history',
      label: historyCount > 0 ? `Progress (${historyCount})` : 'Progress',
    },
    { id: 'report', label: 'Report', disabled: !hasReport },
  ];

  const userInitial = user
    ? (user.displayName || user.email || 'G').slice(0, 1).toUpperCase()
    : '';

  return (
    <header className="sticky top-0 z-30 border-b border-[#d5dfd9] bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-sm">
      <div className="mx-auto flex h-14 sm:h-16 max-w-6xl items-center justify-between gap-2 sm:gap-6 px-3 sm:px-6 lg:px-8 min-w-0">
        <button
          type="button"
          onClick={() => onNavigate('setup')}
          className="font-display text-base sm:text-xl font-bold tracking-tight text-[#10241c] whitespace-nowrap truncate min-w-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700"
        >
          Teach It Back
        </button>

        <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
          {navItems.map((item) => {
            const isActive = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={item.disabled}
                onClick={() => onNavigate(item.id)}
                className={`relative py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700 ${
                  isActive
                    ? 'text-[#10241c]'
                    : 'text-slate-600 hover:text-[#10241c]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[16px] h-0.5 bg-emerald-700"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#d5dfd9] bg-white text-[#10241c] shrink-0 transition-colors hover:bg-slate-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
          >
            {isDark ? (
              <Sun className="h-4 w-4 text-amber-300" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 text-slate-600" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenAuth}
            aria-label={user ? 'Account settings' : 'Sign in'}
            className="inline-flex h-8 sm:h-auto items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-2 sm:px-3 sm:py-2 text-xs font-medium text-[#10241c] whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
          >
            {user ? (
              <>
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-700 text-[10px] font-bold text-white">
                  {userInitial}
                </span>
                <span className="hidden sm:inline max-w-[90px] truncate">
                  {user.displayName?.split(' ')[0] || (user.isAnonymous ? 'Guest' : 'Account')}
                </span>
              </>
            ) : (
              <>
                <Cloud className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                <span className="hidden sm:inline">Sign in</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onNewSession}
            className="rounded-lg bg-emerald-700 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-800 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
          >
            {hasSession ? 'New' : 'Start'}
            <span className="hidden sm:inline">{hasSession ? ' session' : ' teaching'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenLibrary}
            aria-label="Open menu"
            title="Menu"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#d5dfd9] bg-white text-[#10241c] shrink-0 transition-colors hover:bg-slate-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Compact single-row mobile nav */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center justify-between gap-0.5 border-t border-[#e7ece9] px-1.5 py-1.5 overflow-x-auto"
      >
        {navItems.map((item) => {
          const isActive = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={item.disabled}
              onClick={() => onNavigate(item.id)}
              className={`flex-1 px-2 py-1.5 text-[11px] font-medium whitespace-nowrap text-center rounded-md transition-colors disabled:opacity-40 ${
                isActive ? 'bg-emerald-50 text-emerald-900' : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
