import React, { useState, useEffect, useMemo } from 'react';
import {
  UserPlus,
  Mail,
  Lock,
  User,
  Phone,
  Globe,
  Gift,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  Coins,
  Sparkles,
} from 'lucide-react';
import { AuthProvider, useAuth, getPostLoginRoute } from '../context/AuthContext';
import { COUNTRY_OPTIONS, findCountryOption } from '../utils/countries';
import { formatFiat, formatBnb } from '../utils/format';
import { CommunityActionStrip, CommunityButtons } from '../components/CommunityLinks';
import { FloatingCommunityButton } from '../components/FloatingCommunityButton';
import { LocationVerifier } from '../components/LocationVerifier';
import { GmpQuotaBanner } from '../components/GmpQuotaBanner';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { fetchWithTimeout } from '../utils/http';
import type { UserLocationPayload } from '../types';

type RegistrationAccountType = 'earner' | 'employer' | 'creator';

const CREATOR_FEATURES = [
  'Launch BEP-20 tokens in Coin Studio.',
  'Apply for verified 18+ Seller Studio.',
  'Publish & monetize approved media.',
  'Earn 70% seller net payout in BNB.',
  'Access full task marketplace & wallet.',
  'Track sales & withdrawal ledger.',
];

const EARNER_FEATURES = [
  'Browse available tasks.',
  'Complete assigned tasks.',
  'Upload task evidence.',
  'Receive approved earnings.',
  'View wallet balance.',
  'Withdraw earnings.',
  'View transaction history.',
];

const EMPLOYER_FEATURES = [
  'Create tasks.',
  'Fund task budgets.',
  'Hire multiple workers.',
  'Review submitted evidence.',
  'Approve completed tasks.',
  'Manage task campaigns.',
  'View payment history.',
];

const SignupInner: React.FC = () => {
  const { firebaseUser, userProfile, isAdmin, isActivated, registerWithEmail, loginWithGoogle, loading } = useAuth();

  const [selectedAccountType, setSelectedAccountType] = useState<RegistrationAccountType | null>(() => {
    if (typeof window === 'undefined') return null;
    const roleParam = new URLSearchParams(window.location.search).get('role')?.toLowerCase();
    if (roleParam === 'earner' || roleParam === 'employer' || roleParam === 'creator') return roleParam;
    return null;
  });

  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [countryCode, setCountryCode] = useState('NG');
  const [currencyOverride, setCurrencyOverride] = useState<string>('NGN');
  const [referralCode, setReferralCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [verifiedLocation, setVerifiedLocation] = useState<UserLocationPayload | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fxPreview, setFxPreview] = useState<{
    localCurrency: string;
    localAmount: number;
    bnbAmount: number;
  } | null>(null);

  const selectedCountry = findCountryOption(countryCode);
  const activeCurrency = selectedAccountType === 'employer' ? currencyOverride || selectedCountry.currency : selectedCountry.currency;

  const uniqueCurrencies = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of COUNTRY_OPTIONS) {
      if (!map.has(c.currency)) map.set(c.currency, c.currency);
    }
    return Array.from(map.values());
  }, []);

  useEffect(() => {
    setCurrencyOverride(selectedCountry.currency);
  }, [selectedCountry.currency]);

  useEffect(() => {
    if (!loading && firebaseUser && userProfile) {
      window.location.href = getPostLoginRoute({
        isAdmin,
        isActivated,
        role: userProfile.role,
      });
    }
  }, [loading, firebaseUser, userProfile, isAdmin, isActivated]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetchWithTimeout(
      `/api/fx/rates?country=${encodeURIComponent(countryCode)}&currency=${encodeURIComponent(activeCurrency)}&amountNgn=5000`,
      { signal: controller.signal },
      8000
    )
      .then((r) => r.json())
      .then((data) => {
        if (active && data?.success && data.conversion) {
          setFxPreview({
            localCurrency: data.conversion.localCurrency,
            localAmount: Number(data.conversion.localAmount || 0),
            bnbAmount: Number(data.conversion.bnbAmount || 0),
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      controller.abort();
    };
  }, [countryCode, activeCurrency]);

  const selectAccountType = (role: RegistrationAccountType) => {
    setErrorMsg(null);
    setSelectedAccountType(role);
    if (typeof window !== 'undefined') {
      const nextUrl = `/signup?role=${role}`;
      window.history.replaceState({}, '', nextUrl);
    }
  };

  const resetSelection = () => {
    setErrorMsg(null);
    setSelectedAccountType(null);
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', '/signup');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccountType) return;
    setErrorMsg(null);

    if (fullName.trim().length < 2) {
      setErrorMsg(
        selectedAccountType === 'employer'
          ? 'Enter your business or personal name.'
          : 'Enter your full name.'
      );
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (!phone.trim() || phone.trim().length < 7) {
      setErrorMsg('Enter a valid phone number.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    if (!verifiedLocation) {
      setErrorMsg(
        'Please complete VERIFY YOUR LOCATION below (click ALLOW LOCATION ACCESS or save your Country, State & City manually) before creating your account.'
      );
      return;
    }

    setSubmitting(true);
    const res = await registerWithEmail(email.trim(), password, fullName.trim(), phone.trim(), {
      country: selectedCountry.code,
      currency: activeCurrency,
      referralCode: selectedAccountType === 'earner' ? referralCode.trim() || undefined : undefined,
      role: selectedAccountType,
      businessName: selectedAccountType !== 'earner' ? businessName.trim() || undefined : undefined,
      location: verifiedLocation,
    });
    setSubmitting(false);

    if (!res.success) {
      setErrorMsg(res.error || 'Could not create account.');
      return;
    }
    window.location.href = getPostLoginRoute(res);
  };

  const handleGoogle = async () => {
    if (!selectedAccountType) return;
    setErrorMsg(null);
    if (!verifiedLocation) {
      setErrorMsg(
        'Please complete VERIFY YOUR LOCATION below (click ALLOW LOCATION ACCESS or enter your Country, State & City manually) before continuing with Google.'
      );
      return;
    }
    setSubmitting(true);
    const res = await loginWithGoogle({
      role: selectedAccountType,
      businessName: selectedAccountType !== 'earner' ? businessName.trim() || undefined : undefined,
      country: selectedCountry.code,
      currency: activeCurrency,
      location: verifiedLocation,
    });
    setSubmitting(false);
    if (!res.success) {
      setErrorMsg(res.error || 'Google sign-up failed.');
      return;
    }
    window.location.href = getPostLoginRoute(res);
  };

  // Stage 1: Account Type Selection Screen
  if (!selectedAccountType) {
    return (
      <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col">
        <GmpQuotaBanner />
        <header className="border-b border-slate-800/90 bg-[#070B14]/95">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <a href="/" className="flex items-center gap-3">
              <img
                src="/images/intercooler-emblem.jpg"
                alt="SIMPLE 2X"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-lg object-cover border border-[#D4AF37]/50"
              />
              <span className="text-sm sm:text-base font-extrabold tracking-tight text-white">
                SIMPLE 2X
              </span>
            </a>
            <div className="flex items-center gap-4 text-xs">
              <span className="hidden sm:inline text-slate-400">Already registered?</span>
              <a
                href="/login"
                className="px-4 py-2 rounded-lg border border-slate-700 hover:border-slate-500 text-white font-semibold"
              >
                Sign In
              </a>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 flex flex-col justify-center space-y-10">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-mono uppercase tracking-[0.18em] text-[#FDE68A]">
              Account Registration · BNB Smart Chain Mainnet
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white [text-wrap:balance]">
              Choose Your Account Type
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Select whether you are registering as an Earner, Employer, or Creator on SIMPLE 2X.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* CARD 1: BECOME AN EARNER */}
            <section className="bg-[#0D1424] border border-slate-800 hover:border-[#D4AF37]/70 rounded-2xl p-7 sm:p-8 flex flex-col justify-between gap-8 transition-colors">
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="w-12 h-12 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#FDE68A]">
                    <Briefcase className="w-6 h-6" />
                  </div>
                  <span className="text-xs font-mono text-[#FDE68A]">Earner Track</span>
                </div>

                <div className="space-y-2">
                  <h2 className="text-2xl font-extrabold tracking-tight text-white">BECOME AN EARNER</h2>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Create an account to complete available tasks and earn money.
                  </p>
                </div>

                <ul className="space-y-2.5 pt-2 border-t border-slate-800/80">
                  {EARNER_FEATURES.map((feat) => (
                    <li key={feat} className="flex items-center gap-2.5 text-sm text-slate-200">
                      <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-3 pt-4 border-t border-slate-800/80">
                <p className="text-xs text-slate-400">
                  Activation: <span className="font-mono text-white">NGN 5,000</span> equivalent · Earn 100% of allocated worker task reward upon approval.
                </p>
                <button
                  type="button"
                  onClick={() => selectAccountType('earner')}
                  className="w-full py-3.5 px-5 rounded-xl bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-sm font-extrabold tracking-wide flex items-center justify-center gap-2 transition-colors"
                >
                  <span>REGISTER AS EARNER</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>

            {/* CARD 2: BECOME AN EMPLOYER */}
            <section className="bg-[#0D1424] border border-slate-800 hover:border-[#2563EB]/80 rounded-2xl p-7 sm:p-8 flex flex-col justify-between gap-8 transition-colors">
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="w-12 h-12 rounded-xl bg-[#2563EB]/15 border border-[#2563EB]/40 flex items-center justify-center text-[#38BDF8]">
                    <Building2 className="w-6 h-6" />
                  </div>
                  <span className="text-xs font-mono text-[#38BDF8]">Employer Track</span>
                </div>

                <div className="space-y-2">
                  <h2 className="text-2xl font-extrabold tracking-tight text-white">BECOME AN EMPLOYER</h2>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Create an account to publish tasks and pay other users for completing them.
                  </p>
                </div>

                <ul className="space-y-2.5 pt-2 border-t border-slate-800/80">
                  {EMPLOYER_FEATURES.map((feat) => (
                    <li key={feat} className="flex items-center gap-2.5 text-sm text-slate-200">
                      <CheckCircle2 className="w-4 h-4 text-[#38BDF8] shrink-0" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-3 pt-4 border-t border-slate-800/80">
                <p className="text-xs text-slate-400">
                  Activation: <span className="font-mono text-white">NGN 5,000</span> equivalent · Transparent 70% worker escrow + 30% platform funding fee.
                </p>
                <button
                  type="button"
                  onClick={() => selectAccountType('employer')}
                  className="w-full py-3.5 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-extrabold tracking-wide flex items-center justify-center gap-2 transition-colors"
                >
                  <span>REGISTER AS EMPLOYER</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>

            {/* CARD 3: BECOME A CREATOR */}
            <section className="bg-[#0D1424] border border-slate-800 hover:border-emerald-500/70 rounded-2xl p-7 sm:p-8 flex flex-col justify-between gap-8 transition-colors">
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
                    <Sparkles className="w-6 h-6" />
                  </div>
                  <span className="text-xs font-mono text-emerald-300">Creator Track</span>
                </div>

                <div className="space-y-2">
                  <h2 className="text-2xl font-extrabold tracking-tight text-white">BECOME A CREATOR</h2>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Create an account to deploy BEP-20 tokens, monetize verified content, and trade on BSC Mainnet.
                  </p>
                </div>

                <ul className="space-y-2.5 pt-2 border-t border-slate-800/80">
                  {CREATOR_FEATURES.map((feat) => (
                    <li key={feat} className="flex items-center gap-2.5 text-sm text-slate-200">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-3 pt-4 border-t border-slate-800/80">
                <p className="text-xs text-slate-400">
                  Activation: <span className="font-mono text-white">NGN 5,000</span> equivalent · Full Coin Studio &amp; Seller Studio access.
                </p>
                <button
                  type="button"
                  onClick={() => selectAccountType('creator')}
                  className="w-full py-3.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-extrabold tracking-wide flex items-center justify-center gap-2 transition-colors"
                >
                  <span>REGISTER AS CREATOR</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>
          </div>

          <CommunityActionStrip
            title="JOIN OUR COMMUNITY"
            subtitle="Have questions before registering? Connect with SIMPLE 2X members on Telegram and WhatsApp."
          />
        </main>
        <FloatingCommunityButton />
      </div>
    );
  }

  // Stage 2: Dedicated Role Registration Form
  const isEmployer = selectedAccountType === 'employer';
  const isCreator = selectedAccountType === 'creator';

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col">
      <GmpQuotaBanner />
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12">
      <div className="hidden lg:flex lg:col-span-5 relative overflow-hidden border-r border-slate-800/80 flex-col justify-between p-12">
        <img
          src="/images/intercooler-hero.jpg"
          alt="SIMPLE 2X"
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
          <p className="text-xs font-mono uppercase tracking-[0.18em] text-[#FDE68A]">
            {isEmployer ? 'Employer Registration' : isCreator ? 'Creator Registration' : 'Earner Registration'}
          </p>
          <h1 className="text-4xl font-extrabold tracking-tight text-white leading-tight [text-wrap:balance]">
            {isEmployer
              ? 'Launch Escrow-Funded Campaigns & Hire Verified Workers'
              : isCreator
              ? 'Deploy BEP-20 Tokens & Monetize Verified Content'
              : 'Complete Verified Tasks & Receive Instant BNB Payouts'}
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            {isEmployer
              ? 'Publish structured task instructions, fund worker pools transparently (70% escrow / 30% platform fee once at funding), and approve evidence in real time.'
              : isCreator
              ? 'Build verified BEP-20 tokens on BNB Smart Chain Mainnet, manage compliant media sales, and verify your country security profile.'
              : 'Access paid tasks with automatic local currency conversion, upload completion proof, and withdraw earnings to BNB Smart Chain.'}
          </p>
          <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-800/80 text-xs">
            <div>
              <p className="text-slate-400">Account Activation</p>
              <p className="font-semibold text-[#FDE68A] mt-0.5 tabular-nums">NGN 5,000 Equivalent</p>
            </div>
            <div>
              <p className="text-slate-400">Payment Network</p>
              <p className="font-semibold text-[#38BDF8] mt-0.5">BSC Mainnet (Chain 56)</p>
            </div>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-lg space-y-6">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={resetSelection}
              className="text-xs font-semibold text-slate-400 hover:text-white inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Change Account Type</span>
            </button>
            <span
              className={`text-xs font-mono font-bold ${
                isEmployer ? 'text-[#38BDF8]' : isCreator ? 'text-emerald-300' : 'text-[#FDE68A]'
              }`}
            >
              {isEmployer ? 'EMPLOYER ACCOUNT' : isCreator ? 'CREATOR ACCOUNT' : 'EARNER ACCOUNT'}
            </span>
          </div>

          <div>
            <h2 className="text-2xl font-bold text-white">
              {isEmployer ? 'Register as Employer' : isCreator ? 'Register as Creator' : 'Register as Earner'}
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              {isEmployer
                ? 'Set up your employer workspace to publish tasks, fund escrow budgets, and manage worker submissions.'
                : isCreator
                ? 'Create your creator studio profile to deploy BEP-20 coins, sell compliant media, and manage your BNB wallet.'
                : 'Create your earner profile to browse tasks, submit evidence, and earn BNB payouts.'}
            </p>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="signup-fullname" className="block text-xs font-semibold text-slate-300">
                  {isEmployer ? 'Business or Personal Name' : 'Full Name'}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={isEmployer ? 'Business or personal name' : 'Full name'}
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#0D1424] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-phone" className="block text-xs font-semibold text-slate-300">
                  Phone Number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Phone number"
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#0D1424] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="signup-email" className="block text-xs font-semibold text-slate-300">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="signup-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#0D1424] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="signup-country" className="block text-xs font-semibold text-slate-300">
                  Country
                </label>
                <div className="relative">
                  <Globe className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    id="signup-country"
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#0D1424] border border-slate-800 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  >
                    {COUNTRY_OPTIONS.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name} ({c.currency})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isEmployer ? (
                <div className="space-y-1.5">
                  <label htmlFor="signup-currency" className="block text-xs font-semibold text-slate-300">
                    Currency
                  </label>
                  <div className="relative">
                    <Coins className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      id="signup-currency"
                      value={activeCurrency}
                      onChange={(e) => setCurrencyOverride(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#0D1424] border border-slate-800 text-sm text-white focus:outline-none focus:border-[#2563EB]"
                    >
                      {uniqueCurrencies.map((cur) => (
                        <option key={cur} value={cur}>
                          {cur}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-300">Auto-Selected Currency</label>
                  <div className="px-3.5 py-2.5 rounded-lg bg-[#0D1424] border border-slate-800 text-sm flex items-center justify-between">
                    <span className="font-bold text-[#FDE68A]">{activeCurrency}</span>
                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      {fxPreview
                        ? `₦5,000 ≈ ${formatFiat(fxPreview.localAmount, fxPreview.localCurrency)}`
                        : 'NGN 5,000 fee'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {fxPreview && (
              <div className="px-3.5 py-2.5 rounded-lg bg-[#0D1424] border border-slate-800 text-xs flex flex-wrap items-center justify-between gap-2 text-slate-300">
                <span>NGN 5,000 Activation Equivalent:</span>
                <span className="font-mono tabular-nums font-semibold text-[#FDE68A]">
                  {formatFiat(fxPreview.localAmount, fxPreview.localCurrency)} · {formatBnb(fxPreview.bnbAmount, 6)}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="signup-password" className="block text-xs font-semibold text-slate-300">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-password"
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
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

              <div className="space-y-1.5">
                <label htmlFor="signup-confirm" className="block text-xs font-semibold text-slate-300">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-confirm"
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#0D1424] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>
            </div>

            {isEmployer ? (
              <div className="space-y-1.5">
                <label htmlFor="signup-business" className="block text-xs font-semibold text-slate-300">
                  Business Name (Optional)
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-business"
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="Optional company or brand name"
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#0D1424] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label htmlFor="signup-referral" className="block text-xs font-semibold text-slate-300">
                  Referral Code (Optional)
                </label>
                <div className="relative">
                  <Gift className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-referral"
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    placeholder="Optional referral code"
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#0D1424] border border-slate-800 text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>
            )}

            <LocationVerifier
              value={verifiedLocation}
              onChange={(loc) => {
                setVerifiedLocation(loc);
                if (loc && errorMsg?.includes('VERIFY YOUR LOCATION')) {
                  setErrorMsg(null);
                }
              }}
              defaultCountryCode={countryCode}
              onCountryDetected={(detectedCode) => {
                if (detectedCode) setCountryCode(detectedCode);
              }}
            />

            <div className="p-3 rounded-lg bg-[#0D1424] border border-slate-800/80 text-xs text-slate-400 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Email verification link is sent automatically, then you will proceed to account activation.</span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={`w-full py-3 px-4 rounded-lg disabled:opacity-60 text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
                isEmployer
                  ? 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                  : isCreator
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14]'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Creating Account...'
                  : isEmployer
                  ? 'Create Employer Account'
                  : isCreator
                  ? 'Create Creator Account'
                  : 'Create Earner Account'}
              </span>
            </button>
          </form>

          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogle}
            className="w-full py-2.5 px-4 rounded-lg border border-slate-700 bg-[#0D1424] hover:border-slate-600 text-sm font-semibold text-white transition-colors"
          >
            Continue with Google as {isEmployer ? 'Employer' : isCreator ? 'Creator' : 'Earner'}
          </button>

          <div className="flex items-center justify-between pt-1 text-xs text-slate-400">
            <span>Already have an account?</span>
            <a href="/login" className="text-[#FDE68A] font-semibold hover:underline inline-flex items-center gap-1">
              Sign In
            </a>
          </div>

          <div className="pt-5 border-t border-slate-800/80 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">Community &amp; Support</span>
              <a href="/support" className="text-[#38BDF8] hover:underline font-semibold">
                Contact &amp; Support
              </a>
            </div>
            <CommunityButtons compact />
          </div>
        </div>
      </div>
      </div>
      <FloatingCommunityButton />
    </div>
  );
};

export const SignupPage: React.FC = () => (
  <ErrorBoundary>
    <AuthProvider>
      <SignupInner />
    </AuthProvider>
  </ErrorBoundary>
);
