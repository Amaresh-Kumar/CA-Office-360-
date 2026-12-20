import React, { useState } from 'react';
import { ArrowRight, Building2, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { Button, Field, Input, Select } from '@/components/ui/primitives';
import { INDIAN_STATES, apiFetch, setAuthToken } from '@/lib/utils';
import type { AuthSessionPayload } from '@/lib/types';

interface AuthScreenProps {
  onAuthenticated: (payload: AuthSessionPayload) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firmName, setFirmName] = useState('');
  const [frn, setFrn] = useState('');
  const [stateCode, setStateCode] = useState('27');
  const [ownerName, setOwnerName] = useState('');

  async function handleDemoWorkspace() {
    setError(null);
    setDemoLoading(true);
    try {
      const res = await apiFetch<AuthSessionPayload & { token: string }>('/api/auth/demo-session', {
        method: 'POST',
      });
      setAuthToken(res.token);
      onAuthenticated({
        user: res.user,
        firm: res.firm,
        activeRole: res.activeRole,
        activeCompanyId: res.activeCompanyId,
        companies: res.companies,
        canSwitchRole: res.canSwitchRole,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch sample workspace.');
    } finally {
      setDemoLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiFetch<AuthSessionPayload & { token: string }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(res.token);
        onAuthenticated({
          user: res.user,
          firm: res.firm,
          activeRole: res.activeRole,
          activeCompanyId: res.activeCompanyId,
          companies: res.companies,
          canSwitchRole: res.canSwitchRole,
        });
      } else {
        const selectedState = INDIAN_STATES.find((s) => s.code === stateCode)?.name || 'Maharashtra';
        const res = await apiFetch<AuthSessionPayload & { token: string }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            firmName,
            frn,
            state: selectedState,
            stateCode,
            name: ownerName,
            email,
            password,
          }),
        });
        setAuthToken(res.token);
        onAuthenticated({
          user: res.user,
          firm: res.firm,
          activeRole: res.activeRole,
          activeCompanyId: res.activeCompanyId,
          companies: res.companies,
          canSwitchRole: res.canSwitchRole,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-white dark:bg-slate-950">
      {/* Left Brand / Architectural Visual Panel */}
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between p-12 bg-[#0f2744] text-white overflow-hidden">
        <img
          src="/src/assets/images/ca_office_hero_1797779621186.jpg"
          alt="Modern Chartered Accountancy firm boardroom in Mumbai BKC"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#091728] via-[#0f2744]/80 to-[#0f2744]/65" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-md bg-white text-[#0f2744] flex items-center justify-center font-display font-bold text-sm tracking-tight">
            360
          </div>
          <span className="font-display text-lg font-semibold tracking-tight">CA Office 360</span>
        </div>

        <div className="relative z-10 max-w-xl space-y-6">
          <h1 className="text-4xl font-semibold tracking-tight leading-tight">
            Unified Financial Practice &amp; Statutory Compliance
          </h1>
          <p className="text-base text-slate-200 leading-relaxed">
            Built for Indian Chartered Accountancy firms managing double-entry books, GST returns, Income Tax
            computations, TDS/TCS compliance, statutory audits, billing, payroll, and client portals from one isolated workspace.
          </p>
          <div className="grid grid-cols-3 gap-6 pt-4 border-t border-white/20 text-xs">
            <div>
              <p className="font-semibold text-white">Double-Entry Engine</p>
              <p className="text-slate-300 mt-1">Immutable posted ledgers &amp; controlled reversals</p>
            </div>
            <div>
              <p className="font-semibold text-white">Statutory Rules</p>
              <p className="text-slate-300 mt-1">Effective-dated GST, TDS &amp; Income Tax slabs</p>
            </div>
            <div>
              <p className="font-semibold text-white">Maker-Checker Audit</p>
              <p className="text-slate-300 mt-1">Role-scoped reviews &amp; UDIN sign-off trails</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-slate-300">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>Strict tenant isolation · 10-role RBAC · Indian Financial Year (Apr–Mar) · INR</span>
        </div>
      </div>

      {/* Right Authentication Form Panel */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-14 bg-white dark:bg-slate-950">
        <div className="w-full max-w-md mx-auto space-y-7">
          <div className="space-y-1.5">
            <div className="flex lg:hidden items-center gap-2.5 mb-5">
              <div className="w-8 h-8 rounded-md bg-[#0f2744] text-white dark:bg-sky-500 dark:text-slate-950 flex items-center justify-center font-display font-bold text-xs">
                360
              </div>
              <span className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">CA Office 360</span>
            </div>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {mode === 'login' ? 'Sign in to your practice' : 'Register your CA firm'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {mode === 'login'
                ? 'Access your firm’s client ledgers, tax filings, and audit workspace.'
                : 'Create an isolated multi-tenant workspace with Indian Chart of Accounts.'}
            </p>
          </div>

          <div className="flex p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Create Firm Account
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <Field label="Firm / Practice Name">
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <Input
                      required
                      value={firmName}
                      onChange={(e) => setFirmName(e.target.value)}
                      placeholder="e.g., Mehta & Associates LLP"
                      className="pl-9"
                    />
                  </div>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="ICAI FRN (optional)">
                    <Input value={frn} onChange={(e) => setFrn(e.target.value)} placeholder="118492W" className="font-mono" />
                  </Field>
                  <Field label="Home State">
                    <Select value={stateCode} onChange={(e) => setStateCode(e.target.value)}>
                      {INDIAN_STATES.map((s) => (
                        <option key={s.code} value={s.code}>
                          {s.name} ({s.code})
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <Field label="Managing Partner Name">
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <Input
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="CA Rajesh Mehta"
                      className="pl-9"
                    />
                  </div>
                </Field>
              </>
            )}

            <Field label="Work Email">
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <Input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="partner@yourfirm.in"
                  className="pl-9"
                />
              </div>
            </Field>

            <Field label="Password" hint={mode === 'register' ? 'Min 8 characters' : undefined}>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <Input
                  required
                  type="password"
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="pl-9"
                />
              </div>
            </Field>

            <Button type="submit" className="w-full h-10" disabled={loading || demoLoading}>
              {loading ? 'Authenticating...' : mode === 'login' ? 'Sign In' : 'Create Firm Workspace'}
              <ArrowRight className="w-4 h-4" />
            </Button>
          </form>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-slate-200 dark:border-slate-800" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white dark:bg-slate-950 px-3 text-slate-500 dark:text-slate-400">
                Or explore pre-populated sample firm
              </span>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full h-10"
            onClick={handleDemoWorkspace}
            disabled={loading || demoLoading}
          >
            {demoLoading ? 'Launching Workspace...' : 'Enter Deshmukh & Iyer LLP Sample Firm'}
          </Button>
          <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
            Includes 4 Indian client entities, FY 2026-27 balanced double-entry books, GST returns, tax computations, audit working papers, billing, and payroll.
          </p>
        </div>
      </div>
    </div>
  );
}
