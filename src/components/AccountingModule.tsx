import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Lock, Plus, RotateCcw, Trash2, Unlock } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  ErrorBanner,
  Field,
  Input,
  Modal,
  Panel,
  SectionHeader,
  SegmentedTabs,
  Select,
  StatusText,
  TableSkeleton,
} from '@/components/ui/primitives';
import { apiFetch, exportCsv, formatDateIN, formatINR } from '@/lib/utils';
import type { ChartAccount, FinancialYearConfig, JournalEntry } from '@/lib/types';

interface StatementRow {
  accountId: string;
  code: string;
  name: string;
  type: string;
  group: string;
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
  netBalance: number;
}

interface AccountingOverview {
  accounts: ChartAccount[];
  entries: JournalEntry[];
  financialYears: FinancialYearConfig[];
  statements: {
    trialBalance: StatementRow[];
    totals: { debit: number; credit: number; isBalanced: boolean };
    profitAndLoss: { incomeRows: StatementRow[]; expenseRows: StatementRow[]; totalIncome: number; totalExpenses: number; netProfit: number };
    balanceSheet: {
      assetRows: StatementRow[];
      liabilityRows: StatementRow[];
      equityRows: StatementRow[];
      totalAssets: number;
      totalLiabilities: number;
      totalEquityBeforeProfit: number;
      currentYearProfit: number;
      totalEquityAndLiabilities: number;
      isBalanced: boolean;
    };
    cashFlow: { openingCash: number; operatingCash: number; investingCash: number; financingCash: number; netCashChange: number; closingCash: number };
  };
}

interface LedgerResponse {
  account: ChartAccount;
  openingBalance: number;
  openingSide: 'Dr' | 'Cr';
  closingBalance: number;
  closingSide: 'Dr' | 'Cr';
  rows: Array<{ date: string; voucherNo: string; voucherType: string; narration: string; debit: number; credit: number; runningBalance: number; side: 'Dr' | 'Cr'; status: string }>;
}

type TabId = 'vouchers' | 'coa' | 'ledger' | 'trial-balance' | 'statements' | 'bank-recon' | 'fy-lock';

export function AccountingModule({ companyId }: { companyId: string }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabId>('vouchers');
  const [voucherModalOpen, setVoucherModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<JournalEntry | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [voucherFilter, setVoucherFilter] = useState<string>('ALL');

  // New Journal Entry Form
  const [voucherType, setVoucherType] = useState('Journal');
  const [entryDate, setEntryDate] = useState('2026-12-20');
  const [narration, setNarration] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [postImmediately, setPostImmediately] = useState(true);
  const [lines, setLines] = useState<Array<{ accountId: string; debit: string; credit: string }>>([
    { accountId: '', debit: '', credit: '' },
    { accountId: '', debit: '', credit: '' },
  ]);

  // New Account Form
  const [accCode, setAccCode] = useState('');
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<ChartAccount['type']>('Expense');
  const [accGroup, setAccGroup] = useState('Indirect Expenses');
  const [accOpening, setAccOpening] = useState('0');
  const [accSide, setAccSide] = useState<'Dr' | 'Cr'>('Dr');

  const { data, isLoading, error } = useQuery({
    queryKey: ['accounting', companyId],
    queryFn: () => apiFetch<AccountingOverview>('/api/accounting/overview'),
  });

  const activeLedgerAccountId = selectedAccountId || data?.accounts[0]?.id || '';
  const ledgerQuery = useQuery({
    queryKey: ['ledger', companyId, activeLedgerAccountId],
    queryFn: () => apiFetch<LedgerResponse>(`/api/accounting/ledger/${activeLedgerAccountId}`),
    enabled: tab === 'ledger' && Boolean(activeLedgerAccountId),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['accounting'] });
    qc.invalidateQueries({ queryKey: ['ledger'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const createEntryMut = useMutation({
    mutationFn: () =>
      apiFetch<JournalEntry>('/api/accounting/entries', {
        method: 'POST',
        body: JSON.stringify({
          voucherType,
          date: entryDate,
          narration,
          referenceNo: referenceNo || undefined,
          postImmediately,
          lines: lines.map((l) => ({
            accountId: l.accountId,
            debit: Number(l.debit) || 0,
            credit: Number(l.credit) || 0,
          })),
        }),
      }),
    onSuccess: (entry) => {
      toast.success(`${entry.voucherNo} saved as ${entry.status}`);
      setVoucherModalOpen(false);
      setNarration('');
      setReferenceNo('');
      setLines([
        { accountId: '', debit: '', credit: '' },
        { accountId: '', debit: '', credit: '' },
      ]);
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const postEntryMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/accounting/entries/${id}/post`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Journal entry posted to general ledger.');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reverseEntryMut = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiFetch(`/api/accounting/entries/${id}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    onSuccess: () => {
      toast.success('Reversal journal entry posted with audit trail.');
      setReverseTarget(null);
      setReverseReason('');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reconcileMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/accounting/entries/${id}/reconcile`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Bank reconciliation status updated.');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createAccountMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/accounting/accounts', {
        method: 'POST',
        body: JSON.stringify({
          code: accCode,
          name: accName,
          type: accType,
          group: accGroup,
          openingBalance: Number(accOpening) || 0,
          openingSide: accSide,
        }),
      }),
    onSuccess: () => {
      toast.success('Chart of accounts ledger created.');
      setAccountModalOpen(false);
      setAccCode('');
      setAccName('');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const lockFyMut = useMutation({
    mutationFn: (fyId: string) => apiFetch(`/api/accounting/financial-years/${fyId}/toggle-lock`, { method: 'POST', body: JSON.stringify({ reason: 'Authorized review update' }) }),
    onSuccess: () => {
      toast.success('Financial year lock updated.');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (error) return <ErrorBanner message={(error as Error).message} />;

  const draftDebit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const draftCredit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const isDraftBalanced = draftDebit > 0 && Math.abs(draftDebit - draftCredit) < 0.01;

  const filteredEntries = (data?.entries ?? []).filter((e) => voucherFilter === 'ALL' || e.voucherType === voucherFilter);
  const bankAccounts = new Set((data?.accounts ?? []).filter((a) => a.group === 'Bank Accounts').map((a) => a.id));
  const bankEntries = (data?.entries ?? []).filter((e) => e.status === 'Posted' && e.lines.some((l) => bankAccounts.has(l.accountId)));

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Double-Entry Accounting & Statements"
        description="Balanced journal engine with immutable posted entries, controlled reversals, reconciliation, and statutory reports."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setAccountModalOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Add Ledger
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (!data) return;
                exportCsv(
                  'trial_balance.csv',
                  ['Code', 'Account', 'Type', 'Group', 'Closing Debit', 'Closing Credit'],
                  data.statements.trialBalance.map((r) => [r.code, r.name, r.type, r.group, r.closingDebit, r.closingCredit]),
                );
                toast.success('Trial Balance exported to CSV.');
              }}
            >
              <Download className="w-3.5 h-3.5" /> Export TB
            </Button>
            <Button size="sm" onClick={() => setVoucherModalOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> New Voucher
            </Button>
          </>
        }
      />

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'vouchers', label: 'Vouchers & Journals', count: data?.entries.length },
          { id: 'coa', label: 'Chart of Accounts', count: data?.accounts.length },
          { id: 'ledger', label: 'General Ledger' },
          { id: 'trial-balance', label: 'Trial Balance' },
          { id: 'statements', label: 'P&L, Balance Sheet & Cash Flow' },
          { id: 'bank-recon', label: 'Bank Reconciliation', count: bankEntries.length },
          { id: 'fy-lock', label: 'FY Lock' },
        ]}
      />

      {isLoading || !data ? (
        <Panel>
          <TableSkeleton rows={6} cols={6} />
        </Panel>
      ) : (
        <>
          {tab === 'vouchers' && (
            <Panel className="overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Posted vouchers cannot be edited or deleted. Use controlled reversal to correct entries.
                </span>
                <Select value={voucherFilter} onChange={(e) => setVoucherFilter(e.target.value)} className="w-40 h-8 text-xs">
                  <option value="ALL">All Types</option>
                  {['Journal', 'Sales', 'Purchase', 'Payment', 'Receipt', 'Contra', 'DebitNote', 'CreditNote'].map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </Select>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4 font-medium">Voucher No</th>
                      <th className="py-2.5 px-3 font-medium">Date</th>
                      <th className="py-2.5 px-3 font-medium">Type</th>
                      <th className="py-2.5 px-3 font-medium">Narration</th>
                      <th className="py-2.5 px-3 font-medium text-right">Amount (₹)</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredEntries.map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-mono text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {entry.voucherNo}
                        </td>
                        <td className="py-2.5 px-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {formatDateIN(entry.date)}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {entry.voucherType}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-800 dark:text-slate-200 max-w-md">
                          <p className="font-medium truncate">{entry.narration}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {entry.lines.map((l) => `${l.accountCode} ${l.debit > 0 ? `Dr ${formatINR(l.debit)}` : `Cr ${formatINR(l.credit)}`}`).join(' · ')}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-xs font-mono tabular-nums font-medium text-right text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatINR(entry.totalDebit)}
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusText status={entry.status} />
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {entry.status === 'Draft' && (
                            <Button size="sm" variant="outline" onClick={() => postEntryMut.mutate(entry.id)}>
                              Post
                            </Button>
                          )}
                          {entry.status === 'Posted' && (
                            <Button size="sm" variant="ghost" onClick={() => setReverseTarget(entry)}>
                              <RotateCcw className="w-3.5 h-3.5" /> Reverse
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {tab === 'coa' && (
            <Panel className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4 font-medium">Code</th>
                      <th className="py-2.5 px-3 font-medium">Ledger Name</th>
                      <th className="py-2.5 px-3 font-medium">Type</th>
                      <th className="py-2.5 px-3 font-medium">Account Group</th>
                      <th className="py-2.5 px-4 font-medium text-right">Opening Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {data.accounts.map((acc) => (
                      <tr
                        key={acc.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                        onClick={() => {
                          setSelectedAccountId(acc.id);
                          setTab('ledger');
                        }}
                      >
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">{acc.code}</td>
                        <td className="py-2.5 px-3 text-xs font-medium text-slate-900 dark:text-slate-100">{acc.name}</td>
                        <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400">{acc.type}</td>
                        <td className="py-2.5 px-3 text-xs text-slate-500 dark:text-slate-400">{acc.group}</td>
                        <td className="py-2.5 px-4 text-xs font-mono tabular-nums text-right text-slate-900 dark:text-slate-100">
                          {formatINR(acc.openingBalance)} {acc.openingSide}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {tab === 'ledger' && (
            <Panel className="overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="w-full sm:max-w-sm">
                  <Select value={activeLedgerAccountId} onChange={(e) => setSelectedAccountId(e.target.value)}>
                    {data.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} — {a.name}
                      </option>
                    ))}
                  </Select>
                </div>
                {ledgerQuery.data && (
                  <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    Opening: {formatINR(ledgerQuery.data.openingBalance)} {ledgerQuery.data.openingSide} · Closing:{' '}
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {formatINR(ledgerQuery.data.closingBalance)} {ledgerQuery.data.closingSide}
                    </span>
                  </div>
                )}
              </div>
              {ledgerQuery.isLoading ? (
                <TableSkeleton rows={4} cols={6} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-4 font-medium">Date</th>
                        <th className="py-2.5 px-3 font-medium">Voucher</th>
                        <th className="py-2.5 px-3 font-medium">Particulars</th>
                        <th className="py-2.5 px-3 font-medium text-right">Debit (₹)</th>
                        <th className="py-2.5 px-3 font-medium text-right">Credit (₹)</th>
                        <th className="py-2.5 px-4 font-medium text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {(ledgerQuery.data?.rows ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                            No posted movement for this ledger in the selected company.
                          </td>
                        </tr>
                      ) : (
                        ledgerQuery.data?.rows.map((r, i) => (
                          <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">{formatDateIN(r.date)}</td>
                            <td className="py-2.5 px-3 text-xs font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">{r.voucherNo}</td>
                            <td className="py-2.5 px-3 text-xs text-slate-700 dark:text-slate-300">{r.narration}</td>
                            <td className="py-2.5 px-3 text-xs font-mono tabular-nums text-right text-slate-900 dark:text-slate-100">{r.debit > 0 ? formatINR(r.debit) : '—'}</td>
                            <td className="py-2.5 px-3 text-xs font-mono tabular-nums text-right text-slate-900 dark:text-slate-100">{r.credit > 0 ? formatINR(r.credit) : '—'}</td>
                            <td className="py-2.5 px-4 text-xs font-mono tabular-nums text-right font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {formatINR(r.runningBalance)} {r.side}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}

          {tab === 'trial-balance' && (
            <Panel className="overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-900 dark:text-slate-100">Trial Balance Summary</span>
                <span className={data.statements.totals.isBalanced ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-red-700 dark:text-red-400 font-medium'}>
                  {data.statements.totals.isBalanced ? 'Balanced (Debit = Credit)' : 'Out of Balance'}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4 font-medium">Code</th>
                      <th className="py-2.5 px-3 font-medium">Account</th>
                      <th className="py-2.5 px-3 font-medium">Group</th>
                      <th className="py-2.5 px-3 font-medium text-right">Closing Debit (₹)</th>
                      <th className="py-2.5 px-4 font-medium text-right">Closing Credit (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {data.statements.trialBalance.map((r) => (
                      <tr key={r.accountId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">{r.code}</td>
                        <td className="py-2 px-3 text-xs font-medium text-slate-900 dark:text-slate-100">{r.name}</td>
                        <td className="py-2 px-3 text-xs text-slate-500 dark:text-slate-400">{r.group}</td>
                        <td className="py-2 px-3 text-xs font-mono tabular-nums text-right text-slate-900 dark:text-slate-100">{r.closingDebit > 0 ? formatINR(r.closingDebit) : '—'}</td>
                        <td className="py-2 px-4 text-xs font-mono tabular-nums text-right text-slate-900 dark:text-slate-100">{r.closingCredit > 0 ? formatINR(r.closingCredit) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-xs font-semibold">
                      <td colSpan={3} className="py-2.5 px-4 text-slate-900 dark:text-slate-100">Total</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-900 dark:text-slate-100">{formatINR(data.statements.totals.debit)}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-900 dark:text-slate-100">{formatINR(data.statements.totals.credit)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Panel>
          )}

          {tab === 'statements' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {/* Profit & Loss */}
              <Panel className="overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Statement of Profit &amp; Loss</h2>
                </div>
                <div className="p-5 space-y-4 text-xs">
                  <div>
                    <p className="font-semibold text-slate-500 dark:text-slate-400 mb-2">Income</p>
                    {data.statements.profitAndLoss.incomeRows.map((r) => (
                      <div key={r.accountId} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800/60">
                        <span>{r.name}</span>
                        <span className="font-mono tabular-nums">{formatINR(r.netBalance)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between py-2 font-semibold text-slate-900 dark:text-slate-100">
                      <span>Total Revenue</span>
                      <span className="font-mono tabular-nums">{formatINR(data.statements.profitAndLoss.totalIncome)}</span>
                    </div>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-500 dark:text-slate-400 mb-2">Expenses</p>
                    {data.statements.profitAndLoss.expenseRows.map((r) => (
                      <div key={r.accountId} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800/60">
                        <span>{r.name}</span>
                        <span className="font-mono tabular-nums">{formatINR(r.netBalance)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between py-2 font-semibold text-slate-900 dark:text-slate-100">
                      <span>Total Expenses</span>
                      <span className="font-mono tabular-nums">{formatINR(data.statements.profitAndLoss.totalExpenses)}</span>
                    </div>
                  </div>
                  <div className="flex justify-between pt-3 border-t-2 border-slate-300 dark:border-slate-700 text-sm font-semibold">
                    <span>Net Profit / (Loss)</span>
                    <span className={`font-mono tabular-nums ${data.statements.profitAndLoss.netProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                      {formatINR(data.statements.profitAndLoss.netProfit)}
                    </span>
                  </div>
                </div>
              </Panel>

              {/* Balance Sheet + Cash Flow */}
              <div className="space-y-5">
                <Panel className="overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Balance Sheet</h2>
                    <span className={`text-xs font-medium ${data.statements.balanceSheet.isBalanced ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                      {data.statements.balanceSheet.isBalanced ? 'Matched' : 'Variance'}
                    </span>
                  </div>
                  <div className="p-5 space-y-3 text-xs">
                    <div className="flex justify-between py-1.5 border-b border-slate-200 dark:border-slate-800 font-semibold">
                      <span>Total Assets</span>
                      <span className="font-mono tabular-nums">{formatINR(data.statements.balanceSheet.totalAssets)}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-600 dark:text-slate-400">Total Liabilities</span>
                      <span className="font-mono tabular-nums">{formatINR(data.statements.balanceSheet.totalLiabilities)}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-600 dark:text-slate-400">Equity &amp; Reserves (Opening)</span>
                      <span className="font-mono tabular-nums">{formatINR(data.statements.balanceSheet.totalEquityBeforeProfit)}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-600 dark:text-slate-400">Current Year Profit / (Loss)</span>
                      <span className="font-mono tabular-nums">{formatINR(data.statements.balanceSheet.currentYearProfit)}</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t-2 border-slate-300 dark:border-slate-700 font-semibold text-sm">
                      <span>Total Equity &amp; Liabilities</span>
                      <span className="font-mono tabular-nums">{formatINR(data.statements.balanceSheet.totalEquityAndLiabilities)}</span>
                    </div>
                  </div>
                </Panel>

                <Panel className="overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Cash Flow Statement</h2>
                  </div>
                  <div className="p-5 space-y-2 text-xs">
                    <div className="flex justify-between py-1"><span>Opening Cash &amp; Bank</span><span className="font-mono tabular-nums">{formatINR(data.statements.cashFlow.openingCash)}</span></div>
                    <div className="flex justify-between py-1"><span>Operating Activities</span><span className="font-mono tabular-nums">{formatINR(data.statements.cashFlow.operatingCash)}</span></div>
                    <div className="flex justify-between py-1"><span>Investing Activities</span><span className="font-mono tabular-nums">{formatINR(data.statements.cashFlow.investingCash)}</span></div>
                    <div className="flex justify-between py-1"><span>Financing Activities</span><span className="font-mono tabular-nums">{formatINR(data.statements.cashFlow.financingCash)}</span></div>
                    <div className="flex justify-between pt-2 border-t-2 border-slate-300 dark:border-slate-700 font-semibold text-sm">
                      <span>Closing Cash &amp; Bank</span>
                      <span className="font-mono tabular-nums">{formatINR(data.statements.cashFlow.closingCash)}</span>
                    </div>
                  </div>
                </Panel>
              </div>
            </div>
          )}

          {tab === 'bank-recon' && (
            <Panel className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4 font-medium">Voucher</th>
                      <th className="py-2.5 px-3 font-medium">Date</th>
                      <th className="py-2.5 px-3 font-medium">Particulars</th>
                      <th className="py-2.5 px-3 font-medium text-right">Amount</th>
                      <th className="py-2.5 px-3 font-medium">Reconciliation</th>
                      <th className="py-2.5 px-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {bankEntries.map((e) => (
                      <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-mono text-xs">{e.voucherNo}</td>
                        <td className="py-2.5 px-3 font-mono text-xs tabular-nums">{formatDateIN(e.date)}</td>
                        <td className="py-2.5 px-3 text-xs">{e.narration}</td>
                        <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-right">{formatINR(e.totalDebit)}</td>
                        <td className="py-2.5 px-3">
                          <StatusText status={e.bankReconciled ? `Matched (${formatDateIN(e.reconciledDate)})` : 'Pending Recon'} />
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <Button size="sm" variant="outline" onClick={() => reconcileMut.mutate(e.id)}>
                            {e.bankReconciled ? 'Mark Pending' : 'Mark Reconciled'}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {tab === 'fy-lock' && (
            <Panel className="overflow-hidden">
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.financialYears.map((fy) => (
                  <div key={fy.id} className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{fy.label}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                        {formatDateIN(fy.startDate)} – {formatDateIN(fy.endDate)}
                        {fy.lockedBy ? ` · Locked by ${fy.lockedBy}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusText status={fy.isLocked ? 'Locked' : 'Open for Posting'} />
                      <Button size="sm" variant="outline" onClick={() => lockFyMut.mutate(fy.id)}>
                        {fy.isLocked ? <><Unlock className="w-3.5 h-3.5" /> Reopen FY</> : <><Lock className="w-3.5 h-3.5" /> Lock FY</>}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </>
      )}

      {/* New Journal Voucher Modal */}
      <Modal
        open={voucherModalOpen}
        onClose={() => setVoucherModalOpen(false)}
        title="New Double-Entry Voucher"
        description="Debit and credit totals must match exactly before posting."
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Voucher Type">
              <Select value={voucherType} onChange={(e) => setVoucherType(e.target.value)}>
                {['Journal', 'Sales', 'Purchase', 'Payment', 'Receipt', 'Contra', 'DebitNote', 'CreditNote'].map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </Select>
            </Field>
            <Field label="Date">
              <Input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />
            </Field>
            <Field label="Reference No">
              <Input value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} placeholder="INV / UTR / Bill No" />
            </Field>
          </div>
          <Field label="Narration">
            <Input value={narration} onChange={(e) => setNarration(e.target.value)} placeholder="Describe the accounting transaction clearly" />
          </Field>

          <div className="space-y-2">
            <div className="grid grid-cols-12 gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="col-span-6">Account Ledger</span>
              <span className="col-span-2 text-right">Debit (₹)</span>
              <span className="col-span-2 text-right">Credit (₹)</span>
              <span className="col-span-2" />
            </div>
            {lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-6">
                  <Select
                    value={line.accountId}
                    onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, accountId: e.target.value } : l)))}
                  >
                    <option value="">Select account...</option>
                    {(data?.accounts ?? []).map((a) => (
                      <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                    ))}
                  </Select>
                </div>
                <div className="col-span-2">
                  <Input
                    type="number"
                    min="0"
                    placeholder="0"
                    className="text-right font-mono tabular-nums"
                    value={line.debit}
                    onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, debit: e.target.value, credit: e.target.value ? '' : l.credit } : l)))}
                  />
                </div>
                <div className="col-span-2">
                  <Input
                    type="number"
                    min="0"
                    placeholder="0"
                    className="text-right font-mono tabular-nums"
                    value={line.credit}
                    onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, credit: e.target.value, debit: e.target.value ? '' : l.debit } : l)))}
                  />
                </div>
                <div className="col-span-2 text-right">
                  {lines.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
              <Button variant="ghost" size="sm" onClick={() => setLines((prev) => [...prev, { accountId: '', debit: '', credit: '' }])}>
                <Plus className="w-3.5 h-3.5" /> Add Line
              </Button>
              <div className="font-mono tabular-nums space-x-4">
                <span>Dr: {formatINR(draftDebit)}</span>
                <span>Cr: {formatINR(draftCredit)}</span>
                <span className={isDraftBalanced ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-red-700 dark:text-red-400 font-semibold'}>
                  {isDraftBalanced ? 'Balanced' : `Diff: ${formatINR(Math.abs(draftDebit - draftCredit))}`}
                </span>
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input type="checkbox" checked={postImmediately} onChange={(e) => setPostImmediately(e.target.checked)} />
            Post immediately to General Ledger (requires posting permission)
          </label>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button variant="outline" onClick={() => setVoucherModalOpen(false)}>Cancel</Button>
            <Button
              disabled={!isDraftBalanced || !narration.trim() || createEntryMut.isPending}
              onClick={() => createEntryMut.mutate()}
            >
              {createEntryMut.isPending ? 'Saving...' : postImmediately ? 'Save & Post Voucher' : 'Save Draft'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Reverse Voucher Modal */}
      <Modal
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title={`Reverse ${reverseTarget?.voucherNo}`}
        description="Creates an equal and opposite posted reversal journal to preserve the immutable audit trail."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <Field label="Reason for Reversal">
            <Input value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} placeholder="e.g., Duplicate entry or wrong party ledger" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReverseTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              disabled={reverseReason.trim().length < 3 || reverseEntryMut.isPending}
              onClick={() => reverseTarget && reverseEntryMut.mutate({ id: reverseTarget.id, reason: reverseReason })}
            >
              Confirm Reversal
            </Button>
          </div>
        </div>
      </Modal>

      {/* Add Account Modal */}
      <Modal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} title="Create Ledger Account" maxWidth="max-w-md">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Account Code">
              <Input value={accCode} onChange={(e) => setAccCode(e.target.value)} placeholder="5010" className="font-mono" />
            </Field>
            <Field label="Type">
              <Select value={accType} onChange={(e) => setAccType(e.target.value as ChartAccount['type'])}>
                {['Asset', 'Liability', 'Equity', 'Income', 'Expense'].map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Ledger Name">
            <Input value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="Audit & Certification Expense" />
          </Field>
          <Field label="Account Group">
            <Input value={accGroup} onChange={(e) => setAccGroup(e.target.value)} placeholder="Indirect Expenses" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Opening Balance (₹)">
              <Input type="number" min="0" value={accOpening} onChange={(e) => setAccOpening(e.target.value)} className="font-mono" />
            </Field>
            <Field label="Side">
              <Select value={accSide} onChange={(e) => setAccSide(e.target.value as 'Dr' | 'Cr')}>
                <option value="Dr">Debit (Dr)</option>
                <option value="Cr">Credit (Cr)</option>
              </Select>
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setAccountModalOpen(false)}>Cancel</Button>
            <Button disabled={!accCode || !accName || createAccountMut.isPending} onClick={() => createAccountMut.mutate()}>
              Create Account
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
