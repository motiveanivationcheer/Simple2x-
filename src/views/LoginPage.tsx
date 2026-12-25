import React, { useState, useEffect } from 'react';
import { LogIn, Mail, Lock, Eye, EyeOff, AlertCircle, ArrowRight } from 'lucide-react';
import { AuthProvider, useAuth, getPostLoginRoute } from '../context/AuthContext';
import { CommunityButtons } from '../components/CommunityLinks';
import { FloatingCommunityButton } from '../components/FloatingCommunityButton';
import { ErrorBoundary } from '../components/ErrorBoundary';

const LoginInner: React.FC = () => {
  const { firebaseUser, userProfile, isAdmin, isActivated, loginWithIdentifier, loginWithGoogle, loading } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && firebaseUser && userProfile) {
      window.location.href = getPostLoginRoute({
        isAdmin,
        isActivated,
        role: userProfile.role,
      });
    }
  }, [loading, firebaseUser, userProfile, isAdmin, isActivated]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!identifier.trim() || !password) {
      setErrorMsg('Enter your email address or phone number and password.');
      return;
    }
    setSubmitting(true);
    const res = await loginWithIdentifier(identifier.trim(), password, rememberMe);
    setSubmitting(false);
    if (!res.success) {
      setErrorMsg(res.error || 'Could not sign in.');
      return;
    }
    window.location.href = getPostLoginRoute(res);
  };

  const handleGoogle = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    const res = await loginWithGoogle();
    setSubmitting(false);
    if (!res.success) {
      setErrorMsg(res.error || 'Google sign-in failed.');
      return;
    }
    window.location.href = getPostLoginRoute(res);
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Brand Showcase */}
      <div className="hidden lg:flex lg:col-span-6 relative overflow-hidden border-r border-slate-800/80 flex-col justify-between p-12">
        <img
          src="/images/intercooler-hero.jpg"
          alt="SIMPLE 2X trading terminal"
          referrerPolicy="no-referrer"
          className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="pointer-events-none select-none absolute inset-0 bg-gradient-to-t from-[#070B14] via-[#070B14]/75 to-[#070B14]/60" />

        <div className="relative z-10 flex items-center gap-3">
          <img
            src="/images/intercooler-emblem.jpg"
            alt="SIMPLE 2X"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl object-cover border border-[#D4AF37]/50"
          />
          <span className="text-lg font-extrabold tracking-tight text-white">SIMPLE 2X</span>
        </div>

        <div className="relative z-10 space-y-5 max-w-lg">
          <h1 className="text-4xl font-extrabold tracking-tight text-white leading-tight [text-wrap:balance]">
            Task Earning Marketplace &amp; BNB Smart Chain Terminal
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Sign in with your email or phone number to complete verified tasks, launch escrow-funded campaigns, trade BEP-20 tokens, and manage BNB payouts.
          </p>
          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-800/80 text-xs">
            <div>
              <p className="text-slate-400">Network</p>
              <p className="font-semibold text-[#FDE68A] mt-0.5">BSC Mainnet (56)</p>
            </div>
            <div>
              <p className="text-slate-400">Worker Share</p>
              <p className="font-semibold text-white mt-0.5">70% Instant Net</p>
            </div>
            <div>
              <p className="text-slate-400">Verification</p>
              <p className="font-semibold text-[#38BDF8] mt-0.5">On-Chain RPC</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-7">
          <div className="lg:hidden flex items-center gap-3">
            <img
              src="/images/intercooler-emblem.jpg"
              alt="SIMPLE 2X"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-cover border border-[#D4AF37]/50"
            />
            <span className="text-base font-extrabold text-white">SIMPLE 2X</span>
          </div>

          <div>
            <h2 className="text-2xl font-bold text-white">Sign in to your account</h2>
            <p className="text-sm text-slate-400 mt-1">
              Use your registered email or phone number to access your dashboard.
            </p>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-identifier" className="block text-xs font-semibold text-slate-300">
                Email or Phone Number
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Email or phone number"
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#0D1424] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="login-password" className="block text-xs font-semibold text-slate-300">
                  Password
                </label>
                <a href="/forgot-password" className="text-xs text-[#38BDF8] hover:underline">
                  Forgot password?
                </a>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full pl-10 pr-10 py-2.5 rounded-lg bg-[#0D1424] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  aria-label="Toggle password visibility"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded border-slate-700 bg-[#0D1424] accent-[#D4AF37]"
              />
              <span>Remember me on this device</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-60 text-[#070B14] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
            </button>
          </form>

          <div className="relative py-1">
            <div className="border-t border-slate-800" />
            <span className="absolute left-1/2 -translate-x-1/2 -top-2 bg-[#070B14] px-3 text-xs text-slate-500">
              or
            </span>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogle}
            className="w-full py-2.5 px-4 rounded-lg border border-slate-700 bg-[#0D1424] hover:border-slate-600 text-sm font-semibold text-white transition-colors"
          >
            Continue with Google
          </button>

          <div className="flex items-center justify-between pt-2 text-xs text-slate-400">
            <span>New to SIMPLE 2X?</span>
            <a href="/signup" className="text-[#FDE68A] font-semibold hover:underline inline-flex items-center gap-1">
              Create account
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="pt-5 border-t border-slate-800/80 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">Need help or updates?</span>
              <a href="/support" className="text-[#38BDF8] hover:underline font-semibold">
                Contact &amp; Support
              </a>
            </div>
            <CommunityButtons compact />
          </div>
        </div>
      </div>
      <FloatingCommunityButton />
    </div>
  );
};

export const LoginPage: React.FC = () => (
  <ErrorBoundary>
    <AuthProvider>
      <LoginInner />
    </AuthProvider>
  </ErrorBoundary>
);
