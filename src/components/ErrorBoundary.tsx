import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const msg =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
        ? error
        : 'Unexpected rendering error.';
    return { hasError: true, errorMessage: msg };
  }

  componentDidCatch(error: unknown) {
    console.error('[SIMPLE 2X UI Recovery]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-[#0D1424] border border-slate-800 rounded-2xl p-6 space-y-4">
            <p className="text-xs font-mono uppercase tracking-wider text-amber-300">
              Display Recovery Required
            </p>
            <h1 className="text-xl font-bold text-white">SIMPLE 2X</h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              {this.state.errorMessage || 'A runtime display error interrupted this view.'}
            </p>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold"
              >
                Reload Page
              </button>
              <a
                href="/"
                className="px-4 py-2.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-semibold"
              >
                Overview
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
