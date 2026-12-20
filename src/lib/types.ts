export type ModuleKey =
  | 'dashboard'
  | 'accounting'
  | 'gst'
  | 'income-tax'
  | 'tds'
  | 'audit'
  | 'billing'
  | 'payroll'
  | 'clients'
  | 'portal'
  | 'documents'
  | 'compliance'
  | 'ai'
  | 'settings';

export type UserRole =
  | 'SUPER_ADMIN'
  | 'FIRM_OWNER'
  | 'CHARTERED_ACCOUNTANT'
  | 'ACCOUNTANT'
  | 'TAX_CONSULTANT'
  | 'AUDITOR'
  | 'HR_PAYROLL_MANAGER'
  | 'BUSINESS_OWNER'
  | 'CLIENT'
  | 'EMPLOYEE';

export interface SafeUser {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  role: UserRole;
  designation: string;
  branchId: string;
  clientId?: string;
  mfaEnabled: boolean;
  emailVerified: boolean;
  avatarUrl?: string;
  membershipNo?: string;
  assignedClientIds: string[];
  createdAt: string;
  lastLoginAt?: string;
}

export interface TenantBranch {
  id: string;
  name: string;
  city: string;
  state: string;
  stateCode: string;
  address: string;
  gstin: string;
  isHeadOffice: boolean;
}

export interface FinancialYearConfig {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  isLocked: boolean;
  lockedAt?: string;
  lockedBy?: string;
  reopenReason?: string;
}

export interface TenantFirm {
  id: string;
  name: string;
  firmRegistrationNo: string;
  pan: string;
  tan: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  state: string;
  stateCode: string;
  subscriptionPlan: string;
  activeFinancialYear: string;
  invoicePrefix: string;
  nextInvoiceSeq: number;
  branches: TenantBranch[];
  financialYears: FinancialYearConfig[];
}

export interface ClientCompany {
  id: string;
  code: string;
  name: string;
  entityType: string;
  pan: string;
  tan: string;
  gstin: string;
  cin?: string;
  state: string;
  stateCode: string;
  email: string;
  phone: string;
  address: string;
  industry: string;
  assignedCaId: string;
  assignedAccountantId: string;
  status: string;
  turnoverINR: number;
}

export interface AuthSessionPayload {
  user: SafeUser;
  firm: TenantFirm;
  activeRole: UserRole;
  activeCompanyId: string;
  companies: ClientCompany[];
  canSwitchRole: boolean;
}

export interface ChartAccount {
  id: string;
  code: string;
  name: string;
  type: 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';
  group: string;
  openingBalance: number;
  openingSide: 'Dr' | 'Cr';
  isActive: boolean;
}

export interface JournalLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  description?: string;
}

export interface JournalEntry {
  id: string;
  financialYear: string;
  voucherNo: string;
  voucherType: string;
  date: string;
  narration: string;
  referenceNo?: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  status: 'Draft' | 'Posted' | 'Reversed';
  bankReconciled?: boolean;
  reconciledDate?: string;
  createdBy: string;
  postedBy?: string;
  postedAt?: string;
}
