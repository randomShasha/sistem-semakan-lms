import { useState, type FormEvent } from 'react';
import { BookOpenCheck, MailCheck, ShieldCheck } from 'lucide-react';
import { supabase } from '../supabaseClient.js';

interface AuthViewProps {
  onAuthenticated?: () => void;
  externalError?: string;
}

const VERIFICATION_MESSAGE =
  'Your account has been created. Please check your email and verify your address before logging in.';

export function AuthView({ onAuthenticated, externalError }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [oauthUrl, setOauthUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const isInIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  async function handleGoogleSignIn() {
    setError('');
    setNotice('');
    setOauthUrl('');
    setGoogleLoading(true);
    try {
      const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          skipBrowserRedirect: isInIframe,
        },
      });
      if (oauthError) {
        setError(oauthError.message);
        return;
      }
      if (isInIframe && data?.url) {
        setOauthUrl(data.url);
        setNotice('Google blocks sign-in inside the preview frame. Use the button below to continue in a new browser tab.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Google sign-in.');
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);

    const cleanEmail = email.trim();

    try {
      if (mode === 'register') {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: name.trim(),
            },
          },
        });

        if (signUpError) {
          setError(signUpError.message);
          return;
        }

        // Enforce email verification flow: if no session returned, return to Sign In with pre-filled email
        if (!data.session) {
          setEmail(cleanEmail);
          setPassword('');
          setMode('login');
          setNotice(VERIFICATION_MESSAGE);
          return;
        }

        onAuthenticated?.();
      } else {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (signInError) {
          if (signInError.message.toLowerCase().includes('email not confirmed')) {
            setError('Please verify your email address before signing in. Check your inbox for the confirmation link.');
          } else {
            setError(signInError.message);
          }
          return;
        }

        if (!data.session) {
          setError('No active session returned. Please check your email and verify your account.');
          return;
        }

        onAuthenticated?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete authentication.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0F172A] grid lg:grid-cols-12 items-stretch">
      {/* Left Architectural Visual Panel */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between overflow-hidden bg-[#0F172A]">
        <img
          src="/src/assets/images/lms_login_campus_1798617325638.jpg"
          alt="Modern Malaysian secondary school library courtyard at dusk"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/95 via-[#0F172A]/55 to-[#0F172A]/35"
          aria-hidden="true"
        />

        <div className="relative z-10 p-10 flex items-center gap-3 text-white">
          <div className="h-10 w-10 rounded-lg bg-[#059669] flex items-center justify-center shrink-0">
            <BookOpenCheck className="h-5 w-5 text-white" aria-hidden="true" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
            Sistem Semakan LMS
          </span>
        </div>

        <div className="relative z-10 p-10 max-w-xl">
          <h1
            className="font-display text-4xl font-bold tracking-tight text-white leading-tight"
            style={{ textWrap: 'balance' }}
          >
            Layak Mendapat Sijil tracking for Form 4 and Form 5.
          </h1>
          <p className="mt-4 text-base text-slate-200 leading-relaxed">
            Verify Bahasa Melayu and Sejarah exam results, cross-check TH attendance records,
            and parse PDF, Excel, or CSV mark sheets with editable preview before saving.
          </p>
          <div className="mt-8 flex items-center gap-4 text-xs text-slate-300 border-t border-white/15 pt-5">
            <span>BM &amp; Sejarah Verification</span>
            <span aria-hidden="true">·</span>
            <span>TH Auto Cross-Check</span>
            <span aria-hidden="true">·</span>
            <span>Excel &amp; CSV Export</span>
          </div>
        </div>
      </div>

      {/* Right Authentication Form */}
      <div className="lg:col-span-6 xl:col-span-5 flex items-center justify-center bg-[#F8FAFC] p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-2.5 mb-8">
            <div className="h-9 w-9 rounded-lg bg-[#059669] flex items-center justify-center">
              <BookOpenCheck className="h-5 w-5 text-white" aria-hidden="true" />
            </div>
            <span className="font-display text-lg font-bold text-[#0F172A]">
              Sistem Semakan LMS
            </span>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-8">
            <h2 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight">
              {mode === 'register' ? 'Create Account' : 'Sign in to dashboard'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              {mode === 'register'
                ? 'Register with your school email. You will verify your email before logging in.'
                : 'Use your verified email address and password to continue.'}
            </p>

            {/* Mode Switcher */}
            <div className="mt-6 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                  setNotice('');
                }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                Sign Up
              </button>
            </div>

            {notice && (
              <div
                role="status"
                className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800 flex items-start gap-2.5"
              >
                <MailCheck className="h-4 w-4 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{notice}</span>
              </div>
            )}

            {(error || externalError) && (
              <div
                role="alert"
                className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                {error || externalError}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={googleLoading || submitting}
              className="mt-5 w-full h-11 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#0F172A] text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span>{googleLoading ? 'Preparing Google Sign-In...' : 'Continue with Google'}</span>
            </button>

            {oauthUrl && (
              <a
                href={oauthUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2.5 w-full h-10 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold flex items-center justify-center transition-colors"
              >
                Open Google Sign-In in new tab
              </a>
            )}

            <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
              <div className="h-px flex-1 bg-slate-200" />
              <span>or continue with email</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Cikgu Nurul Aini binti Hassan"
                    className="w-full h-11 rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#059669] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="guru@sekolah.edu.my"
                  className="w-full h-11 rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#059669] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                  className="w-full h-11 rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#059669] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'register'
                  ? 'Create Account'
                  : 'Sign In'}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-200 flex items-start gap-2.5 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">
                Authentication is protected by Supabase Auth with email verification enabled.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
