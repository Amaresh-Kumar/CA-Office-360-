import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster, toast } from 'sonner';
import { AuthScreen } from '@/components/AuthScreen';
import { AppShell } from '@/components/AppShell';
import { Dashboard } from '@/components/Dashboard';
import { AccountingModule } from '@/components/AccountingModule';
import { GstModule } from '@/components/GstModule';
import { IncomeTaxModule } from '@/components/IncomeTaxModule';
import { TdsModule } from '@/components/TdsModule';
import { AuditModule } from '@/components/AuditModule';
import { BillingModule } from '@/components/BillingModule';
import { PayrollModule } from '@/components/PayrollModule';
import {
  ClientPortalModule,
  ClientsModule,
  ComplianceModule,
  DocumentsModule,
  SettingsModule,
} from '@/components/WorkspaceModules';
import { AiAssistantModule } from '@/components/AiAssistantModule';
import { apiFetch, setAuthToken } from '@/lib/utils';
import type { AuthSessionPayload, ModuleKey, UserRole } from '@/lib/types';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
    },
  },
});

export default function App() {
  const [session, setSession] = useState<AuthSessionPayload | null>(null);
  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('ca360_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      window.localStorage.setItem('ca360_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  async function handleSwitchCompany(companyId: string) {
    try {
      const updated = await apiFetch<AuthSessionPayload>('/api/auth/switch-company', {
        method: 'POST',
        body: JSON.stringify({ companyId }),
      });
      setSession(updated);
      queryClient.invalidateQueries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to switch company.');
    }
  }

  async function handleSwitchRole(role: UserRole) {
    try {
      const updated = await apiFetch<AuthSessionPayload>('/api/auth/switch-role', {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      setSession(updated);
      if (role === 'CLIENT') setActiveModule('portal');
      queryClient.invalidateQueries();
      toast.success(`Switched active view to ${role.replaceAll('_', ' ')}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to switch role.');
    }
  }

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    queryClient.clear();
    setSession(null);
    setActiveModule('dashboard');
  }

  return (
    <QueryClientProvider client={queryClient}>
      <Toaster position="top-right" richColors theme={darkMode ? 'dark' : 'light'} />
      {!session ? (
        <AuthScreen
          onAuthenticated={(payload) => {
            setSession(payload);
            setActiveModule(payload.activeRole === 'CLIENT' ? 'portal' : 'dashboard');
          }}
        />
      ) : (
        <AppShell
          session={session}
          activeModule={activeModule}
          onSelectModule={setActiveModule}
          onSwitchCompany={handleSwitchCompany}
          onSwitchRole={handleSwitchRole}
          onLogout={handleLogout}
          darkMode={darkMode}
          onToggleTheme={() => setDarkMode((d) => !d)}
        >
          {activeModule === 'dashboard' && <Dashboard companyId={session.activeCompanyId} onNavigate={setActiveModule} />}
          {activeModule === 'accounting' && <AccountingModule companyId={session.activeCompanyId} />}
          {activeModule === 'gst' && <GstModule companyId={session.activeCompanyId} />}
          {activeModule === 'income-tax' && <IncomeTaxModule />}
          {activeModule === 'tds' && <TdsModule />}
          {activeModule === 'audit' && <AuditModule />}
          {activeModule === 'billing' && <BillingModule />}
          {activeModule === 'payroll' && <PayrollModule />}
          {activeModule === 'clients' && <ClientsModule onSwitchCompany={handleSwitchCompany} />}
          {activeModule === 'portal' && <ClientPortalModule />}
          {activeModule === 'documents' && <DocumentsModule />}
          {activeModule === 'compliance' && <ComplianceModule />}
          {activeModule === 'ai' && <AiAssistantModule companyId={session.activeCompanyId} />}
          {activeModule === 'settings' && <SettingsModule />}
        </AppShell>
      )}
    </QueryClientProvider>
  );
}
