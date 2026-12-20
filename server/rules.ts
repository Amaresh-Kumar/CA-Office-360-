import type { StatutoryRuleVersion } from './types.ts';

export interface TaxSlab {
  upTo: number | null; // null means Infinity
  rate: number; // percentage
}

export interface IncomeTaxComputationResult {
  grossTotalIncome: number;
  oldRegime: {
    standardDeduction: number;
    chapterVIADeductions: number;
    taxableIncome: number;
    slabTax: number;
    rebate87A: number;
    surcharge: number;
    cess: number;
    totalTax: number;
  };
  newRegime: {
    standardDeduction: number;
    chapterVIADeductions: number;
    taxableIncome: number;
    slabTax: number;
    rebate87A: number;
    surcharge: number;
    cess: number;
    totalTax: number;
  };
  recommendedRegime: 'New' | 'Old';
  savings: number;
  advanceTaxSchedule: Array<{ installment: string; dueDate: string; cumulativePercent: number; amount: number }>;
  ruleVersionUsed: string;
}

export function createDefaultStatutoryRules(tenantId: string): StatutoryRuleVersion[] {
  return [
    {
      id: `rule-it-2627-${tenantId}`,
      tenantId,
      domain: 'INCOME_TAX',
      name: 'Income Tax Act Slabs (FY 2026-27 / AY 2027-28)',
      effectiveFrom: '2026-04-01',
      effectiveTo: '2027-03-31',
      version: '2026.1',
      notes: 'Configurable New Regime (Sec 115BAC default) and Old Regime slabs with Health & Education Cess at 4%. Review Finance Act updates annually before filing.',
      parameters: {
        cessPercent: 4,
        newRegimeStdDeduction: 75000,
        oldRegimeStdDeduction: 50000,
        newRegimeRebateLimit: 1200000,
        newRegimeRebateMax: 60000,
        oldRegimeRebateLimit: 500000,
        oldRegimeRebateMax: 12500,
        corporateDomesticRate: 25,
        newRegimeSlabs: [
          { upTo: 400000, rate: 0 },
          { upTo: 800000, rate: 5 },
          { upTo: 1200000, rate: 10 },
          { upTo: 1600000, rate: 15 },
          { upTo: 2000000, rate: 20 },
          { upTo: 2400000, rate: 25 },
          { upTo: null, rate: 30 },
        ],
        oldRegimeSlabs: [
          { upTo: 250000, rate: 0 },
          { upTo: 500000, rate: 5 },
          { upTo: 1000000, rate: 20 },
          { upTo: null, rate: 30 },
        ],
      },
    },
    {
      id: `rule-gst-2627-${tenantId}`,
      tenantId,
      domain: 'GST',
      name: 'CGST / SGST / IGST Rate & Filing Matrix',
      effectiveFrom: '2024-04-01',
      version: '2026.2',
      notes: 'Standard Indian GST slabs with intra-state CGST+SGST split and inter-state IGST determination via Place of Supply state code.',
      parameters: {
        allowedSlabs: [0, 5, 12, 18, 28],
        gstr1DueDay: 11,
        gstr3bDueDay: 20,
        eInvoiceThresholdINR: 50000000,
        eWayBillThresholdINR: 50000,
      },
    },
    {
      id: `rule-tds-2627-${tenantId}`,
      tenantId,
      domain: 'TDS',
      name: 'TDS / TCS Statutory Deduction Sections',
      effectiveFrom: '2025-04-01',
      version: '2026.1',
      notes: 'Configurable rates by section. Verify lower-deduction certificates (Sec 197) before posting returns.',
      parameters: {
        sections: {
          '194C_IND': { label: 'Contractors (Ind/HUF)', rate: 1, threshold: 30000, form: '26Q' },
          '194C_OTH': { label: 'Contractors (Company/Firm)', rate: 2, threshold: 30000, form: '26Q' },
          '194J_PROF': { label: 'Professional Services', rate: 10, threshold: 50000, form: '26Q' },
          '194J_TECH': { label: 'Technical Services', rate: 2, threshold: 50000, form: '26Q' },
          '194I_RENT': { label: 'Rent (Land / Building)', rate: 10, threshold: 240000, form: '26Q' },
          '194H': { label: 'Commission & Brokerage', rate: 2, threshold: 20000, form: '26Q' },
          '194Q': { label: 'Purchase of Goods', rate: 0.1, threshold: 5000000, form: '26Q' },
          '192': { label: 'Salary TDS', rate: 10, threshold: 400000, form: '24Q' },
          '206C(1H)': { label: 'TCS on Sale of Goods', rate: 0.1, threshold: 5000000, form: '27EQ' },
        },
      },
    },
    {
      id: `rule-payroll-2627-${tenantId}`,
      tenantId,
      domain: 'PAYROLL',
      name: 'EPF / ESI / Professional Tax Rules',
      effectiveFrom: '2025-04-01',
      version: '2026.1',
      notes: 'Statutory payroll deductions for India. PF capped at ₹15,000 basic wage ceiling unless voluntary higher contribution applies; ESI applies at gross ≤ ₹21,000/month.',
      parameters: {
        pfEmployeeRate: 12,
        pfWageCeiling: 15000,
        esiEmployeeRate: 0.75,
        esiGrossCeiling: 21000,
        professionalTaxMonthly: 200,
      },
    },
  ];
}

function calcSlabTax(taxableIncome: number, slabs: TaxSlab[]): number {
  let remaining = Math.max(0, taxableIncome);
  let prevLimit = 0;
  let tax = 0;
  for (const slab of slabs) {
    const cap = slab.upTo === null ? remaining + prevLimit : slab.upTo;
    const band = Math.max(0, Math.min(remaining + prevLimit, cap) - prevLimit);
    if (band > 0) {
      tax += band * (slab.rate / 100);
      remaining -= band;
    }
    prevLimit = cap;
    if (remaining <= 0) break;
  }
  return Math.round(tax);
}

function calcSurcharge(taxableIncome: number, tax: number, isCompany: boolean): number {
  if (isCompany) {
    if (taxableIncome > 100000000) return Math.round(tax * 0.12);
    if (taxableIncome > 10000000) return Math.round(tax * 0.07);
    return 0;
  }
  if (taxableIncome > 50000000) return Math.round(tax * 0.25);
  if (taxableIncome > 20000000) return Math.round(tax * 0.25);
  if (taxableIncome > 10000000) return Math.round(tax * 0.15);
  if (taxableIncome > 5000000) return Math.round(tax * 0.1);
  return 0;
}

export function computeIncomeTax(
  input: {
    taxpayerType: 'Individual' | 'Company' | 'LLP' | 'Firm';
    incomeHeads: { salary: number; houseProperty: number; businessProfession: number; capitalGains: number; otherSources: number };
    deductions: { section80C: number; section80D: number; section80CCD1B: number; section24b: number; otherChapterVIA: number };
    tdsPaid: number;
    advanceTaxPaid: number;
  },
  rule: StatutoryRuleVersion | undefined,
): IncomeTaxComputationResult {
  const params = (rule?.parameters ?? {}) as Record<string, unknown>;
  const cessPercent = Number(params.cessPercent ?? 4);
  const newStd = input.incomeHeads.salary > 0 ? Number(params.newRegimeStdDeduction ?? 75000) : 0;
  const oldStd = input.incomeHeads.salary > 0 ? Number(params.oldRegimeStdDeduction ?? 50000) : 0;

  const grossTotalIncome =
    Math.max(0, input.incomeHeads.salary) +
    input.incomeHeads.houseProperty +
    input.incomeHeads.businessProfession +
    Math.max(0, input.incomeHeads.capitalGains) +
    Math.max(0, input.incomeHeads.otherSources);

  if (input.taxpayerType === 'Company' || input.taxpayerType === 'LLP' || input.taxpayerType === 'Firm') {
    const rate = input.taxpayerType === 'Company' ? Number(params.corporateDomesticRate ?? 25) : 30;
    const taxable = Math.max(0, grossTotalIncome);
    const slabTax = Math.round(taxable * (rate / 100));
    const surcharge = calcSurcharge(taxable, slabTax, input.taxpayerType === 'Company');
    const cess = Math.round((slabTax + surcharge) * (cessPercent / 100));
    const totalTax = slabTax + surcharge + cess;
    const netLiability = Math.max(0, totalTax - input.tdsPaid);
    const res = {
      standardDeduction: 0,
      chapterVIADeductions: 0,
      taxableIncome: taxable,
      slabTax,
      rebate87A: 0,
      surcharge,
      cess,
      totalTax,
    };
    return {
      grossTotalIncome,
      oldRegime: res,
      newRegime: res,
      recommendedRegime: 'New',
      savings: 0,
      advanceTaxSchedule: buildAdvanceTaxSchedule(netLiability),
      ruleVersionUsed: rule?.version ?? 'default',
    };
  }

  const newSlabs = (params.newRegimeSlabs as TaxSlab[]) ?? [
    { upTo: 400000, rate: 0 },
    { upTo: 800000, rate: 5 },
    { upTo: 1200000, rate: 10 },
    { upTo: 1600000, rate: 15 },
    { upTo: 2000000, rate: 20 },
    { upTo: 2400000, rate: 25 },
    { upTo: null, rate: 30 },
  ];
  const oldSlabs = (params.oldRegimeSlabs as TaxSlab[]) ?? [
    { upTo: 250000, rate: 0 },
    { upTo: 500000, rate: 5 },
    { upTo: 1000000, rate: 20 },
    { upTo: null, rate: 30 },
  ];

  // Old regime deductions capped per common statutory limits
  const d80c = Math.min(150000, Math.max(0, input.deductions.section80C));
  const d80d = Math.min(100000, Math.max(0, input.deductions.section80D));
  const d80ccd = Math.min(50000, Math.max(0, input.deductions.section80CCD1B));
  const d24b = Math.min(200000, Math.max(0, input.deductions.section24b));
  const dOther = Math.max(0, input.deductions.otherChapterVIA);
  const oldChapterVIA = d80c + d80d + d80ccd + d24b + dOther;

  const oldTaxable = Math.max(0, grossTotalIncome - oldStd - oldChapterVIA);
  const oldSlabTax = calcSlabTax(oldTaxable, oldSlabs);
  const oldRebate = oldTaxable <= Number(params.oldRegimeRebateLimit ?? 500000) ? Math.min(oldSlabTax, Number(params.oldRegimeRebateMax ?? 12500)) : 0;
  const oldAfterRebate = Math.max(0, oldSlabTax - oldRebate);
  const oldSurcharge = calcSurcharge(oldTaxable, oldAfterRebate, false);
  const oldCess = Math.round((oldAfterRebate + oldSurcharge) * (cessPercent / 100));
  const oldTotal = oldAfterRebate + oldSurcharge + oldCess;

  const newTaxable = Math.max(0, grossTotalIncome - newStd);
  const newSlabTax = calcSlabTax(newTaxable, newSlabs);
  const newRebateLimit = Number(params.newRegimeRebateLimit ?? 1200000);
  const newRebate = newTaxable <= newRebateLimit ? Math.min(newSlabTax, Number(params.newRegimeRebateMax ?? 60000)) : 0;
  const newAfterRebate = Math.max(0, newSlabTax - newRebate);
  const newSurcharge = calcSurcharge(newTaxable, newAfterRebate, false);
  const newCess = Math.round((newAfterRebate + newSurcharge) * (cessPercent / 100));
  const newTotal = newAfterRebate + newSurcharge + newCess;

  const recommendedRegime = newTotal <= oldTotal ? 'New' : 'Old';
  const netLiability = Math.max(0, Math.min(newTotal, oldTotal) - input.tdsPaid);

  return {
    grossTotalIncome,
    oldRegime: {
      standardDeduction: oldStd,
      chapterVIADeductions: oldChapterVIA,
      taxableIncome: oldTaxable,
      slabTax: oldSlabTax,
      rebate87A: oldRebate,
      surcharge: oldSurcharge,
      cess: oldCess,
      totalTax: oldTotal,
    },
    newRegime: {
      standardDeduction: newStd,
      chapterVIADeductions: 0,
      taxableIncome: newTaxable,
      slabTax: newSlabTax,
      rebate87A: newRebate,
      surcharge: newSurcharge,
      cess: newCess,
      totalTax: newTotal,
    },
    recommendedRegime,
    savings: Math.abs(oldTotal - newTotal),
    advanceTaxSchedule: buildAdvanceTaxSchedule(netLiability),
    ruleVersionUsed: rule?.version ?? 'default',
  };
}

function buildAdvanceTaxSchedule(netLiability: number) {
  if (netLiability < 10000) return [];
  return [
    { installment: '1st Installment', dueDate: '15 Jun', cumulativePercent: 15, amount: Math.round(netLiability * 0.15) },
    { installment: '2nd Installment', dueDate: '15 Sep', cumulativePercent: 45, amount: Math.round(netLiability * 0.45) },
    { installment: '3rd Installment', dueDate: '15 Dec', cumulativePercent: 75, amount: Math.round(netLiability * 0.75) },
    { installment: '4th Installment', dueDate: '15 Mar', cumulativePercent: 100, amount: Math.round(netLiability) },
  ];
}
