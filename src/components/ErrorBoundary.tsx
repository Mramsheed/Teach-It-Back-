import { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application error boundary:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="mx-auto flex min-h-screen max-w-lg items-center justify-center px-6">
          <div className="w-full rounded-2xl border border-[#d5dfd9] bg-white p-8 text-center">
            <h1 className="font-display text-2xl font-bold text-[#10241c]">
              Something interrupted your study session
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Your saved local sessions are still safe in your browser. Reload to continue teaching.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              Reload app
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
