import type { ChartAccount, JournalEntry, JournalLine } from './types.ts';

export interface LedgerBalanceRow {
  accountId: string;
  code: string;
  name: string;
  type: ChartAccount['type'];
  group: string;
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
  netBalance: number; // positive = natural side
}

export function validateJournalLines(lines: JournalLine[]): { valid: boolean; error?: string; totalDebit: number; totalCredit: number } {
  if (!Array.isArray(lines) || lines.length < 2) {
    return { valid: false, error: 'A journal entry requires at least two lines.', totalDebit: 0, totalCredit: 0 };
  }
  let totalDebit = 0;
  let totalCredit = 0;
  for (const line of lines) {
    if (line.debit < 0 || line.credit < 0) {
      return { valid: false, error: 'Debit and credit amounts cannot be negative.', totalDebit: 0, totalCredit: 0 };
    }
    if (line.debit > 0 && line.credit > 0) {
      return { valid: false, error: `Line for ${line.accountName} cannot have both debit and credit values.`, totalDebit: 0, totalCredit: 0 };
    }
    totalDebit += line.debit;
    totalCredit += line.credit;
  }
  totalDebit = Math.round(totalDebit * 100) / 100;
  totalCredit = Math.round(totalCredit * 100) / 100;
  if (totalDebit === 0 || totalCredit === 0) {
    return { valid: false, error: 'Journal entry total must be greater than zero.', totalDebit, totalCredit };
  }
  if (Math.abs(totalDebit - totalCredit) > 0.009) {
    return {
      valid: false,
      error: `Entry is unbalanced: Total Debit (₹${totalDebit.toFixed(2)}) must equal Total Credit (₹${totalCredit.toFixed(2)}).`,
      totalDebit,
      totalCredit,
    };
  }
  return { valid: true, totalDebit, totalCredit };
}

export function computeTrialBalance(accounts: ChartAccount[], entries: JournalEntry[]): LedgerBalanceRow[] {
  const postedEntries = entries.filter((e) => e.status === 'Posted' || e.status === 'Reversed');
  const map = new Map<string, { debit: number; credit: number }>();

  for (const entry of postedEntries) {
    for (const line of entry.lines) {
      const curr = map.get(line.accountId) ?? { debit: 0, credit: 0 };
      curr.debit += line.debit;
      curr.credit += line.credit;
      map.set(line.accountId, curr);
    }
  }

  return accounts
    .filter((a) => a.isActive)
    .map((acc) => {
      const openingDebit = acc.openingSide === 'Dr' ? acc.openingBalance : 0;
      const openingCredit = acc.openingSide === 'Cr' ? acc.openingBalance : 0;
      const movement = map.get(acc.id) ?? { debit: 0, credit: 0 };
      const grossDebit = openingDebit + movement.debit;
      const grossCredit = openingCredit + movement.credit;
      const diff = Math.round((grossDebit - grossCredit) * 100) / 100;
      const closingDebit = diff > 0 ? diff : 0;
      const closingCredit = diff < 0 ? Math.abs(diff) : 0;
      const isNaturalDebit = acc.type === 'Asset' || acc.type === 'Expense';
      const netBalance = isNaturalDebit ? closingDebit - closingCredit : closingCredit - closingDebit;

      return {
        accountId: acc.id,
        code: acc.code,
        name: acc.name,
        type: acc.type,
        group: acc.group,
        openingDebit,
        openingCredit,
        periodDebit: Math.round(movement.debit * 100) / 100,
        periodCredit: Math.round(movement.credit * 100) / 100,
        closingDebit,
        closingCredit,
        netBalance: Math.round(netBalance * 100) / 100,
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
}

export function computeFinancialStatements(accounts: ChartAccount[], entries: JournalEntry[]) {
  const trialBalance = computeTrialBalance(accounts, entries);

  const totalTbDebit = Math.round(trialBalance.reduce((s, r) => s + r.closingDebit, 0) * 100) / 100;
  const totalTbCredit = Math.round(trialBalance.reduce((s, r) => s + r.closingCredit, 0) * 100) / 100;

  const incomeRows = trialBalance.filter((r) => r.type === 'Income');
  const expenseRows = trialBalance.filter((r) => r.type === 'Expense');
  const assetRows = trialBalance.filter((r) => r.type === 'Asset');
  const liabilityRows = trialBalance.filter((r) => r.type === 'Liability');
  const equityRows = trialBalance.filter((r) => r.type === 'Equity');

  const totalIncome = Math.round(incomeRows.reduce((s, r) => s + r.netBalance, 0) * 100) / 100;
  const totalExpenses = Math.round(expenseRows.reduce((s, r) => s + r.netBalance, 0) * 100) / 100;
  const netProfit = Math.round((totalIncome - totalExpenses) * 100) / 100;

  const totalAssets = Math.round(assetRows.reduce((s, r) => s + r.netBalance, 0) * 100) / 100;
  const totalLiabilities = Math.round(liabilityRows.reduce((s, r) => s + r.netBalance, 0) * 100) / 100;
  const totalEquityBeforeProfit = Math.round(equityRows.reduce((s, r) => s + r.netBalance, 0) * 100) / 100;
  const totalEquityWithProfit = Math.round((totalEquityBeforeProfit + netProfit) * 100) / 100;

  // Simplified Indirect-Method Cash Flow from posted journals
  const cashAccounts = new Set(
    accounts
      .filter((a) => a.group === 'Bank Accounts' || a.group === 'Cash-in-Hand')
      .map((a) => a.id),
  );
  const openingCash = accounts
    .filter((a) => cashAccounts.has(a.id))
    .reduce((s, a) => s + (a.openingSide === 'Dr' ? a.openingBalance : -a.openingBalance), 0);

  let operatingCash = 0;
  let investingCash = 0;
  let financingCash = 0;
  const posted = entries.filter((e) => e.status === 'Posted' || e.status === 'Reversed');
  for (const e of posted) {
    const netCashChange = e.lines
      .filter((l) => cashAccounts.has(l.accountId))
      .reduce((s, l) => s + (l.debit - l.credit), 0);
    if (netCashChange === 0) continue;
    const otherAccs = e.lines
      .filter((l) => !cashAccounts.has(l.accountId))
      .map((l) => accounts.find((a) => a.id === l.accountId));
    if (otherAccs.some((a) => a?.group === 'Fixed Assets')) {
      investingCash += netCashChange;
    } else if (otherAccs.some((a) => a?.type === 'Equity' || a?.group === 'Secured Loans')) {
      financingCash += netCashChange;
    } else {
      operatingCash += netCashChange;
    }
  }
  const closingCash = openingCash + operatingCash + investingCash + financingCash;

  return {
    trialBalance,
    totals: {
      debit: totalTbDebit,
      credit: totalTbCredit,
      isBalanced: Math.abs(totalTbDebit - totalTbCredit) < 0.01,
    },
    profitAndLoss: {
      incomeRows,
      expenseRows,
      totalIncome,
      totalExpenses,
      netProfit,
    },
    balanceSheet: {
      assetRows,
      liabilityRows,
      equityRows,
      totalAssets,
      totalLiabilities,
      totalEquityBeforeProfit,
      currentYearProfit: netProfit,
      totalEquityAndLiabilities: Math.round((totalLiabilities + totalEquityWithProfit) * 100) / 100,
      isBalanced: Math.abs(totalAssets - (totalLiabilities + totalEquityWithProfit)) < 1,
    },
    cashFlow: {
      openingCash: Math.round(openingCash),
      operatingCash: Math.round(operatingCash),
      investingCash: Math.round(investingCash),
      financingCash: Math.round(financingCash),
      netCashChange: Math.round(operatingCash + investingCash + financingCash),
      closingCash: Math.round(closingCash),
    },
  };
}

export function computeGeneralLedger(accountId: string, account: ChartAccount, entries: JournalEntry[]) {
  const rows: Array<{
    date: string;
    voucherNo: string;
    voucherType: string;
    narration: string;
    debit: number;
    credit: number;
    runningBalance: number;
    side: 'Dr' | 'Cr';
    status: string;
  }> = [];

  let balance = account.openingSide === 'Dr' ? account.openingBalance : -account.openingBalance;

  const relevant = entries
    .filter((e) => (e.status === 'Posted' || e.status === 'Reversed') && e.lines.some((l) => l.accountId === accountId))
    .sort((a, b) => a.date.localeCompare(b.date) || a.voucherNo.localeCompare(b.voucherNo));

  for (const e of relevant) {
    for (const l of e.lines.filter((ln) => ln.accountId === accountId)) {
      balance += l.debit - l.credit;
      rows.push({
        date: e.date,
        voucherNo: e.voucherNo,
        voucherType: e.voucherType,
        narration: l.description ? `${e.narration} — ${l.description}` : e.narration,
        debit: l.debit,
        credit: l.credit,
        runningBalance: Math.round(Math.abs(balance) * 100) / 100,
        side: balance >= 0 ? 'Dr' : 'Cr',
        status: e.status,
      });
    }
  }

  return {
    account,
    openingBalance: account.openingBalance,
    openingSide: account.openingSide,
    closingBalance: Math.round(Math.abs(balance) * 100) / 100,
    closingSide: (balance >= 0 ? 'Dr' : 'Cr') as 'Dr' | 'Cr',
    rows,
  };
}
