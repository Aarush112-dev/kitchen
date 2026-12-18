import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error) {
    console.error('Application error caught by ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f2f6ec] p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-8 text-center shadow-sm">
            <AlertTriangle className="h-9 w-9 mx-auto text-[#8a5a10]" />
            <h1 className="font-display text-2xl font-semibold text-[#1d1a39] mt-4">
              Something went wrong
            </h1>
            <p className="text-sm text-[#56526d] mt-2 leading-relaxed">
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#2e5e3e] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#234930] transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
              Reload Pantrywise
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
