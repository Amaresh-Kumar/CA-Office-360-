import React, { useState } from 'react';
import {
  BookOpen,
  Building2,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  ReceiptIndianRupee,
  Settings,
  Sparkles,
  Sun,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { cn, formatRoleLabel } from '@/lib/utils';
import type { AuthSessionPayload, ModuleKey, UserRole } from '@/lib/types';

interface NavItem {
  key: ModuleKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  section: string;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Overview', icon: LayoutDashboard, section: 'Practice' },
  { key: 'accounting', label: 'Accounting & Ledger', icon: BookOpen, section: 'Finance & Tax' },
  { key: 'gst', label: 'GST Management', icon: FileSpreadsheet, section: 'Finance & Tax' },
  { key: 'income-tax', label: 'Income Tax', icon: Landmark, section: 'Finance & Tax' },
  { key: 'tds', label: 'TDS & TCS', icon: FileText, section: 'Finance & Tax' },
  { key: 'audit', label: 'Audit Workspace', icon: ClipboardCheck, section: 'Assurance' },
  { key: 'billing', label: 'Billing & Invoices', icon: ReceiptIndianRupee, section: 'Operations' },
  { key: 'payroll', label: 'Payroll & HR', icon: Wallet, section: 'Operations' },
  { key: 'clients', label: 'Clients & CRM', icon: Building2, section: 'Clients' },
  { key: 'portal', label: 'Client Portal', icon: UserCheck, section: 'Clients' },
  { key: 'documents', label: 'Document Vault', icon: FolderArchive, section: 'Clients' },
  { key: 'compliance', label: 'Compliance & Tasks', icon: CalendarClock, section: 'Practice' },
  { key: 'ai', label: 'AI Assistant & OCR', icon: Sparkles, section: 'Intelligence' },
  { key: 'settings', label: 'Firm & Access', icon: Settings, section: 'Administration' },
];

const ALL_ROLES: UserRole[] = [
  'FIRM_OWNER',
  'CHARTERED_ACCOUNTANT',
  'ACCOUNTANT',
  'TAX_CONSULTANT',
  'AUDITOR',
  'HR_PAYROLL_MANAGER',
  'BUSINESS_OWNER',
  'CLIENT',
  'EMPLOYEE',
];

interface AppShellProps {
  session: AuthSessionPayload;
  activeModule: ModuleKey;
  onSelectModule: (mod: ModuleKey) => void;
  onSwitchCompany: (companyId: string) => void;
  onSwitchRole: (role: UserRole) => void;
  onLogout: () => void;
  darkMode: boolean;
  onToggleTheme: () => void;
  children: React.ReactNode;
}

export function AppShell({
  session,
  activeModule,
  onSelectModule,
  onSwitchCompany,
  onSwitchRole,
  onLogout,
  darkMode,
  onToggleTheme,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (session.activeRole === 'CLIENT') {
      return ['portal', 'documents', 'billing', 'compliance'].includes(item.key);
    }
    if (session.activeRole === 'HR_PAYROLL_MANAGER') {
      return ['dashboard', 'payroll', 'documents', 'compliance', 'settings'].includes(item.key);
    }
    return true;
  });

  const sections = Array.from(new Set(visibleNav.map((n) => n.section)));
  const activeLabel = NAV_ITEMS.find((n) => n.key === activeModule)?.label || 'Overview';
  const activeCompany = session.companies.find((c) => c.id === session.activeCompanyId);

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full bg-[#0f2744] dark:bg-slate-950 text-slate-200 border-r border-[#1a3a61] dark:border-slate-800">
      {/* Brand Row */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded bg-white text-[#0f2744] flex items-center justify-center font-display font-bold text-xs shrink-0">
            360
          </div>
          {(!collapsed || isMobile) && (
            <span className="font-display text-sm font-semibold text-white tracking-tight truncate">
              CA Office 360
            </span>
          )}
        </div>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded text-slate-300 hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            className="p-1 rounded text-slate-300 hover:bg-white/10 cursor-pointer hidden lg:inline-flex"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {sections.map((section) => (
          <div key={section} className="space-y-0.5">
            {(!collapsed || isMobile) && (
              <p className="px-2.5 pb-1 text-[11px] font-medium text-slate-400">{section}</p>
            )}
            {visibleNav
              .filter((item) => item.section === section)
              .map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    title={collapsed && !isMobile ? item.label : undefined}
                    onClick={() => {
                      onSelectModule(item.key);
                      setMobileOpen(false);
                    }}
                    className={cn(
                      'w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer',
                      active
                        ? 'bg-white/15 text-white'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white',
                    )}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
          </div>
        ))}
      </nav>

      {/* Firm Footer Profile */}
      <div className="p-3 border-t border-white/10 shrink-0">
        {(!collapsed || isMobile) ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {session.user.avatarUrl ? (
                <img
                  src={session.user.avatarUrl}
                  alt={session.user.name}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover shrink-0 border border-white/20"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-white/15 text-white flex items-center justify-center text-xs font-semibold shrink-0">
                  {session.user.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-white truncate">{session.user.name}</p>
                <p className="text-[11px] text-slate-400 truncate">{formatRoleLabel(session.activeRole)}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="w-full flex items-center justify-center gap-2 py-1.5 px-2 rounded-md text-xs text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            className="w-full flex items-center justify-center p-2 rounded-md text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:block shrink-0 sticky top-0 h-screen transition-all duration-200 no-print',
          collapsed ? 'w-16' : 'w-60',
        )}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 max-w-[80vw] h-full">{renderSidebarContent(true)}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Contextual Header */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                {session.firm.name}
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Active Client Entity Switcher */}
            {session.companies.length > 0 && (
              <div className="hidden md:flex items-center gap-1.5">
                <select
                  aria-label="Active client entity"
                  value={session.activeCompanyId}
                  onChange={(e) => onSwitchCompany(e.target.value)}
                  className="h-8 max-w-[220px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none"
                >
                  {session.companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Financial Year Static Text */}
            <span className="hidden xl:inline text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {session.firm.activeFinancialYear}
            </span>

            {/* Role Preview Switcher for Firm Owners */}
            {session.canSwitchRole && (
              <div className="hidden sm:flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  aria-label="Active role preview"
                  value={session.activeRole}
                  onChange={(e) => onSwitchRole(e.target.value as UserRole)}
                  className="h-8 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs text-slate-700 dark:text-slate-200 focus:outline-none"
                >
                  {ALL_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {formatRoleLabel(role)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle color theme"
              className="w-8 h-8 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Active entity context sub-strip (mobile / compact info) */}
        {activeCompany && (
          <div className="px-4 sm:px-6 py-1.5 bg-slate-100/70 dark:bg-slate-900/50 border-b border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 no-print">
            <span className="font-medium text-slate-700 dark:text-slate-300">{activeCompany.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">PAN: {activeCompany.pan}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">GSTIN: {activeCompany.gstin || 'Not Registered'}</span>
            <span aria-hidden="true">·</span>
            <span>{activeCompany.state}</span>
            <span aria-hidden="true">·</span>
            <span>{session.firm.activeFinancialYear}</span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
