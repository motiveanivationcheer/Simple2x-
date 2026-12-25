import React, { useState } from 'react';
import { Mail, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { ErrorBoundary } from '../components/ErrorBoundary';

const ForgotInner: React.FC = () => {
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    const res = await resetPassword(email.trim());
    setSubmitting(false);
    setFeedback({ ok: res.success, text: res.message });
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-[#0D1424] border border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <img
            src="/images/intercooler-emblem.jpg"
            alt="SIMPLE 2X"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-lg object-cover border border-[#D4AF37]/50"
          />
          <div>
            <h1 className="text-lg font-bold text-white">Reset Password</h1>
            <p className="text-xs text-slate-400">SIMPLE 2X</p>
          </div>
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-lg border text-xs flex items-start gap-2 ${
              feedback.ok
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            {feedback.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="reset-email" className="block text-xs font-semibold text-slate-300">
              Account Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="reset-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-sm font-bold transition-colors"
          >
            {submitting ? 'Sending Reset Link...' : 'Send Reset Link'}
          </button>
        </form>

        <a href="/login" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Sign In
        </a>
      </div>
    </div>
  );
};

export const ForgotPasswordPage: React.FC = () => (
  <ErrorBoundary>
    <AuthProvider>
      <ForgotInner />
    </AuthProvider>
  </ErrorBoundary>
);
