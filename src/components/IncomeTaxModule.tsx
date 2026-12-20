import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, Plus, Square } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  ErrorBanner,
  Field,
  Input,
  Modal,
  Panel,
  SectionHeader,
  Select,
  StatusText,
  TableSkeleton,
} from '@/components/ui/primitives';
import { apiFetch, formatDateIN, formatINR } from '@/lib/utils';

interface TaxComputation {
  grossTotalIncome: number;
  oldRegime: { standardDeduction: number; chapterVIADeductions: number; taxableIncome: number; slabTax: number; rebate87A: number; surcharge: number; cess: number; totalTax: number };
  newRegime: { standardDeduction: number; chapterVIADeductions: number; taxableIncome: number; slabTax: number; rebate87A: number; surcharge: number; cess: number; totalTax: number };
  recommendedRegime: 'New' | 'Old';
  savings: number;
  advanceTaxSchedule: Array<{ installment: string; dueDate: string; cumulativePercent: number; amount: number }>;
  ruleVersionUsed: string;
}

interface IncomeTaxRecord {
  id: string;
  taxpayerName: string;
  taxpayerType: 'Individual' | 'Company' | 'LLP' | 'Firm';
  pan: string;
  assessmentYear: string;
  financialYear: string;
  itrForm: string;
  status: string;
  tdsPaid: number;
  advanceTaxPaid: number;
  notices: Array<{ id: string; section: string; issuedDate: string; dueDate: string; summary: string; status: string }>;
  checklist: Array<{ item: string; received: boolean }>;
  approvedBy?: string;
  computation: TaxComputation;
}

export function IncomeTaxModule() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string>('');
  const [addOpen, setAddOpen] = useState(false);

  const [taxpayerName, setTaxpayerName] = useState('');
  const [taxpayerType, setTaxpayerType] = useState<'Individual' | 'Company' | 'LLP' | 'Firm'>('Individual');
  const [pan, setPan] = useState('');
  const [itrForm, setItrForm] = useState('ITR-2');
  const [salary, setSalary] = useState('1800000');
  const [business, setBusiness] = useState('0');
  const [capGains, setCapGains] = useState('0');
  const [ded80C, setDed80C] = useState('150000');
  const [ded80D, setDed80D] = useState('50000');
  const [tdsPaid, setTdsPaid] = useState('120000');

  const { data, isLoading, error } = useQuery({
    queryKey: ['income-tax'],
    queryFn: () => apiFetch<{ records: IncomeTaxRecord[]; rule?: { version: string; name: string; notes: string } }>('/api/tax/overview'),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['income-tax'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/tax/records', {
        method: 'POST',
        body: JSON.stringify({
          taxpayerName,
          taxpayerType,
          pan: pan.toUpperCase(),
          itrForm,
          incomeHeads: { salary: Number(salary) || 0, houseProperty: 0, businessProfession: Number(business) || 0, capitalGains: Number(capGains) || 0, otherSources: 0 },
          deductions: { section80C: Number(ded80C) || 0, section80D: Number(ded80D) || 0, section80CCD1B: 0, section24b: 0, otherChapterVIA: 0 },
          tdsPaid: Number(tdsPaid) || 0,
          advanceTaxPaid: 0,
        }),
      }),
    onSuccess: () => {
      toast.success('Tax computation created using effective-dated rules.');
      setAddOpen(false);
      setTaxpayerName('');
      setPan('');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const approveMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/tax/records/${id}/approve`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Computation approved by CA.');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const checklistMut = useMutation({
    mutationFn: ({ id, index }: { id: string; index: number }) =>
      apiFetch(`/api/tax/records/${id}/checklist`, { method: 'POST', body: JSON.stringify({ index }) }),
    onSuccess: () => invalidate(),
  });

  if (error) return <ErrorBanner message={(error as Error).message} />;

  const active = data?.records.find((r) => r.id === selectedId) || data?.records[0];

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Income Tax Computation & ITR Desk"
        description={data?.rule ? `${data.rule.name} · Version ${data.rule.version}` : 'Version-controlled statutory rules with Old vs New Regime comparison.'}
        actions={
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> New Tax Computation
          </Button>
        }
      />

      {isLoading || !data ? (
        <Panel><TableSkeleton rows={5} cols={5} /></Panel>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Taxpayer Profiles List */}
          <Panel className="xl:col-span-4 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Taxpayer Profiles ({data.records.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {data.records.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedId(r.id)}
                  className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                    active?.id === r.id ? 'bg-slate-100 dark:bg-slate-800/70' : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{r.taxpayerName}</p>
                    <StatusText status={r.status} />
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1">
                    {r.pan} · {r.itrForm} · {r.assessmentYear}
                  </p>
                </button>
              ))}
            </div>
          </Panel>

          {/* Detail Computation & Regime Comparison */}
          <div className="xl:col-span-8 space-y-5">
            {active && (
              <>
                <Panel className="p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{active.taxpayerName}</h2>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                        {active.taxpayerType} · PAN {active.pan} · {active.itrForm} · Rule v{active.computation.ruleVersionUsed}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusText status={active.status} />
                      {active.status !== 'Approved' && (
                        <Button size="sm" onClick={() => approveMut.mutate(active.id)}>
                          Approve Computation
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Regime Comparison Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 dark:text-slate-400">
                          <th className="py-2 font-medium">Computation Line</th>
                          <th className="py-2 text-right font-medium">New Regime (115BAC)</th>
                          <th className="py-2 text-right font-medium">Old Regime</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                        <tr>
                          <td className="py-2 font-sans text-slate-700 dark:text-slate-300">Gross Total Income</td>
                          <td className="py-2 text-right">{formatINR(active.computation.grossTotalIncome)}</td>
                          <td className="py-2 text-right">{formatINR(active.computation.grossTotalIncome)}</td>
                        </tr>
                        <tr>
                          <td className="py-2 font-sans text-slate-700 dark:text-slate-300">Standard Deduction</td>
                          <td className="py-2 text-right">-{formatINR(active.computation.newRegime.standardDeduction)}</td>
                          <td className="py-2 text-right">-{formatINR(active.computation.oldRegime.standardDeduction)}</td>
                        </tr>
                        <tr>
                          <td className="py-2 font-sans text-slate-700 dark:text-slate-300">Chapter VI-A &amp; Sec 24(b) Deductions</td>
                          <td className="py-2 text-right">-{formatINR(active.computation.newRegime.chapterVIADeductions)}</td>
                          <td className="py-2 text-right">-{formatINR(active.computation.oldRegime.chapterVIADeductions)}</td>
                        </tr>
                        <tr>
                          <td className="py-2 font-sans font-medium text-slate-900 dark:text-slate-100">Net Taxable Income</td>
                          <td className="py-2 text-right font-medium">{formatINR(active.computation.newRegime.taxableIncome)}</td>
                          <td className="py-2 text-right font-medium">{formatINR(active.computation.oldRegime.taxableIncome)}</td>
                        </tr>
                        <tr>
                          <td className="py-2 font-sans text-slate-700 dark:text-slate-300">Tax + Surcharge + 4% Cess (after 87A rebate)</td>
                          <td className="py-2 text-right font-semibold text-slate-900 dark:text-white">{formatINR(active.computation.newRegime.totalTax)}</td>
                          <td className="py-2 text-right font-semibold text-slate-900 dark:text-white">{formatINR(active.computation.oldRegime.totalTax)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div className="pt-2 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap justify-between gap-2 border-t border-slate-200 dark:border-slate-800">
                    <span>
                      Recommended: <strong>{active.computation.recommendedRegime} Regime</strong>
                      {active.computation.savings > 0 ? ` (saves ${formatINR(active.computation.savings)})` : ''}
                    </span>
                    <span className="font-mono tabular-nums">
                      TDS Paid: {formatINR(active.tdsPaid)} · Advance Tax: {formatINR(active.advanceTaxPaid)}
                    </span>
                  </div>
                </Panel>

                {/* ITR Checklist & Notices */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <Panel className="p-4">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">ITR Document Checklist</h3>
                    <div className="space-y-2">
                      {active.checklist.map((item, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => checklistMut.mutate({ id: active.id, index: idx })}
                          className="w-full flex items-center gap-2 text-left text-xs text-slate-700 dark:text-slate-300 hover:text-slate-900 cursor-pointer"
                        >
                          {item.received ? (
                            <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span className={item.received ? 'line-through text-slate-400' : ''}>{item.item}</span>
                        </button>
                      ))}
                    </div>
                  </Panel>

                  <Panel className="p-4">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">Tax Notices &amp; Assessments</h3>
                    {active.notices.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">No open notices for this taxpayer.</p>
                    ) : (
                      <div className="space-y-3">
                        {active.notices.map((n) => (
                          <div key={n.id} className="text-xs border-b border-slate-100 dark:border-slate-800 pb-2 last:border-0">
                            <div className="flex justify-between gap-2">
                              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{n.section}</span>
                              <StatusText status={n.status} />
                            </div>
                            <p className="text-slate-600 dark:text-slate-300 mt-1">{n.summary}</p>
                            <p className="text-[11px] font-mono text-slate-500 mt-1">Due {formatDateIN(n.dueDate)}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </Panel>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Create Income Tax Computation" maxWidth="max-w-lg">
        <div className="space-y-3">
          <Field label="Taxpayer Name">
            <Input value={taxpayerName} onChange={(e) => setTaxpayerName(e.target.value)} placeholder="Legal Name" />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Type">
              <Select value={taxpayerType} onChange={(e) => setTaxpayerType(e.target.value as IncomeTaxRecord['taxpayerType'])}>
                {['Individual', 'Company', 'LLP', 'Firm'].map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
            </Field>
            <Field label="PAN">
              <Input value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} placeholder="ABCDE1234F" className="font-mono" />
            </Field>
            <Field label="ITR Form">
              <Select value={itrForm} onChange={(e) => setItrForm(e.target.value)}>
                {['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4', 'ITR-5', 'ITR-6'].map((f) => <option key={f} value={f}>{f}</option>)}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Salary (₹)"><Input type="number" value={salary} onChange={(e) => setSalary(e.target.value)} className="font-mono" /></Field>
            <Field label="Business (₹)"><Input type="number" value={business} onChange={(e) => setBusiness(e.target.value)} className="font-mono" /></Field>
            <Field label="Cap. Gains (₹)"><Input type="number" value={capGains} onChange={(e) => setCapGains(e.target.value)} className="font-mono" /></Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Sec 80C (₹)"><Input type="number" value={ded80C} onChange={(e) => setDed80C(e.target.value)} className="font-mono" /></Field>
            <Field label="Sec 80D (₹)"><Input type="number" value={ded80D} onChange={(e) => setDed80D(e.target.value)} className="font-mono" /></Field>
            <Field label="TDS Paid (₹)"><Input type="number" value={tdsPaid} onChange={(e) => setTdsPaid(e.target.value)} className="font-mono" /></Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button disabled={!taxpayerName || pan.length !== 10 || createMut.isPending} onClick={() => createMut.mutate()}>
              Compute &amp; Save
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
