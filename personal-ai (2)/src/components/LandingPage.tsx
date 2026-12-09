import React, { useState, useRef } from 'react';
import {
  ArrowRight,
  ShieldCheck,
  Lock,
  Mic,
  Layers,
  Brain,
  Check,
  Cpu,
  Smartphone,
  User as UserIcon,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import { SnowfallBackground } from './SnowfallBackground';
import { ASSET_URLS } from '../types/persona';
import { directSignupApi, directLoginApi } from '../lib/api';

type AuthTab = 'signup' | 'login';

export function LandingPage() {
  const { handleSignIn, completeMobileAuthSession } = usePersona();
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [imgVaultError, setImgVaultError] = useState(false);

  // Direct Smart Signup & Quick Login state (Mobile Number or Username — no OTP)
  const [authTab, setAuthTab] = useState<AuthTab>('signup');
  const [username, setUsername] = useState('');
  const [mobile, setMobile] = useState('');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [suggestSwitchTab, setSuggestSwitchTab] = useState<AuthTab | null>(null);

  const authCardRef = useRef<HTMLDivElement>(null);

  const scrollToAuth = (tab?: AuthTab) => {
    if (tab) {
      setAuthTab(tab);
      setAuthError(null);
      setSuggestSwitchTab(null);
    }
    authCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleTabChange = (nextTab: AuthTab) => {
    setAuthTab(nextTab);
    setAuthError(null);
    setSuggestSwitchTab(null);
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSuggestSwitchTab(null);

    const trimmedUser = username.trim();
    const trimmedMobile = mobile.trim();

    if (!trimmedUser && !trimmedMobile) {
      setAuthError('Enter your username or mobile number to get started.');
      return;
    }
    if (trimmedUser && trimmedUser.length < 2) {
      setAuthError('Username must be at least 2 characters.');
      return;
    }
    if (trimmedMobile && trimmedMobile.replace(/\D/g, '').length < 10) {
      setAuthError('Please enter a valid 10-digit mobile number (or leave it blank to use only a username).');
      return;
    }

    setSubmitting(true);
    try {
      const result = await directSignupApi({
        username: trimmedUser || undefined,
        mobile: trimmedMobile || undefined,
      });
      await completeMobileAuthSession(result);
    } catch (err) {
      const typed = err as Error & { accountExists?: boolean };
      setAuthError(typed.message || 'Unable to create account right now.');
      if (typed.accountExists === true) {
        setSuggestSwitchTab('login');
        setLoginIdentifier(trimmedMobile || trimmedUser);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSuggestSwitchTab(null);

    const idVal = loginIdentifier.trim();
    if (!idVal) {
      setAuthError('Enter your registered mobile number or username.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await directLoginApi({ identifier: idVal });
      await completeMobileAuthSession(result);
    } catch (err) {
      const typed = err as Error & { accountExists?: boolean };
      setAuthError(typed.message || 'Sign-in failed. Please check your details.');
      if (typed.accountExists === false) {
        setSuggestSwitchTab('signup');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const onGoogleSignInClick = async () => {
    setSigningInGoogle(true);
    setAuthError(null);
    try {
      await handleSignIn();
    } finally {
      setSigningInGoogle(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#090E1C] nx-aurora-bg text-[#F4F7FF] overflow-x-hidden">
      <SnowfallBackground
        settings={{ enabled: true, speed: 'slow', intensity: 'subtle' }}
        reducedMotion={false}
        isDark={true}
      />

      {/* Minimal Midnight Aurora Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#263851]/80 bg-[#090E1C]/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 font-display text-base font-bold tracking-[0.06em] text-[#F4F7FF] whitespace-nowrap shrink-0"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#38D9FF] shadow-[0_0_12px_rgba(56,217,255,0.9)]" />
            <span>NEXORA AI</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#8EA6C5]">
            <a href="#capabilities" className="hover:text-[#38D9FF] transition-colors whitespace-nowrap shrink-0">
              Voice &amp; Capabilities
            </a>
            <a href="#security" className="hover:text-[#A78BFA] transition-colors whitespace-nowrap shrink-0">
              Security &amp; Vault
            </a>
            <a href="#launch" className="hover:text-[#38D9FF] transition-colors whitespace-nowrap shrink-0">
              Get Started
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollToAuth('login')}
              className="px-3.5 py-2 text-sm font-medium text-[#8EA6C5] hover:text-[#F4F7FF] transition-colors whitespace-nowrap cursor-pointer"
            >
              Quick Login
            </button>
            <button
              type="button"
              onClick={() => scrollToAuth('signup')}
              className="px-4 py-2 text-sm rounded-lg nx-btn-cyan whitespace-nowrap shrink-0 cursor-pointer"
            >
              Smart Signup
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="relative z-10">
        {/* Hero Section: Brand Value + Direct Mobile / Username Auth Card */}
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#8EA6C5]">
                <span className="text-[#38D9FF]">Midnight Aurora Edition</span>
                <span aria-hidden="true">·</span>
                <span>Natural Voice Personal AI Agent</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#A78BFA]">Instant Access</span>
              </div>

              <h1
                className="font-display font-bold tracking-tight text-[#F4F7FF] text-balance leading-[1.08]"
                style={{ fontSize: 'clamp(2.3rem, 4.1vw, 3.7rem)' }}
              >
                Your Voice. Your Intelligence. Your Digital World.
              </h1>

              <p className="text-base lg:text-lg text-[#8EA6C5] leading-relaxed max-w-xl">
                Meet <strong className="text-[#F4F7FF] font-semibold">NEXORA AI</strong> — a natural
                voice-controlled personal AI assistant supporting English, Hindi, and Hinglish. Sign up
                instantly with just your mobile number or username and start speaking right away.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-sm text-[#F4F7FF]/90">
                {[
                  'Hindi & English voice recognition + natural speech',
                  'Interruptible AI voice with live waveform',
                  'Instant signup with mobile number or username',
                  'Automatic user profile & synced chat history',
                ].map((item) => (
                  <div key={item} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#00D68F] shrink-0 mt-0.5" />
                    <span className="text-xs sm:text-sm text-[#8EA6C5]">{item}</span>
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t border-[#263851] flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#8EA6C5]">
                <span>Strict per-user isolation</span>
                <span aria-hidden="true">·</span>
                <span>English, Hindi &amp; Hinglish voice</span>
                <span aria-hidden="true">·</span>
                <span>PBKDF2 &amp; AES-256-GCM Vault</span>
              </div>
            </div>

            {/* Direct Smart Signup & Quick Login Card (No OTP) */}
            <div className="lg:col-span-6" ref={authCardRef}>
              <div className="relative rounded-2xl border border-[#263851] bg-gradient-to-b from-[#14243A]/95 to-[#101A2B]/95 p-6 sm:p-8 shadow-[0_0_80px_rgba(56,217,255,0.14)] backdrop-blur-xl">
                {/* Compact Luminous Voice Emblem */}
                <div className="flex items-center justify-between gap-4 pb-5 border-b border-[#263851]/80">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#38D9FF] via-[#0EA5E9] to-[#1E3A8A] border border-[#38D9FF]/60 shadow-[0_0_24px_rgba(56,217,255,0.45)] flex items-center justify-center shrink-0">
                      <Mic className="w-5 h-5 text-[#090E1C]" />
                    </div>
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#F4F7FF]">
                        {authTab === 'signup' ? 'Smart Signup' : 'Quick Login'}
                      </h2>
                      <p className="text-xs text-[#8EA6C5]">
                        {authTab === 'signup'
                          ? 'Enter a username or mobile number — instant access, no OTP'
                          : 'Sign back in with your mobile number or username'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Mode Switcher Tabs */}
                <div
                  role="tablist"
                  aria-label="Authentication mode"
                  className="mt-5 grid grid-cols-2 p-1 rounded-xl bg-[#090E1C]/80 border border-[#263851]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authTab === 'signup'}
                    onClick={() => handleTabChange('signup')}
                    className={`py-2 text-xs sm:text-sm font-medium rounded-lg transition-all cursor-pointer ${
                      authTab === 'signup'
                        ? 'bg-[#14243A] text-[#38D9FF] border border-[#38D9FF]/40 shadow-[0_0_16px_rgba(56,217,255,0.15)]'
                        : 'text-[#8EA6C5] hover:text-[#F4F7FF]'
                    }`}
                  >
                    Smart Signup
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authTab === 'login'}
                    onClick={() => handleTabChange('login')}
                    className={`py-2 text-xs sm:text-sm font-medium rounded-lg transition-all cursor-pointer ${
                      authTab === 'login'
                        ? 'bg-[#14243A] text-[#38D9FF] border border-[#38D9FF]/40 shadow-[0_0_16px_rgba(56,217,255,0.15)]'
                        : 'text-[#8EA6C5] hover:text-[#F4F7FF]'
                    }`}
                  >
                    Quick Login
                  </button>
                </div>

                {authTab === 'signup' ? (
                  <form onSubmit={handleSignupSubmit} className="mt-5 space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="nexora-username"
                        className="block text-xs font-medium text-[#8EA6C5]"
                      >
                        Username
                      </label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-[#8EA6C5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="nexora-username"
                          type="text"
                          autoComplete="username"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="e.g., Aarav Sharma"
                          maxLength={40}
                          className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-[#263851] bg-[#090E1C]/90 text-[#F4F7FF] placeholder:text-[#8EA6C5]/55 focus:outline-none focus:border-[#38D9FF]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="nexora-mobile"
                        className="block text-xs font-medium text-[#8EA6C5]"
                      >
                        Mobile Number <span className="text-[#8EA6C5]/60 font-normal">(or enter username only)</span>
                      </label>
                      <div className="relative">
                        <Smartphone className="w-4 h-4 text-[#8EA6C5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="nexora-mobile"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          value={mobile}
                          onChange={(e) => setMobile(e.target.value)}
                          placeholder="+91 98765 43210"
                          maxLength={20}
                          className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-[#263851] bg-[#090E1C]/90 text-[#F4F7FF] placeholder:text-[#8EA6C5]/55 focus:outline-none focus:border-[#38D9FF]"
                        />
                      </div>
                      <p className="text-[11px] text-[#8EA6C5]/80">
                        Enter either a username, a mobile number, or both. Your profile is created immediately.
                      </p>
                    </div>

                    {authError && (
                      <div className="rounded-xl border border-[#FF5C70]/45 bg-[#FF5C70]/10 px-3.5 py-2.5 text-xs text-[#FF5C70] space-y-2">
                        <div className="flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{authError}</span>
                        </div>
                        {suggestSwitchTab && (
                          <button
                            type="button"
                            onClick={() => handleTabChange(suggestSwitchTab)}
                            className="inline-flex items-center gap-1 text-[#38D9FF] font-medium hover:underline cursor-pointer"
                          >
                            <span>Switch to Quick Login</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm rounded-xl nx-btn-cyan disabled:opacity-60 cursor-pointer"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Creating Profile...</span>
                        </>
                      ) : (
                        <>
                          <span>Create Profile &amp; Enter</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="nexora-login-id"
                        className="block text-xs font-medium text-[#8EA6C5]"
                      >
                        Mobile Number or Username
                      </label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-[#8EA6C5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="nexora-login-id"
                          type="text"
                          autoComplete="username"
                          value={loginIdentifier}
                          onChange={(e) => setLoginIdentifier(e.target.value)}
                          placeholder="e.g., Aarav Sharma or +91 98765 43210"
                          maxLength={40}
                          required
                          className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-[#263851] bg-[#090E1C]/90 text-[#F4F7FF] placeholder:text-[#8EA6C5]/55 focus:outline-none focus:border-[#38D9FF]"
                        />
                      </div>
                      <p className="text-[11px] text-[#8EA6C5]/80">
                        Enter the mobile number or username you registered with for instant access.
                      </p>
                    </div>

                    {authError && (
                      <div className="rounded-xl border border-[#FF5C70]/45 bg-[#FF5C70]/10 px-3.5 py-2.5 text-xs text-[#FF5C70] space-y-2">
                        <div className="flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{authError}</span>
                        </div>
                        {suggestSwitchTab && (
                          <button
                            type="button"
                            onClick={() => handleTabChange(suggestSwitchTab)}
                            className="inline-flex items-center gap-1 text-[#38D9FF] font-medium hover:underline cursor-pointer"
                          >
                            <span>Switch to Smart Signup</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm rounded-xl nx-btn-cyan disabled:opacity-60 cursor-pointer"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Signing In...</span>
                        </>
                      ) : (
                        <>
                          <span>Sign In Instantly</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </form>
                )}

                {/* Divider + Google Sign-In Alternative */}
                <div className="my-5 flex items-center gap-3 text-[11px] text-[#8EA6C5]">
                  <span className="flex-1 h-px bg-[#263851]" />
                  <span>or continue with</span>
                  <span className="flex-1 h-px bg-[#263851]" />
                </div>

                <button
                  type="button"
                  onClick={onGoogleSignInClick}
                  disabled={signingInGoogle || submitting}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-2.5 text-sm font-medium rounded-xl border border-[#263851] bg-[#090E1C]/80 text-[#F4F7FF] hover:border-[#38D9FF]/60 hover:bg-[#101A2B] transition-all disabled:opacity-60 cursor-pointer"
                >
                  <span>
                    {signingInGoogle ? 'Connecting Google account...' : 'Continue with Google'}
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#38D9FF]" />
                </button>
              </div>
            </div>
          </div>

          {/* 4-Column Quantitative Strip */}
          <div className="mt-12 pt-8 border-t border-[#263851] grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <p className="font-mono text-2xl font-semibold text-[#38D9FF] tabular-nums">6 States</p>
              <p className="text-sm text-[#8EA6C5] mt-1">Visual AI states for Idle, Listening, Thinking, Speaking, Executing &amp; Error</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-[#F4F7FF] tabular-nums">Hindi + EN</p>
              <p className="text-sm text-[#8EA6C5] mt-1">Natural English, Hindi &amp; Hinglish voice recognition and spoken replies</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-[#A78BFA] tabular-nums">256-bit</p>
              <p className="text-sm text-[#8EA6C5] mt-1">Signed session tokens, AES-GCM private vault encryption &amp; PBKDF2 lock</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-[#00D68F] tabular-nums">Live</p>
              <p className="text-sm text-[#8EA6C5] mt-1">Real-time CPU, RAM, storage, process &amp; notification monitoring</p>
            </div>
          </div>
        </section>

        {/* Core Capabilities Bento */}
        <section id="capabilities" className="border-t border-[#263851]/80 py-20">
          <div className="max-w-7xl mx-auto px-6 space-y-10">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-medium text-[#38D9FF]">NEXORA AI Architecture</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#F4F7FF] text-balance">
                Minimal on the surface. Complete intelligence underneath.
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 nx-card nx-card-interactive p-8 space-y-4">
                <div className="flex items-center justify-between text-xs text-[#8EA6C5]">
                  <span>01. Natural Voice Assistant &amp; Conversation History</span>
                  <Mic className="w-4 h-4 text-[#38D9FF]" />
                </div>
                <h3 className="font-display text-xl font-semibold text-[#F4F7FF]">
                  Hindi &amp; English Speech Recognition, Natural TTS &amp; Instant Interrupt
                </h3>
                <p className="text-sm text-[#8EA6C5] leading-relaxed">
                  Speak naturally in English, Hindi, or Hinglish. Say &ldquo;Help me&rdquo;, &ldquo;I don&apos;t know&rdquo;,
                  &ldquo;Explain this&rdquo;, &ldquo;Open settings&rdquo;, or &ldquo;Stop&rdquo; at any time—every recognized phrase and
                  AI reply is displayed live and saved to your synced Conversation History.
                </p>
              </div>

              <div className="nx-card nx-card-interactive p-8 space-y-4">
                <div className="flex items-center justify-between text-xs text-[#8EA6C5]">
                  <span>02. OS Automation</span>
                  <Cpu className="w-4 h-4 text-[#38D9FF]" />
                </div>
                <h3 className="font-display text-xl font-semibold text-[#F4F7FF]">
                  ALLOW / DON&apos;T ALLOW Controls
                </h3>
                <p className="text-sm text-[#8EA6C5] leading-relaxed">
                  Grant granular OS capabilities with explicit confirmation and an instant red Stop Automation kill switch.
                </p>
              </div>

              <div className="nx-card nx-card-interactive p-8 space-y-4">
                <div className="flex items-center justify-between text-xs text-[#8EA6C5]">
                  <span>03. AI Study Tutor &amp; Play Zone</span>
                  <Brain className="w-4 h-4 text-[#38D9FF]" />
                </div>
                <h3 className="font-display text-xl font-semibold text-[#F4F7FF]">
                  Study Guides, Quizzes &amp; 10 Voice Games
                </h3>
                <p className="text-sm text-[#8EA6C5] leading-relaxed">
                  Generate complete structured exam notes and practice quizzes, or challenge NEXORA AI to Chess, Sudoku, Word Puzzle, and Trivia by voice.
                </p>
              </div>

              <div className="lg:col-span-2 nx-card nx-card-interactive p-8 space-y-4">
                <div className="flex items-center justify-between text-xs text-[#8EA6C5]">
                  <span>04. Real-Time Monitoring, Daily Alerts &amp; Expense Tracking</span>
                  <Layers className="w-4 h-4 text-[#00D68F]" />
                </div>
                <h3 className="font-display text-xl font-semibold text-[#F4F7FF]">
                  Live Telemetry, Notifications &amp; Personal Finance
                </h3>
                <p className="text-sm text-[#8EA6C5] leading-relaxed">
                  Inspect genuine live host CPU, RAM, storage, and process telemetry with rolling graphs, receive real-time reminder alerts, and manage personal income and expenses cleanly.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Security & Private Vault Showcase (Violet Accent) */}
        <section id="security" className="border-t border-[#263851]/80 py-20">
          <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-5">
              <div className="rounded-2xl overflow-hidden border border-[#A78BFA]/35 aspect-[4/3] bg-[#101A2B] shadow-[0_0_50px_rgba(167,139,250,0.14)]">
                {!imgVaultError ? (
                  <img
                    src={ASSET_URLS.vaultCube}
                    alt="NEXORA AI Security System and Private Vault hardware emblem"
                    referrerPolicy="no-referrer"
                    onError={() => setImgVaultError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Lock className="w-12 h-12 text-[#A78BFA]" />
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 space-y-5">
              <p className="text-xs font-medium text-[#A78BFA] inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                NEXORA AI Security System
              </p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#F4F7FF] text-balance">
                Violet-grade privacy, isolated profiles, and zero-knowledge encryption.
              </h2>
              <p className="text-sm lg:text-base text-[#8EA6C5] leading-relaxed">
                Every user workspace is strictly isolated per account with signed server session tokens.
                Inside your workspace, lock your assistant with PBKDF2-SHA256 and encrypt private records
                locally with 256-bit AES-GCM.
              </p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-sm text-[#F4F7FF]">
                {[
                  'Signed session tokens & rate limits',
                  'One-click Revoke All Permissions',
                  'AES-256-GCM browser-side Private Vault',
                  'Application password lock screen',
                ].map((point) => (
                  <li key={point} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#00D68F] shrink-0 mt-0.5" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Final Launch Callout */}
        <section id="launch" className="border-t border-[#263851]/80 py-20">
          <div className="max-w-7xl mx-auto px-6">
            <div className="nx-card p-8 lg:p-12 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
              <div className="space-y-2.5 max-w-2xl">
                <h2 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-[#F4F7FF] text-balance">
                  Step into your Midnight Aurora digital world.
                </h2>
                <p className="text-sm text-[#8EA6C5] leading-relaxed">
                  Create your profile with just a username or mobile number — no OTP required — or sign in with Google.
                </p>
              </div>
              <button
                type="button"
                onClick={() => scrollToAuth('signup')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm rounded-xl nx-btn-cyan whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Start with Smart Signup</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-[#263851]/80 py-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#8EA6C5]">
          <span className="font-display font-semibold tracking-[0.06em] text-[#F4F7FF]">NEXORA AI</span>
          <span>Your Voice. Your Intelligence. Your Digital World.</span>
        </div>
      </footer>
    </div>
  );
}
