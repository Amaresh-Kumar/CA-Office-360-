import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'node:path';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  authRateLimiter,
  extractBearerToken,
  generateSessionToken,
  hasPermission,
  hashPassword,
  hashToken,
  sanitizeUser,
  verifyPassword,
} from './server/auth.ts';
import { computeFinancialStatements, computeGeneralLedger, validateJournalLines } from './server/accounting.ts';
import { computeIncomeTax, createDefaultStatutoryRules } from './server/rules.ts';
import { createDefaultChartOfAccounts, makeId, store } from './server/store.ts';
import { extractDocumentOcr, runAccountingAssistant, runAiAnomalyAudit } from './server/ai.ts';
import type { PermissionKey, TenantFirm, UserAccount, UserRole, UserSession } from './server/types.ts';

interface AuthContext {
  session: UserSession;
  user: UserAccount;
  firm: TenantFirm;
  activeRole: UserRole;
  activeCompanyId: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

const ROLE_VALUES: [UserRole, ...UserRole[]] = [
  'SUPER_ADMIN',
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

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const tokenHash = hashToken(token);
  const session = store.state.sessions.find((s) => s.tokenHash === tokenHash);
  if (!session || new Date(session.expiresAt).getTime() < Date.now()) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const user = store.state.users.find((u) => u.id === session.userId && u.tenantId === session.tenantId);
  const firm = store.state.firms.find((f) => f.id === session.tenantId);
  if (!user || !firm) {
    res.status(401).json({ error: 'Account not found.' });
    return;
  }
  session.lastActiveAt = new Date().toISOString();
  req.auth = {
    session,
    user,
    firm,
    activeRole: session.activeRole,
    activeCompanyId: session.activeCompanyId,
  };
  next();
}

function requirePermission(permission: PermissionKey) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasPermission(req.auth.activeRole, permission)) {
      res.status(403).json({
        error: `Access denied. Role "${req.auth.activeRole.replaceAll('_', ' ')}" lacks permission "${permission}".`,
      });
      return;
    }
    next();
  };
}

function scopedCompanyIds(auth: AuthContext): string[] {
  const tenantCompanies = store.state.companies.filter((c) => c.tenantId === auth.firm.id);
  if (auth.activeRole === 'CLIENT' && auth.user.clientId) {
    return [auth.user.clientId];
  }
  if (auth.activeRole === 'CLIENT') {
    return tenantCompanies.slice(0, 1).map((c) => c.id);
  }
  return tenantCompanies.map((c) => c.id);
}

function assertCompanyAccess(auth: AuthContext, companyId: string): boolean {
  return scopedCompanyIds(auth).includes(companyId);
}

function isFinancialYearLocked(firm: TenantFirm, dateStr: string): boolean {
  const fy = firm.financialYears.find((f) => dateStr >= f.startDate && dateStr <= f.endDate);
  return fy?.isLocked ?? false;
}

function getFyForDate(firm: TenantFirm, dateStr: string): string {
  const fy = firm.financialYears.find((f) => dateStr >= f.startDate && dateStr <= f.endDate);
  return fy?.label ?? firm.activeFinancialYear;
}

function buildTenantSummaryForAi(auth: AuthContext): string {
  const cid = auth.activeCompanyId;
  const company = store.state.companies.find((c) => c.id === cid && c.tenantId === auth.firm.id);
  const accounts = store.state.accounts.filter((a) => a.tenantId === auth.firm.id && a.companyId === cid);
  const entries = store.state.journalEntries.filter((e) => e.tenantId === auth.firm.id && e.companyId === cid);
  const fs = computeFinancialStatements(accounts, entries);
  const gstTxns = store.state.gstTransactions.filter((g) => g.tenantId === auth.firm.id && g.companyId === cid);
  const gstReturns = store.state.gstReturns.filter((r) => r.tenantId === auth.firm.id && r.companyId === cid);
  const tds = store.state.tdsRecords.filter((t) => t.tenantId === auth.firm.id && t.companyId === cid);
  const invoices = store.state.invoices.filter((i) => i.tenantId === auth.firm.id);
  const tasks = store.state.complianceTasks.filter((t) => t.tenantId === auth.firm.id);

  return JSON.stringify(
    {
      firm: auth.firm.name,
      activeFinancialYear: auth.firm.activeFinancialYear,
      activeCompany: company
        ? { name: company.name, entityType: company.entityType, gstin: company.gstin, pan: company.pan, state: company.state }
        : null,
      financials: {
        totalIncome: fs.profitAndLoss.totalIncome,
        totalExpenses: fs.profitAndLoss.totalExpenses,
        netProfit: fs.profitAndLoss.netProfit,
        totalAssets: fs.balanceSheet.totalAssets,
        totalLiabilities: fs.balanceSheet.totalLiabilities,
        closingCash: fs.cashFlow.closingCash,
        trialBalanceBalanced: fs.totals.isBalanced,
      },
      draftOrUnreconciledVouchers: entries
        .filter((e) => e.status === 'Draft' || e.bankReconciled === false)
        .map((e) => ({ voucherNo: e.voucherNo, date: e.date, type: e.voucherType, status: e.status, total: e.totalDebit, narration: e.narration, bankReconciled: e.bankReconciled })),
      gstTransactions: gstTxns.map((g) => ({
        invoiceNo: g.invoiceNo,
        direction: g.direction,
        party: g.partyName,
        taxable: g.taxableValue,
        taxTotal: g.cgst + g.sgst + g.igst,
        reconciliationStatus: g.reconciliationStatus,
        itcClaimed: g.itcClaimed,
      })),
      gstReturns: gstReturns.map((r) => ({ returnType: r.returnType, period: r.period, dueDate: r.dueDate, status: r.status, netPayable: r.netPayable, arn: r.arnNumber })),
      pendingTds: tds.filter((t) => t.status === 'Deducted').map((t) => ({ section: t.section, deductee: t.deducteeName, tax: t.taxDeducted, paymentDate: t.paymentDate })),
      overdueInvoices: invoices.filter((i) => i.status === 'Overdue' || i.balanceDue > 0).map((i) => ({ invoiceNo: i.invoiceNo, client: i.clientName, dueDate: i.dueDate, balanceDue: i.balanceDue, status: i.status })),
      openComplianceTasks: tasks.filter((t) => t.status !== 'Completed').map((t) => ({ title: t.title, category: t.category, dueDate: t.dueDate, priority: t.priority, status: t.status })),
    },
    null,
    2,
  );
}

function createSessionForUser(user: UserAccount, userAgent: string) {
  const companies = store.state.companies.filter((c) => c.tenantId === user.tenantId);
  const activeCompanyId = user.clientId || companies[0]?.id || '';
  const { rawToken, tokenHash } = generateSessionToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 12).toISOString();
  const session: UserSession = {
    id: makeId('ses'),
    tokenHash,
    userId: user.id,
    tenantId: user.tenantId,
    activeRole: user.role,
    activeCompanyId,
    userAgent: userAgent.slice(0, 120),
    createdAt: now.toISOString(),
    lastActiveAt: now.toISOString(),
    expiresAt,
  };
  store.state.sessions.push(session);
  user.lastLoginAt = now.toISOString();
  store.save();
  return { rawToken, session };
}

function formatSessionResponse(session: UserSession, user: UserAccount, firm: TenantFirm) {
  const allowedIds =
    session.activeRole === 'CLIENT' && user.clientId ? [user.clientId] : store.state.companies.filter((c) => c.tenantId === firm.id).map((c) => c.id);
  const companies = store.state.companies.filter((c) => c.tenantId === firm.id && allowedIds.includes(c.id));
  return {
    user: sanitizeUser(user),
    firm,
    activeRole: session.activeRole,
    activeCompanyId: session.activeCompanyId,
    companies,
    canSwitchRole: user.role === 'FIRM_OWNER' || user.role === 'SUPER_ADMIN',
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '12mb' }));

  // =========================================================================
  // AUTHENTICATION & SESSIONS
  // =========================================================================

  app.post('/api/auth/demo-session', authRateLimiter, (req: Request, res: Response) => {
    const firm = store.state.firms[0];
    const owner = store.state.users.find((u) => u.tenantId === firm.id && u.role === 'FIRM_OWNER') ?? store.state.users[0];
    if (!firm || !owner) {
      res.status(500).json({ error: 'Sample workspace is not initialized.' });
      return;
    }
    const { rawToken, session } = createSessionForUser(owner, req.headers['user-agent'] || 'Web Browser');
    res.json({ token: rawToken, ...formatSessionResponse(session, owner, firm) });
  });

  app.post('/api/auth/register', authRateLimiter, (req: Request, res: Response) => {
    const schema = z.object({
      firmName: z.string().min(2).max(120),
      frn: z.string().max(40).optional().default('100001W'),
      state: z.string().min(2).max(60).optional().default('Maharashtra'),
      stateCode: z.string().length(2).optional().default('27'),
      name: z.string().min(2).max(80),
      email: z.string().email().max(120),
      password: z.string().min(8).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
      return;
    }
    const data = parsed.data;
    const exists = store.state.users.some((u) => u.email.toLowerCase() === data.email.toLowerCase());
    if (exists) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const tenantId = makeId('firm');
    const branchId = makeId('br');
    const firm: TenantFirm = {
      id: tenantId,
      name: data.firmName,
      firmRegistrationNo: data.frn || 'PENDING',
      pan: 'AABCF0000A',
      tan: 'MUMF00000A',
      email: data.email,
      phone: '',
      website: '',
      address: `${data.state}, India`,
      state: data.state,
      stateCode: data.stateCode,
      subscriptionPlan: 'Professional',
      activeFinancialYear: 'FY 2026-27',
      invoicePrefix: `${data.firmName.slice(0, 2).toUpperCase()}/26-27/`,
      nextInvoiceSeq: 1,
      branches: [
        {
          id: branchId,
          name: `${data.state} Head Office`,
          city: data.state,
          state: data.state,
          stateCode: data.stateCode,
          address: `${data.state}, India`,
          gstin: `${data.stateCode}AABCF0000A1Z5`,
          isHeadOffice: true,
        },
      ],
      financialYears: [
        { id: makeId('fy'), label: 'FY 2025-26', startDate: '2025-04-01', endDate: '2026-03-31', isLocked: false },
        { id: makeId('fy'), label: 'FY 2026-27', startDate: '2026-04-01', endDate: '2027-03-31', isLocked: false },
      ],
      createdAt: new Date().toISOString(),
    };
    const defaultCompanyId = makeId('cmp');
    const company = {
      id: defaultCompanyId,
      tenantId,
      code: 'CL-001',
      name: `${data.firmName} (Own Books)`,
      entityType: 'LLP' as const,
      pan: 'AABCF0000A',
      tan: 'MUMF00000A',
      gstin: `${data.stateCode}AABCF0000A1Z5`,
      state: data.state,
      stateCode: data.stateCode,
      email: data.email,
      phone: '',
      address: `${data.state}, India`,
      industry: 'Chartered Accountancy',
      assignedCaId: '',
      assignedAccountantId: '',
      status: 'Active' as const,
      turnoverINR: 0,
      createdAt: new Date().toISOString(),
    };
    const user: UserAccount = {
      id: makeId('usr'),
      tenantId,
      name: data.name,
      email: data.email.toLowerCase(),
      role: 'FIRM_OWNER',
      designation: 'Managing Partner',
      branchId,
      passwordHash: hashPassword(data.password),
      mfaEnabled: false,
      emailVerified: true,
      failedAttempts: 0,
      assignedClientIds: [defaultCompanyId],
      createdAt: new Date().toISOString(),
    };
    company.assignedCaId = user.id;
    company.assignedAccountantId = user.id;

    store.state.firms.push(firm);
    store.state.users.push(user);
    store.state.companies.push(company);
    store.state.accounts.push(...createDefaultChartOfAccounts(tenantId, defaultCompanyId));
    store.state.statutoryRules.push(...createDefaultStatutoryRules(tenantId));
    store.logAction(tenantId, user, 'CREATE_TENANT', 'TenantFirm', tenantId, `Registered CA firm "${firm.name}"`);

    const { rawToken, session } = createSessionForUser(user, req.headers['user-agent'] || 'Web Browser');
    res.status(201).json({ token: rawToken, ...formatSessionResponse(session, user, firm) });
  });

  app.post('/api/auth/login', authRateLimiter, (req: Request, res: Response) => {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid email and password.' });
      return;
    }
    const user = store.state.users.find((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase());
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
      res.status(423).json({ error: 'Account temporarily locked after repeated failed attempts. Please try again later.' });
      return;
    }
    if (!verifyPassword(parsed.data.password, user.passwordHash)) {
      user.failedAttempts += 1;
      if (user.failedAttempts >= 5) {
        user.lockedUntil = new Date(Date.now() + 15 * 60_000).toISOString();
      }
      store.save();
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    user.failedAttempts = 0;
    user.lockedUntil = undefined;
    const firm = store.state.firms.find((f) => f.id === user.tenantId)!;
    const { rawToken, session } = createSessionForUser(user, req.headers['user-agent'] || 'Web Browser');
    res.json({ token: rawToken, ...formatSessionResponse(session, user, firm) });
  });

  app.get('/api/auth/me', requireAuth, (req: Request, res: Response) => {
    const auth = req.auth!;
    res.json(formatSessionResponse(auth.session, auth.user, auth.firm));
  });

  app.post('/api/auth/logout', requireAuth, (req: Request, res: Response) => {
    const auth = req.auth!;
    store.state.sessions = store.state.sessions.filter((s) => s.id !== auth.session.id);
    store.save();
    res.json({ ok: true });
  });

  app.post('/api/auth/switch-company', requireAuth, (req: Request, res: Response) => {
    const schema = z.object({ companyId: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !assertCompanyAccess(req.auth!, parsed.data.companyId)) {
      res.status(403).json({ error: 'Company not accessible.' });
      return;
    }
    req.auth!.session.activeCompanyId = parsed.data.companyId;
    store.save();
    res.json(formatSessionResponse(req.auth!.session, req.auth!.user, req.auth!.firm));
  });

  app.post('/api/auth/switch-role', requireAuth, (req: Request, res: Response) => {
    const auth = req.auth!;
    if (auth.user.role !== 'FIRM_OWNER' && auth.user.role !== 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Only Firm Owners can preview other roles.' });
      return;
    }
    const parsed = z.object({ role: z.enum(ROLE_VALUES) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }
    auth.session.activeRole = parsed.data.role;
    store.save();
    res.json(formatSessionResponse(auth.session, auth.user, auth.firm));
  });

  app.get('/api/auth/sessions', requireAuth, (req: Request, res: Response) => {
    const auth = req.auth!;
    const sessions = store.state.sessions
      .filter((s) => s.tenantId === auth.firm.id && s.userId === auth.user.id)
      .map((s) => ({
        id: s.id,
        userAgent: s.userAgent,
        activeRole: s.activeRole,
        createdAt: s.createdAt,
        lastActiveAt: s.lastActiveAt,
        isCurrent: s.id === auth.session.id,
      }));
    res.json({ sessions });
  });

  app.delete('/api/auth/sessions/:id', requireAuth, (req: Request, res: Response) => {
    const auth = req.auth!;
    store.state.sessions = store.state.sessions.filter(
      (s) => !(s.id === req.params.id && s.userId === auth.user.id && s.tenantId === auth.firm.id),
    );
    store.save();
    res.json({ ok: true });
  });

  // =========================================================================
  // DASHBOARD OVERVIEW
  // =========================================================================

  app.get('/api/dashboard', requireAuth, (req: Request, res: Response) => {
    const auth = req.auth!;
    const cid = auth.activeCompanyId;
    const accounts = store.state.accounts.filter((a) => a.tenantId === auth.firm.id && a.companyId === cid);
    const entries = store.state.journalEntries.filter((e) => e.tenantId === auth.firm.id && e.companyId === cid);
    const fs = computeFinancialStatements(accounts, entries);

    const gstTxns = store.state.gstTransactions.filter((g) => g.tenantId === auth.firm.id && g.companyId === cid);
    const gstOutput = gstTxns.filter((g) => g.direction === 'Outward').reduce((s, g) => s + g.cgst + g.sgst + g.igst, 0);
    const gstItc = gstTxns.filter((g) => g.direction === 'Inward' && g.itcEligible && g.reconciliationStatus === 'Matched').reduce((s, g) => s + g.cgst + g.sgst + g.igst, 0);

    const invoices = store.state.invoices.filter((i) => i.tenantId === auth.firm.id);
    const receivables = invoices.reduce((s, i) => s + i.balanceDue, 0);
    const overdueCount = invoices.filter((i) => i.status === 'Overdue').length;

    const tasks = store.state.complianceTasks
      .filter((t) => t.tenantId === auth.firm.id)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const audits = store.state.auditEngagements.filter((a) => a.tenantId === auth.firm.id);
    const openObservations = audits.reduce((s, a) => s + a.observations.filter((o) => o.status === 'Open').length, 0);

    // Monthly series for Recharts (Apr -> Dec FY 2026-27)
    const monthlyPerformance = [
      { month: 'Apr', revenue: 1480000, expense: 910000, gstOut: 266400, gstItc: 142000 },
      { month: 'May', revenue: 1620000, expense: 980000, gstOut: 291600, gstItc: 158000 },
      { month: 'Jun', revenue: 1540000, expense: 940000, gstOut: 277200, gstItc: 139000 },
      { month: 'Jul', revenue: 1790000, expense: 1020000, gstOut: 322200, gstItc: 174000 },
      { month: 'Aug', revenue: 1690000, expense: 995000, gstOut: 304200, gstItc: 161000 },
      { month: 'Sep', revenue: 1920000, expense: 1110000, gstOut: 345600, gstItc: 185000 },
      { month: 'Oct', revenue: 1850000, expense: 1050000, gstOut: 294000, gstItc: 148000 },
      { month: 'Nov', revenue: 2040000, expense: 1180000, gstOut: Math.round(gstOutput), gstItc: Math.round(gstItc) },
      { month: 'Dec', revenue: Math.max(840000, Math.round(fs.profitAndLoss.totalIncome * 0.55)), expense: Math.max(520000, Math.round(fs.profitAndLoss.totalExpenses * 0.55)), gstOut: 216000, gstItc: 98000 },
    ];

    res.json({
      kpis: {
        revenue: fs.profitAndLoss.totalIncome,
        netProfit: fs.profitAndLoss.netProfit,
        cashAndBank: fs.cashFlow.closingCash,
        netGstPayable: Math.max(0, gstOutput - gstItc),
        receivables,
        overdueCount,
        clientCount: store.state.companies.filter((c) => c.tenantId === auth.firm.id).length,
        pendingTasks: tasks.filter((t) => t.status !== 'Completed').length,
        openObservations,
        draftVouchers: entries.filter((e) => e.status === 'Draft').length,
      },
      monthlyPerformance,
      upcomingCompliance: tasks.slice(0, 6),
      pendingApprovals: [
        ...entries.filter((e) => e.status === 'Draft').map((e) => ({ id: e.id, module: 'Accounting', ref: e.voucherNo, title: e.narration, amount: e.totalDebit })),
        ...store.state.gstReturns.filter((r) => r.tenantId === auth.firm.id && r.status === 'Ready for Portal').map((r) => ({ id: r.id, module: 'GST', ref: `${r.returnType} (${r.period})`, title: 'Awaiting GSTN portal filing & ARN confirmation', amount: r.netPayable })),
        ...store.state.incomeTaxRecords.filter((t) => t.tenantId === auth.firm.id && t.status === 'Pending CA Review').map((t) => ({ id: t.id, module: 'Income Tax', ref: t.itrForm, title: `${t.taxpayerName} (${t.assessmentYear})`, amount: t.incomeHeads.businessProfession + t.incomeHeads.salary })),
        ...audits.filter((a) => a.status === 'In Review').map((a) => ({ id: a.id, module: 'Audit', ref: a.auditType, title: a.title, amount: 0 })),
      ],
      recentActivity: store.state.auditLogs.filter((l) => l.tenantId === auth.firm.id).slice(0, 8),
    });
  });

  // =========================================================================
  // ACCOUNTING & DOUBLE-ENTRY BOOKKEEPING
  // =========================================================================

  app.get('/api/accounting/overview', requireAuth, requirePermission('accounting:view'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const cid = auth.activeCompanyId;
    const accounts = store.state.accounts.filter((a) => a.tenantId === auth.firm.id && a.companyId === cid);
    const entries = store.state.journalEntries
      .filter((e) => e.tenantId === auth.firm.id && e.companyId === cid)
      .sort((a, b) => b.date.localeCompare(a.date) || b.voucherNo.localeCompare(a.voucherNo));
    const statements = computeFinancialStatements(accounts, entries);
    res.json({
      accounts,
      entries,
      statements,
      financialYears: auth.firm.financialYears,
    });
  });

  app.get('/api/accounting/ledger/:accountId', requireAuth, requirePermission('accounting:view'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const account = store.state.accounts.find(
      (a) => a.id === req.params.accountId && a.tenantId === auth.firm.id && a.companyId === auth.activeCompanyId,
    );
    if (!account) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const entries = store.state.journalEntries.filter((e) => e.tenantId === auth.firm.id && e.companyId === auth.activeCompanyId);
    res.json(computeGeneralLedger(account.id, account, entries));
  });

  app.post('/api/accounting/accounts', requireAuth, requirePermission('accounting:create'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const schema = z.object({
      code: z.string().min(2).max(16),
      name: z.string().min(2).max(100),
      type: z.enum(['Asset', 'Liability', 'Equity', 'Income', 'Expense']),
      group: z.string().min(2).max(60),
      openingBalance: z.number().min(0).default(0),
      openingSide: z.enum(['Dr', 'Cr']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid account details.' });
      return;
    }
    const dup = store.state.accounts.some(
      (a) => a.tenantId === auth.firm.id && a.companyId === auth.activeCompanyId && a.code === parsed.data.code,
    );
    if (dup) {
      res.status(409).json({ error: `Account code ${parsed.data.code} already exists.` });
      return;
    }
    const account = {
      id: makeId('acc'),
      tenantId: auth.firm.id,
      companyId: auth.activeCompanyId,
      ...parsed.data,
      isSystem: false,
      isActive: true,
    };
    store.state.accounts.push(account);
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'CREATE_ACCOUNT', 'ChartAccount', account.id, `Created ledger ${account.code} — ${account.name}`);
    res.status(201).json(account);
  });

  app.post('/api/accounting/entries', requireAuth, requirePermission('accounting:create'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const schema = z.object({
      voucherType: z.enum(['Journal', 'Sales', 'Purchase', 'Payment', 'Receipt', 'Contra', 'DebitNote', 'CreditNote']),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      narration: z.string().min(3).max(400),
      referenceNo: z.string().max(80).optional(),
      postImmediately: z.boolean().optional().default(false),
      lines: z.array(
        z.object({
          accountId: z.string().min(1),
          debit: z.number().min(0),
          credit: z.number().min(0),
          description: z.string().max(200).optional(),
        }),
      ),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid journal entry.' });
      return;
    }
    if (isFinancialYearLocked(auth.firm, parsed.data.date)) {
      res.status(409).json({ error: 'This financial year is locked. Reopen it with authorization before posting.' });
      return;
    }
    const enrichedLines = parsed.data.lines.map((l) => {
      const acc = store.state.accounts.find(
        (a) => a.id === l.accountId && a.tenantId === auth.firm.id && a.companyId === auth.activeCompanyId,
      );
      if (!acc) return null;
      return {
        accountId: acc.id,
        accountCode: acc.code,
        accountName: acc.name,
        debit: l.debit,
        credit: l.credit,
        description: l.description,
      };
    });
    if (enrichedLines.some((l) => l === null)) {
      res.status(400).json({ error: 'One or more selected accounts do not belong to the active company.' });
      return;
    }
    const validLines = enrichedLines as NonNullable<(typeof enrichedLines)[number]>[];
    const check = validateJournalLines(validLines);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }
    const shouldPost = parsed.data.postImmediately && hasPermission(auth.activeRole, 'accounting:post');
    const prefixMap: Record<string, string> = {
      Journal: 'JV', Sales: 'SL', Purchase: 'PR', Payment: 'PY', Receipt: 'RC', Contra: 'CN', DebitNote: 'DN', CreditNote: 'CR',
    };
    const count = store.state.journalEntries.filter((e) => e.tenantId === auth.firm.id && e.voucherType === parsed.data.voucherType).length + 1;
    const voucherNo = `${prefixMap[parsed.data.voucherType]}/26-27/${String(count).padStart(3, '0')}`;
    const entry = {
      id: makeId('je'),
      tenantId: auth.firm.id,
      companyId: auth.activeCompanyId,
      financialYear: getFyForDate(auth.firm, parsed.data.date),
      voucherNo,
      voucherType: parsed.data.voucherType,
      date: parsed.data.date,
      narration: parsed.data.narration,
      referenceNo: parsed.data.referenceNo,
      lines: validLines,
      totalDebit: check.totalDebit,
      totalCredit: check.totalCredit,
      status: (shouldPost ? 'Posted' : 'Draft') as 'Draft' | 'Posted',
      createdBy: auth.user.name,
      createdAt: new Date().toISOString(),
      postedBy: shouldPost ? auth.user.name : undefined,
      postedAt: shouldPost ? new Date().toISOString() : undefined,
    };
    store.state.journalEntries.push(entry);
    store.logAction(
      auth.firm.id,
      { id: auth.user.id, name: auth.user.name, role: auth.activeRole },
      shouldPost ? 'POST_JOURNAL' : 'CREATE_DRAFT_JOURNAL',
      'JournalEntry',
      entry.id,
      `${shouldPost ? 'Posted' : 'Created draft'} ${entry.voucherNo} (₹${entry.totalDebit.toLocaleString('en-IN')})`,
    );
    res.status(201).json(entry);
  });

  app.post('/api/accounting/entries/:id/post', requireAuth, requirePermission('accounting:post'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const entry = store.state.journalEntries.find(
      (e) => e.id === req.params.id && e.tenantId === auth.firm.id && e.companyId === auth.activeCompanyId,
    );
    if (!entry) {
      res.status(404).json({ error: 'Voucher not found.' });
      return;
    }
    if (entry.status !== 'Draft') {
      res.status(409).json({ error: `Only Draft entries can be posted (current: ${entry.status}).` });
      return;
    }
    if (isFinancialYearLocked(auth.firm, entry.date)) {
      res.status(409).json({ error: 'Financial year is locked.' });
      return;
    }
    const check = validateJournalLines(entry.lines);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }
    entry.status = 'Posted';
    entry.postedBy = auth.user.name;
    entry.postedAt = new Date().toISOString();
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'POST_JOURNAL', 'JournalEntry', entry.id, `Posted ${entry.voucherNo} (₹${entry.totalDebit.toLocaleString('en-IN')})`);
    res.json(entry);
  });

  app.post('/api/accounting/entries/:id/reverse', requireAuth, requirePermission('accounting:reverse'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const reason = z.object({ reason: z.string().min(3).max(200) }).safeParse(req.body);
    if (!reason.success) {
      res.status(400).json({ error: 'Please enter a reversal reason for the audit trail.' });
      return;
    }
    const original = store.state.journalEntries.find(
      (e) => e.id === req.params.id && e.tenantId === auth.firm.id && e.companyId === auth.activeCompanyId,
    );
    if (!original) {
      res.status(404).json({ error: 'Voucher not found.' });
      return;
    }
    if (original.status !== 'Posted') {
      res.status(409).json({ error: 'Only Posted entries can be reversed.' });
      return;
    }
    const reversal = {
      id: makeId('je'),
      tenantId: auth.firm.id,
      companyId: auth.activeCompanyId,
      financialYear: original.financialYear,
      voucherNo: `REV-${original.voucherNo}`,
      voucherType: 'Journal' as const,
      date: new Date().toISOString().slice(0, 10),
      narration: `Reversal of ${original.voucherNo}: ${reason.data.reason}`,
      lines: original.lines.map((l) => ({
        ...l,
        debit: l.credit,
        credit: l.debit,
        description: `Reversal line (${original.voucherNo})`,
      })),
      totalDebit: original.totalCredit,
      totalCredit: original.totalDebit,
      status: 'Posted' as const,
      reversesEntryId: original.id,
      createdBy: auth.user.name,
      createdAt: new Date().toISOString(),
      postedBy: auth.user.name,
      postedAt: new Date().toISOString(),
    };
    original.status = 'Reversed';
    original.reversedByEntryId = reversal.id;
    store.state.journalEntries.push(reversal);
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'REVERSE_JOURNAL', 'JournalEntry', original.id, `Reversed ${original.voucherNo} via ${reversal.voucherNo} — ${reason.data.reason}`);
    res.status(201).json({ original, reversal });
  });

  app.post('/api/accounting/entries/:id/reconcile', requireAuth, requirePermission('accounting:post'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const entry = store.state.journalEntries.find(
      (e) => e.id === req.params.id && e.tenantId === auth.firm.id && e.companyId === auth.activeCompanyId,
    );
    if (!entry) {
      res.status(404).json({ error: 'Entry not found.' });
      return;
    }
    entry.bankReconciled = !entry.bankReconciled;
    entry.reconciledDate = entry.bankReconciled ? new Date().toISOString().slice(0, 10) : undefined;
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'BANK_RECONCILE', 'JournalEntry', entry.id, `${entry.bankReconciled ? 'Reconciled' : 'Unreconciled'} ${entry.voucherNo}`);
    res.json(entry);
  });

  app.post('/api/accounting/financial-years/:fyId/toggle-lock', requireAuth, requirePermission('accounting:lock_fy'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const fy = auth.firm.financialYears.find((f) => f.id === req.params.fyId);
    if (!fy) {
      res.status(404).json({ error: 'Financial year not found.' });
      return;
    }
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    fy.isLocked = !fy.isLocked;
    if (fy.isLocked) {
      fy.lockedAt = new Date().toISOString();
      fy.lockedBy = auth.user.name;
    } else {
      fy.reopenReason = reason || 'Controlled partner reopening';
    }
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, fy.isLocked ? 'LOCK_FY' : 'REOPEN_FY', 'FinancialYear', fy.id, `${fy.isLocked ? 'Locked' : 'Reopened'} ${fy.label}${reason ? ` (${reason})` : ''}`);
    res.json(fy);
  });

  // =========================================================================
  // GST MANAGEMENT
  // =========================================================================

  app.get('/api/gst/overview', requireAuth, requirePermission('gst:view'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const cid = auth.activeCompanyId;
    const company = store.state.companies.find((c) => c.id === cid);
    const transactions = store.state.gstTransactions.filter((t) => t.tenantId === auth.firm.id && t.companyId === cid);
    const returns = store.state.gstReturns.filter((r) => r.tenantId === auth.firm.id && r.companyId === cid);
    const rule = store.state.statutoryRules.find((r) => r.tenantId === auth.firm.id && r.domain === 'GST');
    res.json({ company, transactions, returns, rule });
  });

  app.post('/api/gst/transactions', requireAuth, requirePermission('gst:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const schema = z.object({
      direction: z.enum(['Outward', 'Inward']),
      invoiceNo: z.string().min(1).max(40),
      invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      partyName: z.string().min(2).max(120),
      partyGstin: z.string().max(15).default('URP'),
      placeOfSupplyCode: z.string().length(2),
      hsnSac: z.string().min(2).max(10),
      taxableValue: z.number().positive(),
      gstRate: z.number().min(0).max(28),
      cess: z.number().min(0).default(0),
      itcEligible: z.boolean().default(true),
      eInvoiceIrn: z.string().max(64).optional(),
      eWayBillNo: z.string().max(20).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid GST record.' });
      return;
    }
    const company = store.state.companies.find((c) => c.id === auth.activeCompanyId && c.tenantId === auth.firm.id);
    const isIntraState = (company?.stateCode ?? auth.firm.stateCode) === parsed.data.placeOfSupplyCode;
    const totalTax = Math.round(parsed.data.taxableValue * (parsed.data.gstRate / 100) * 100) / 100;
    const cgst = isIntraState ? Math.round((totalTax / 2) * 100) / 100 : 0;
    const sgst = isIntraState ? Math.round((totalTax / 2) * 100) / 100 : 0;
    const igst = isIntraState ? 0 : totalTax;
    const rule = store.state.statutoryRules.find((r) => r.tenantId === auth.firm.id && r.domain === 'GST');

    const record = {
      id: makeId('gst'),
      tenantId: auth.firm.id,
      companyId: auth.activeCompanyId,
      financialYear: getFyForDate(auth.firm, parsed.data.invoiceDate),
      period: parsed.data.invoiceDate.slice(0, 7),
      ...parsed.data,
      cgst,
      sgst,
      igst,
      totalValue: Math.round((parsed.data.taxableValue + totalTax + parsed.data.cess) * 100) / 100,
      itcClaimed: false,
      reconciliationStatus: parsed.data.direction === 'Outward' ? ('Matched' as const) : ('Pending' as const),
      ruleVersionId: rule?.id || 'default',
    };
    store.state.gstTransactions.unshift(record);
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'CREATE_GST_TXN', 'GstTransaction', record.id, `Recorded ${record.direction} GST invoice ${record.invoiceNo} (Tax ₹${totalTax.toLocaleString('en-IN')})`);
    res.status(201).json(record);
  });

  app.post('/api/gst/transactions/:id/reconcile', requireAuth, requirePermission('gst:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({
      reconciliationStatus: z.enum(['Matched', 'Mismatch', 'Missing in GSTR-2B', 'Pending']),
      itcClaimed: z.boolean().optional(),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const txn = store.state.gstTransactions.find((t) => t.id === req.params.id && t.tenantId === auth.firm.id);
    if (!txn) {
      res.status(404).json({ error: 'GST transaction not found.' });
      return;
    }
    txn.reconciliationStatus = parsed.data.reconciliationStatus;
    if (typeof parsed.data.itcClaimed === 'boolean') {
      txn.itcClaimed = txn.itcEligible && txn.reconciliationStatus === 'Matched' ? parsed.data.itcClaimed : false;
    }
    store.save();
    res.json(txn);
  });

  app.post('/api/gst/returns/prepare', requireAuth, requirePermission('gst:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({
      returnType: z.enum(['GSTR-1', 'GSTR-3B', 'GSTR-9']),
      period: z.string().regex(/^\d{4}-\d{2}$/),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid return type and period (YYYY-MM).' });
      return;
    }
    const txns = store.state.gstTransactions.filter(
      (t) => t.tenantId === auth.firm.id && t.companyId === auth.activeCompanyId && t.period === parsed.data.period,
    );
    const outputTaxTotal = Math.round(txns.filter((t) => t.direction === 'Outward').reduce((s, t) => s + t.cgst + t.sgst + t.igst + t.cess, 0));
    const itcTotal = parsed.data.returnType === 'GSTR-1'
      ? 0
      : Math.round(txns.filter((t) => t.direction === 'Inward' && t.itcEligible && t.reconciliationStatus === 'Matched').reduce((s, t) => s + t.cgst + t.sgst + t.igst, 0));
    const dueDay = parsed.data.returnType === 'GSTR-1' ? 11 : 20;
    const [yr, mo] = parsed.data.period.split('-').map(Number);
    const dueDate = `${mo === 12 ? yr + 1 : yr}-${String(mo === 12 ? 1 : mo + 1).padStart(2, '0')}-${String(dueDay).padStart(2, '0')}`;

    const record = {
      id: makeId('gstr'),
      tenantId: auth.firm.id,
      companyId: auth.activeCompanyId,
      returnType: parsed.data.returnType,
      period: parsed.data.period,
      dueDate,
      status: 'Ready for Portal' as const,
      outputTaxTotal,
      itcTotal,
      netPayable: Math.max(0, outputTaxTotal - itcTotal),
      preparedBy: auth.user.name,
      updatedAt: new Date().toISOString(),
    };
    store.state.gstReturns.unshift(record);
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'PREPARE_GSTR', 'GstReturn', record.id, `Prepared ${record.returnType} (${record.period}) for portal export`);
    res.status(201).json(record);
  });

  app.post('/api/gst/returns/:id/confirm-filing', requireAuth, requirePermission('gst:file_confirm'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({
      arnNumber: z.string().min(10).max(30),
      challanNo: z.string().max(30).optional(),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'A verified GSTN ARN (minimum 10 characters) is required to mark a return as Filed.' });
      return;
    }
    const ret = store.state.gstReturns.find((r) => r.id === req.params.id && r.tenantId === auth.firm.id);
    if (!ret) {
      res.status(404).json({ error: 'GST return record not found.' });
      return;
    }
    ret.arnNumber = parsed.data.arnNumber.trim().toUpperCase();
    ret.challanNo = parsed.data.challanNo?.trim() || ret.challanNo;
    ret.status = 'Filed (Confirmed)';
    ret.verifiedBy = auth.user.name;
    ret.paymentDate = new Date().toISOString().slice(0, 10);
    ret.portalVerificationResponse = `Manually confirmed GSTN ARN ${ret.arnNumber} by ${auth.user.name}`;
    ret.updatedAt = new Date().toISOString();
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'GST_FILING_CONFIRMED', 'GstReturn', ret.id, `Confirmed ${ret.returnType} (${ret.period}) ARN ${ret.arnNumber}`);
    res.json(ret);
  });

  // =========================================================================
  // INCOME TAX MANAGEMENT
  // =========================================================================

  app.get('/api/tax/overview', requireAuth, requirePermission('tax:view'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const rule = store.state.statutoryRules.find((r) => r.tenantId === auth.firm.id && r.domain === 'INCOME_TAX');
    const records = store.state.incomeTaxRecords
      .filter((r) => r.tenantId === auth.firm.id)
      .map((r) => ({
        ...r,
        computation: computeIncomeTax(r, rule),
      }));
    res.json({ records, rule });
  });

  app.post('/api/tax/records', requireAuth, requirePermission('tax:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const schema = z.object({
      taxpayerName: z.string().min(2).max(120),
      taxpayerType: z.enum(['Individual', 'Company', 'LLP', 'Firm']),
      pan: z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/i, 'PAN must follow format ABCDE1234F'),
      assessmentYear: z.string().default('AY 2027-28'),
      itrForm: z.enum(['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4', 'ITR-5', 'ITR-6']),
      incomeHeads: z.object({
        salary: z.number().min(0),
        houseProperty: z.number(),
        businessProfession: z.number(),
        capitalGains: z.number().min(0),
        otherSources: z.number().min(0),
      }),
      deductions: z.object({
        section80C: z.number().min(0),
        section80D: z.number().min(0),
        section80CCD1B: z.number().min(0),
        section24b: z.number().min(0),
        otherChapterVIA: z.number().min(0),
      }),
      tdsPaid: z.number().min(0).default(0),
      advanceTaxPaid: z.number().min(0).default(0),
      selectedRegime: z.enum(['New', 'Old']).default('New'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid tax profile.' });
      return;
    }
    const rule = store.state.statutoryRules.find((r) => r.tenantId === auth.firm.id && r.domain === 'INCOME_TAX');
    const record = {
      id: makeId('itr'),
      tenantId: auth.firm.id,
      companyId: auth.activeCompanyId,
      ...parsed.data,
      pan: parsed.data.pan.toUpperCase(),
      financialYear: auth.firm.activeFinancialYear,
      ruleVersionId: rule?.id || 'default',
      status: 'Computed' as const,
      refundStatus: 'None' as const,
      refundAmount: 0,
      notices: [],
      checklist: [
        { item: 'Form 26AS & AIS / TIS Reconciliation', received: false },
        { item: 'Bank Interest & Capital Gains Statements', received: false },
        { item: 'Deduction Proofs (Sec 80C / 80D / NPS)', received: false },
        { item: 'Signed Computation Sheet', received: false },
      ],
    };
    store.state.incomeTaxRecords.unshift(record);
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'CREATE_ITR', 'IncomeTaxRecord', record.id, `Created ${record.itrForm} computation for ${record.taxpayerName}`);
    res.status(201).json({ ...record, computation: computeIncomeTax(record, rule) });
  });

  app.post('/api/tax/records/:id/approve', requireAuth, requirePermission('tax:approve'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const rec = store.state.incomeTaxRecords.find((r) => r.id === req.params.id && r.tenantId === auth.firm.id);
    if (!rec) {
      res.status(404).json({ error: 'Tax record not found.' });
      return;
    }
    rec.status = 'Approved';
    rec.approvedBy = auth.user.name;
    rec.approvedAt = new Date().toISOString();
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'APPROVE_ITR', 'IncomeTaxRecord', rec.id, `Approved ${rec.itrForm} computation for ${rec.taxpayerName}`);
    res.json(rec);
  });

  app.post('/api/tax/records/:id/checklist', requireAuth, requirePermission('tax:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const idx = Number(req.body?.index);
    const rec = store.state.incomeTaxRecords.find((r) => r.id === req.params.id && r.tenantId === auth.firm.id);
    if (!rec || !rec.checklist[idx]) {
      res.status(404).json({ error: 'Checklist item not found.' });
      return;
    }
    rec.checklist[idx].received = !rec.checklist[idx].received;
    store.save();
    res.json(rec);
  });

  // =========================================================================
  // TDS & TCS MANAGEMENT
  // =========================================================================

  app.get('/api/tds/overview', requireAuth, requirePermission('tds:view'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const records = store.state.tdsRecords.filter((t) => t.tenantId === auth.firm.id);
    const rule = store.state.statutoryRules.find((r) => r.tenantId === auth.firm.id && r.domain === 'TDS');
    res.json({ records, rule });
  });

  app.post('/api/tds/records', requireAuth, requirePermission('tds:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const schema = z.object({
      type: z.enum(['TDS', 'TCS']),
      section: z.string().min(2).max(20),
      quarter: z.enum(['Q1', 'Q2', 'Q3', 'Q4']),
      deducteeName: z.string().min(2).max(120),
      deducteePan: z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/i, 'Invalid PAN format'),
      paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      amountPaid: z.number().positive(),
      ratePercent: z.number().positive().max(30),
      returnForm: z.enum(['24Q', '26Q', '27Q', '27EQ']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid TDS/TCS record.' });
      return;
    }
    const rule = store.state.statutoryRules.find((r) => r.tenantId === auth.firm.id && r.domain === 'TDS');
    const taxDeducted = Math.round(parsed.data.amountPaid * (parsed.data.ratePercent / 100));
    const rec = {
      id: makeId('tds'),
      tenantId: auth.firm.id,
      companyId: auth.activeCompanyId,
      financialYear: auth.firm.activeFinancialYear,
      ...parsed.data,
      deducteePan: parsed.data.deducteePan.toUpperCase(),
      taxDeducted,
      status: 'Deducted' as const,
      form16Status: 'Pending' as const,
      ruleVersionId: rule?.id || 'default',
    };
    store.state.tdsRecords.unshift(rec);
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'CREATE_TDS', 'TdsRecord', rec.id, `Recorded ${rec.type} ${rec.section} for ${rec.deducteeName} (₹${taxDeducted.toLocaleString('en-IN')})`);
    res.status(201).json(rec);
  });

  app.post('/api/tds/records/:id/pay-challan', requireAuth, requirePermission('tds:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({
      challanNo: z.string().min(4).max(30),
      bsrCode: z.string().min(4).max(12),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid Challan number and BSR code required.' });
      return;
    }
    const rec = store.state.tdsRecords.find((t) => t.id === req.params.id && t.tenantId === auth.firm.id);
    if (!rec) {
      res.status(404).json({ error: 'TDS record not found.' });
      return;
    }
    rec.challanNo = parsed.data.challanNo;
    rec.bsrCode = parsed.data.bsrCode;
    rec.depositedDate = new Date().toISOString().slice(0, 10);
    rec.status = 'Challan Paid';
    rec.form16Status = 'Draft';
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'TDS_CHALLAN_PAID', 'TdsRecord', rec.id, `Recorded Challan 281 (${rec.challanNo}) for ${rec.deducteeName}`);
    res.json(rec);
  });

  // =========================================================================
  // AUDIT MANAGEMENT (MAKER-CHECKER)
  // =========================================================================

  app.get('/api/audit/engagements', requireAuth, requirePermission('audit:view'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const engagements = store.state.auditEngagements.filter((a) => a.tenantId === auth.firm.id);
    const companies = store.state.companies.filter((c) => c.tenantId === auth.firm.id);
    const users = store.state.users.filter((u) => u.tenantId === auth.firm.id).map(sanitizeUser);
    res.json({ engagements, companies, users });
  });

  app.post('/api/audit/engagements', requireAuth, requirePermission('audit:work'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({
      companyId: z.string().min(1),
      auditType: z.enum(['Statutory Audit', 'Internal Audit', 'Tax Audit (Sec 44AB)']),
      title: z.string().min(4).max(160),
      riskRating: z.enum(['Low', 'Medium', 'High']),
      targetEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid audit engagement.' });
      return;
    }
    const engagement = {
      id: makeId('aud'),
      tenantId: auth.firm.id,
      companyId: parsed.data.companyId,
      financialYear: auth.firm.activeFinancialYear,
      auditType: parsed.data.auditType,
      title: parsed.data.title,
      leadAuditorId: auth.user.id,
      reviewerCaId: auth.user.id,
      riskRating: parsed.data.riskRating,
      status: 'Planning' as const,
      startDate: new Date().toISOString().slice(0, 10),
      targetEndDate: parsed.data.targetEndDate,
      checklists: [
        { id: makeId('chk'), area: 'Opening Balances', procedure: 'Agree opening TB balances to prior year signed financial statements.', status: 'Pending' as const, assignedTo: auth.user.name },
        { id: makeId('chk'), area: 'Statutory Compliance', procedure: 'Verify timely GST, TDS, PF, and Advance Tax filings.', status: 'Pending' as const, assignedTo: auth.user.name },
      ],
      observations: [],
      workingPapers: [],
      reviewerComments: [],
    };
    store.state.auditEngagements.unshift(engagement);
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'CREATE_AUDIT', 'AuditEngagement', engagement.id, `Created ${engagement.auditType}: ${engagement.title}`);
    res.status(201).json(engagement);
  });

  app.post('/api/audit/engagements/:id/observations', requireAuth, requirePermission('audit:work'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({
      severity: z.enum(['Low', 'Medium', 'High']),
      title: z.string().min(3).max(160),
      finding: z.string().min(5).max(500),
      recommendation: z.string().min(5).max(500),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid observation.' });
      return;
    }
    const eng = store.state.auditEngagements.find((a) => a.id === req.params.id && a.tenantId === auth.firm.id);
    if (!eng) {
      res.status(404).json({ error: 'Engagement not found.' });
      return;
    }
    eng.observations.unshift({
      id: makeId('obs'),
      ...parsed.data,
      status: 'Open',
      createdBy: auth.user.name,
      createdAt: new Date().toISOString(),
    });
    store.save();
    res.status(201).json(eng);
  });

  app.post('/api/audit/engagements/:id/comments', requireAuth, requirePermission('audit:review'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({ comment: z.string().min(2).max(500) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Comment cannot be empty.' });
      return;
    }
    const eng = store.state.auditEngagements.find((a) => a.id === req.params.id && a.tenantId === auth.firm.id);
    if (!eng) {
      res.status(404).json({ error: 'Engagement not found.' });
      return;
    }
    eng.reviewerComments.push({
      id: makeId('rc'),
      author: auth.user.name,
      role: auth.activeRole,
      comment: parsed.data.comment,
      createdAt: new Date().toISOString(),
    });
    store.save();
    res.json(eng);
  });

  app.post('/api/audit/engagements/:id/checklist/:chkId', requireAuth, requirePermission('audit:work'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({ status: z.enum(['Pending', 'In Progress', 'Verified', 'Exception']) }).safeParse(req.body);
    const eng = store.state.auditEngagements.find((a) => a.id === req.params.id && a.tenantId === auth.firm.id);
    const chk = eng?.checklists.find((c) => c.id === req.params.chkId);
    if (!eng || !chk || !parsed.success) {
      res.status(404).json({ error: 'Checklist item not found.' });
      return;
    }
    chk.status = parsed.data.status;
    store.save();
    res.json(eng);
  });

  app.post('/api/audit/engagements/:id/approve', requireAuth, requirePermission('audit:approve'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({ udin: z.string().min(8).max(24).optional() }).safeParse(req.body);
    const eng = store.state.auditEngagements.find((a) => a.id === req.params.id && a.tenantId === auth.firm.id);
    if (!eng) {
      res.status(404).json({ error: 'Engagement not found.' });
      return;
    }
    eng.status = parsed.success && parsed.data.udin ? 'Finalized' : 'Approved';
    if (parsed.success && parsed.data.udin) eng.udin = parsed.data.udin.toUpperCase();
    eng.approvedBy = auth.user.name;
    eng.approvedAt = new Date().toISOString();
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'APPROVE_AUDIT', 'AuditEngagement', eng.id, `${eng.status} audit "${eng.title}"${eng.udin ? ` (UDIN: ${eng.udin})` : ''}`);
    res.json(eng);
  });

  // =========================================================================
  // BILLING & INVOICING
  // =========================================================================

  app.get('/api/billing/invoices', requireAuth, requirePermission('billing:view'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const allowedCompanyIds = scopedCompanyIds(auth);
    const invoices = store.state.invoices
      .filter((i) => i.tenantId === auth.firm.id && (auth.activeRole !== 'CLIENT' || allowedCompanyIds.includes(i.companyId)))
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate));
    res.json({ invoices, firm: auth.firm });
  });

  app.post('/api/billing/invoices', requireAuth, requirePermission('billing:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const schema = z.object({
      docType: z.enum(['Tax Invoice', 'Credit Note', 'Debit Note', 'Purchase Bill']).default('Tax Invoice'),
      clientName: z.string().min(2).max(120),
      clientGstin: z.string().max(15).default('URP'),
      clientAddress: z.string().max(240).default('India'),
      placeOfSupplyCode: z.string().length(2),
      issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      notes: z.string().max(400).optional(),
      lines: z.array(
        z.object({
          description: z.string().min(2).max(200),
          hsnSac: z.string().min(2).max(12),
          quantity: z.number().positive(),
          rate: z.number().min(0),
          discountPercent: z.number().min(0).max(100).default(0),
          gstRate: z.number().min(0).max(28),
        }),
      ).min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid invoice.' });
      return;
    }
    const isIntra = auth.firm.stateCode === parsed.data.placeOfSupplyCode;
    let subtotal = 0;
    let discountTotal = 0;
    let taxTotal = 0;
    for (const l of parsed.data.lines) {
      const gross = l.quantity * l.rate;
      const disc = gross * (l.discountPercent / 100);
      const taxable = gross - disc;
      subtotal += gross;
      discountTotal += disc;
      taxTotal += taxable * (l.gstRate / 100);
    }
    const taxableValue = Math.round((subtotal - discountTotal) * 100) / 100;
    const cgst = isIntra ? Math.round((taxTotal / 2) * 100) / 100 : 0;
    const sgst = isIntra ? Math.round((taxTotal / 2) * 100) / 100 : 0;
    const igst = isIntra ? 0 : Math.round(taxTotal * 100) / 100;
    const grandTotal = Math.round((taxableValue + cgst + sgst + igst) * 100) / 100;

    const invoiceNo = `${auth.firm.invoicePrefix}${String(auth.firm.nextInvoiceSeq).padStart(3, '0')}`;
    auth.firm.nextInvoiceSeq += 1;
    const invoice = {
      id: makeId('inv'),
      tenantId: auth.firm.id,
      companyId: auth.activeCompanyId,
      invoiceNo,
      ...parsed.data,
      subtotal: Math.round(subtotal * 100) / 100,
      discountTotal: Math.round(discountTotal * 100) / 100,
      taxableValue,
      cgst,
      sgst,
      igst,
      grandTotal,
      amountPaid: 0,
      balanceDue: grandTotal,
      status: 'Sent' as const,
      payments: [],
    };
    store.state.invoices.unshift(invoice);
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'CREATE_INVOICE', 'Invoice', invoice.id, `Issued ${invoice.docType} ${invoice.invoiceNo} to ${invoice.clientName} (₹${grandTotal.toLocaleString('en-IN')})`);
    res.status(201).json(invoice);
  });

  app.post('/api/billing/invoices/:id/payments', requireAuth, requirePermission('billing:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({
      amount: z.number().positive(),
      mode: z.enum(['NEFT/RTGS', 'UPI', 'Cheque', 'Cash']),
      reference: z.string().min(2).max(60),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment.' });
      return;
    }
    const inv = store.state.invoices.find((i) => i.id === req.params.id && i.tenantId === auth.firm.id);
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    inv.payments.push({
      id: makeId('pmt'),
      date: new Date().toISOString().slice(0, 10),
      ...parsed.data,
    });
    inv.amountPaid = Math.round((inv.amountPaid + parsed.data.amount) * 100) / 100;
    inv.balanceDue = Math.max(0, Math.round((inv.grandTotal - inv.amountPaid) * 100) / 100);
    inv.status = inv.balanceDue <= 0.01 ? 'Paid' : 'Partially Paid';
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'RECORD_PAYMENT', 'Invoice', inv.id, `Recorded ₹${parsed.data.amount.toLocaleString('en-IN')} payment on ${inv.invoiceNo}`);
    res.json(inv);
  });

  // =========================================================================
  // PAYROLL & EMPLOYEE MANAGEMENT
  // =========================================================================

  app.get('/api/payroll/overview', requireAuth, requirePermission('payroll:view'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const employees = store.state.employees.filter((e) => e.tenantId === auth.firm.id);
    const runs = store.state.payrollRuns.filter((r) => r.tenantId === auth.firm.id).sort((a, b) => b.period.localeCompare(a.period));
    const rule = store.state.statutoryRules.find((r) => r.tenantId === auth.firm.id && r.domain === 'PAYROLL');
    res.json({ employees, runs, rule });
  });

  app.post('/api/payroll/employees', requireAuth, requirePermission('payroll:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const schema = z.object({
      name: z.string().min(2).max(100),
      email: z.string().email(),
      department: z.string().min(2).max(60),
      designation: z.string().min(2).max(80),
      pan: z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/i, 'Invalid PAN format'),
      monthlyBasic: z.number().positive(),
      monthlyHra: z.number().min(0),
      monthlySpecialAllowance: z.number().min(0),
      pfApplicable: z.boolean().default(true),
      esiApplicable: z.boolean().default(false),
      ptApplicable: z.boolean().default(true),
      annualTdsEstimate: z.number().min(0).default(0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid employee data.' });
      return;
    }
    const seq = store.state.employees.filter((e) => e.tenantId === auth.firm.id).length + 1;
    const emp = {
      id: makeId('emp'),
      tenantId: auth.firm.id,
      code: `EMP-${String(seq).padStart(3, '0')}`,
      branchId: auth.firm.branches[0]?.id || 'br-main',
      dateOfJoining: new Date().toISOString().slice(0, 10),
      salaryEffectiveFrom: new Date().toISOString().slice(0, 10),
      leaveBalance: 12,
      status: 'Active' as const,
      ...parsed.data,
      pan: parsed.data.pan.toUpperCase(),
    };
    store.state.employees.push(emp);
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'ADD_EMPLOYEE', 'Employee', emp.id, `Added employee ${emp.name} (${emp.designation})`);
    res.status(201).json(emp);
  });

  app.post('/api/payroll/runs', requireAuth, requirePermission('payroll:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({ period: z.string().regex(/^\d{4}-\d{2}$/) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid payroll period (YYYY-MM).' });
      return;
    }
    const rule = store.state.statutoryRules.find((r) => r.tenantId === auth.firm.id && r.domain === 'PAYROLL');
    const p = (rule?.parameters ?? {}) as Record<string, number>;
    const pfRate = Number(p.pfEmployeeRate ?? 12) / 100;
    const pfCap = Number(p.pfWageCeiling ?? 15000);
    const esiRate = Number(p.esiEmployeeRate ?? 0.75) / 100;
    const esiCap = Number(p.esiGrossCeiling ?? 21000);
    const ptAmt = Number(p.professionalTaxMonthly ?? 200);

    const activeEmps = store.state.employees.filter((e) => e.tenantId === auth.firm.id && e.status === 'Active');
    const entries = activeEmps.map((e) => {
      const gross = e.monthlyBasic + e.monthlyHra + e.monthlySpecialAllowance;
      const pf = e.pfApplicable ? Math.round(Math.min(e.monthlyBasic, pfCap) * pfRate) : 0;
      const esi = e.esiApplicable && gross <= esiCap ? Math.round(gross * esiRate) : 0;
      const pt = e.ptApplicable ? ptAmt : 0;
      const tds = Math.round(e.annualTdsEstimate / 12);
      const ded = pf + esi + pt + tds;
      return {
        employeeId: e.id,
        employeeCode: e.code,
        employeeName: e.name,
        designation: e.designation,
        daysPresent: 30,
        workingDays: 30,
        basic: e.monthlyBasic,
        hra: e.monthlyHra,
        specialAllowance: e.monthlySpecialAllowance,
        grossEarnings: gross,
        pfEmployee: pf,
        esiEmployee: esi,
        professionalTax: pt,
        tdsSalary: tds,
        totalDeductions: ded,
        netPay: gross - ded,
      };
    });

    const run = {
      id: makeId('pr'),
      tenantId: auth.firm.id,
      period: parsed.data.period,
      status: 'Pending Approval' as const,
      processedAt: new Date().toISOString(),
      totalGross: entries.reduce((s, x) => s + x.grossEarnings, 0),
      totalDeductions: entries.reduce((s, x) => s + x.totalDeductions, 0),
      totalNetPay: entries.reduce((s, x) => s + x.netPay, 0),
      entries,
    };
    store.state.payrollRuns.unshift(run);
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'RUN_PAYROLL', 'PayrollRun', run.id, `Processed ${run.period} payroll (Net ₹${run.totalNetPay.toLocaleString('en-IN')})`);
    res.status(201).json(run);
  });

  app.post('/api/payroll/runs/:id/approve', requireAuth, requirePermission('payroll:approve'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const run = store.state.payrollRuns.find((r) => r.id === req.params.id && r.tenantId === auth.firm.id);
    if (!run) {
      res.status(404).json({ error: 'Payroll run not found.' });
      return;
    }
    run.status = 'Disbursed';
    run.approvedBy = auth.user.name;
    run.approvedAt = new Date().toISOString();
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'APPROVE_PAYROLL', 'PayrollRun', run.id, `Approved & disbursed payroll ${run.period}`);
    res.json(run);
  });

  // =========================================================================
  // CLIENTS, PORTAL, DOCUMENTS, COMPLIANCE & FIRM SETTINGS
  // =========================================================================

  app.get('/api/workspace/overview', requireAuth, (req: Request, res: Response) => {
    const auth = req.auth!;
    const allowedCompanyIds = scopedCompanyIds(auth);
    const companies = store.state.companies.filter((c) => c.tenantId === auth.firm.id && allowedCompanyIds.includes(c.id));
    const users = store.state.users.filter((u) => u.tenantId === auth.firm.id).map(sanitizeUser);
    const documents = store.state.documents
      .filter((d) => d.tenantId === auth.firm.id && (auth.activeRole !== 'CLIENT' || (d.portalVisible && allowedCompanyIds.includes(d.companyId))))
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
    const tasks = store.state.complianceTasks
      .filter((t) => t.tenantId === auth.firm.id && (auth.activeRole !== 'CLIENT' || allowedCompanyIds.includes(t.companyId)))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const auditLogs = store.state.auditLogs.filter((l) => l.tenantId === auth.firm.id).slice(0, 60);
    res.json({ firm: auth.firm, companies, users, documents, tasks, auditLogs });
  });

  app.post('/api/clients', requireAuth, requirePermission('clients:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const schema = z.object({
      name: z.string().min(2).max(120),
      entityType: z.enum(['Individual', 'Proprietorship', 'Partnership', 'LLP', 'Pvt Ltd', 'Public Ltd', 'Trust']),
      pan: z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/i, 'Invalid PAN format'),
      tan: z.string().max(15).default(''),
      gstin: z.string().max(15).default(''),
      state: z.string().min(2).max(60),
      stateCode: z.string().length(2),
      email: z.string().email(),
      phone: z.string().max(24).default(''),
      address: z.string().max(240).default(''),
      industry: z.string().max(80).default('Services'),
      turnoverINR: z.number().min(0).default(0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid client details.' });
      return;
    }
    const seq = store.state.companies.filter((c) => c.tenantId === auth.firm.id).length + 101;
    const company = {
      id: makeId('cmp'),
      tenantId: auth.firm.id,
      code: `CL-${seq}`,
      ...parsed.data,
      pan: parsed.data.pan.toUpperCase(),
      gstin: parsed.data.gstin.toUpperCase(),
      tan: parsed.data.tan.toUpperCase(),
      assignedCaId: auth.user.id,
      assignedAccountantId: auth.user.id,
      status: 'Active' as const,
      createdAt: new Date().toISOString(),
    };
    store.state.companies.push(company);
    store.state.accounts.push(...createDefaultChartOfAccounts(auth.firm.id, company.id));
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'CREATE_CLIENT', 'ClientCompany', company.id, `Onboarded client "${company.name}" (${company.code})`);
    res.status(201).json(company);
  });

  app.post('/api/compliance/tasks', requireAuth, requirePermission('compliance:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({
      companyId: z.string().min(1),
      title: z.string().min(3).max(160),
      category: z.enum(['GST', 'Income Tax', 'TDS/TCS', 'Audit', 'ROC', 'Payroll']),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      priority: z.enum(['Low', 'Medium', 'High']),
      assignedToId: z.string().min(1),
      description: z.string().max(400).default(''),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid task.' });
      return;
    }
    const assignee = store.state.users.find((u) => u.id === parsed.data.assignedToId && u.tenantId === auth.firm.id);
    const task = {
      id: makeId('tsk'),
      tenantId: auth.firm.id,
      ...parsed.data,
      assignedToName: assignee?.name || auth.user.name,
      status: 'Pending' as const,
    };
    store.state.complianceTasks.unshift(task);
    store.save();
    res.status(201).json(task);
  });

  app.patch('/api/compliance/tasks/:id', requireAuth, (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({ status: z.enum(['Pending', 'In Progress', 'Under Review', 'Completed']) }).safeParse(req.body);
    const task = store.state.complianceTasks.find((t) => t.id === req.params.id && t.tenantId === auth.firm.id);
    if (!task || !parsed.success) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    task.status = parsed.data.status;
    store.save();
    res.json(task);
  });

  app.post('/api/documents', requireAuth, requirePermission('documents:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({
      title: z.string().min(2).max(160),
      category: z.enum(['Invoice', 'Bank Statement', 'Tax Notice', 'Audit Evidence', 'GST Return', 'KYC', 'Payslip']),
      fileName: z.string().min(1).max(160),
      fileSizeBytes: z.number().min(0).default(0),
      mimeType: z.string().max(100).default('application/pdf'),
      portalVisible: z.boolean().default(true),
      extractedSummary: z.string().max(400).optional(),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid document metadata.' });
      return;
    }
    const doc = {
      id: makeId('doc'),
      tenantId: auth.firm.id,
      companyId: auth.activeCompanyId,
      financialYear: auth.firm.activeFinancialYear,
      ...parsed.data,
      uploadedBy: auth.user.name,
      uploadedAt: new Date().toISOString(),
      verificationStatus: 'Pending Review' as const,
    };
    store.state.documents.unshift(doc);
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'UPLOAD_DOCUMENT', 'Document', doc.id, `Uploaded "${doc.title}"`);
    res.status(201).json(doc);
  });

  app.post('/api/firm/branches', requireAuth, requirePermission('firm:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({
      name: z.string().min(2).max(100),
      city: z.string().min(2).max(60),
      state: z.string().min(2).max(60),
      stateCode: z.string().length(2),
      address: z.string().min(4).max(200),
      gstin: z.string().min(10).max(15),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid branch details.' });
      return;
    }
    const branch = { id: makeId('br'), ...parsed.data, gstin: parsed.data.gstin.toUpperCase(), isHeadOffice: false };
    auth.firm.branches.push(branch);
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'ADD_BRANCH', 'TenantBranch', branch.id, `Added branch ${branch.name}`);
    res.status(201).json(branch);
  });

  app.post('/api/firm/users', requireAuth, requirePermission('firm:manage'), (req: Request, res: Response) => {
    const auth = req.auth!;
    const parsed = z.object({
      name: z.string().min(2).max(80),
      email: z.string().email(),
      role: z.enum(ROLE_VALUES),
      designation: z.string().min(2).max(80),
      password: z.string().min(8).max(120),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user details.' });
      return;
    }
    if (store.state.users.some((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase())) {
      res.status(409).json({ error: 'Email already registered.' });
      return;
    }
    const newUser: UserAccount = {
      id: makeId('usr'),
      tenantId: auth.firm.id,
      name: parsed.data.name,
      email: parsed.data.email.toLowerCase(),
      role: parsed.data.role,
      designation: parsed.data.designation,
      branchId: auth.firm.branches[0]?.id || '',
      passwordHash: hashPassword(parsed.data.password),
      mfaEnabled: false,
      emailVerified: false,
      failedAttempts: 0,
      assignedClientIds: [],
      createdAt: new Date().toISOString(),
    };
    store.state.users.push(newUser);
    store.logAction(auth.firm.id, { id: auth.user.id, name: auth.user.name, role: auth.activeRole }, 'INVITE_USER', 'UserAccount', newUser.id, `Added ${newUser.name} as ${newUser.role}`);
    res.status(201).json(sanitizeUser(newUser));
  });

  // =========================================================================
  // SERVER-SIDE GEMINI AI ENDPOINTS
  // =========================================================================

  app.post('/api/ai/assistant', requireAuth, requirePermission('ai:use'), async (req: Request, res: Response) => {
    const parsed = z.object({
      question: z.string().min(2).max(2000),
      history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string() })).default([]),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid question.' });
      return;
    }
    try {
      const answer = await runAccountingAssistant({
        question: parsed.data.question,
        history: parsed.data.history,
        tenantContext: buildTenantSummaryForAi(req.auth!),
      });
      res.json({ answer });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI assistant error.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/ai/ocr', requireAuth, requirePermission('ai:use'), async (req: Request, res: Response) => {
    const parsed = z.object({
      base64Data: z.string().min(20),
      mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
      fileName: z.string().min(1).max(160),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please upload a PNG, JPEG, WebP, or PDF invoice file.' });
      return;
    }
    try {
      const extracted = await extractDocumentOcr(parsed.data);
      res.json({ extracted });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OCR extraction failed.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/ai/anomalies', requireAuth, requirePermission('ai:use'), async (req: Request, res: Response) => {
    try {
      const result = await runAiAnomalyAudit(buildTenantSummaryForAi(req.auth!));
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Anomaly audit failed.';
      res.status(502).json({ error: msg });
    }
  });

  // =========================================================================
  // VITE MIDDLEWARE (DEV) / STATIC SERVING (PROD)
  // =========================================================================

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`CA Office 360 running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
