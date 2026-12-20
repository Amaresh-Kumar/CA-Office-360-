# CA Office 360

Enterprise CA & Accounting Management System built for Indian Chartered Accountancy firms, tax consultants, auditors, accountants, and business clients.

CA Office 360 unifies double-entry bookkeeping, GST management, Income Tax computation, TDS/TCS compliance, maker-checker audits, GST billing, payroll, client CRM & portal, document vault, compliance calendars, and server-side AI assistance in one multi-tenant workspace.

---

## Core Modules

- **Practice & Financial Overview** — Consolidated KPIs (revenue, net profit, cash & bank, net GST payable, receivables), monthly revenue vs. expense and GST output vs. ITC charts, upcoming compliance deadlines, partner approval queue, and recent audit trail.
- **Double-Entry Accounting & Statements** — Chart of Accounts, Sales/Purchase/Payment/Receipt/Contra/Debit Note/Credit Note/Journal vouchers, strict debit = credit validation, immutable posted entries with controlled reversal workflow, General Ledger, Trial Balance, Profit & Loss, Balance Sheet, Cash Flow, Bank Reconciliation, and Financial Year locking/reopening.
- **GST Management & Returns** — Outward & inward registers across all **28 Indian states, 8 union territories, and Other Territory (97)** with official GST state codes, automatic CGST/SGST vs. IGST split based on Place of Supply, GSTR-2B ITC reconciliation, GSTR-1/3B preparation, CSV export, and verified GSTN ARN confirmation workflow (returns are never marked filed without a confirmed ARN).
- **Income Tax Desk** — Individual and business taxpayer profiles (PAN/TAN), 5 income heads, Chapter VI-A deductions, effective-dated rule engine comparing Old vs. New (Sec 115BAC) regimes, advance tax schedule, ITR checklist, notice tracking, and CA approval sign-off.
- **TDS & TCS Register** — Section-wise tracking (192, 194C, 194H, 194I, 194J, 194Q, 206C(1H)), Challan 281 deposit recording, quarterly return grouping (24Q/26Q/27Q/27EQ), and Form 16/16A status workflow.
- **Audit & Assurance Workspace** — Statutory, internal, and tax audit (Sec 44AB) engagements with checklists, observations & risk ratings, working papers, partner reviewer comments, and UDIN sign-off finalization.
- **Billing & GST Invoicing** — Sequential tax invoices, credit/debit notes, purchase bills, discounts, GST calculation, payment receipts, outstanding balances, and print-ready PDF invoice preview.
- **Payroll & Employee Management** — Employee directory, salary structures, monthly payroll processing with configurable EPF, ESI, Professional Tax, and Salary TDS deductions, approval workflow, and printable payslips.
- **Clients & Multi-Company CRM** — Manage multiple independent client entities (PAN, TAN, GSTIN, state code, industry) under one CA firm with per-company ledger isolation.
- **Client Portal & Document Vault** — Scoped client view of shared statutory acknowledgements, documents, billing, and filing status.
- **Compliance Calendar & Staff Tasks** — Track filing deadlines across GST, Income Tax, TDS/TCS, Audit, ROC, and Payroll.
- **Firm Organization & Access Control** — Multi-branch management, team user invitations, 10-role RBAC permission matrix, active session management, and immutable audit logs.
- **AI Assistant, OCR & Anomaly Detection** — Server-side Gemini integration for:
  - Live-context accounting & Indian tax compliance Q&A.
  - GST tax invoice / receipt OCR extraction (PNG, JPEG, WebP, PDF) with one-click save to the GST Inward Register.
  - Automated statutory & risk anomaly scanning across vouchers, GST mismatches, Section 40A(3) cash thresholds, pending TDS challans, and overdue receivables.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, TanStack Query, React Hook Form, Zod, Recharts, Lucide Icons, Sonner
- **Backend:** Node.js, Express 4, TypeScript (`tsx` in development)
- **AI:** `@google/genai` (server-side only via `/api/ai/*` routes)
- **Persistence:** Tenant-isolated atomic JSON store (`data/ca_office_360.json`) for zero-setup local/preview persistence
- **Authentication & Security:** `scrypt` password hashing with per-user salts, `timingSafeEqual` verification, HMAC-signed Bearer session tokens held in memory, auth rate limiting, account lockout after 5 failed attempts, strict tenant scoping, and 10-role RBAC enforcement

---

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and set your values:

```env
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
APP_URL="http://localhost:3000"
```

### 3. Run in Development

```bash
npm run dev
```

The server starts on `http://localhost:3000` with Express API routes and Vite middleware enabled.

### 4. Type-Check & Build

```bash
npm run lint
npm run build
```

---

## Project Structure

```text
server.ts                     # Express entry point & REST API routes (/api/*)
server/
  types.ts                    # Domain models & multi-tenant schemas
  auth.ts                     # scrypt hashing, session tokens, rate limiting & RBAC matrix
  rules.ts                    # Effective-dated GST, Income Tax, TDS & Payroll rules
  accounting.ts               # Double-entry validation, Trial Balance, P&L, BS, Cash Flow & GL
  store.ts                    # Atomic file-backed multi-tenant repository & sample firm seed
  ai.ts                       # Server-side Gemini AI assistant, OCR & anomaly detection
src/
  App.tsx                     # Auth gate, theme toggle & module routing
  index.css                   # Tailwind v4 theme tokens, typography & print styles
  lib/
    types.ts                  # Frontend TypeScript interfaces
    utils.ts                  # INR formatting, CSV export, API client & all 37 GST state codes
  components/
    AuthScreen.tsx            # Sign in, firm registration & sample workspace launcher
    AppShell.tsx              # Collapsible sidebar, entity switcher, role previewer & header
    Dashboard.tsx             # KPIs, Recharts analytics & approval queue
    AccountingModule.tsx      # Vouchers, CoA, GL, TB, P&L, BS, Cash Flow, Recon & FY Lock
    GstModule.tsx             # GST registers, GSTR-1/3B prep, 2B recon & ARN confirmation
    IncomeTaxModule.tsx       # Tax computation, regime comparator, checklists & notices
    TdsModule.tsx             # TDS/TCS register & Challan 281 tracking
    AuditModule.tsx           # Engagements, checklists, observations & UDIN sign-off
    BillingModule.tsx         # GST invoices, receipts & printable PDF preview
    PayrollModule.tsx         # Employees, monthly payroll runs & printable payslips
    WorkspaceModules.tsx      # Clients CRM, Client Portal, Documents, Compliance & Settings
    AiAssistantModule.tsx     # AI chat, invoice OCR & risk scanner
    ui/primitives.tsx         # Shared UI primitives
```

---

## Roles & Access Control

Supports 10 granular roles with backend permission checks on every route:

1. `SUPER_ADMIN`
2. `FIRM_OWNER`
3. `CHARTERED_ACCOUNTANT`
4. `ACCOUNTANT`
5. `TAX_CONSULTANT`
6. `AUDITOR`
7. `HR_PAYROLL_MANAGER`
8. `BUSINESS_OWNER`
9. `CLIENT`
10. `EMPLOYEE`

Firm Owners can preview other role views directly from the header role switcher.

---

## Sample Workspace

On the sign-in screen, click **Enter Deshmukh & Iyer LLP Sample Firm** to explore a pre-populated Indian CA firm with 3 branches, 4 client entities, balanced FY 2026-27 journal entries, GST registers & returns, Income Tax computations, TDS/TCS records, audit engagements, invoices, payroll runs, compliance tasks, and documents.

You can also switch to **Create Firm Account** to register a new isolated tenant workspace with its own Chart of Accounts and statutory rules.

---

## Notes & Disclaimer

- Statutory rates, slabs, and filing due dates are stored as versioned, effective-dated rule configurations and should be reviewed by a practicing Chartered Accountant before final filing.
- GST returns remain unfiled until a verified GSTN ARN is recorded.
- For production multi-user deployments, back the repository layer with a managed relational database (such as PostgreSQL) and S3-compatible object storage for uploaded documents.
