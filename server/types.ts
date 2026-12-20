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

export type PermissionKey =
  | 'dashboard:view'
  | 'accounting:view'
  | 'accounting:create'
  | 'accounting:post'
  | 'accounting:reverse'
  | 'accounting:lock_fy'
  | 'gst:view'
  | 'gst:manage'
  | 'gst:file_confirm'
  | 'tax:view'
  | 'tax:manage'
  | 'tax:approve'
  | 'tds:view'
  | 'tds:manage'
  | 'audit:view'
  | 'audit:work'
  | 'audit:review'
  | 'audit:approve'
  | 'billing:view'
  | 'billing:manage'
  | 'payroll:view'
  | 'payroll:manage'
  | 'payroll:approve'
  | 'clients:view'
  | 'clients:manage'
  | 'portal:view'
  | 'documents:view'
  | 'documents:manage'
  | 'compliance:view'
  | 'compliance:manage'
  | 'firm:manage'
  | 'ai:use';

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
  label: string; // e.g., "FY 2026-27"
  startDate: string; // "2026-04-01"
  endDate: string; // "2027-03-31"
  isLocked: boolean;
  lockedAt?: string;
  lockedBy?: string;
  reopenReason?: string;
}

export interface TenantFirm {
  id: string;
  name: string;
  firmRegistrationNo: string; // ICAI FRN
  pan: string;
  tan: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  state: string;
  stateCode: string;
  subscriptionPlan: 'Starter' | 'Professional' | 'Enterprise';
  activeFinancialYear: string;
  invoicePrefix: string;
  nextInvoiceSeq: number;
  branches: TenantBranch[];
  financialYears: FinancialYearConfig[];
  createdAt: string;
}

export interface UserAccount {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  role: UserRole;
  designation: string;
  branchId: string;
  clientId?: string; // set for CLIENT / BUSINESS_OWNER portal scoping
  passwordHash: string; // scrypt salt:hash
  mfaEnabled: boolean;
  emailVerified: boolean;
  failedAttempts: number;
  lockedUntil?: string;
  avatarUrl?: string;
  membershipNo?: string; // ICAI Membership No for CAs
  assignedClientIds: string[];
  createdAt: string;
  lastLoginAt?: string;
}

export interface UserSession {
  id: string;
  tokenHash: string;
  userId: string;
  tenantId: string;
  activeRole: UserRole;
  activeCompanyId: string;
  userAgent: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
}

export interface ClientCompany {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  entityType: 'Individual' | 'Proprietorship' | 'Partnership' | 'LLP' | 'Pvt Ltd' | 'Public Ltd' | 'Trust';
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
  status: 'Active' | 'Onboarding' | 'Inactive';
  turnoverINR: number;
  createdAt: string;
}

export type AccountType = 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';

export interface ChartAccount {
  id: string;
  tenantId: string;
  companyId: string;
  code: string;
  name: string;
  type: AccountType;
  group: string; // e.g., Current Assets, Sundry Debtors, Bank Accounts, Duties & Taxes
  openingBalance: number; // positive = debit for Asset/Expense, credit for Liability/Equity/Income
  openingSide: 'Dr' | 'Cr';
  isSystem?: boolean;
  isActive: boolean;
}

export type VoucherType =
  | 'Journal'
  | 'Sales'
  | 'Purchase'
  | 'Payment'
  | 'Receipt'
  | 'Contra'
  | 'DebitNote'
  | 'CreditNote';

export interface JournalLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  description?: string;
  costCenter?: string;
}

export interface JournalEntry {
  id: string;
  tenantId: string;
  companyId: string;
  financialYear: string;
  voucherNo: string;
  voucherType: VoucherType;
  date: string;
  narration: string;
  referenceNo?: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  status: 'Draft' | 'Posted' | 'Reversed';
  reversedByEntryId?: string;
  reversesEntryId?: string;
  bankReconciled?: boolean;
  reconciledDate?: string;
  createdBy: string;
  createdAt: string;
  postedBy?: string;
  postedAt?: string;
}

export interface GstTransaction {
  id: string;
  tenantId: string;
  companyId: string;
  financialYear: string;
  period: string; // "2026-11"
  direction: 'Outward' | 'Inward';
  invoiceNo: string;
  invoiceDate: string;
  partyName: string;
  partyGstin: string;
  placeOfSupplyCode: string;
  hsnSac: string;
  taxableValue: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  totalValue: number;
  itcEligible: boolean;
  itcClaimed: boolean;
  reconciliationStatus: 'Matched' | 'Mismatch' | 'Missing in GSTR-2B' | 'Pending';
  eInvoiceIrn?: string;
  eWayBillNo?: string;
  ruleVersionId: string;
}

export interface GstReturnRecord {
  id: string;
  tenantId: string;
  companyId: string;
  returnType: 'GSTR-1' | 'GSTR-3B' | 'GSTR-9';
  period: string; // "2026-11"
  dueDate: string;
  status: 'Draft' | 'Validated' | 'Ready for Portal' | 'Filed (Confirmed)';
  outputTaxTotal: number;
  itcTotal: number;
  netPayable: number;
  challanNo?: string;
  paymentDate?: string;
  arnNumber?: string; // ONLY populated when explicitly verified
  portalVerificationResponse?: string;
  preparedBy: string;
  verifiedBy?: string;
  updatedAt: string;
}

export interface IncomeTaxRecord {
  id: string;
  tenantId: string;
  companyId: string;
  taxpayerName: string;
  taxpayerType: 'Individual' | 'Company' | 'LLP' | 'Firm';
  pan: string;
  assessmentYear: string; // "AY 2027-28"
  financialYear: string; // "FY 2026-27"
  ruleVersionId: string;
  incomeHeads: {
    salary: number;
    houseProperty: number;
    businessProfession: number;
    capitalGains: number;
    otherSources: number;
  };
  deductions: {
    section80C: number;
    section80D: number;
    section80CCD1B: number;
    section24b: number;
    otherChapterVIA: number;
  };
  tdsPaid: number;
  advanceTaxPaid: number;
  selectedRegime: 'New' | 'Old';
  itrForm: 'ITR-1' | 'ITR-2' | 'ITR-3' | 'ITR-4' | 'ITR-5' | 'ITR-6';
  status: 'Draft' | 'Computed' | 'Pending CA Review' | 'Approved' | 'Filed (Verified)';
  acknowledgementNo?: string;
  refundStatus: 'None' | 'Pending' | 'Processed' | 'Adjusted';
  refundAmount: number;
  notices: Array<{
    id: string;
    section: string;
    issuedDate: string;
    dueDate: string;
    summary: string;
    status: 'Open' | 'Responded' | 'Closed';
  }>;
  checklist: Array<{
    item: string;
    received: boolean;
  }>;
  approvedBy?: string;
  approvedAt?: string;
}

export interface TdsRecord {
  id: string;
  tenantId: string;
  companyId: string;
  financialYear: string;
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  type: 'TDS' | 'TCS';
  section: string; // 194C, 194J, 194I, 192, 206C(1H)
  deducteeName: string;
  deducteePan: string;
  paymentDate: string;
  amountPaid: number;
  ratePercent: number;
  taxDeducted: number;
  challanNo?: string;
  bsrCode?: string;
  depositedDate?: string;
  status: 'Deducted' | 'Challan Paid' | 'Reported in Return';
  returnForm: '24Q' | '26Q' | '27Q' | '27EQ';
  form16Status: 'Pending' | 'Draft' | 'Issued';
  ruleVersionId: string;
}

export interface AuditEngagement {
  id: string;
  tenantId: string;
  companyId: string;
  financialYear: string;
  auditType: 'Statutory Audit' | 'Internal Audit' | 'Tax Audit (Sec 44AB)';
  title: string;
  leadAuditorId: string;
  reviewerCaId: string;
  riskRating: 'Low' | 'Medium' | 'High';
  status: 'Planning' | 'Fieldwork' | 'In Review' | 'Approved' | 'Finalized';
  startDate: string;
  targetEndDate: string;
  checklists: Array<{
    id: string;
    area: string;
    procedure: string;
    status: 'Pending' | 'In Progress' | 'Verified' | 'Exception';
    assignedTo: string;
    evidenceRef?: string;
  }>;
  observations: Array<{
    id: string;
    severity: 'Low' | 'Medium' | 'High';
    title: string;
    finding: string;
    recommendation: string;
    managementResponse?: string;
    status: 'Open' | 'Resolved' | 'Escalated';
    createdBy: string;
    createdAt: string;
  }>;
  workingPapers: Array<{
    id: string;
    refCode: string;
    title: string;
    preparedBy: string;
    status: 'Draft' | 'Reviewed' | 'Signed Off';
    updatedAt: string;
  }>;
  reviewerComments: Array<{
    id: string;
    author: string;
    role: string;
    comment: string;
    createdAt: string;
  }>;
  udin?: string;
  approvedBy?: string;
  approvedAt?: string;
}

export interface InvoiceLineItem {
  description: string;
  hsnSac: string;
  quantity: number;
  rate: number;
  discountPercent: number;
  gstRate: number;
}

export interface InvoiceRecord {
  id: string;
  tenantId: string;
  companyId: string;
  invoiceNo: string;
  docType: 'Tax Invoice' | 'Credit Note' | 'Debit Note' | 'Purchase Bill';
  clientName: string;
  clientGstin: string;
  clientAddress: string;
  placeOfSupplyCode: string;
  issueDate: string;
  dueDate: string;
  lines: InvoiceLineItem[];
  subtotal: number;
  discountTotal: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  status: 'Draft' | 'Sent' | 'Partially Paid' | 'Paid' | 'Overdue';
  notes?: string;
  payments: Array<{
    id: string;
    date: string;
    amount: number;
    mode: 'NEFT/RTGS' | 'UPI' | 'Cheque' | 'Cash';
    reference: string;
  }>;
}

export interface EmployeeRecord {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  branchId: string;
  pan: string;
  uan?: string;
  dateOfJoining: string;
  salaryEffectiveFrom: string;
  monthlyBasic: number;
  monthlyHra: number;
  monthlySpecialAllowance: number;
  pfApplicable: boolean;
  esiApplicable: boolean;
  ptApplicable: boolean;
  annualTdsEstimate: number;
  leaveBalance: number;
  status: 'Active' | 'On Leave' | 'Exited';
}

export interface PayrollRunRecord {
  id: string;
  tenantId: string;
  period: string; // "2026-11"
  status: 'Draft' | 'Pending Approval' | 'Approved' | 'Disbursed';
  processedAt: string;
  approvedBy?: string;
  approvedAt?: string;
  totalGross: number;
  totalDeductions: number;
  totalNetPay: number;
  entries: Array<{
    employeeId: string;
    employeeCode: string;
    employeeName: string;
    designation: string;
    daysPresent: number;
    workingDays: number;
    basic: number;
    hra: number;
    specialAllowance: number;
    grossEarnings: number;
    pfEmployee: number;
    esiEmployee: number;
    professionalTax: number;
    tdsSalary: number;
    totalDeductions: number;
    netPay: number;
  }>;
}

export interface ComplianceTask {
  id: string;
  tenantId: string;
  companyId: string;
  title: string;
  category: 'GST' | 'Income Tax' | 'TDS/TCS' | 'Audit' | 'ROC' | 'Payroll';
  dueDate: string;
  priority: 'Low' | 'Medium' | 'High';
  status: 'Pending' | 'In Progress' | 'Under Review' | 'Completed';
  assignedToId: string;
  assignedToName: string;
  description: string;
}

export interface DocumentRecord {
  id: string;
  tenantId: string;
  companyId: string;
  title: string;
  category: 'Invoice' | 'Bank Statement' | 'Tax Notice' | 'Audit Evidence' | 'GST Return' | 'KYC' | 'Payslip';
  financialYear: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  uploadedBy: string;
  uploadedAt: string;
  portalVisible: boolean;
  verificationStatus: 'Pending Review' | 'Verified' | 'Rejected';
  extractedSummary?: string;
}

export interface StatutoryRuleVersion {
  id: string;
  tenantId: string;
  domain: 'INCOME_TAX' | 'GST' | 'TDS' | 'PAYROLL';
  name: string;
  effectiveFrom: string;
  effectiveTo?: string;
  version: string;
  parameters: Record<string, unknown>;
  notes: string;
}

export interface AuditTrailLog {
  id: string;
  tenantId: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  timestamp: string;
}

export interface TenantDatabase {
  firms: TenantFirm[];
  users: UserAccount[];
  sessions: UserSession[];
  companies: ClientCompany[];
  accounts: ChartAccount[];
  journalEntries: JournalEntry[];
  gstTransactions: GstTransaction[];
  gstReturns: GstReturnRecord[];
  incomeTaxRecords: IncomeTaxRecord[];
  tdsRecords: TdsRecord[];
  auditEngagements: AuditEngagement[];
  invoices: InvoiceRecord[];
  employees: EmployeeRecord[];
  payrollRuns: PayrollRunRecord[];
  complianceTasks: ComplianceTask[];
  documents: DocumentRecord[];
  statutoryRules: StatutoryRuleVersion[];
  auditLogs: AuditTrailLog[];
}
